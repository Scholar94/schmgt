import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createModule,
  moduleCompletionPct,
  createDiscussionPost,
  appendDiscussionReply,
  createRubric,
  scoreRubric
} from '../core/lms.js';
import {
  createRefund,
  buildCashbook,
  reconcilePayments,
  budgetVariance
} from '../core/finance-extended.js';

test('LMS modules validate fields and compute completion percentage over published modules', () => {
  assert.throws(() => createModule({ title: 'A' }), /Module title/);
  assert.throws(() => createModule({ title: 'Algebra', order: 0 }), /order/);
  const m1 = { id: 'm1', ...createModule({ title: 'Intro', order: 1, summary: 'Basics' }) };
  const m2 = { id: 'm2', ...createModule({ title: 'Functions', order: 2 }) };
  const draft = { id: 'm3', ...createModule({ title: 'Draft', order: 3 }), published: false };
  assert.equal(moduleCompletionPct([m1, m2, draft], ['m1']), 50);
  assert.equal(moduleCompletionPct([m1, m2, draft], ['m1', 'm2', 'm3']), 100);
  assert.equal(moduleCompletionPct([], ['m1']), 0);
});

test('LMS discussions support replies and block replies to locked threads', () => {
  assert.throws(() => createDiscussionPost({ classId: '', title: 'Help', body: 'Question here' }), /class/);
  assert.throws(() => createDiscussionPost({ classId: 'c1', title: 'Hi', body: 'Question here' }), /title/);
  const post = createDiscussionPost({ classId: 'c1', title: 'Lab Safety', body: 'Bring goggles tomorrow.', authorUid: 't1', authorEmail: 't1@s.edu' });
  const replied = appendDiscussionReply(post, { authorUid: 's1', authorEmail: 's1@s.edu', message: 'Got it!', at: 1234 });
  assert.equal(replied.replies.length, 1);
  assert.equal(replied.replies[0].message, 'Got it!');
  assert.throws(() => appendDiscussionReply({ ...replied, locked: true }, { authorUid: 's1', message: 'Again' }), /locked/);
  assert.throws(() => appendDiscussionReply(replied, { authorUid: 's1', message: '   ' }), /empty/);
});

test('LMS rubrics validate criteria and score within bounds', () => {
  assert.throws(() => createRubric({ title: 'X', criteria: [] }), /title/);
  assert.throws(() => createRubric({ title: 'Essay', criteria: [{ label: 'Clarity', maxPoints: 0 }] }), /at least one/);
  const rubric = createRubric({
    title: 'Lab Report',
    criteria: [{ label: 'Hypothesis', maxPoints: 10 }, { label: 'Method', maxPoints: 15 }]
  });
  assert.equal(rubric.totalMax, 25);
  const scored = scoreRubric(rubric, { Hypothesis: 8, Method: 12 });
  assert.equal(scored.total, 20);
  assert.equal(scored.pct, 80);
  assert.throws(() => scoreRubric(rubric, { Hypothesis: 11, Method: 10 }), /between 0 and 10/);
});

test('extended finance refunds enforce remaining refundable balance', () => {
  assert.throws(() => createRefund({ paymentId: '', studentId: 's1', amountMinor: 100, paidTotalMinor: 500, reason: 'Overpaid' }), /Payment and student/);
  assert.throws(() => createRefund({ paymentId: 'p1', studentId: 's1', amountMinor: 0, paidTotalMinor: 500, reason: 'Overpaid' }), /positive/);
  assert.throws(() => createRefund({ paymentId: 'p1', studentId: 's1', amountMinor: 300, paidTotalMinor: 500, alreadyRefundedMinor: 250, reason: 'Duplicate' }), /exceeds/);
  assert.throws(() => createRefund({ paymentId: 'p1', studentId: 's1', amountMinor: 100, paidTotalMinor: 500, reason: 'x' }), /reason/);

  const refund = createRefund({ paymentId: 'p1', studentId: 's1', amountMinor: 250, paidTotalMinor: 500, alreadyRefundedMinor: 100, reason: 'Duplicate charge', approvedBy: 'burs1' });
  assert.equal(refund.status, 'issued');
  assert.equal(refund.amountMinor, 250);
});

test('cashbook running balance, bank reconciliation, and budget variance', () => {
  const book = buildCashbook({
    payments: [{ id: 'p1', ref: 'REF-1', amountMinor: 10000, at: 100, method: 'transfer' }],
    expenses: [{ id: 'e1', category: 'utilities', description: 'Power', amountMinor: 3500, at: 200 }],
    refunds: [{ id: 'r1', paymentId: 'p1', reason: 'Partial', amountMinor: 1500, at: 300 }]
  });
  assert.deepEqual(book.map(e => e.balanceMinor), [10000, 6500, 5000]);

  const rec = reconcilePayments(
    [{ id: 'p1', ref: 'REF-1' }, { id: 'p2', ref: 'REF-2' }],
    ['ref-1', 'REF-3']
  );
  assert.deepEqual(rec.matched.map(p => p.id), ['p1']);
  assert.deepEqual(rec.unmatchedBook.map(p => p.id), ['p2']);
  assert.deepEqual(rec.unmatchedBank, ['ref-3']);

  const variance = budgetVariance(
    [{ category: 'utilities', allocatedMinor: 3000 }, { category: 'sports', allocatedMinor: 5000 }],
    [{ category: 'utilities', amountMinor: 3500 }, { category: 'sports', amountMinor: 1000 }]
  );
  assert.equal(variance[0].overBudget, true);
  assert.equal(variance[0].varianceMinor, -500);
  assert.equal(variance[1].overBudget, false);
  assert.equal(variance[1].pctUsed, 20);
});
