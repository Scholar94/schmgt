// Server-side pure security & trusted-workflow helpers.
// Used by Express API routes in server.js and directly unit-tested without network dependencies.
import crypto from 'node:crypto';
import { markAttempt, startAttempt } from './cbt.js';

export function createRateLimiter({ windowMs = 60000, max = 60 } = {}) {
  const buckets = new Map();
  return function check(key, now = Date.now()) {
    const k = String(key || 'anon');
    const cur = buckets.get(k);
    if (!cur || now - cur.start >= windowMs) {
      buckets.set(k, { start: now, count: 1 });
      return { allowed: true, remaining: Math.max(0, max - 1), resetAt: now + windowMs };
    }
    if (cur.count >= max) {
      return { allowed: false, remaining: 0, resetAt: cur.start + windowMs };
    }
    cur.count += 1;
    return { allowed: true, remaining: Math.max(0, max - cur.count), resetAt: cur.start + windowMs };
  };
}

export function createIdempotencyStore({ ttlMs = 24 * 3600000 } = {}) {
  const seen = new Map();
  return {
    get(key, now = Date.now()) {
      const hit = seen.get(key);
      if (!hit) return null;
      if (now - hit.at >= ttlMs) { seen.delete(key); return null; }
      return hit.value;
    },
    set(key, value, now = Date.now()) {
      seen.set(key, { value, at: now });
      return value;
    },
    size() { return seen.size; }
  };
}

export function verifyHmacWebhook(rawBody, signatureHex, secret) {
  if (!secret || !signatureHex) return false;
  const expected = crypto.createHmac('sha256', String(secret)).update(rawBody || '').digest('hex');
  const a = Buffer.from(String(signatureHex).trim().toLowerCase(), 'utf8');
  const b = Buffer.from(expected.toLowerCase(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function validateTrustedAttemptStart({ exam, existingAttempts, studentUid, now = Date.now() }) {
  startAttempt(exam, existingAttempts || [], studentUid, now);
  return {
    attemptId: `${exam.id}_${studentUid}_${(existingAttempts || []).length + 1}`,
    startedAt: now,
    endsAt: Math.min(now + (exam.durationMs || 0), exam.closesAt || now)
  };
}

export function scoreTrustedAttempt({ keyQuestions, answers, manualScore = 0 }) {
  const result = markAttempt(keyQuestions || [], answers || {});
  const totalMarks = (keyQuestions || []).reduce((sum, q) => sum + (Number(q.marks) || 1), 0);
  const manual = Number(manualScore) || 0;
  if (manual < 0 || manual > totalMarks) throw new Error(`Manual score must be between 0 and ${totalMarks}.`);
  return {
    ...result,
    manualScore: manual,
    totalMarks,
    finalScore: result.pendingManual === 0 ? result.autoScore + manual : null
  };
}
