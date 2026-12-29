import test from 'node:test';
import assert from 'node:assert/strict';
import {
  questionImageAlt,
  isSupportedQuestionImage,
  removeMediaItem,
  moveMediaItem,
  validateImageSignature,
  formatMathText,
  safeImageAlt
} from '../core/cbt-media.js';

test('CBT image alt text removes filename extension and normalizes separators', () => {
  assert.equal(questionImageAlt('cell_diagram-final.PNG'), 'cell diagram final');
  assert.equal(questionImageAlt('forces-and-motion.jpg'), 'forces and motion');
  assert.equal(questionImageAlt('   '), 'Question image');
});

test('CBT question images accept only JPEG and PNG MIME types', () => {
  assert.equal(isSupportedQuestionImage('image/jpeg'), true);
  assert.equal(isSupportedQuestionImage('image/png'), true);
  assert.equal(isSupportedQuestionImage('image/svg+xml'), false);
  assert.equal(isSupportedQuestionImage('image/gif'), false);
  assert.equal(isSupportedQuestionImage('application/pdf'), false);
});

test('CBT media removal preserves remaining order without mutating input', () => {
  const original = ['stem-a', 'stem-b', 'stem-c'];
  assert.deepEqual(removeMediaItem(original, 1), ['stem-a', 'stem-c']);
  assert.deepEqual(original, ['stem-a', 'stem-b', 'stem-c']);
  assert.deepEqual(removeMediaItem(original, 99), original);
});

test('CBT media reordering is stable and does not mutate input', () => {
  const original = ['first', 'second', 'third'];
  assert.deepEqual(moveMediaItem(original, 2, 0), ['third', 'first', 'second']);
  assert.deepEqual(moveMediaItem(original, 0, 1), ['second', 'first', 'third']);
  assert.deepEqual(moveMediaItem(original, 0, 99), original);
  assert.deepEqual(original, ['first', 'second', 'third']);
});

test('validateImageSignature accepts valid PNG/JPEG headers and rejects spoofed content', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const text = new TextEncoder().encode('<script>alert(1)</script>');
  assert.equal(validateImageSignature(png, 'image/png'), true);
  assert.equal(validateImageSignature(jpeg, 'image/jpeg'), true);
  assert.equal(validateImageSignature(text, 'application/pdf'), true);
  assert.throws(() => validateImageSignature(text, 'image/png'), /does not match/i);
  assert.throws(() => validateImageSignature(png, 'image/jpeg'), /does not match/i);
  assert.throws(() => validateImageSignature(new Uint8Array([]), 'image/png'), /does not match/i);
});

test('formatMathText renders safe superscripts/subscripts and escapes raw HTML', () => {
  assert.equal(formatMathText('E = mc^2 + x^{10}'), 'E = mc<sup>2</sup> + x<sup>10</sup>');
  assert.equal(formatMathText('H_2O + CO_{2}'), 'H<sub>2</sub>O + CO<sub>2</sub>');
  const escaped = formatMathText('<img src=x onerror=alert(1)>^2');
  assert.equal(escaped.includes('<img'), false);
  assert.equal(escaped.includes('&lt;img'), true);
});

test('safeImageAlt falls back cleanly when metadata is blank', () => {
  assert.equal(safeImageAlt({ alt: 'Circuit diagram' }, 'Fallback'), 'Circuit diagram');
  assert.equal(safeImageAlt({ caption: 'Figure 2' }, 'Fallback'), 'Figure 2');
  assert.equal(safeImageAlt({ alt: '   ' }, 'Fallback'), 'Fallback');
  assert.equal(safeImageAlt(null, 'Fallback'), 'Fallback');
});
