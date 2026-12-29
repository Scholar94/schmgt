import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DISCIPLINE_SEVERITIES,
  createDisciplineRecord,
  totalDemerits,
  createTransportRoute,
  canAssignToRoute,
  createHostelRoom,
  canAllocateBed,
  createInventoryItem,
  adjustStock,
  lowStockItems,
  createPurchaseRequest,
  transitionPurchase,
  computePayrollEntry,
  summarizePayroll,
  makeCertificateNumber,
  renderTranscriptHTML,
  renderCertificateHTML
} from '../core/operations.js';

test('discipline records validate inputs and compute demerit totals excluding dismissed', () => {
  assert.ok(DISCIPLINE_SEVERITIES.includes('critical'));
  assert.throws(() => createDisciplineRecord({ studentId: '', description: 'Late' }), /Student is required/);
  assert.throws(() => createDisciplineRecord({ studentId: 's1', severity: 'extreme', description: 'Late' }), /Invalid severity/);
  assert.throws(() => createDisciplineRecord({ studentId: 's1', description: 'ab' }), /description/);
  assert.throws(() => createDisciplineRecord({ studentId: 's1', description: 'Late', demeritPoints: 150 }), /0 and 100/);

  const r1 = createDisciplineRecord({ studentId: 's1', category: 'tardiness', severity: 'minor', description: 'Arrived late', demeritPoints: 3.4, reportedBy: 't1', date: '2026-10-01' });
  const r2 = createDisciplineRecord({ studentId: 's1', severity: 'major', description: 'Fighting', demeritPoints: 10, reportedBy: 'p1', date: '2026-10-02' });
  assert.equal(r1.demeritPoints, 3);
  assert.equal(r1.status, 'open');
  assert.equal(totalDemerits([r1, r2, { ...r2, status: 'dismissed' }, { studentId: 's2', demeritPoints: 50, status: 'open' }], 's1'), 13);
});

test('transport route creation and capacity checks', () => {
  assert.throws(() => createTransportRoute({ name: 'A' }), /Route name/);
  assert.throws(() => createTransportRoute({ name: 'North', capacity: 0 }), /Capacity/);
  assert.throws(() => createTransportRoute({ name: 'North', capacity: 10, feeMinor: -1 }), /minor units/);

  const route = { id: 'r1', ...createTransportRoute({ name: 'North Loop', vehicleNo: 'BUS-1', capacity: 2, feeMinor: 250000 }) };
  assert.deepEqual(canAssignToRoute(route, [{ routeId: 'r1', active: true }]), { ok: true, used: 1, remaining: 1 });
  assert.equal(canAssignToRoute(route, [{ routeId: 'r1', active: true }, { routeId: 'r1', active: false }]).remaining, 1);
  assert.equal(canAssignToRoute(route, [{ routeId: 'r1', active: true }, { routeId: 'r1', active: true }]).ok, false);
  assert.equal(canAssignToRoute({ ...route, active: false }, []).ok, false);
});

test('hostel room allocation enforces active status, gender policy, and capacity', () => {
  assert.throws(() => createHostelRoom({ building: '', roomNo: '101' }), /Building and room/);
  assert.throws(() => createHostelRoom({ building: 'Block A', roomNo: '101', gender: 'other' }), /Gender policy/);
  assert.throws(() => createHostelRoom({ building: 'Block A', roomNo: '101', capacity: 0 }), /capacity/);

  const room = { id: 'h1', ...createHostelRoom({ building: 'block B', roomNo: '204', gender: 'female', capacity: 2 }) };
  assert.equal(canAllocateBed(room, [], 'M').ok, false);
  assert.equal(canAllocateBed(room, [], 'female').ok, true);
  assert.equal(canAllocateBed(room, [{ roomId: 'h1', active: true }], 'F').remaining, 1);
  assert.equal(canAllocateBed(room, [{ roomId: 'h1', active: true }, { roomId: 'h1', active: true }], 'female').ok, false);
  assert.equal(canAllocateBed({ ...room, active: false }, [], 'female').ok, false);
});

test('inventory stock adjustment blocks negative balances and flags low stock', () => {
  assert.throws(() => createInventoryItem({ name: 'x' }), /Item name/);
  assert.throws(() => createInventoryItem({ name: 'Markers', quantity: -1 }), /Quantity/);
  assert.throws(() => createInventoryItem({ name: 'Markers', quantity: 2, reorderLevel: -1 }), /Reorder/);
  assert.throws(() => createInventoryItem({ name: 'Markers', quantity: 2, unitCostMinor: 10.5 }), /Unit cost/);

  const markers = createInventoryItem({ sku: 'MK-1', name: 'Whiteboard Markers', quantity: 4, reorderLevel: 5, unitCostMinor: 50000 });
  const paper = createInventoryItem({ sku: 'PP-1', name: 'A4 Paper', quantity: 20, reorderLevel: 5, unitCostMinor: 100000 });
  assert.equal(adjustStock(markers, 3).quantity, 7);
  assert.throws(() => adjustStock(markers, -5), /below zero/);
  assert.throws(() => adjustStock(markers, 1.5), /whole number/);
  assert.deepEqual(lowStockItems([markers, paper]).map(i => i.sku), ['MK-1']);
});

test('procurement transitions enforce valid workflow order', () => {
  assert.throws(() => createPurchaseRequest({ itemName: '', quantity: 1 }), /Item name/);
  assert.throws(() => createPurchaseRequest({ itemName: 'Chalk', quantity: 0 }), /Quantity/);
  const req = createPurchaseRequest({ itemName: 'Chalk boxes', quantity: 10, estimatedUnitMinor: 2000, vendor: 'EduMart', requestedBy: 'u1' });
  assert.equal(req.totalEstimatedMinor, 20000);
  assert.equal(req.status, 'pending');

  assert.throws(() => transitionPurchase(req, 'received', 'adm1'), /Cannot move/);
  const approved = transitionPurchase(req, 'approved', 'adm1');
  const ordered = transitionPurchase(approved, 'ordered', 'adm1');
  const received = transitionPurchase(ordered, 'received', 'adm1');
  assert.equal(received.status, 'received');
  assert.throws(() => transitionPurchase(received, 'approved', 'adm1'), /Cannot move/);
});

test('payroll calculations use integer minor units and block deductions above gross', () => {
  assert.throws(() => computePayrollEntry({ staffUid: 'u1', month: '2026/05', baseMinor: 1000 }), /YYYY-MM/);
  assert.throws(() => computePayrollEntry({ staffUid: 'u1', month: '2026-05', baseMinor: 100.5 }), /whole minor/);
  assert.throws(() => computePayrollEntry({ staffUid: 'u1', month: '2026-05', baseMinor: 1000, allowancesMinor: 200, deductionsMinor: 1500 }), /exceed gross/);

  const p1 = computePayrollEntry({ staffUid: 'u1', staffName: 'Ada', month: '2026-05', baseMinor: 200000, allowancesMinor: 50000, deductionsMinor: 25000 });
  const p2 = computePayrollEntry({ staffUid: 'u2', staffName: 'Bola', month: '2026-05', baseMinor: 150000, allowancesMinor: 0, deductionsMinor: 10000 });
  assert.equal(p1.grossMinor, 250000);
  assert.equal(p1.netMinor, 225000);
  assert.deepEqual(summarizePayroll([p1, p2]), { count: 2, grossMinor: 400000, deductionsMinor: 35000, netMinor: 365000 });
});

test('certificate numbering and HTML rendering escape untrusted input', () => {
  assert.equal(makeCertificateNumber('sch_alpha_1', 'merit', '0042'), 'SCHALP-MERI-0042');
  const transcript = renderTranscriptHTML({
    school: { name: 'Alpha <script>alert(1)</script>' },
    student: { firstName: 'Ada', lastName: '<b>O</b>', admissionNo: 'ADM/1' },
    scores: [{ session: '2026/2027', term: 1, subjectId: 'math', total: 88, grade: 'A', remark: '<img src=x onerror=1>' }],
    subjectNames: { math: 'Math & Stats' }
  });
  assert.ok(!transcript.includes('<script>'));
  assert.ok(!transcript.includes('<img src=x'));
  assert.ok(transcript.includes('Math &amp; Stats'));
  assert.ok(transcript.includes('88.0%'));

  const certHtml = renderCertificateHTML({
    school: { name: 'Oak School', motto: '<b>Truth</b>' },
    cert: { title: 'Excellence', recipientName: '<script>x</script>', body: 'For merit & grit', certNo: 'OAK-EXC-1', issuedDate: '2026-10-01' }
  });
  assert.ok(!certHtml.includes('<script>'));
  assert.ok(certHtml.includes('For merit &amp; grit'));
});
