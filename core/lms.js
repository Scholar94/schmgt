// Pure domain helpers for LMS: Learning Paths/Modules, Discussions, Rubrics, and Progress Tracking.

export function createModule({ title, subjectId = '', classId = '', order = 1, summary = '', resources = [] }) {
  const cleanTitle = String(title || '').trim();
  if (cleanTitle.length < 2) throw new Error('Module title is required.');
  const ord = Number(order);
  if (!Number.isInteger(ord) || ord < 1) throw new Error('Module order must be at least 1.');
  return {
    title: cleanTitle,
    subjectId: String(subjectId || ''),
    classId: String(classId || ''),
    order: ord,
    summary: String(summary || '').trim(),
    resources: Array.isArray(resources) ? resources : [],
    published: true
  };
}

export function moduleCompletionPct(modules, completedIds) {
  const list = Array.isArray(modules) ? modules.filter(m => m.published !== false) : [];
  if (!list.length) return 0;
  const done = new Set(Array.isArray(completedIds) ? completedIds : []);
  const hits = list.filter(m => done.has(m.id)).length;
  return Math.round((hits / list.length) * 100);
}

export function createDiscussionPost({ classId, subjectId = '', title, body, authorUid, authorEmail }) {
  const cleanTitle = String(title || '').trim(), cleanBody = String(body || '').trim();
  if (!classId) throw new Error('Choose a class for the discussion.');
  if (cleanTitle.length < 3) throw new Error('Discussion title must be at least 3 characters.');
  if (cleanBody.length < 3) throw new Error('Discussion message must be at least 3 characters.');
  return {
    classId: String(classId),
    subjectId: String(subjectId || ''),
    title: cleanTitle,
    body: cleanBody,
    authorUid: String(authorUid || ''),
    authorEmail: String(authorEmail || ''),
    replies: [],
    locked: false
  };
}

export function appendDiscussionReply(post, { authorUid, authorEmail, message, at = Date.now() }) {
  if (post?.locked) throw new Error('This discussion thread is locked.');
  const msg = String(message || '').trim();
  if (!msg) throw new Error('Reply message cannot be empty.');
  const replies = Array.isArray(post?.replies) ? [...post.replies] : [];
  replies.push({ authorUid: String(authorUid || ''), authorEmail: String(authorEmail || ''), message: msg, at });
  return { ...post, replies };
}

export function createRubric({ title, criteria }) {
  const cleanTitle = String(title || '').trim();
  if (cleanTitle.length < 2) throw new Error('Rubric title is required.');
  const valid = (Array.isArray(criteria) ? criteria : []).map(c => ({
    label: String(c?.label || '').trim(),
    maxPoints: Number(c?.maxPoints)
  })).filter(c => c.label && Number.isFinite(c.maxPoints) && c.maxPoints > 0);
  if (!valid.length) throw new Error('Add at least one rubric criterion with positive max points.');
  const totalMax = valid.reduce((s, c) => s + c.maxPoints, 0);
  return { title: cleanTitle, criteria: valid, totalMax };
}

export function scoreRubric(rubric, awardedMap) {
  const criteria = rubric?.criteria || [];
  let total = 0;
  const breakdown = criteria.map(c => {
    const raw = Number(awardedMap?.[c.label] ?? 0);
    if (!Number.isFinite(raw) || raw < 0 || raw > c.maxPoints) {
      throw new Error(`Score for "${c.label}" must be between 0 and ${c.maxPoints}.`);
    }
    total += raw;
    return { label: c.label, score: raw, maxPoints: c.maxPoints };
  });
  const pct = rubric.totalMax > 0 ? Math.round((total / rubric.totalMax) * 1000) / 10 : 0;
  return { total, totalMax: rubric.totalMax, pct, breakdown };
}
