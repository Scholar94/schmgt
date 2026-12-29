// Pure domain helpers for School Operations ERP: Discipline, Transport, Hostel,
// Inventory & Procurement, Payroll, Certificates/Transcripts, and Alumni.
// No browser, DOM, or Firebase dependencies.

const esc = s => String(s ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

// ---- Discipline ----
export const DISCIPLINE_SEVERITIES = ['minor', 'moderate', 'major', 'critical'];
export function createDisciplineRecord({ studentId, category, severity = 'minor', description, actionTaken = '', demeritPoints = 0, reportedBy, date }) {
  if (!studentId || !String(studentId).trim()) throw new Error('Student is required.');
  if (!DISCIPLINE_SEVERITIES.includes(severity)) throw new Error('Invalid severity level.');
  const desc = String(description || '').trim();
  if (desc.length < 3) throw new Error('Provide a brief incident description.');
  const points = Number(demeritPoints);
  if (!Number.isFinite(points) || points < 0 || points > 100) throw new Error('Demerit points must be between 0 and 100.');
  return {
    studentId: String(studentId).trim(),
    category: String(category || 'conduct').trim(),
    severity,
    description: desc,
    actionTaken: String(actionTaken || '').trim(),
    demeritPoints: Math.round(points),
    status: 'open',
    reportedBy: String(reportedBy || ''),
    date: date || new Date().toISOString().slice(0, 10)
  };
}
export function totalDemerits(records, studentId) {
  return (records || [])
    .filter(r => r.studentId === studentId && r.status !== 'dismissed')
    .reduce((sum, r) => sum + (Number(r.demeritPoints) || 0), 0);
}

// ---- Transport ----
export function createTransportRoute({ name, vehicleNo = '', driverName = '', driverPhone = '', capacity = 30, feeMinor = 0 }) {
  const cleanName = String(name || '').trim();
  if (cleanName.length < 2) throw new Error('Route name is required.');
  const cap = Number(capacity);
  if (!Number.isInteger(cap) || cap < 1) throw new Error('Capacity must be a whole number of at least 1.');
  const fee = Number(feeMinor);
  if (!Number.isInteger(fee) || fee < 0) throw new Error('Route fee must be a non-negative integer in minor units.');
  return {
    name: cleanName,
    vehicleNo: String(vehicleNo || '').trim(),
    driverName: String(driverName || '').trim(),
    driverPhone: String(driverPhone || '').trim(),
    capacity: cap,
    feeMinor: fee,
    active: true
  };
}
export function canAssignToRoute(route, existingAssignments) {
  if (!route || route.active === false) return { ok: false, reason: 'Route is inactive.' };
  const used = (existingAssignments || []).filter(a => a.routeId === route.id && a.active !== false).length;
  if (used >= route.capacity) return { ok: false, reason: 'Route capacity reached.' };
  return { ok: true, used, remaining: route.capacity - used };
}

// ---- Hostel ----
export function createHostelRoom({ building, roomNo, gender = 'mixed', capacity = 4, wardenUid = '' }) {
  if (!String(building || '').trim() || !String(roomNo || '').trim()) throw new Error('Building and room number are required.');
  if (!['male', 'female', 'mixed'].includes(gender)) throw new Error('Gender policy must be male, female, or mixed.');
  const cap = Number(capacity);
  if (!Number.isInteger(cap) || cap < 1) throw new Error('Room capacity must be at least 1.');
  return {
    building: String(building).trim(),
    roomNo: String(roomNo).trim(),
    gender,
    capacity: cap,
    wardenUid: String(wardenUid || '').trim(),
    active: true
  };
}
export function canAllocateBed(room, allocations, studentGender) {
  if (!room || room.active === false) return { ok: false, reason: 'Room is inactive.' };
  if (room.gender !== 'mixed' && studentGender) {
    const g = String(studentGender).toLowerCase();
    const norm = g === 'm' || g === 'male' ? 'male' : g === 'f' || g === 'female' ? 'female' : '';
    if (norm && norm !== room.gender) return { ok: false, reason: `Room is restricted to ${room.gender} students.` };
  }
  const active = (allocations || []).filter(a => a.roomId === room.id && a.active !== false);
  if (active.length >= room.capacity) return { ok: false, reason: 'No beds available in this room.' };
  return { ok: true, occupied: active.length, remaining: room.capacity - active.length };
}

// ---- Inventory & Procurement ----
export function createInventoryItem({ sku = '', name, category = 'supplies', quantity = 0, reorderLevel = 5, unitCostMinor = 0, location = '' }) {
  const cleanName = String(name || '').trim();
  if (cleanName.length < 2) throw new Error('Item name is required.');
  const qty = Number(quantity), reorder = Number(reorderLevel), cost = Number(unitCostMinor);
  if (!Number.isInteger(qty) || qty < 0) throw new Error('Quantity must be a non-negative integer.');
  if (!Number.isInteger(reorder) || reorder < 0) throw new Error('Reorder level must be a non-negative integer.');
  if (!Number.isInteger(cost) || cost < 0) throw new Error('Unit cost must be non-negative.');
  return {
    sku: String(sku || '').trim(),
    name: cleanName,
    category: String(category || 'supplies').trim(),
    quantity: qty,
    reorderLevel: reorder,
    unitCostMinor: cost,
    location: String(location || '').trim()
  };
}
export function adjustStock(item, delta) {
  const d = Number(delta);
  if (!Number.isInteger(d)) throw new Error('Stock change must be a whole number.');
  const next = (Number(item?.quantity) || 0) + d;
  if (next < 0) throw new Error('Stock cannot go below zero.');
  return { ...item, quantity: next };
}
export function lowStockItems(items) {
  return (items || []).filter(i => (Number(i.quantity) || 0) <= (Number(i.reorderLevel) || 0));
}
export function createPurchaseRequest({ itemName, quantity, estimatedUnitMinor = 0, vendor = '', reason = '', requestedBy }) {
  if (!String(itemName || '').trim()) throw new Error('Item name is required.');
  const qty = Number(quantity), unit = Number(estimatedUnitMinor);
  if (!Number.isInteger(qty) || qty < 1) throw new Error('Quantity must be at least 1.');
  if (!Number.isInteger(unit) || unit < 0) throw new Error('Estimated cost cannot be negative.');
  return {
    itemName: String(itemName).trim(),
    quantity: qty,
    estimatedUnitMinor: unit,
    totalEstimatedMinor: qty * unit,
    vendor: String(vendor || '').trim(),
    reason: String(reason || '').trim(),
    status: 'pending',
    requestedBy: String(requestedBy || '')
  };
}
export function transitionPurchase(reqDoc, nextStatus, actorUid) {
  const allowed = {
    pending: ['approved', 'rejected'],
    approved: ['ordered', 'rejected'],
    ordered: ['received'],
    received: [],
    rejected: []
  };
  if (!(allowed[reqDoc.status] || []).includes(nextStatus)) {
    throw new Error(`Cannot move purchase request from ${reqDoc.status} to ${nextStatus}.`);
  }
  return { ...reqDoc, status: nextStatus, decidedBy: String(actorUid || ''), decidedAt: Date.now() };
}

// ---- Payroll ----
export function computePayrollEntry({ staffUid, staffName, month, baseMinor = 0, allowancesMinor = 0, deductionsMinor = 0 }) {
  if (!staffUid || !/^\d{4}-\d{2}$/.test(String(month || ''))) throw new Error('Staff and month (YYYY-MM) are required.');
  const base = Number(baseMinor), allow = Number(allowancesMinor), ded = Number(deductionsMinor);
  if (![base, allow, ded].every(n => Number.isInteger(n) && n >= 0)) throw new Error('Salary amounts must be non-negative whole minor units.');
  const grossMinor = base + allow;
  const netMinor = grossMinor - ded;
  if (netMinor < 0) throw new Error('Deductions cannot exceed gross pay.');
  return {
    staffUid: String(staffUid),
    staffName: String(staffName || staffUid),
    month: String(month),
    baseMinor: base,
    allowancesMinor: allow,
    deductionsMinor: ded,
    grossMinor,
    netMinor,
    status: 'draft'
  };
}
export function summarizePayroll(entries) {
  return (entries || []).reduce((acc, e) => ({
    count: acc.count + 1,
    grossMinor: acc.grossMinor + (Number(e.grossMinor) || 0),
    deductionsMinor: acc.deductionsMinor + (Number(e.deductionsMinor) || 0),
    netMinor: acc.netMinor + (Number(e.netMinor) || 0)
  }), { count: 0, grossMinor: 0, deductionsMinor: 0, netMinor: 0 });
}

// ---- Certificates & Transcripts ----
export function makeCertificateNumber(schoolId, type, seqOrStamp) {
  const prefix = String(schoolId || 'SCH').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6) || 'SCH';
  const kind = String(type || 'CERT').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4) || 'CERT';
  const suffix = String(seqOrStamp || Date.now().toString(36)).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return `${prefix}-${kind}-${suffix}`;
}
export function renderTranscriptHTML({ school, student, scores, subjectNames = {} }) {
  const rows = [...(scores || [])].sort((a, b) => String(a.session).localeCompare(String(b.session)) || (a.term || 0) - (b.term || 0));
  const avg = rows.length ? (rows.reduce((s, r) => s + (Number(r.percent ?? r.total) || 0), 0) / rows.length).toFixed(1) : '–';
  const body = rows.map(r => `<tr><td>${esc(r.session)}</td><td>T${esc(r.term)}</td><td>${esc(subjectNames[r.subjectId] || r.subjectId)}</td><td>${esc(r.total)}</td><td>${esc(r.grade || '–')}</td><td>${esc(r.remark || '')}</td></tr>`).join('');
  return `<article class="report-card"><h1>${esc(school?.name || 'School')} — Academic Transcript</h1><p><strong>Student:</strong> ${esc(`${student?.firstName || ''} ${student?.lastName || ''}`.trim())} (${esc(student?.admissionNo || '')})</p><p><strong>Cumulative Average:</strong> ${esc(avg)}${avg === '–' ? '' : '%'}</p><table><thead><tr><th>Session</th><th>Term</th><th>Subject</th><th>Score</th><th>Grade</th><th>Remark</th></tr></thead><tbody>${body || '<tr><td colspan="6">No locked results recorded.</td></tr>'}</tbody></table></article>`;
}
export function renderCertificateHTML({ school, cert }) {
  return `<article class="report-card" style="text-align:center;padding:32px;border:3px double #102a56"><h1>${esc(school?.name || 'School')}</h1><p>${esc(school?.motto || '')}</p><h2 style="margin-top:24px">${esc(cert?.title || 'Certificate of Achievement')}</h2><p style="margin-top:18px">This certifies that</p><p style="font-size:24px;font-weight:700">${esc(cert?.recipientName || '')}</p><p>${esc(cert?.body || '')}</p><p style="margin-top:24px"><strong>Certificate No.:</strong> ${esc(cert?.certNo || '')} &middot; <strong>Issued:</strong> ${esc(cert?.issuedDate || '')}</p></article>`;
}
