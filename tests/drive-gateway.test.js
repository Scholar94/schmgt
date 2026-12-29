import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { start as startFakeFirebase } from './fake-firebase.mjs';

const codeGs = readFileSync('google-apps-script/Code.gs', 'utf8');
const connectorGs = readFileSync('google-apps-script/SchoolDriveConnector.gs', 'utf8');
const uploadJs = readFileSync('app/upload.js', 'utf8');

test('central Code.gs enforces nonce, strict origin allowlist, signature check, lock, and Firestore-first delete', () => {
  assert.match(codeGs, /LockService\.getScriptLock\(\)/);
  assert.match(codeGs, /RESPONSE_NONCE_\.length < 8/);
  assert.match(codeGs, /ALLOWED_PARENT_ORIGINS/);
  assert.doesNotMatch(codeGs, /postMessage\([^,]+,\s*['"]\*['"]/);
  assert.match(codeGs, /validateImageSignature_\(bytes,\s*mime\)/);
  assert.match(codeGs, /active:\s*!!\(f\.active && f\.active\.booleanValue === true\)/);
  const delDocIdx = codeGs.indexOf("method: 'delete', headers: headers");
  const trashIdx = codeGs.indexOf('file.setTrashed(true)');
  assert.ok(delDocIdx > 0 && trashIdx > delDocIdx, 'Code.gs must delete Firestore doc before trashing Drive file');
});

test('SchoolDriveConnector.gs removes wildcard postMessage and hardcoded origin and enforces upload security', () => {
  assert.doesNotMatch(connectorGs, /postMessage\([^,]+,\s*['"]\*['"]/);
  assert.doesNotMatch(connectorGs, /window\.top\.postMessage/);
  assert.doesNotMatch(connectorGs, /scholar94\.github\.io/);
  assert.match(connectorGs, /ALLOWED_PARENT_ORIGINS/);
  assert.match(connectorGs, /LockService\.getScriptLock\(\)/);
  assert.match(connectorGs, /SS_CONNECTOR_NONCE\.length < 8/);
  assert.match(connectorGs, /validateImageSignature_\(bytes,\s*mime\)/);
  assert.match(connectorGs, /Utilities\.DigestAlgorithm\.SHA_256/);
  assert.match(connectorGs, /active:\s*!!\(f\.active && f\.active\.booleanValue === true\)/);
  const delDocIdx = connectorGs.indexOf("method: 'delete', headers: { Authorization: 'Bearer ' + body.idToken }");
  const driveDelIdx = connectorGs.indexOf("method: 'delete', headers: { Authorization: 'Bearer ' + token }");
  assert.ok(delDocIdx > 0 && driveDelIdx > delDocIdx, 'SchoolDriveConnector.gs must delete Firestore doc before Drive file');
});

test('app/upload.js contains no hardcoded third-party Apps Script deployment URL', () => {
  assert.doesNotMatch(uploadJs, /https:\/\/script\.google\.com\/macros\/s\/AKfycb/);
  assert.match(uploadJs, /validateImageSignature\(/);
  assert.match(uploadJs, /parentOrigin:\s*window\.location\.origin/);
});


function parseEnvelope(html) {
  const m = html.match(/postMessage\((\{.*?\}),\s*(".*?")\)/);
  assert.ok(m, 'Expected HtmlService postMessage envelope');
  return { packet: JSON.parse(m[1]), origin: JSON.parse(m[2]) };
}

test('fake-firebase /drive supports form-encoded HtmlService postMessage upload, validation, download, and delete (T1–T6)', async () => {
  const server = await startFakeFirebase(0);
  try {
    const port = server.address().port;
    const base = `http://127.0.0.1:${port}`;

    const drivePost = async payload => {
      const body = new URLSearchParams({ payload: JSON.stringify(payload) });
      const res = await fetch(`${base}/drive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body
      });
      return res.text();
    };

    // Valid PNG upload
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02, 0x03]);
    const upHtml = await drivePost({
      idToken: 'tok:test',
      schoolId: 'test-school',
      name: 'diagram.png',
      mimeType: 'image/png',
      base64: pngBytes.toString('base64'),
      requestNonce: 'nonce-12345678',
      parentOrigin: 'http://127.0.0.1:3000'
    });
    const up = parseEnvelope(upHtml);
    assert.equal(up.origin, 'http://127.0.0.1:3000');
    assert.equal(up.packet.channel, 'scholarsuite-drive');
    assert.equal(up.packet.nonce, 'nonce-12345678');
    assert.equal(up.packet.result.ok, true);
    const fileId = up.packet.result.fileId;

    // Spoofed PNG rejected
    const spoofHtml = await drivePost({
      idToken: 'tok:test',
      schoolId: 'test-school',
      name: 'fake.png',
      mimeType: 'image/png',
      base64: Buffer.from('not-a-png').toString('base64'),
      requestNonce: 'nonce-spoof123',
      parentOrigin: 'http://127.0.0.1:3000'
    });
    const spoof = parseEnvelope(spoofHtml);
    assert.equal(spoof.packet.result.ok, false);

    // Unsupported extension rejected
    const badExtHtml = await drivePost({
      idToken: 'tok:test',
      schoolId: 'test-school',
      name: 'evil.svg',
      mimeType: 'image/svg+xml',
      base64: Buffer.from('<svg/>').toString('base64'),
      requestNonce: 'nonce-badext12',
      parentOrigin: 'http://127.0.0.1:3000'
    });
    assert.equal(parseEnvelope(badExtHtml).packet.result.ok, false);

    // Download returns uploaded bytes
    const dlHtml = await drivePost({
      idToken: 'tok:test',
      schoolId: 'test-school',
      action: 'download',
      driveFileId: fileId,
      requestNonce: 'nonce-dl123456',
      parentOrigin: 'http://127.0.0.1:3000'
    });
    const dl = parseEnvelope(dlHtml);
    assert.equal(dl.packet.result.ok, true);
    assert.equal(dl.packet.result.base64, pngBytes.toString('base64'));

    // Delete removes file and subsequent download fails (no fake 'hello pdf')
    const delHtml = await drivePost({
      idToken: 'tok:test',
      schoolId: 'test-school',
      action: 'delete',
      driveFileId: fileId,
      requestNonce: 'nonce-del12345',
      parentOrigin: 'http://127.0.0.1:3000'
    });
    assert.equal(parseEnvelope(delHtml).packet.result.ok, true);

    const missingHtml = await drivePost({
      idToken: 'tok:test',
      schoolId: 'test-school',
      action: 'download',
      driveFileId: fileId,
      requestNonce: 'nonce-miss1234',
      parentOrigin: 'http://127.0.0.1:3000'
    });
    assert.equal(parseEnvelope(missingHtml).packet.result.ok, false);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
