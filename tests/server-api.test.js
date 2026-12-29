import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import {
  createRateLimiter,
  createIdempotencyStore,
  verifyHmacWebhook,
  validateTrustedAttemptStart,
  scoreTrustedAttempt
} from '../core/server-logic.js';

function startServer(port, extraEnv = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server.js'], {
      env: { ...process.env, PORT: String(port), ...extraEnv },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error(`Server failed to start on ${port}. stderr=${stderr}`));
    }, 5000);
    child.stdout.on('data', chunk => {
      if (String(chunk).includes(String(port))) {
        clearTimeout(timer);
        resolve(child);
      }
    });
    child.stderr.on('data', chunk => { stderr += String(chunk); });
    child.once('exit', code => {
      clearTimeout(timer);
      if (code !== null && code !== 0) reject(new Error(`Server exited ${code}: ${stderr}`));
    });
  });
}

test('rate limiter and idempotency store enforce window limits and TTL', () => {
  const check = createRateLimiter({ windowMs: 1000, max: 2 });
  assert.equal(check('ip1', 0).allowed, true);
  assert.equal(check('ip1', 100).allowed, true);
  assert.equal(check('ip1', 200).allowed, false);
  assert.equal(check('ip1', 1100).allowed, true);

  const idem = createIdempotencyStore({ ttlMs: 500 });
  assert.equal(idem.get('k1', 0), null);
  idem.set('k1', { ok: true }, 0);
  assert.deepEqual(idem.get('k1', 200), { ok: true });
  assert.equal(idem.get('k1', 600), null);
});

test('verifyHmacWebhook validates matching signatures and rejects bad/missing ones', () => {
  const payload = JSON.stringify({ eventId: 'evt_1', amountMinor: 5000 });
  const secret = 'whsec_test_secret';
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  assert.equal(verifyHmacWebhook(payload, sig, secret), true);
  assert.equal(verifyHmacWebhook(payload + ' ', sig, secret), false);
  assert.equal(verifyHmacWebhook(payload, 'deadbeef', secret), false);
  assert.equal(verifyHmacWebhook(payload, sig, ''), false);
  assert.equal(verifyHmacWebhook(payload, '', secret), false);
});

test('trusted CBT helpers enforce maxAttempts and score answers server-side', () => {
  const now = 1_000_000;
  const exam = { id: 'e1', published: true, opensAt: now - 1000, closesAt: now + 60_000, durationMs: 30_000, maxAttempts: 1 };
  const started = validateTrustedAttemptStart({ exam, existingAttempts: [], studentUid: 'stu1', now });
  assert.equal(started.attemptId, 'e1_stu1_1');
  assert.equal(started.endsAt, now + 30_000);
  assert.throws(() => validateTrustedAttemptStart({ exam, existingAttempts: [{ id: 'a1' }], studentUid: 'stu1', now }), /attempt/i);

  const scored = scoreTrustedAttempt({
    keyQuestions: [
      { id: 'q1', type: 'mcq', answer: 'B', marks: 2 },
      { id: 'q2', type: 'mcq', answer: 'A', marks: 3 }
    ],
    answers: { q1: 'B', q2: 'C' },
    manualScore: 0
  });
  assert.equal(scored.autoScore, 2);
  assert.equal(scored.totalMarks, 5);
  assert.equal(scored.finalScore, 2);
  assert.throws(() => scoreTrustedAttempt({ keyQuestions: [{ id: 'q1', type: 'mcq', answer: 'A', marks: 2 }], answers: {}, manualScore: 99 }), /Manual score/);
});

test('index.html uses external boot script with no inline module script', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.ok(html.includes('src="app/boot.js"'));
  assert.ok(!/<script\s+type="module"\s*>/i.test(html));
});

test('server.js exposes hardened status, i18n, CSP headers, and fail-closed API endpoints', async () => {
  const port = 19741;
  const child = await startServer(port, { FIREBASE_WEB_API_KEY: '', FIREBASE_API_KEY: '', PAYMENT_WEBHOOK_SECRET: '' });
  try {
    const base = `http://127.0.0.1:${port}`;
    const health = await fetch(`${base}/health`);
    assert.equal(health.status, 200);
    assert.ok(health.headers.get('content-security-policy-report-only'));
    assert.deepEqual(await health.json(), { ok: true });

    const status = await fetch(`${base}/api/status`);
    assert.equal(status.status, 200);
    const statusJson = await status.json();
    assert.equal(statusJson.ok, true);
    assert.equal(statusJson.features.authConfigured, false);
    assert.equal(statusJson.features.paymentWebhookConfigured, false);

    const fr = await fetch(`${base}/api/i18n/fr`);
    assert.equal(fr.status, 200);
    const frJson = await fr.json();
    assert.equal(frJson.dir, 'ltr');
    assert.equal(frJson.messages['nav.dashboard'], 'Tableau de bord');

    const ar = await fetch(`${base}/api/i18n/ar`);
    assert.equal(ar.status, 200);
    assert.equal((await ar.json()).dir, 'rtl');

    const zz = await fetch(`${base}/api/i18n/zz`);
    assert.equal(zz.status, 404);

    const cbtStart = await fetch(`${base}/api/cbt/start`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(cbtStart.status, 503);
    const cbtMark = await fetch(`${base}/api/cbt/mark`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(cbtMark.status, 503);
    const wh = await fetch(`${base}/api/payments/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(wh.status, 503);
  } finally {
    child.kill('SIGTERM');
  }
});

test('server.js payment webhook verifies HMAC signature and deduplicates eventId', async () => {
  const port = 19742;
  const secret = 'test-webhook-secret-xyz';
  const child = await startServer(port, { PAYMENT_WEBHOOK_SECRET: secret });
  try {
    const base = `http://127.0.0.1:${port}`;
    const body = JSON.stringify({ eventId: 'evt_abc123', ref: 'PAY-1', amountMinor: 50000 });
    const sig = crypto.createHmac('sha256', secret).update(body).digest('hex');

    const bad = await fetch(`${base}/api/payments/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Webhook-Signature': '0000' },
      body
    });
    assert.equal(bad.status, 401);

    const first = await fetch(`${base}/api/payments/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Webhook-Signature': sig },
      body
    });
    assert.equal(first.status, 202);
    assert.equal((await first.json()).duplicate, false);

    const replay = await fetch(`${base}/api/payments/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Webhook-Signature': sig },
      body
    });
    assert.equal(replay.status, 200);
    assert.equal((await replay.json()).duplicate, true);
  } finally {
    child.kill('SIGTERM');
  }
});
