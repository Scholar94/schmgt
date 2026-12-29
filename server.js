import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRateLimiter, createIdempotencyStore, verifyHmacWebhook, validateTrustedAttemptStart, scoreTrustedAttempt } from './core/server-logic.js';
import { DICTIONARIES, SUPPORTED_LOCALES, localeDirection } from './core/i18n.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const apiLimiter = createRateLimiter({ windowMs: 60000, max: 120 });
const idempotency = createIdempotencyStore({ ttlMs: 24 * 3600000 });

app.disable('x-powered-by');
app.set('trust proxy', 1);

// Capture raw body for webhook HMAC verification while parsing JSON safely.
app.use('/api', express.json({
  limit: '1mb',
  verify(req, _res, buf) {
    req.rawBody = buf.toString('utf8');
  }
}));

// Baseline browser security headers + report-only/enforced CSP (inline boot script extracted to app/boot.js).
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  const csp = [
    "default-src 'self'",
    "script-src 'self' https://www.gstatic.com https://apis.google.com",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://script.google.com https://script.googleusercontent.com",
    "frame-src 'self' blob: https://script.google.com https://script.googleusercontent.com",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'"
  ].join('; ');
  res.setHeader(process.env.ENFORCE_CSP === 'true' ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only', csp);
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

// Rate limit /api/* routes.
app.use('/api', (req, res, next) => {
  const result = apiLimiter(req.ip || 'unknown');
  res.setHeader('X-RateLimit-Remaining', String(result.remaining));
  if (!result.allowed) return res.status(429).json({ ok: false, error: 'Too many requests. Retry shortly.' });
  next();
});

async function verifyBearerToken(req) {
  const apiKey = process.env.FIREBASE_WEB_API_KEY || process.env.FIREBASE_API_KEY;
  if (!apiKey) return { ok: false, status: 503, error: 'Server auth verification is not configured (set FIREBASE_WEB_API_KEY).' };
  const authHeader = String(req.headers.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) return { ok: false, status: 401, error: 'Missing Bearer Firebase ID token.' };
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken: token })
  });
  if (!r.ok) return { ok: false, status: 401, error: 'Invalid or expired ID token.' };
  const data = await r.json();
  const user = data.users?.[0];
  if (!user || user.disabled) return { ok: false, status: 401, error: 'Account is unavailable.' };
  return { ok: true, uid: user.localId, email: user.email, idToken: token };
}

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/status', (_req, res) => {
  res.json({
    ok: true,
    features: {
      authConfigured: !!(process.env.FIREBASE_WEB_API_KEY || process.env.FIREBASE_API_KEY),
      paymentWebhookConfigured: !!process.env.PAYMENT_WEBHOOK_SECRET,
      driveGatewayConfigured: !!process.env.DRIVE_UPLOAD_URL,
      cspEnforced: process.env.ENFORCE_CSP === 'true'
    }
  });
});

app.get('/api/i18n/:locale', (req, res) => {
  const locale = String(req.params.locale || 'en-NG');
  const dict = DICTIONARIES[locale] || DICTIONARIES[locale.split('-')[0]];
  if (!dict) return res.status(404).json({ ok: false, error: 'Locale not supported.' });
  res.json({ ok: true, locale, dir: localeDirection(locale), supported: SUPPORTED_LOCALES, messages: dict });
});

app.post('/api/cbt/start', async (req, res) => {
  const auth = await verifyBearerToken(req);
  if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error });
  const key = String(req.headers['x-idempotency-key'] || '').trim();
  if (key) {
    const cached = idempotency.get(`cbt-start:${auth.uid}:${key}`);
    if (cached) return res.json(cached);
  }
  try {
    const { exam, existingAttempts } = req.body || {};
    if (!exam || typeof exam !== 'object') return res.status(400).json({ ok: false, error: 'Missing exam payload.' });
    const started = validateTrustedAttemptStart({ exam, existingAttempts, studentUid: auth.uid });
    const response = { ok: true, ...started };
    if (key) idempotency.set(`cbt-start:${auth.uid}:${key}`, response);
    return res.json(response);
  } catch (e) {
    return res.status(400).json({ ok: false, error: String(e.message || e) });
  }
});

app.post('/api/cbt/mark', async (req, res) => {
  const auth = await verifyBearerToken(req);
  if (!auth.ok) return res.status(auth.status).json({ ok: false, error: auth.error });
  try {
    const { keyQuestions, answers, manualScore } = req.body || {};
    if (!Array.isArray(keyQuestions)) return res.status(400).json({ ok: false, error: 'keyQuestions must be an array.' });
    const scored = scoreTrustedAttempt({ keyQuestions, answers, manualScore });
    return res.json({ ok: true, markedBy: auth.uid, markedAt: Date.now(), ...scored });
  } catch (e) {
    return res.status(400).json({ ok: false, error: String(e.message || e) });
  }
});

// Payment webhook endpoint: verifies HMAC-SHA256 signature and deduplicates via eventId / idempotency key.
// Never activates subscriptions from unsigned or client-asserted requests.
app.post('/api/payments/webhook', (req, res) => {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret) {
    return res.status(503).json({ ok: false, error: 'Payment webhook secret is not configured (set PAYMENT_WEBHOOK_SECRET).' });
  }
  const sig = String(req.headers['x-webhook-signature'] || req.headers['x-paystack-signature'] || '').trim();
  if (!verifyHmacWebhook(req.rawBody || '', sig, secret)) {
    return res.status(401).json({ ok: false, error: 'Invalid webhook signature.' });
  }
  const eventId = String(req.headers['x-idempotency-key'] || req.body?.eventId || req.body?.id || '').trim();
  if (!eventId) return res.status(400).json({ ok: false, error: 'Missing webhook eventId.' });
  const prev = idempotency.get(`webhook:${eventId}`);
  if (prev) return res.json({ ok: true, duplicate: true, eventId });
  const receipt = { ok: true, duplicate: false, eventId, receivedAt: Date.now(), event: String(req.body?.event || 'payment.event') };
  idempotency.set(`webhook:${eventId}`, receipt);
  return res.status(202).json(receipt);
});

// Serve firebase-config.js safely, applying environment overrides when available
// and never crashing with ENOENT if the local gitignored config file has not been created yet.
app.get('/firebase-config.js', (_req, res, next) => {
  const cfgPath = path.join(__dirname, 'firebase-config.js');
  fs.readFile(cfgPath, 'utf8', (err, content) => {
    if (err && err.code !== 'ENOENT') return next(err);
    res.setHeader('Cache-Control', 'no-store');
    if (err) {
      const apiKey = process.env.FIREBASE_API_KEY;
      const projectId = process.env.FIREBASE_PROJECT_ID;
      if (apiKey && projectId) {
        const cfg = {
          apiKey,
          projectId,
          ...(process.env.DRIVE_UPLOAD_URL ? { driveUploadUrl: process.env.DRIVE_UPLOAD_URL } : {})
        };
        return res.type('application/javascript').send(`window.SS_CONFIG = ${JSON.stringify(cfg)};\n`);
      }
      return res.type('application/javascript').send('// firebase-config.js is not configured yet; copy firebase-config.example.js to firebase-config.js.\nwindow.SS_CONFIG = window.SS_CONFIG || null;\n');
    }
    let updated = content;
    if (process.env.FIREBASE_API_KEY) {
      updated = updated.replace(/apiKey:\s*["'][^"']*["']/, `apiKey: ${JSON.stringify(process.env.FIREBASE_API_KEY)}`);
    }
    if (process.env.FIREBASE_PROJECT_ID) {
      updated = updated.replace(/projectId:\s*["'][^"']*["']/, `projectId: ${JSON.stringify(process.env.FIREBASE_PROJECT_ID)}`);
    }
    if (process.env.DRIVE_UPLOAD_URL) {
      updated = updated.replace(/driveUploadUrl:\s*["'][^"']*["']/, `driveUploadUrl: ${JSON.stringify(process.env.DRIVE_UPLOAD_URL)}`);
    }
    res.type('application/javascript').send(updated);
  });
});

app.use(
  express.static(__dirname, {
    index: 'index.html',
    extensions: ['html'],
    setHeaders(res, filePath) {
      if (/\.(js|css|html|webmanifest)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'no-store');
      }
    },
  })
);

app.use((req, res, next) => {
  if (req.method !== 'GET' || path.extname(req.path)) return next();
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`ScholarSuite running at http://${HOST}:${PORT}`);
});
