import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { borrow, fineFor, giveBack } from '../core/library.js';

const views3 = readFileSync('app/views3.js', 'utf8');
const views4 = readFileSync('app/views4.js', 'utf8');
const views2 = readFileSync('app/views2.js', 'utf8');
const rules = readFileSync('firestore.rules', 'utf8');

test('library core enforces borrowing limits and exact overdue fine calculation (L2, L3)', () => {
  const day = 86400000;
  const now = new Date('2026-01-01T00:00:00Z').getTime();
  const borrower = { id: 'stu-1', type: 'student' };
  const c1 = { id: 'b1-1', bookId: 'b1', status: 'available' };
  const c2 = { id: 'b2-1', bookId: 'b2', status: 'available' };
  const first = borrow(c1, [], borrower, now, { loanDays: 10, maxLoans: 1 });
  assert.equal(first.copy.status, 'on-loan');
  assert.throws(() => borrow(c2, [first.loan], borrower, now + day, { loanDays: 10, maxLoans: 1 }), /Borrowing limit/);
  const onTime = giveBack(first.copy, first.loan, first.loan.dueAt, 5000);
  assert.equal(onTime.loan.fineMinor, 0);
  const late3 = giveBack(first.copy, first.loan, first.loan.dueAt + 3 * day, 5000);
  assert.equal(late3.loan.fineMinor, 15000);
  assert.equal(fineFor(first.loan, first.loan.dueAt + 3 * day, 5000), 15000);
});

test('library views validate borrower status, handle fineBillingStatus, and support renew/lost actions', () => {
  assert.match(views3, /fineBillingStatus/);
  assert.match(views3, /pending-finance/);
  assert.match(views3, /'renew-book'\(el\)/);
  assert.match(views3, /'lost-book'\(el\)/);
  assert.match(views3, /s\.status !== 'active'/);
  assert.match(views3, /Maximum renewals \(2\)/);
});

test('settings view fixes remarkTemplates newline escape, checks connector readiness, and validates fields', () => {
  assert.doesNotMatch(views4, /\.join\('\\\\n'\)/);
  assert.match(views4, /\.join\('\\n'\)/);
  assert.match(views4, /connectorReady = !!schoolDriveGatewayUrl\(\)/);
  assert.match(views4, /Brand colour must be a 6-digit hex colour/);
  assert.match(views4, /Late after must be a valid 24-hour time/);
  assert.match(views4, /Retention period must be at least 30 days/);
  assert.match(views4, /Library fine per day cannot be negative/);
});

test('support workflow validates submissions, shows own tickets, and audits resolution (V6)', () => {
  assert.match(views4, /Enter a clear subject \(at least 3 characters\)/);
  assert.match(views4, /Enter a support message \(at least 5 characters\)/);
  assert.match(views4, /myTickets/);
  assert.match(views4, /action:\s*'support\.resolve'/);
  assert.match(views4, /resolvedBy:\s*uid\(\)/);
});

test('CBT views use safe math formatting, local draft recovery, and manual-mark audit', () => {
  assert.match(views2, /formatMathText\(/);
  assert.match(views2, /saveLocalDraft/);
  assert.match(views2, /clearLocalDraft/);
  assert.match(views2, /pendingManual:\s*0/);
  assert.match(views2, /audit\('exam\.manual-mark'/);
  assert.match(views2, /Duration must be at least 1 minute/);
  assert.match(views2, /Question count must be at least 1/);
});

test('firestore.rules closes privilege escalation, active membership, feature-gating, and thread update holes', () => {
  assert.match(rules, /request\.resource\.data\.role != 'schoolAdmin' \|\| isOwner\(\) \|\| role\(schoolId\) == 'schoolAdmin'/);
  assert.match(rules, /match \/parentMessages\/\{id\}[\s\S]*?allow update:[\s\S]*?resource\.data\.parentUid == request\.auth\.uid/);
  assert.match(rules, /match \/expenses\/\{id\}[\s\S]*?feat\(schoolId, 'finance'\)/);
  assert.match(rules, /match \/loans\/\{id\}[\s\S]*?feat\(schoolId, 'library'\)[\s\S]*?sameTenantUpdate\(schoolId\)/);
  assert.match(rules, /match \/restoreJobs\/\{id\}[\s\S]*?request\.resource\.data\.approvedBy == request\.auth\.uid/);
  assert.match(rules, /match \/supportRequests\/\{id\}[\s\S]*?request\.resource\.data\.status == 'open'/);
  assert.match(rules, /match \/submissions\/\{id\}[\s\S]*?role\(schoolId\) == 'student'/);
  assert.match(rules, /match \/examKeys\/\{id\}[\s\S]*?sameTenantUpdate\(schoolId\)/);
});
