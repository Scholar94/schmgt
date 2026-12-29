// Extended finance helpers: Refunds, Cashbook & Bank Reconciliation, Budgeting, and Accounting Export.
// All amounts use integer minor units to avoid floating-point rounding errors.

export function createRefund({ paymentId, studentId, amountMinor, paidTotalMinor, alreadyRefundedMinor = 0, reason, approvedBy }) {
  const amt = Number(amountMinor);
  if (!paymentId || !studentId) throw new Error('Payment and student are required.');
  if (!Number.isInteger(amt) || amt <= 0) throw new Error('Refund amount must be a positive whole minor unit.');
  const refundable = Math.max(0, (Number(paidTotalMinor) || 0) - (Number(alreadyRefundedMinor) || 0));
  if (amt > refundable) throw new Error('Refund exceeds the remaining refundable amount.');
  const cleanReason = String(reason || '').trim();
  if (cleanReason.length < 3) throw new Error('Provide a reason for the refund.');
  return {
    paymentId: String(paymentId),
    studentId: String(studentId),
    amountMinor: amt,
    reason: cleanReason,
    approvedBy: String(approvedBy || ''),
    status: 'issued'
  };
}

export function buildCashbook({ payments = [], expenses = [], refunds = [] }) {
  const entries = [
    ...payments.map(p => ({ date: p.at || 0, type: 'receipt', ref: p.ref || p.receiptNo || p.id, description: `Fee payment (${p.method || 'verified'})`, inMinor: Number(p.amountMinor) || 0, outMinor: 0 })),
    ...expenses.map(e => ({ date: e.at || 0, type: 'expense', ref: e.id || '', description: `${e.category || 'expense'}: ${e.description || ''}`, inMinor: 0, outMinor: Number(e.amountMinor) || 0 })),
    ...refunds.map(r => ({ date: r.at || 0, type: 'refund', ref: r.paymentId || r.id || '', description: `Refund: ${r.reason || ''}`, inMinor: 0, outMinor: Number(r.amountMinor) || 0 }))
  ].sort((a, b) => a.date - b.date);

  let balance = 0;
  return entries.map(e => {
    balance += e.inMinor - e.outMinor;
    return { ...e, balanceMinor: balance };
  });
}

export function reconcilePayments(payments = [], statementRefs = []) {
  const stmtSet = new Set((statementRefs || []).map(r => String(r).trim().toLowerCase()).filter(Boolean));
  const paySet = new Set(payments.map(p => String(p.ref || '').trim().toLowerCase()).filter(Boolean));
  const matched = payments.filter(p => stmtSet.has(String(p.ref || '').trim().toLowerCase()));
  const unmatchedBook = payments.filter(p => !stmtSet.has(String(p.ref || '').trim().toLowerCase()));
  const unmatchedBank = [...stmtSet].filter(r => !paySet.has(r));
  return { matched, unmatchedBook, unmatchedBank };
}

export function budgetVariance(budgets = [], expenses = []) {
  const spentByCat = {};
  for (const e of expenses) {
    const cat = String(e.category || 'other');
    spentByCat[cat] = (spentByCat[cat] || 0) + (Number(e.amountMinor) || 0);
  }
  return budgets.map(b => {
    const allocatedMinor = Number(b.allocatedMinor) || 0;
    const spentMinor = spentByCat[b.category] || 0;
    const varianceMinor = allocatedMinor - spentMinor;
    const pctUsed = allocatedMinor > 0 ? Math.round((spentMinor / allocatedMinor) * 1000) / 10 : 0;
    return { ...b, allocatedMinor, spentMinor, varianceMinor, pctUsed, overBudget: varianceMinor < 0 };
  });
}
