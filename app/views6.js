import { S, esc, docId, toast, field, statusPill, tableHTML, heading, download } from './state.js';
import { VIEWS, FORM, ACT, addNav, q, base, sid, guard, audit, sch, classList, subjList, studentsFor } from './views.js';
import { allowed, refresh } from './main.js';
import { format, toMinor } from '../core/money.js';
import { toCSV } from '../core/csv.js';
import * as OP from '../core/operations.js';
import * as LMS from '../core/lms.js';

const uid = () => S.user.uid;
const rid = () => crypto.randomUUID().slice(0, 12);
const cur = () => S.school?.currency || 'NGN';
const money = m => format(m || 0, cur(), S.school?.locale || 'en-NG');
const tryq = async (c, opts) => { try { return await q(c, opts); } catch { return []; } };
const allStudentsSafe = async () => {
  try { return await q('students', { limit: 500 }); } catch {
    const ids = (S.member?.assignedClasses || []).slice(0, 10);
    return ids.length ? tryq('students', { where: [['classId', 'in', ids]] }) : [];
  }
};

addNav('operations', 'Operations ERP', 'operations.manage|discipline.manage|payroll.manage', 'operations');
addNav('lms', 'LMS & discussions', 'lms.manage|own.read', 'lms');

let opTab = 'discipline';

// ===================== Operations ERP =====================
VIEWS.operations = async () => {
  const canOps = allowed('operations.manage'), canDisc = allowed('discipline.manage') || canOps, canPay = allowed('payroll.manage') || allowed('school.manage');
  const tabs = [
    ['discipline', 'Discipline', canDisc],
    ['transport', 'Transport', canOps],
    ['hostel', 'Hostel', canOps],
    ['inventory', 'Inventory & procurement', canOps],
    ['payroll', 'Payroll', canPay],
    ['certificates', 'Certificates & transcripts', canOps || allowed('results.publish')],
    ['alumni', 'Alumni', canOps || allowed('school.manage')]
  ].filter(t => t[2]);
  if (!tabs.some(t => t[0] === opTab)) opTab = tabs[0]?.[0] || 'discipline';

  const tabBar = `<div class="inline-form" role="tablist" aria-label="Operations modules">${tabs.map(([id, label]) => `<button type="button" role="tab" aria-selected="${opTab === id}" class="btn ${opTab === id ? 'primary' : ''}" data-act="op-tab" data-tab="${esc(id)}">${esc(label)}</button>`).join('')}</div>`;
  const [students, classes, subjects] = await Promise.all([allStudentsSafe(), classList().catch(() => []), subjList().catch(() => [])]);
  const stuOpts = students.length ? students.map(s => [s.id, `${s.admissionNo} · ${s.firstName} ${s.lastName}`]) : [['', 'No students']];
  const stuName = Object.fromEntries(students.map(s => [s.id, `${s.firstName} ${s.lastName} (${s.admissionNo})`]));

  let body = '';
  if (opTab === 'discipline') {
    const records = await tryq('discipline', { limit: 200 });
    body = `<div class="panel"><h2>Log discipline incident</h2><form data-form="disc-add" class="inline-form" novalidate>${field('Student', 'studentId', { options: stuOpts })}${field('Category', 'category', { options: ['conduct', 'attendance', 'uniform', 'bullying', 'academic', 'other'] })}${field('Severity', 'severity', { options: OP.DISCIPLINE_SEVERITIES })}${field('Demerit points', 'demeritPoints', { type: 'number', value: 0, attrs: 'min="0" max="100"' })}${field('Date', 'date', { type: 'date', value: new Date().toISOString().slice(0, 10) })}${field('Description', 'description')}${field('Action taken', 'actionTaken', { required: false })}<button class="btn primary" type="submit">Log incident</button></form></div>`
      + `<div class="panel"><h2>Incident register</h2>${tableHTML(['Date', 'Student', 'Category', 'Severity', 'Points', 'Description', 'Status', ''], records.sort((a, b) => String(b.date).localeCompare(String(a.date))).map(r => `<tr><td>${esc(r.date)}</td><td>${esc(stuName[r.studentId] || r.studentId)}</td><td>${esc(r.category)}</td><td>${statusPill(r.severity)}</td><td>${esc(r.demeritPoints)}</td><td>${esc(r.description)}${r.actionTaken ? `<div class="hint">${esc(r.actionTaken)}</div>` : ''}</td><td>${statusPill(r.status)}</td><td>${r.status === 'open' ? `<button type="button" class="btn" data-act="disc-resolve" data-id="${esc(r.id)}">Resolve</button>` : ''}</td></tr>`), 'No discipline incidents logged.')}</div>`;
  } else if (opTab === 'transport') {
    const [routes, assigns] = await Promise.all([tryq('transportRoutes'), tryq('transportAssignments')]);
    const rName = Object.fromEntries(routes.map(r => [r.id, r.name]));
    body = `<div class="two-col"><div class="panel"><h2>Add transport route</h2><form data-form="route-add" class="inline-form" novalidate>${field('Route name', 'name')}${field('Vehicle no.', 'vehicleNo', { required: false })}${field('Driver name', 'driverName', { required: false })}${field('Driver phone', 'driverPhone', { required: false })}${field('Capacity', 'capacity', { type: 'number', value: 30, attrs: 'min="1"' })}${field('Term fee', 'fee', { value: '0.00' })}<button class="btn primary" type="submit">Save route</button></form></div>`
      + `<div class="panel"><h2>Assign student to route</h2><form data-form="transport-assign" class="inline-form" novalidate>${field('Route', 'routeId', { options: routes.length ? routes.map(r => [r.id, r.name]) : [['', 'Add a route first']] })}${field('Student', 'studentId', { options: stuOpts })}${field('Stop / pickup point', 'stop', { required: false })}<button class="btn primary" type="submit">Assign</button></form></div></div>`
      + `<div class="panel"><h2>Routes</h2>${tableHTML(['Route', 'Vehicle', 'Driver', 'Occupied', 'Fee'], routes.map(r => { const occ = assigns.filter(a => a.routeId === r.id && a.active !== false).length; return `<tr><td>${esc(r.name)}</td><td>${esc(r.vehicleNo || '–')}</td><td>${esc(r.driverName || '–')} ${esc(r.driverPhone || '')}</td><td>${occ}/${r.capacity}</td><td>${money(r.feeMinor)}</td></tr>`; }), 'No routes configured.')}</div>`
      + `<div class="panel"><h2>Student assignments</h2>${tableHTML(['Student', 'Route', 'Stop', ''], assigns.filter(a => a.active !== false).map(a => `<tr><td>${esc(stuName[a.studentId] || a.studentId)}</td><td>${esc(rName[a.routeId] || a.routeId)}</td><td>${esc(a.stop || '–')}</td><td><button type="button" class="btn" data-act="transport-remove" data-id="${esc(a.id)}">Remove</button></td></tr>`), 'No students assigned.')}</div>`;
  } else if (opTab === 'hostel') {
    const [rooms, allocs] = await Promise.all([tryq('hostelRooms'), tryq('hostelAllocations')]);
    const roomLabel = Object.fromEntries(rooms.map(r => [r.id, `${r.building} · ${r.roomNo}`]));
    body = `<div class="two-col"><div class="panel"><h2>Add hostel room</h2><form data-form="room-add" class="inline-form" novalidate>${field('Building / house', 'building')}${field('Room no.', 'roomNo')}${field('Gender policy', 'gender', { options: ['mixed', 'male', 'female'] })}${field('Bed capacity', 'capacity', { type: 'number', value: 4, attrs: 'min="1"' })}<button class="btn primary" type="submit">Add room</button></form></div>`
      + `<div class="panel"><h2>Allocate bed</h2><form data-form="bed-assign" class="inline-form" novalidate>${field('Room', 'roomId', { options: rooms.length ? rooms.map(r => [r.id, `${r.building} · ${r.roomNo} (${r.gender})`]) : [['', 'Add a room first']] })}${field('Student', 'studentId', { options: stuOpts })}<button class="btn primary" type="submit">Allocate</button></form></div></div>`
      + `<div class="panel"><h2>Rooms &amp; occupancy</h2>${tableHTML(['Building', 'Room', 'Gender', 'Occupied'], rooms.map(r => { const occ = allocs.filter(a => a.roomId === r.id && a.active !== false).length; return `<tr><td>${esc(r.building)}</td><td>${esc(r.roomNo)}</td><td>${esc(r.gender)}</td><td>${occ}/${r.capacity}</td></tr>`; }), 'No hostel rooms added.')}</div>`
      + `<div class="panel"><h2>Active bed allocations</h2>${tableHTML(['Student', 'Room', ''], allocs.filter(a => a.active !== false).map(a => `<tr><td>${esc(stuName[a.studentId] || a.studentId)}</td><td>${esc(roomLabel[a.roomId] || a.roomId)}</td><td><button type="button" class="btn" data-act="bed-release" data-id="${esc(a.id)}">Check out</button></td></tr>`), 'No beds allocated.')}</div>`;
  } else if (opTab === 'inventory') {
    const [items, prs] = await Promise.all([tryq('inventory'), tryq('procurement')]);
    const low = OP.lowStockItems(items);
    body = `${low.length ? `<div class="banner"><strong>Low stock alert:</strong> ${low.map(i => `${esc(i.name)} (${i.quantity})`).join(', ')}</div>` : ''}`
      + `<div class="two-col"><div class="panel"><h2>Add inventory item</h2><form data-form="inv-add" class="inline-form" novalidate>${field('SKU', 'sku', { required: false })}${field('Item name', 'name')}${field('Category', 'category', { options: ['supplies', 'furniture', 'lab', 'electronics', 'sports', 'uniform', 'other'] })}${field('Quantity', 'quantity', { type: 'number', value: 0, attrs: 'min="0"' })}${field('Reorder level', 'reorderLevel', { type: 'number', value: 5, attrs: 'min="0"' })}${field('Unit cost', 'unitCost', { value: '0.00' })}${field('Location', 'location', { required: false })}<button class="btn primary" type="submit">Add item</button></form></div>`
      + `<div class="panel"><h2>New purchase request</h2><form data-form="po-add" class="inline-form" novalidate>${field('Item name', 'itemName')}${field('Quantity', 'quantity', { type: 'number', value: 1, attrs: 'min="1"' })}${field('Estimated unit cost', 'unitCost', { value: '0.00' })}${field('Vendor', 'vendor', { required: false })}${field('Reason', 'reason', { required: false })}<button class="btn primary" type="submit">Submit request</button></form></div></div>`
      + `<div class="panel"><h2>Inventory register</h2>${tableHTML(['SKU', 'Item', 'Category', 'Qty', 'Reorder', 'Unit cost', 'Adjust'], items.map(i => `<tr><td>${esc(i.sku || '–')}</td><td>${esc(i.name)}</td><td>${esc(i.category)}</td><td>${i.quantity}</td><td>${i.reorderLevel}</td><td>${money(i.unitCostMinor)}</td><td><button type="button" class="btn" data-act="inv-adj" data-id="${esc(i.id)}" data-delta="1">+1</button> <button type="button" class="btn" data-act="inv-adj" data-id="${esc(i.id)}" data-delta="-1">-1</button></td></tr>`), 'No inventory items yet.')}</div>`
      + `<div class="panel"><h2>Procurement requests</h2>${tableHTML(['Item', 'Qty', 'Est. total', 'Vendor', 'Status', ''], prs.map(p => `<tr><td>${esc(p.itemName)}</td><td>${p.quantity}</td><td>${money(p.totalEstimatedMinor)}</td><td>${esc(p.vendor || '–')}</td><td>${statusPill(p.status)}</td><td>${p.status === 'pending' && allowed('school.manage') ? `<button type="button" class="btn" data-act="po-step" data-id="${esc(p.id)}" data-next="approved">Approve</button> <button type="button" class="btn" data-act="po-step" data-id="${esc(p.id)}" data-next="rejected">Reject</button>` : p.status === 'approved' ? `<button type="button" class="btn" data-act="po-step" data-id="${esc(p.id)}" data-next="ordered">Mark ordered</button>` : p.status === 'ordered' ? `<button type="button" class="btn" data-act="po-step" data-id="${esc(p.id)}" data-next="received">Mark received</button>` : ''}</td></tr>`), 'No purchase requests yet.')}</div>`;
  } else if (opTab === 'payroll') {
    const [entries, mems] = await Promise.all([tryq('payroll'), tryq('members')]);
    const staff = mems.filter(m => !['student', 'parent'].includes(m.role));
    const sum = OP.summarizePayroll(entries);
    window.__payroll = entries;
    body = `<div class="stats-grid"><div class="stat-card"><div class="stat-label">Payroll entries</div><div class="stat-value">${sum.count}</div></div><div class="stat-card"><div class="stat-label">Gross total</div><div class="stat-value">${money(sum.grossMinor)}</div></div><div class="stat-card"><div class="stat-label">Deductions</div><div class="stat-value">${money(sum.deductionsMinor)}</div></div><div class="stat-card"><div class="stat-label">Net total</div><div class="stat-value">${money(sum.netMinor)}</div></div></div>`
      + `<div class="panel"><h2>Add payroll entry</h2><form data-form="payroll-add" class="inline-form" novalidate>${field('Staff member', 'staffUid', { options: staff.length ? staff.map(m => [m.id, `${m.email} (${m.role})`]) : [['', 'No staff']] })}${field('Month (YYYY-MM)', 'month', { value: new Date().toISOString().slice(0, 7), attrs: 'pattern="\\d{4}-\\d{2}"' })}${field('Base pay', 'base', { value: '0.00' })}${field('Allowances', 'allowances', { value: '0.00', required: false })}${field('Deductions', 'deductions', { value: '0.00', required: false })}<button class="btn primary" type="submit">Save payslip</button></form><p class="hint">Draft payslips are stored internally in minor units. Bank disbursement requires your payroll bank/provider.</p></div>`
      + `<div class="panel"><h2>Payroll register</h2><button type="button" class="btn" data-act="payroll-csv">Export CSV</button>${tableHTML(['Month', 'Staff', 'Gross', 'Deductions', 'Net', 'Status', ''], entries.sort((a, b) => String(b.month).localeCompare(String(a.month))).map(e => `<tr><td>${esc(e.month)}</td><td>${esc(e.staffName)}</td><td>${money(e.grossMinor)}</td><td>${money(e.deductionsMinor)}</td><td>${money(e.netMinor)}</td><td>${statusPill(e.status)}</td><td>${e.status === 'draft' && allowed('school.manage') ? `<button type="button" class="btn" data-act="payroll-approve" data-id="${esc(e.id)}">Approve</button>` : ''}</td></tr>`), 'No payroll entries yet.')}</div>`;
  } else if (opTab === 'certificates') {
    const certs = await tryq('certificates');
    window.__certs = certs;
    window.__opStudents = students;
    window.__opSubjects = subjects;
    body = `<div class="two-col"><div class="panel"><h2>Issue certificate</h2><form data-form="cert-add" class="inline-form" novalidate>${field('Student', 'studentId', { options: stuOpts })}${field('Type', 'type', { options: ['graduation', 'merit', 'attendance', 'conduct', 'transfer', 'completion'] })}${field('Certificate title', 'title', { value: 'Certificate of Achievement' })}${field('Body text', 'body', { value: 'has fulfilled the required academic and conduct standards.' })}<button class="btn primary" type="submit">Issue</button></form></div>`
      + `<div class="panel"><h2>Print academic transcript</h2><form data-form="transcript-print" class="inline-form" novalidate>${field('Student', 'studentId', { options: stuOpts })}<button class="btn primary" type="submit">Print transcript</button></form><p class="hint">Compiles all locked (published) results across sessions and terms.</p></div></div>`
      + `<div class="panel"><h2>Issued certificates</h2>${tableHTML(['Certificate no.', 'Recipient', 'Title', 'Issued', ''], certs.map(c => `<tr><td>${esc(c.certNo)}</td><td>${esc(c.recipientName)}</td><td>${esc(c.title)}</td><td>${esc(c.issuedDate)}</td><td><button type="button" class="btn" data-act="cert-print" data-id="${esc(c.id)}">Print</button></td></tr>`), 'No certificates issued yet.')}</div>`;
  } else if (opTab === 'alumni') {
    const alumni = await tryq('alumni');
    body = `<div class="panel"><h2>Add alumni record</h2><form data-form="alumni-add" class="inline-form" novalidate>${field('Full name', 'name')}${field('Admission no.', 'admissionNo', { required: false })}${field('Graduation year', 'year', { type: 'number', value: new Date().getFullYear() })}${field('Email', 'email', { type: 'email', required: false })}${field('Notes / destination', 'notes', { required: false })}<button class="btn primary" type="submit">Save alumnus</button></form></div>`
      + `<div class="panel"><h2>Alumni directory</h2>${tableHTML(['Name', 'Admission no.', 'Year', 'Email', 'Notes'], alumni.sort((a, b) => (b.year || 0) - (a.year || 0)).map(a => `<tr><td>${esc(a.name)}</td><td>${esc(a.admissionNo || '–')}</td><td>${esc(a.year)}</td><td>${esc(a.email || '–')}</td><td>${esc(a.notes || '–')}</td></tr>`), 'No alumni records yet.')}</div>`;
  }

  return heading('Operations ERP', 'Discipline, transport, hostel, inventory, procurement, payroll, certificates & alumni') + tabBar + body;
};

Object.assign(ACT, {
  'op-tab'(el) { opTab = el.dataset.tab; refresh(); },
  async 'disc-resolve'(el) { guard(); await S.api.update(`${base('discipline')}/${el.dataset.id}`, { status: 'resolved', resolvedBy: uid() }); await audit('discipline.resolve', el.dataset.id); toast('Incident resolved.'); refresh(); },
  async 'transport-remove'(el) { guard(); await S.api.update(`${base('transportAssignments')}/${el.dataset.id}`, { active: false }); await audit('transport.remove', el.dataset.id); toast('Student removed from route.'); refresh(); },
  async 'bed-release'(el) { guard(); await S.api.update(`${base('hostelAllocations')}/${el.dataset.id}`, { active: false }); await audit('hostel.release', el.dataset.id); toast('Student checked out of room.'); refresh(); },
  async 'inv-adj'(el) { guard(); const item = await S.api.get(`${base('inventory')}/${el.dataset.id}`); const next = OP.adjustStock(item, Number(el.dataset.delta)); await S.api.update(`${base('inventory')}/${el.dataset.id}`, { quantity: next.quantity }); await audit('inventory.adjust', el.dataset.id, { quantity: next.quantity }); refresh(); },
  async 'po-step'(el) { guard(); const p = await S.api.get(`${base('procurement')}/${el.dataset.id}`); const next = OP.transitionPurchase(p, el.dataset.next, uid()); await S.api.update(`${base('procurement')}/${el.dataset.id}`, { status: next.status, decidedBy: next.decidedBy, decidedAt: next.decidedAt }); await audit('procurement.' + next.status, el.dataset.id); toast(`Purchase request ${next.status}.`); refresh(); },
  async 'payroll-approve'(el) { guard(); await S.api.update(`${base('payroll')}/${el.dataset.id}`, { status: 'approved', approvedBy: uid() }); await audit('payroll.approve', el.dataset.id); toast('Payslip approved.'); refresh(); },
  'payroll-csv'() { const rows = window.__payroll || []; download('payroll.csv', toCSV(['month', 'staffName', 'grossMinor', 'deductionsMinor', 'netMinor', 'status'], rows), 'text/csv'); },
  'cert-print'(el) { const c = (window.__certs || []).find(x => x.id === el.dataset.id); if (!c) return; document.querySelector('#printArea').innerHTML = OP.renderCertificateHTML({ school: S.school, cert: c }); window.print(); }
});

Object.assign(FORM, {
  async 'disc-add'(f) { guard(); const v = n => f.elements[n].value.trim(); const rec = OP.createDisciplineRecord({ studentId: v('studentId'), category: v('category'), severity: v('severity'), demeritPoints: v('demeritPoints'), date: v('date'), description: v('description'), actionTaken: v('actionTaken'), reportedBy: uid() }); await S.api.create(`${base('discipline')}/${rid()}`, { tenantId: sid(), ...rec }, { serverTime: ['createdAt'] }); await audit('discipline.add', rec.studentId, { severity: rec.severity }); toast('Incident logged.'); refresh(); },
  async 'route-add'(f) { guard(); const v = n => f.elements[n].value.trim(); const r = OP.createTransportRoute({ name: v('name'), vehicleNo: v('vehicleNo'), driverName: v('driverName'), driverPhone: v('driverPhone'), capacity: v('capacity'), feeMinor: toMinor(v('fee'), cur()) }); await S.api.create(`${base('transportRoutes')}/${rid()}`, { tenantId: sid(), ...r }); await audit('transport.route-add', r.name); toast('Route saved.'); refresh(); },
  async 'transport-assign'(f) { guard(); const v = n => f.elements[n].value.trim(); const [route, existing] = await Promise.all([S.api.get(`${base('transportRoutes')}/${v('routeId')}`), tryq('transportAssignments')]); const ok = OP.canAssignToRoute(route, existing); if (!ok.ok) throw new Error(ok.reason); await S.api.create(`${base('transportAssignments')}/${rid()}`, { tenantId: sid(), routeId: v('routeId'), studentId: v('studentId'), stop: v('stop'), active: true }); await audit('transport.assign', v('studentId')); toast('Student assigned to route.'); refresh(); },
  async 'room-add'(f) { guard(); const v = n => f.elements[n].value.trim(); const rm = OP.createHostelRoom({ building: v('building'), roomNo: v('roomNo'), gender: v('gender'), capacity: v('capacity') }); await S.api.create(`${base('hostelRooms')}/${rid()}`, { tenantId: sid(), ...rm }); await audit('hostel.room-add', `${rm.building}-${rm.roomNo}`); toast('Room added.'); refresh(); },
  async 'bed-assign'(f) { guard(); const v = n => f.elements[n].value.trim(); const [room, allocs, stu] = await Promise.all([S.api.get(`${base('hostelRooms')}/${v('roomId')}`), tryq('hostelAllocations'), S.api.get(`${sch()}/students/${v('studentId')}`)]); const ok = OP.canAllocateBed(room, allocs, stu?.gender); if (!ok.ok) throw new Error(ok.reason); await S.api.create(`${base('hostelAllocations')}/${rid()}`, { tenantId: sid(), roomId: v('roomId'), studentId: v('studentId'), active: true }); await audit('hostel.assign', v('studentId')); toast('Bed allocated.'); refresh(); },
  async 'inv-add'(f) { guard(); const v = n => f.elements[n].value.trim(); const item = OP.createInventoryItem({ sku: v('sku'), name: v('name'), category: v('category'), quantity: v('quantity'), reorderLevel: v('reorderLevel'), unitCostMinor: toMinor(v('unitCost'), cur()), location: v('location') }); await S.api.create(`${base('inventory')}/${rid()}`, { tenantId: sid(), ...item }); await audit('inventory.add', item.name); toast('Item added.'); refresh(); },
  async 'po-add'(f) { guard(); const v = n => f.elements[n].value.trim(); const pr = OP.createPurchaseRequest({ itemName: v('itemName'), quantity: v('quantity'), estimatedUnitMinor: toMinor(v('unitCost'), cur()), vendor: v('vendor'), reason: v('reason'), requestedBy: uid() }); await S.api.create(`${base('procurement')}/${rid()}`, { tenantId: sid(), ...pr }, { serverTime: ['createdAt'] }); await audit('procurement.request', pr.itemName); toast('Purchase request submitted.'); refresh(); },
  async 'payroll-add'(f) { guard(); const v = n => f.elements[n].value.trim(); const staffSel = f.elements.staffUid; const staffName = staffSel.selectedOptions[0]?.textContent || v('staffUid'); const entry = OP.computePayrollEntry({ staffUid: v('staffUid'), staffName, month: v('month'), baseMinor: toMinor(v('base'), cur()), allowancesMinor: toMinor(v('allowances') || '0', cur()), deductionsMinor: toMinor(v('deductions') || '0', cur()) }); const id = docId(`${entry.month}_${entry.staffUid}`); await S.api.create(`${base('payroll')}/${id}`, { tenantId: sid(), ...entry }, { serverTime: ['createdAt'] }); await audit('payroll.create', id); toast('Payslip saved.'); refresh(); },
  async 'cert-add'(f) { guard(); const v = n => f.elements[n].value.trim(); const stu = await S.api.get(`${sch()}/students/${v('studentId')}`); if (!stu) throw new Error('Student not found.'); const certNo = OP.makeCertificateNumber(sid(), v('type')); const rec = { certNo, studentId: v('studentId'), recipientName: `${stu.firstName} ${stu.lastName}`, type: v('type'), title: v('title'), body: v('body'), issuedDate: new Date().toISOString().slice(0, 10), issuedBy: uid() }; await S.api.create(`${base('certificates')}/${rid()}`, { tenantId: sid(), ...rec }); await audit('certificate.issue', certNo); toast(`Certificate ${certNo} issued.`); refresh(); },
  async 'transcript-print'(f) { const id = f.elements.studentId.value; const stu = await S.api.get(`${sch()}/students/${id}`); const scores = await tryq('scores', { where: [['studentId', '==', id], ['locked', '==', true]] }); const subjects = await subjList(); const sn = Object.fromEntries(subjects.map(s => [s.id, s.name])); document.querySelector('#printArea').innerHTML = OP.renderTranscriptHTML({ school: S.school, student: stu, scores, subjectNames: sn }); window.print(); },
  async 'alumni-add'(f) { guard(); const v = n => f.elements[n].value.trim(); if (!v('name')) throw new Error('Enter alumnus full name.'); await S.api.create(`${base('alumni')}/${rid()}`, { tenantId: sid(), name: v('name'), admissionNo: v('admissionNo'), year: Number(v('year')), email: v('email'), notes: v('notes') }); await audit('alumni.add', v('name')); toast('Alumni record added.'); refresh(); }
});

// ===================== LMS: Learning Paths, Discussions & Rubrics =====================
VIEWS.lms = async () => {
  const isStaff = allowed('lms.manage');
  const [classes, subjects, modules, posts, rubrics, myProg] = await Promise.all([
    classList().catch(() => []),
    subjList().catch(() => []),
    tryq('lmsModules'),
    tryq('discussions'),
    tryq('rubrics'),
    tryq('lmsProgress', { where: [['uid', '==', uid()]] })
  ]);
  const doneIds = myProg.filter(p => p.completed).map(p => p.moduleId);
  const pct = LMS.moduleCompletionPct(modules, doneIds);
  const cn = Object.fromEntries(classes.map(c => [c.id, c.name]));
  const sn = Object.fromEntries(subjects.map(s => [s.id, s.name]));
  window.__lmsPosts = posts;
  window.__lmsRubrics = rubrics;

  return heading('LMS & discussions', `Learning progress: ${pct}% complete`)
    + `<div class="stats-grid"><div class="stat-card"><div class="stat-label">Learning modules</div><div class="stat-value">${modules.length}</div></div><div class="stat-card"><div class="stat-label">My completion</div><div class="stat-value">${pct}%</div></div><div class="stat-card"><div class="stat-label">Discussions</div><div class="stat-value">${posts.length}</div></div><div class="stat-card"><div class="stat-label">Rubrics</div><div class="stat-value">${rubrics.length}</div></div></div>`
    + `<div class="panel"><h2>Learning paths &amp; modules</h2>${isStaff ? `<form data-form="lms-mod-add" class="inline-form" novalidate>${field('Module title', 'title')}${field('Class', 'classId', { options: classes.length ? classes.map(c => [c.id, c.name]) : [['', 'All']] })}${field('Subject', 'subjectId', { options: subjects.length ? subjects.map(s => [s.id, s.name]) : [['', 'General']] })}${field('Order', 'order', { type: 'number', value: modules.length + 1, attrs: 'min="1"' })}${field('Summary', 'summary', { required: false })}<button class="btn primary" type="submit">Add module</button></form>` : ''}`
    + `${tableHTML(['#', 'Module', 'Class', 'Subject', 'Status', ''], modules.sort((a, b) => (a.order || 0) - (b.order || 0)).map(m => { const done = doneIds.includes(m.id); return `<tr><td>${m.order}</td><td><strong>${esc(m.title)}</strong>${m.summary ? `<div class="hint">${esc(m.summary)}</div>` : ''}</td><td>${esc(cn[m.classId] || 'All')}</td><td>${esc(sn[m.subjectId] || 'General')}</td><td>${statusPill(done ? 'active' : 'draft')}</td><td><button type="button" class="btn" data-act="lms-toggle-done" data-id="${esc(m.id)}" data-done="${done ? '1' : '0'}">${done ? 'Mark incomplete' : 'Mark complete'}</button></td></tr>`; }), 'No learning modules published yet.')}</div>`
    + `<div class="panel"><h2>Class discussions</h2><form data-form="disc-post-add" class="inline-form" novalidate>${field('Class', 'classId', { options: classes.length ? classes.map(c => [c.id, c.name]) : [['', 'No classes']] })}${field('Title', 'title')}${field('Message', 'body')}<button class="btn primary" type="submit">Start thread</button></form>`
    + `${posts.length ? posts.map(p => `<div class="panel" style="margin-top:10px"><strong>${esc(p.title)}</strong> <span class="hint">${esc(cn[p.classId] || p.classId)} · ${esc(p.authorEmail)}</span><p>${esc(p.body)}</p>${(p.replies || []).map(r => `<div class="hint" style="padding:4px 0 4px 12px;border-left:2px solid var(--line)"><strong>${esc(r.authorEmail)}:</strong> ${esc(r.message)}</div>`).join('')}<form data-form="disc-reply" class="inline-form" novalidate><input type="hidden" name="postId" value="${esc(p.id)}">${field('Reply', 'message')}<button class="btn" type="submit">Reply</button></form></div>`).join('') : '<p class="hint">No discussion threads yet.</p>'}</div>`
    + (isStaff ? `<div class="panel"><h2>Grading rubrics</h2><form data-form="rubric-add" novalidate><div class="inline-form">${field('Rubric title', 'title')}</div>${field('Criteria (one per line: Label = max points)', 'criteria', { type: 'textarea', hint: 'Example: Accuracy = 10' })}<button class="btn primary" type="submit">Save rubric</button></form>${tableHTML(['Rubric', 'Criteria', 'Total marks'], rubrics.map(r => `<tr><td>${esc(r.title)}</td><td>${(r.criteria || []).map(c => `${esc(c.label)} (${c.maxPoints})`).join(', ')}</td><td>${r.totalMax}</td></tr>`), 'No rubrics saved yet.')}</div>` : '');
};

Object.assign(ACT, {
  async 'lms-toggle-done'(el) {
    const id = el.dataset.id, done = el.dataset.done === '1', docKey = `${uid()}_${id}`;
    await S.api.set(`${base('lmsProgress')}/${docKey}`, { tenantId: sid(), uid: uid(), moduleId: id, completed: !done }, { serverTime: ['updatedAt'] });
    toast(!done ? 'Module marked complete.' : 'Module marked incomplete.');
    refresh();
  }
});

Object.assign(FORM, {
  async 'lms-mod-add'(f) { guard(); const v = n => f.elements[n].value.trim(); const m = LMS.createModule({ title: v('title'), classId: v('classId'), subjectId: v('subjectId'), order: v('order'), summary: v('summary') }); await S.api.create(`${base('lmsModules')}/${rid()}`, { tenantId: sid(), ...m }, { serverTime: ['createdAt'] }); await audit('lms.module-add', m.title); toast('Module added.'); refresh(); },
  async 'disc-post-add'(f) { guard(); const v = n => f.elements[n].value.trim(); const post = LMS.createDiscussionPost({ classId: v('classId'), title: v('title'), body: v('body'), authorUid: uid(), authorEmail: S.user.email }); await S.api.create(`${base('discussions')}/${rid()}`, { tenantId: sid(), ...post }, { serverTime: ['createdAt'] }); await audit('lms.discussion-add', post.title); toast('Thread started.'); refresh(); },
  async 'disc-reply'(f) { guard(); const postId = f.elements.postId.value, message = f.elements.message.value.trim(); const post = await S.api.get(`${base('discussions')}/${postId}`); const updated = LMS.appendDiscussionReply(post, { authorUid: uid(), authorEmail: S.user.email, message }); await S.api.update(`${base('discussions')}/${postId}`, { replies: updated.replies }); toast('Reply posted.'); refresh(); },
  async 'rubric-add'(f) { guard(); const v = n => f.elements[n].value.trim(); const criteria = v('criteria').split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [label, max] = l.split('='); return { label: (label || '').trim(), maxPoints: Number((max || '').trim()) }; }); const r = LMS.createRubric({ title: v('title'), criteria }); await S.api.create(`${base('rubrics')}/${rid()}`, { tenantId: sid(), ...r }, { serverTime: ['createdAt'] }); await audit('lms.rubric-add', r.title); toast('Rubric saved.'); refresh(); }
});
