import { S, esc, toast, field, statusPill, tableHTML, heading, download } from './state.js';
import { VIEWS, FORM, ACT, addNav, q, base, sid, guard, audit } from './views.js';
import { allowed, refresh } from './main.js';
import { format, toMinor } from '../core/money.js';
import { toCSV } from '../core/csv.js';
import * as FE from '../core/finance-extended.js';

const uid = () => S.user.uid;
const rid = () => crypto.randomUUID().slice(0, 12);
const cur = () => S.school?.currency || 'NGN';
const money = m => format(m || 0, cur(), S.school?.locale || 'en-NG');
const tryq = async (c, opts) => { try { return await q(c, opts); } catch { return []; } };

addNav('finance-pro', 'Cashbook & budgets', 'finance.read', 'finance');

VIEWS['finance-pro'] = async () => {
  const w = allowed('finance.write');
  const [payments, expenses, refunds, budgets] = await Promise.all([
    tryq('payments', { limit: 300 }),
    tryq('expenses', { limit: 300 }),
    tryq('refunds', { limit: 200 }),
    tryq('budgets', { limit: 100 })
  ]);
  const cashbook = FE.buildCashbook({ payments, expenses, refunds });
  const variance = FE.budgetVariance(budgets, expenses);
  const netCash = cashbook.length ? cashbook[cashbook.length - 1].balanceMinor : 0;
  window.__cashbook = cashbook;
  window.__finPayments = payments;
  window.__finRefunds = refunds;

  return heading('Cashbook, refunds & budgets', `Currency ${cur()} · Running cash balance ${money(netCash)}`, '<button type="button" class="btn" data-act="export-cashbook">Export accounting CSV</button>')
    + `<div class="stats-grid"><div class="stat-card"><div class="stat-label">Receipts</div><div class="stat-value">${money(payments.reduce((s, p) => s + (p.amountMinor || 0), 0))}</div></div><div class="stat-card"><div class="stat-label">Expenses</div><div class="stat-value">${money(expenses.reduce((s, e) => s + (e.amountMinor || 0), 0))}</div></div><div class="stat-card"><div class="stat-label">Refunds</div><div class="stat-value">${money(refunds.reduce((s, r) => s + (r.amountMinor || 0), 0))}</div></div><div class="stat-card"><div class="stat-label">Net cashbook</div><div class="stat-value">${money(netCash)}</div></div></div>`
    + (w ? `<div class="two-col"><div class="panel"><h2>Issue refund</h2><form data-form="refund-add" class="inline-form" novalidate>${field('Payment', 'paymentId', { options: payments.length ? payments.map(p => [p.id, `${p.receiptNo || p.ref} · ${money(p.amountMinor)}`]) : [['', 'No payments']] })}${field('Refund amount', 'amount')}${field('Reason', 'reason')}<button class="btn primary" type="submit">Record refund</button></form></div>`
      + `<div class="panel"><h2>Set category budget</h2><form data-form="budget-add" class="inline-form" novalidate>${field('Category', 'category', { options: ['salaries', 'utilities', 'maintenance', 'supplies', 'events', 'other'] })}${field('Allocated amount', 'amount')}<button class="btn primary" type="submit">Save budget</button></form></div></div>` : '')
    + `<div class="panel"><h2>Budgets vs actuals</h2>${tableHTML(['Category', 'Allocated', 'Spent', 'Variance', '% Used', 'Status'], variance.map(v => `<tr><td>${esc(v.category)}</td><td>${money(v.allocatedMinor)}</td><td>${money(v.spentMinor)}</td><td>${money(v.varianceMinor)}</td><td>${v.pctUsed}%</td><td>${statusPill(v.overBudget ? 'overdue' : 'active')}</td></tr>`), 'No budgets configured yet.')}</div>`
    + `<div class="panel"><h2>Bank reconciliation</h2><form data-form="reconcile" novalidate>${field('Paste bank statement references (one per line or comma-separated)', 'refs', { type: 'textarea', required: false })}<button class="btn primary" type="submit">Reconcile</button></form><div id="reconcile-out"></div></div>`
    + `<div class="panel"><h2>Cashbook ledger</h2>${tableHTML(['Type', 'Ref', 'Description', 'In', 'Out', 'Balance'], cashbook.slice(-100).map(e => `<tr><td>${statusPill(e.type)}</td><td>${esc(e.ref)}</td><td>${esc(e.description)}</td><td>${e.inMinor ? money(e.inMinor) : '–'}</td><td>${e.outMinor ? money(e.outMinor) : '–'}</td><td>${money(e.balanceMinor)}</td></tr>`), 'No cashbook entries yet.')}</div>`;
};

Object.assign(ACT, {
  'export-cashbook'() {
    const rows = window.__cashbook || [];
    download('cashbook.csv', toCSV(['type', 'ref', 'description', 'inMinor', 'outMinor', 'balanceMinor'], rows), 'text/csv');
  }
});

Object.assign(FORM, {
  async 'refund-add'(f) {
    guard();
    const pid = f.elements.paymentId.value, reason = f.elements.reason.value.trim(), amtMinor = toMinor(f.elements.amount.value, cur());
    const p = (window.__finPayments || []).find(x => x.id === pid);
    if (!p) throw new Error('Choose a valid payment.');
    const already = (window.__finRefunds || []).filter(r => r.paymentId === pid).reduce((s, r) => s + (r.amountMinor || 0), 0);
    const ref = FE.createRefund({ paymentId: pid, studentId: p.studentId, amountMinor: amtMinor, paidTotalMinor: p.amountMinor, alreadyRefundedMinor: already, reason, approvedBy: uid() });
    await S.api.create(`${base('refunds')}/${rid()}`, { tenantId: sid(), ...ref }, { serverTime: ['at'] });
    await audit('finance.refund', pid, { amountMinor: amtMinor });
    toast('Refund recorded.');
    refresh();
  },
  async 'budget-add'(f) {
    guard();
    const category = f.elements.category.value, allocatedMinor = toMinor(f.elements.amount.value, cur());
    if (allocatedMinor < 0) throw new Error('Budget cannot be negative.');
    await S.api.set(`${base('budgets')}/${category}`, { tenantId: sid(), category, allocatedMinor, session: S.school.currentSession || '', term: S.school.currentTerm || 1 });
    await audit('finance.budget', category, { allocatedMinor });
    toast('Budget saved.');
    refresh();
  },
  async 'reconcile'(f) {
    const refs = f.elements.refs.value.split(/[\n,]/).map(s => s.trim()).filter(Boolean);
    const r = FE.reconcilePayments(window.__finPayments || [], refs);
    document.querySelector('#reconcile-out').innerHTML = `<div class="banner"><strong>Matched:</strong> ${r.matched.length} · <strong>In book only:</strong> ${r.unmatchedBook.length} · <strong>In bank only:</strong> ${r.unmatchedBank.length}</div>`
      + (r.unmatchedBook.length ? tableHTML(['Book refs missing from bank', 'Amount'], r.unmatchedBook.map(p => `<tr><td>${esc(p.ref)}</td><td>${money(p.amountMinor)}</td></tr>`)) : '')
      + (r.unmatchedBank.length ? `<p class="hint">Bank refs not in ScholarSuite: ${r.unmatchedBank.map(esc).join(', ')}</p>` : '');
  }
});
