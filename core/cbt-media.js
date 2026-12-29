// Pure helpers for CBT question-image authoring. No browser or storage dependencies.
export function questionImageAlt(filename) {
  const name = String(filename || '');
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const value = stem.replaceAll('-', ' ').replaceAll('_', ' ').trim().split(' ').filter(Boolean).join(' ');
  return value || 'Question image';
}

export function isSupportedQuestionImage(mimeType) {
  return mimeType === 'image/jpeg' || mimeType === 'image/png';
}

export function removeMediaItem(items, index) {
  const next = Array.isArray(items) ? [...items] : [];
  if (Number.isInteger(index) && index >= 0 && index < next.length) next.splice(index, 1);
  return next;
}

export function moveMediaItem(items, from, to) {
  const next = Array.isArray(items) ? [...items] : [];
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from >= next.length || to < 0 || to >= next.length || from === to) return next;
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function validateImageSignature(bytes, mimeType) {
  if (mimeType !== 'image/png' && mimeType !== 'image/jpeg') return true;
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const isPng = b.length >= 8
    && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
    && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a;
  const isJpeg = b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if ((mimeType === 'image/png' && !isPng) || (mimeType === 'image/jpeg' && !isJpeg)) {
    throw new Error('Image content does not match its declared JPEG/PNG file type.');
  }
  return true;
}

function escapeHtmlText(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// Safely renders basic superscript/subscript notation (e.g. x^{2}, x^2, H_{2}O, H_2O) after escaping HTML.
export function formatMathText(text) {
  let out = escapeHtmlText(text);
  out = out.replace(/\^\{([^{}<>]{1,32})\}/g, '<sup>$1</sup>');
  out = out.replace(/_\{([^{}<>]{1,32})\}/g, '<sub>$1</sub>');
  out = out.replace(/\^([0-9+\-]{1,6}|[A-Za-z])(?![0-9])/g, '<sup>$1</sup>');
  out = out.replace(/([A-Za-z\)\]])_([0-9+\-]{1,6}|[a-z])(?![0-9])/g, '$1<sub>$2</sub>');
  return out;
}

export function safeImageAlt(item, fallback = 'Question image') {
  const raw = typeof item === 'string' ? item : (item?.alt || item?.caption || item?.name || '');
  const trimmed = String(raw || '').trim();
  return trimmed || fallback;
}

