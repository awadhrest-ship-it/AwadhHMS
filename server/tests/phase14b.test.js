// Phase 14 (b) - Laundry, Security, Visitor Entry, Lost-and-Found. Real MongoDB, real HTTP. Run: MONGO_URI=mongodb://127.0.0.1:27017/awadh_test node --test tests/phase14b.test.js
const test = require('node:test'); const assert = require('node:assert/strict'); const crypto = require('node:crypto');
const { boot, ymd } = require('./helpers'); const M = require('../models'); const stock = require('../services/inventory/stock');
let c; const idem = () => ({ 'Idempotency-Key': `t-${crypto.randomUUID()}` }); const st = {};
const ok = (r, code = 200) => { assert.equal(r.status, code, JSON.stringify(r)); return r.data; };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const day = (iso) => new Date(`${iso}T00:00:00.000Z`);
async function checkedIn() {
  const guest = await M.Guest.findOne({ blacklist: { $ne: true } }); const rooms = await M.Room.find({ status: 'Available', blocked: false, outOfOrder: false, active: true }).sort({ roomNumber: 1 }).lean(); let room;
  for (const r of rooms.reverse()) { const clash = await M.Reservation.countDocuments({ room: r._id, status: { $in: ['Pending', 'Confirmed', 'Checked In'] }, checkIn: { $lt: day(ymd(6)) }, checkOut: { $gt: day(ymd(0)) } }); if (!clash && !st.used?.has(String(r._id))) { room = r; break; } }
  (st.used ||= new Set()).add(String(room._id));
  const r = ok(await c.call('rec', 'POST', '/reservations', { guest: guest._id, room: room._id, checkIn: ymd(0), checkOut: ymd(3), adults: 2, children: 0, source: 'Walk-in', advanceAmount: 0 }), 201);
  ok(await c.call('rec', 'POST', `/reservations/${r._id}/check-in`, { idVerified: true, document: { type: 'Aadhaar', number: 'X1234' } })); return { res: r, guest, room };
}
test.before(async () => { c = await boot({ owner: 'owner@awadhpalace.test', gm: 'gm@awadhpalace.test', rec: 'reception@awadhpalace.test', hk: 'housekeeping@awadhpalace.test', hkstaff: 'hkstaff1@awadhpalace.test', laundry: 'laundry@awadhpalace.test', sec: 'security@awadhpalace.test', guard: 'guard@awadhpalace.test', rest: 'restaurant@awadhpalace.test', store: 'store@awadhpalace.test', fom: 'fom@awadhpalace.test', banq: 'banquet@awadhpalace.test' }); });
test.after(async () => { await c.close(); });

/* ================================================================= LAUNDRY */
test('laundry: catalogue is configurable (starter services have no invented prices)', async () => {
  const sv = ok(await c.call('laundry', 'GET', '/laundry/services')); assert.ok(sv.length >= 7); assert.ok(sv.every((s) => s.defaultPriceMinor === 0), 'starter prices are zero');
  st.wash = sv.find((s) => s.code === 'WASHIRON'); st.dry = sv.find((s) => s.code === 'DRYCLEAN');
  ok(await c.call('laundry', 'PUT', `/laundry/services/${st.wash._id}`, { code: 'WASHIRON', name: 'Wash and Iron', turnaroundHours: 24, defaultPrice: 40, prices: [{ category: 'Shirt', price: 50 }] }));
  ok(await c.call('laundry', 'PUT', `/laundry/services/${st.dry._id}`, { code: 'DRYCLEAN', name: 'Dry Cleaning', turnaroundHours: 48, defaultPrice: 200, restrictedCategories: ['Towel'] }));
  assert.equal((await c.call('hkstaff', 'POST', '/laundry/services', { code: 'ZZ', name: 'Z' })).status, 403);
});
test('guest laundry: request rules, pricing, idempotent create, item tracking', async () => {
  st.g1 = await checkedIn(); const body = { reservation: st.g1.res._id, pickupAt: new Date(Date.now() + 36e5).toISOString(), items: [{ description: 'White shirt', category: 'Shirt', quantity: 3, colour: 'White', service: st.wash._id, stains: 'collar' }, { description: 'Suit', category: 'Suit', quantity: 1, service: st.dry._id }] };
  const h = idem(); const r = ok(await c.call('rec', 'POST', '/laundry/requests', body, h), 201); const r2 = ok(await c.call('rec', 'POST', '/laundry/requests', body, h), 201); assert.equal(r2._id, r._id); assert.equal(await M.LaundryRequest.countDocuments({ reservation: st.g1.res._id }), 1);
  assert.equal(r.subtotalMinor, (3 * 50 + 200) * 100); assert.equal(r.status, 'Requested'); st.l1 = r; assert.equal(r.roomNumber, st.g1.room.roomNumber);
  assert.equal((await c.call('rec', 'POST', '/laundry/requests', { ...body, items: [{ description: 'Towel', category: 'Towel', service: st.dry._id }] }, idem())).status, 400, 'service restriction');
  const noStay = await M.Reservation.findOne({ status: { $in: ['Pending', 'Confirmed'] } }); if (noStay) assert.equal((await c.call('rec', 'POST', '/laundry/requests', { ...body, reservation: noStay._id }, idem())).status, 409);
  assert.equal((await c.call('hkstaff', 'POST', '/laundry/requests', body, idem())).status, 403);
});
test('guest laundry: lifecycle, photo, damaged item, batch, quality, delivery charge posted exactly once', async () => {
  const id = st.l1._id; const mv = (status, extra = {}) => c.call('laundry', 'POST', `/laundry/requests/${id}/status`, { status, ...extra });
  assert.equal((await mv('Processing')).status, 409, 'cannot skip collection'); ok(await mv('Pickup Scheduled')); ok(await mv('Collected')); ok(await mv('Received at Laundry'));
  const it = (await M.LaundryRequest.findById(id)).items[0]; const up = await fetch(`${c.base}/api/laundry/requests/${id}/photos?item=${it._id}`, { method: 'POST', headers: { Authorization: `Bearer ${c.tokens.laundry}`, 'Content-Type': 'image/png' }, body: PNG }); assert.equal(up.status, 201);
  assert.equal((await c.call('laundry', 'PUT', `/laundry/requests/${id}/items/${it._id}`, { status: 'Damaged' })).status, 400, 'damage needs a note');
  const b = ok(await c.call('laundry', 'POST', '/laundry/batches', { kind: 'Guest', requests: [id], machine: 'Washer 1', weightKg: 6 }), 201); assert.equal((await c.call('laundry', 'POST', '/laundry/batches', { kind: 'Guest', requests: [id] })).status, 409, 'already in a batch');
  assert.equal((await c.call('laundry', 'POST', '/laundry/batches', { kind: 'Guest', requests: [], machine: 'Washer 1', weightKg: 50 })).status, 400);
  ok(await c.call('laundry', 'POST', `/laundry/batches/${b._id}/start`)); assert.equal((await M.LaundryRequest.findById(id)).status, 'Processing');
  const fail = ok(await c.call('laundry', 'POST', `/laundry/batches/${b._id}/quality`, { passed: false, note: 'stain remains', rewash: [{ request: id, item: 'White shirt', reason: 'collar stain' }] })); assert.ok(fail.rewashBatch);
  assert.equal((await M.LaundryRequest.findById(id)).items[0].status, 'Rewash'); const b2 = fail.rewashBatch;
  ok(await c.call('laundry', 'POST', `/laundry/batches/${b._id}/quality`, { passed: true })).catch?.(() => {});
  const cur = await M.LaundryRequest.findById(id); assert.ok(['Processing', 'Quality Check', 'Ready for Delivery'].includes(cur.status));
  if (cur.status === 'Processing') { ok(await mv('Quality Check')); } if ((await M.LaundryRequest.findById(id)).status !== 'Ready for Delivery') ok(await mv('Ready for Delivery'));
  ok(await c.call('laundry', 'PUT', `/laundry/requests/${id}/items/${it._id}`, { status: 'Damaged', note: 'button missing after wash' })); const dmg = await M.LaundryRequest.findById(id); assert.ok(dmg.issues.length >= 1);
  ok(await mv('Out for Delivery')); assert.equal((await mv('Delivered')).status, 400, 'delivery needs the receiver recorded'); ok(await mv('Delivered', { receivedBy: 'Guest in room' }));
  const f = await M.Folio.findOne({ reservation: st.g1.res._id }); const lc = f.charges.filter((x) => x.type === 'Laundry'); assert.equal(lc.length, 1, 'charged once on delivery'); assert.equal(lc[0].sourceRef, `lnd:${id}:charge`); assert.equal(lc[0].amount, 350);
  for (let i = 0; i < 3; i++) await c.call('fom', 'POST', `/laundry/requests/${id}/post-charge`); assert.equal((await M.Folio.findById(f._id)).charges.filter((x) => x.type === 'Laundry').length, 1, 'repeat post-charge never duplicates');
  assert.equal((await M.LaundryRequest.findById(id)).charge.state, 'Posted'); assert.equal((await mv('Cancelled', { note: 'x' })).status, 409, 'delivered is final');
  const folio = await M.Folio.findById(f._id); assert.equal(Math.round(folio.totalCharges * 100) >= 35000, true);
});
test('guest laundry: concurrent post-charge posts once; waiver needs approval and blocks posting', async (t) => {
  const g = await checkedIn(); const r = ok(await c.call('rec', 'POST', '/laundry/requests', { reservation: g.res._id, items: [{ description: 'Kurta', category: 'Traditional wear', service: st.wash._id, quantity: 2 }] }, idem()), 201);
  for (const s of ['Collected', 'Received at Laundry', 'Processing', 'Quality Check', 'Ready for Delivery']) ok(await c.call('laundry', 'POST', `/laundry/requests/${r._id}/status`, { status: s }));
  await M.LaundryRequest.updateOne({ _id: r._id }, { $set: { 'charge.state': 'None' } });
  if (c.concurrency(t)) { const rs = await Promise.all([1, 2, 3, 4, 5].map(() => c.call('fom', 'POST', `/laundry/requests/${r._id}/post-charge`))); assert.ok(rs.filter((x) => x.status === 200).length >= 1); assert.equal((await M.Folio.findOne({ reservation: g.res._id })).charges.filter((x) => x.type === 'Laundry').length, 1); }
  const g2 = await checkedIn(); const r2 = ok(await c.call('rec', 'POST', '/laundry/requests', { reservation: g2.res._id, items: [{ description: 'Shirt', category: 'Shirt', service: st.wash._id }] }, idem()), 201);
  const w = ok(await c.call('fom', 'POST', `/laundry/requests/${r2._id}/waive`, { reason: 'Service complaint' })); assert.equal(w.pendingApproval, true); const ar = await M.ApprovalRequest.findOne({ type: 'Laundry charge waiver', referenceId: r2._id }); ok(await c.call('gm', 'POST', `/approvals/${ar._id}/approve`, {}));
  assert.equal((await M.LaundryRequest.findById(r2._id)).charge.state, 'Waived');
  for (const s of ['Collected', 'Received at Laundry', 'Processing', 'Quality Check', 'Ready for Delivery']) ok(await c.call('laundry', 'POST', `/laundry/requests/${r2._id}/status`, { status: s })); ok(await c.call('laundry', 'POST', `/laundry/requests/${r2._id}/status`, { status: 'Delivered', receivedBy: 'Guest' }));
  assert.equal((await M.Folio.findOne({ reservation: g2.res._id })).charges.filter((x) => x.type === 'Laundry').length, 0, 'a waived charge is never posted');
});
test('laundry: overdue detection and queue', async () => {
  const g = await checkedIn(); const r = ok(await c.call('rec', 'POST', '/laundry/requests', { reservation: g.res._id, items: [{ description: 'Pants', category: 'Trousers', service: st.wash._id }] }, idem()), 201); await M.LaundryRequest.updateOne({ _id: r._id }, { $set: { expectedDeliveryAt: new Date(Date.now() - 36e5) } });
  const o = ok(await c.call('laundry', 'GET', '/laundry/requests?overdue=true')); assert.ok(o.some((x) => x._id === r._id)); const n = await require('../services/phase14/laundry').sweep(); assert.ok(n >= 1); assert.ok(await M.Notification.exists({ type: 'laundry_overdue' }));
  const q = ok(await c.call('laundry', 'GET', '/laundry/queue')); assert.ok(q.toCollect.length >= 1);
  for (const t of ['sales', 'pending', 'turnaround', 'overdue', 'issues', 'linen', 'linen-loss', 'consumption', 'workload', 'costs']) ok(await c.call('laundry', 'GET', `/laundry/reports/${t}`));
});
test('hotel linen: every stock-affecting movement goes through Phase 4, idempotently', async () => {
  const cat = await M.InventoryCategory.findOne({ name: 'Linen' }); const unit = await M.Unit.findOne({ code: 'pc' }) || (await M.Unit.findOne()); const item = await M.InventoryItem.create({ name: 'P14 bedsheet', sku: 'P14-BS', category: cat._id, baseUnit: unit.code, purchaseUnit: unit.code, usageUnit: unit.code, active: true, department: 'Housekeeping' }).catch(async () => M.InventoryItem.findOne({ category: cat._id })); st.item = item;
  const owner = await M.User.findOne({ email: 'owner@awadhpalace.test' }); const sreq = { user: owner, permissions: new Set(['inventory.view']), headers: {} };
  await stock.postMovement(sreq, { type: 'Stock In', lines: [{ item: item._id, quantity: 100, toDepartment: 'Housekeeping', unitPrice: 300 }], idempotencyKey: `p14-seed-${item._id}`, rawKey: true, trusted: true, source: 'test' });
  const on = (d) => stock.onHand(item._id, d); const before = await on('Housekeeping'); assert.ok(before >= 100);
  const key = `k-${crypto.randomUUID()}`; const mv = (b, h) => c.call('hk', 'POST', '/laundry/linen/movements', b, h);
  const a = ok(await mv({ kind: 'send-soiled', item: item._id, quantity: 20, roomNumber: '101' }, { 'Idempotency-Key': key }), 201); const a2 = ok(await mv({ kind: 'send-soiled', item: item._id, quantity: 20, roomNumber: '101' }, { 'Idempotency-Key': key }), 201); assert.equal(a2.replayed, true);
  assert.equal(await on('Laundry'), 20); assert.equal(await on('Housekeeping'), before - 20, 'stock moved once through Phase 4'); assert.equal(await M.StockMovement.countDocuments({ reference: { $exists: true }, 'reference.id': a.movement._id }), 1);
  let ov = ok(await c.call('laundry', 'GET', '/laundry/linen')); let row = ov.items.find((x) => String(x.item) === String(item._id)); assert.equal(row.soiled, 20); assert.equal(row.cleanInLaundry, 0);
  assert.equal((await c.call('laundry', 'POST', '/laundry/linen/movements', { kind: 'return-clean', item: item._id, quantity: 5 }, idem())).status, 409, 'nothing clean yet');
  const bt = ok(await c.call('laundry', 'POST', '/laundry/batches', { kind: 'Linen', machine: 'Washer 1', weightKg: 8, linen: [{ item: item._id, quantity: 20 }] }), 201); ok(await c.call('laundry', 'POST', `/laundry/batches/${bt._id}/start`));
  ov = ok(await c.call('laundry', 'GET', '/laundry/linen')); row = ov.items.find((x) => String(x.item) === String(item._id)); assert.equal(row.soiled, 0); assert.equal(row.inProcess, 20);
  ok(await c.call('laundry', 'POST', `/laundry/batches/${bt._id}/quality`, { passed: true })); ov = ok(await c.call('laundry', 'GET', '/laundry/linen')); row = ov.items.find((x) => String(x.item) === String(item._id)); assert.equal(row.inProcess, 0); assert.equal(row.cleanInLaundry, 20);
  ok(await c.call('laundry', 'POST', '/laundry/linen/movements', { kind: 'return-clean', item: item._id, quantity: 15 }, idem()), 201); assert.equal(await on('Laundry'), 5); assert.equal(await on('Housekeeping'), before - 5);
  assert.equal((await c.call('laundry', 'POST', '/laundry/linen/movements', { kind: 'return-clean', item: item._id, quantity: 10 }, idem())).status, 409, 'only 5 clean left');
  assert.equal((await c.call('laundry', 'POST', '/laundry/linen/movements', { kind: 'damaged', item: item._id, quantity: 2, fromDepartment: 'Laundry' }, idem())).status, 400, 'reason required');
  ok(await c.call('laundry', 'POST', '/laundry/linen/movements', { kind: 'damaged', item: item._id, quantity: 2, fromDepartment: 'Laundry', reason: 'torn in machine' }, idem()), 201); assert.equal(await on('Laundry'), 3);
  ok(await c.call('laundry', 'POST', '/laundry/linen/movements', { kind: 'condemn', item: item._id, quantity: 1, fromDepartment: 'Laundry', reason: 'worn out' }, idem()), 201); ok(await c.call('laundry', 'POST', '/laundry/linen/movements', { kind: 'loss', item: item._id, quantity: 1, fromDepartment: 'Laundry', reason: 'missing after count' }, idem()), 201);
  ok(await c.call('laundry', 'POST', '/laundry/linen/movements', { kind: 'replacement', item: item._id, quantity: 10, reason: 'replacement purchase' }, idem()), 201); assert.equal(await on('Laundry'), 11);
  assert.equal((await c.call('hkstaff', 'POST', '/laundry/linen/movements', { kind: 'condemn', item: item._id, quantity: 1, reason: 'x' }, idem())).status, 403, 'housekeeping can report, not condemn');
  ok(await c.call('hkstaff', 'POST', '/laundry/linen/movements', { kind: 'shortage', item: item._id, quantity: 4, reason: 'floor 2 short' }, idem()), 201); assert.ok(await M.Notification.exists({ type: 'linen_alert' }));
  const loss = ok(await c.call('laundry', 'GET', '/laundry/reports/linen-loss')); assert.ok(loss.rows.length >= 3);
});

/* ================================================================= SECURITY */
test('security: incident creation, severity validation, escalation notification, idempotency', async () => {
  assert.equal((await c.call('guard', 'POST', '/security/incidents', { category: 'Theft', severity: 'Nuclear', location: 'Lobby', description: 'x' })).status, 400);
  const h = idem(); const body = { category: 'Theft', severity: 'Critical', location: 'Lobby', description: 'Bag stolen from lobby', persons: [{ name: 'Unknown male', role: 'Suspect' }], witnesses: [{ name: 'Bellboy' }] };
  const i = ok(await c.call('guard', 'POST', '/security/incidents', body, h), 201); const i2 = ok(await c.call('guard', 'POST', '/security/incidents', body, h), 201); assert.equal(i2._id, i._id); assert.equal(await M.SecurityIncident.countDocuments({ description: body.description }), 1); st.inc = i; assert.match(i.incidentNumber, /^SEC-/);
  assert.ok(i.checklist.length > 0, 'configurable checklist attached'); assert.ok(await M.Notification.exists({ type: 'security_incident', title: /Critical/ }), 'critical incident notified');
  const gm = await M.Notification.countDocuments({ type: 'security_incident' }); assert.ok(gm >= 1); assert.ok((await M.SecurityLog.countDocuments({ incident: i._id })) === 1, 'also written to the occurrence book');
});
test('security: lifecycle, role restrictions, sensitive data hidden', async () => {
  const id = st.inc._id; const mv = (who, status, b = {}) => c.call(who, 'POST', `/security/incidents/${id}/status`, { status, ...b });
  assert.equal((await mv('guard', 'Acknowledged')).status, 403); assert.equal((await mv('sec', 'Closed')).status, 409, 'cannot skip to Closed');
  ok(await mv('sec', 'Acknowledged')); ok(await mv('sec', 'Under Investigation')); assert.equal((await mv('sec', 'Escalated')).status, 400, 'escalation needs a note'); ok(await mv('sec', 'Escalated', { note: 'Informed GM and police liaison', to: 'General Manager' }));
  assert.ok((await M.Notification.countDocuments({ type: 'security_escalation' })) >= 1);
  assert.equal((await mv('sec', 'Resolved')).status, 400); ok(await mv('sec', 'Resolved', { resolution: 'CCTV reviewed, bag recovered' })); ok(await c.call('sec', 'POST', `/security/incidents/${id}/actions`, { note: 'Returned bag to guest' }), 201);
  assert.equal((await mv('guard', 'Closed')).status, 403); ok(await mv('sec', 'Closed')); assert.equal((await mv('sec', 'Under Investigation')).status, 409, 'closed is final');
  const own = ok(await c.call('guard', 'GET', `/security/incidents/${id}`)); assert.equal(own.persons, undefined, 'guard without viewSensitive does not see persons'); const sup = ok(await c.call('sec', 'GET', `/security/incidents/${id}`)); assert.equal(sup.persons.length, 1);
  const other = ok(await c.call('sec', 'POST', '/security/incidents', { category: 'Disturbance', severity: 'Low', location: 'Bar', description: 'Loud guests' }), 201); assert.equal((await c.call('guard', 'GET', `/security/incidents/${other._id}`)).status, 404, 'guards only see incidents they reported');
  const up = await fetch(`${c.base}/api/security/incidents/${id}/photos`, { method: 'POST', headers: { Authorization: `Bearer ${c.tokens.guard}`, 'Content-Type': 'image/png' }, body: PNG }); assert.equal(up.status, 201); assert.equal((await c.call('rec', 'GET', '/security/incidents')).status, 403);
});
test('occurrence book is append-only and searchable', async () => {
  const e = ok(await c.call('guard', 'POST', '/security/log', { shift: 'Night', location: 'Gate', observation: 'Unknown vehicle parked 20 min', action: 'Checked, left', handoverNote: true }), 201); assert.match(e.entryNumber, /^OB-/);
  assert.equal((await c.call('guard', 'POST', '/security/log', { shift: 'Midnight', observation: 'x' })).status, 400); assert.equal((await c.call('guard', 'PUT', `/security/log/${e._id}`, { observation: 'edit' })).status, 404); assert.equal((await c.call('guard', 'DELETE', `/security/log/${e._id}`)).status, 404);
  const l = ok(await c.call('sec', 'GET', '/security/log?search=vehicle&handover=true')); assert.equal(l.length, 1); assert.equal((await c.call('rec', 'GET', '/security/log')).status, 403);
});
test('patrols: route + QR tokens, scans, duplicates, photo rule, missed-patrol sweep, compliance', async () => {
  const guardUser = await M.User.findOne({ email: 'guard@awadhpalace.test' });
  const rt = ok(await c.call('sec', 'POST', '/security/patrol-routes', { name: 'Ground floor', frequencyMinutes: 60, windowStart: '00:00', windowEnd: '00:00', assignedTo: [guardUser._id], checkpoints: [{ code: 'LOBBY', name: 'Lobby' }, { code: 'PARK', name: 'Parking', photoRequired: true }] }), 201); assert.equal(rt.issuedTokens.length, 2); assert.ok(rt.route.checkpoints.every((x) => x.tokenHash === undefined), 'hashes never leave the server');
  const tok = Object.fromEntries(rt.issuedTokens.map((t) => [t.code, t.qr.split(':')[2]]));
  assert.equal((await c.call('sec', 'POST', '/security/patrol-routes', { name: 'Dup', checkpoints: [{ code: 'A', name: 'a' }, { code: 'A', name: 'b' }] })).status, 400);
  const run = ok(await c.call('guard', 'POST', `/security/patrol-routes/${rt.route._id}/start`), 201); assert.equal((await c.call('guard', 'POST', `/security/patrol-routes/${rt.route._id}/start`)).data._id, run._id, 'one open run per guard');
  assert.equal((await c.call('guard', 'POST', `/security/patrol-runs/${run._id}/scan`, { code: 'LOBBY', token: 'wrong' })).status, 400);
  const s1 = ok(await c.call('guard', 'POST', `/security/patrol-runs/${run._id}/scan`, { code: 'LOBBY', token: tok.LOBBY, note: 'ok' })); assert.equal(s1.run.scans.length, 1); assert.equal(ok(await c.call('guard', 'POST', `/security/patrol-runs/${run._id}/scan`, { code: 'LOBBY', token: tok.LOBBY })).duplicate, true);
  assert.equal((await c.call('guard', 'POST', `/security/patrol-runs/${run._id}/scan`, { code: 'PARK', token: tok.PARK })).status, 400, 'photo required');
  const up = await fetch(`${c.base}/api/security/patrol-runs/${run._id}/photos`, { method: 'POST', headers: { Authorization: `Bearer ${c.tokens.guard}`, 'Content-Type': 'image/png' }, body: PNG }); const att = (await up.json()).data;
  const s2 = ok(await c.call('guard', 'POST', `/security/patrol-runs/${run._id}/scan`, { code: 'PARK', token: tok.PARK, photo: att._id })); assert.equal(s2.run.status, 'Completed');
  assert.equal((await c.call('sec', 'POST', `/security/patrol-runs/${run._id}/scan`, { code: 'LOBBY' })).status, 403, 'other people cannot scan on your patrol');
  const S = require('../services/phase14/security'); const late = new Date(`${ymd(0)}T00:00:00+05:30`); late.setHours(late.getHours() + 22);
  const rt2 = ok(await c.call('sec', 'POST', '/security/patrol-routes', { name: 'Terrace', frequencyMinutes: 60, windowStart: '00:00', windowEnd: '00:00', assignedTo: [guardUser._id], checkpoints: [{ code: 'T1', name: 'Terrace door' }] }), 201);
  const n1 = await S.sweepPatrols(new Date(`${ymd(0)}T22:00:00+05:30`)); assert.ok(n1 >= 1); const n2 = await S.sweepPatrols(new Date(`${ymd(0)}T22:00:00+05:30`)); assert.equal(n2, 0, 'a missed slot is recorded once');
  assert.ok(await M.Notification.exists({ type: 'patrol_missed' })); const comp = ok(await c.call('sec', 'GET', `/security/reports/patrol?from=${ymd(0)}&to=${ymd(0)}`)); assert.ok(comp.rows.find((r) => r.route === 'Terrace').Missed >= 1);
  const mc = ok(await c.call('sec', 'GET', `/security/reports/missed-checkpoints?from=${ymd(0)}&to=${ymd(0)}`)); assert.ok(mc.rows.some((r) => r.checkpoint === 'Terrace door'));
});
test('keys: issue, double-issue blocked, return, lost, no credentials stored', async () => {
  assert.equal((await c.call('sec', 'POST', '/security/keys', { identifier: 'K-1', code: '4455' })).status, 400, 'codes / passwords are refused');
  const k = ok(await c.call('sec', 'POST', '/security/keys', { identifier: 'MASTER-A', kind: 'Master key', area: 'All floors' }), 201); const i = ok(await c.call('sec', 'POST', `/security/keys/${k._id}/issue`, { issuedTo: 'Housekeeping - Kavita' }), 201); assert.equal((await c.call('sec', 'POST', `/security/keys/${k._id}/issue`, { issuedTo: 'Someone else' })).status, 409);
  ok(await c.call('sec', 'POST', `/security/keys/${k._id}/return`, {})); assert.equal((await c.call('sec', 'POST', `/security/keys/${k._id}/return`, {})).status, 409);
  ok(await c.call('sec', 'POST', `/security/keys/${k._id}/issue`, { issuedTo: 'Night manager' }), 201); assert.equal((await c.call('sec', 'POST', `/security/keys/${k._id}/report`, { status: 'Lost' })).status, 400); const lost = ok(await c.call('sec', 'POST', `/security/keys/${k._id}/report`, { status: 'Lost', note: 'misplaced on night round' })); assert.equal(lost.status, 'Lost');
  assert.equal((await c.call('sec', 'POST', `/security/keys/${k._id}/issue`, { issuedTo: 'x' })).status, 409); assert.equal((await c.call('guard', 'GET', '/security/keys')).status, 403);
  const hist = ok(await c.call('sec', 'GET', `/security/key-history?key=${k._id}`)); assert.equal(hist.length, 2); assert.ok(Object.keys(k).every((x) => !/code|password|pin/i.test(x)));
});
test('shift handover: snapshot, acknowledgement only by incoming, dashboard + reports', async () => {
  const sup = await M.User.findOne({ email: 'security@awadhpalace.test' }); const h = ok(await c.call('guard', 'POST', '/security/handovers', { incoming: sup._id, shift: 'Night', observations: 'Quiet', pendingTasks: 'Check CCTV room' }), 201); assert.ok(Array.isArray(h.snapshot.openIncidents)); assert.equal(typeof h.snapshot.visitorsInside, 'number');
  assert.equal((await c.call('guard', 'POST', '/security/handovers', { incoming: (await M.User.findOne({ email: 'guard@awadhpalace.test' }))._id })).status, 400);
  assert.equal((await c.call('guard', 'POST', `/security/handovers/${h._id}/acknowledge`, {})).status, 403); ok(await c.call('sec', 'POST', `/security/handovers/${h._id}/acknowledge`, { note: 'Received' })); assert.equal((await c.call('sec', 'POST', `/security/handovers/${h._id}/acknowledge`, {})).status, 409);
  const d = ok(await c.call('sec', 'GET', '/security/dashboard')); for (const k of ['openIncidents', 'criticalIncidents', 'visitorsInside', 'expectedVisitorsToday', 'recentLog', 'patrolToday', 'lostFoundOpen']) assert.ok(k in d, k);
  for (const t of ['incidents', 'trends', 'open', 'critical', 'patrol', 'missed-checkpoints', 'keys', 'handovers']) ok(await c.call('sec', 'GET', `/security/reports/${t}`)); assert.equal((await c.call('guard', 'GET', '/security/reports/trends')).status, 403);
});

/* ================================================================= VISITOR ENTRY */
test('visitors: registration rules, ID policy, privacy, approvals, duplicate protection', async () => {
  assert.equal((await c.call('guard', 'POST', '/visitors', { name: 'V', category: 'Nope', purpose: 'x', mobile: '9000000001', hostName: 'x' })).status, 400);
  assert.equal((await c.call('guard', 'POST', '/visitors', { name: 'Vendor Vik', category: 'Vendor', purpose: 'Delivery of linen', mobile: '9000000002', hostName: 'Store' })).status, 400, 'vendors must show an ID type');
  const v = ok(await c.call('guard', 'POST', '/visitors', { name: 'Vendor Vik', category: 'Vendor', purpose: 'Delivery of linen', mobile: '9000000002', hostType: 'Department', hostName: 'Stores', department: 'Stores', idType: 'Aadhaar', idRef: '123456789012', vehicle: 'UP78AB1234' }), 201); assert.equal(v.status, 'Inside'); assert.equal(v.idRef, '••••9012', 'only the last 4 characters are kept'); assert.ok(v.pass); st.v1 = v;
  const del = ok(await c.call('guard', 'POST', '/visitors', { name: 'Courier', category: 'Delivery personnel', purpose: 'Parcel', mobile: '9000000003', hostName: 'Reception', idType: 'Aadhaar', idRef: '999999999999' }), 201); assert.equal(del.idType, undefined, 'ID is never stored where policy says never'); assert.equal(del.idRef, undefined);
  assert.equal((await c.call('guard', 'POST', '/visitors', { name: 'Vendor Vik 2', category: 'Vendor', purpose: 'again', mobile: '9000000002', hostName: 'Stores', idType: 'Aadhaar' })).status, 409, 'same mobile cannot be inside twice');
  const out = ok(await c.call('guard', 'POST', `/visitors/${del._id}/check-out`, {})); assert.equal(out.status, 'Checked Out'); assert.equal((await c.call('guard', 'POST', `/visitors/${del._id}/check-out`, {})).status, 409, 'no double check-out'); assert.equal((await M.VisitorEntry.findById(del._id)).history.filter((h) => /checked out/.test(h.action)).length, 1);
  assert.equal((await c.call('guard', 'POST', `/visitors/${del._id}/check-in`, {})).status, 409, 'finished visits cannot re-enter');
});
test('visitors: host approval, rejection reason, privacy of guest host, exact-room lookup', async () => {
  const g = await checkedIn(); assert.equal((await c.call('guard', 'GET', `/visitors/host-lookup?room=${g.room.roomNumber}`)).status, 403);
  const lk = ok(await c.call('rec', 'GET', `/visitors/host-lookup?room=${g.room.roomNumber}`)); assert.equal(lk.room, g.room.roomNumber); assert.equal(Object.keys(lk).sort().join(), 'guestInitial,reservation,room'); assert.equal((await c.call('rec', 'GET', '/visitors/host-lookup')).status, 400); assert.equal((await c.call('rec', 'GET', '/visitors/host-lookup?room=999')).status, 404);
  const v = ok(await c.call('rec', 'POST', '/visitors', { name: 'Friend of guest', category: 'Guest visitor', purpose: 'Meeting', mobile: '9000000010', hostType: 'Guest', hostReservation: lk.reservation }), 201); assert.equal(v.status, 'Pending Approval');
  assert.equal((await c.call('guard', 'POST', `/visitors/${v._id}/check-in`, {})).status, 409, 'cannot enter before approval'); const gp = ok(await c.call('guard', 'GET', `/visitors/${v._id}`)); assert.equal(gp.hostRoom, undefined); assert.equal(gp.hostName, 'Hotel guest'); assert.equal(gp.hostReservation, undefined);
  const rp = ok(await c.call('rec', 'GET', `/visitors/${v._id}`)); assert.equal(rp.hostRoom, g.room.roomNumber);
  assert.equal((await c.call('rec', 'POST', `/visitors/${v._id}/reject`, {})).status, 400); assert.equal((await c.call('guard', 'POST', `/visitors/${v._id}/approve`, {})).status, 403);
  ok(await c.call('rec', 'POST', `/visitors/${v._id}/approve`, { note: 'Guest confirmed by phone' })); const inn = ok(await c.call('guard', 'POST', `/visitors/${v._id}/check-in`, {})); assert.equal(inn.status, 'Inside'); assert.equal(inn.approval.status, 'Approved');
  const v2 = ok(await c.call('rec', 'POST', '/visitors', { name: 'Unwanted', category: 'Guest visitor', purpose: 'Meeting', mobile: '9000000011', hostType: 'Guest', hostReservation: lk.reservation }), 201); const rej = ok(await c.call('rec', 'POST', `/visitors/${v2._id}/reject`, { reason: 'Guest declined' })); assert.equal(rej.status, 'Rejected'); assert.equal((await c.call('guard', 'POST', `/visitors/${v2._id}/check-in`, {})).status, 409);
  assert.equal((await c.call('hkstaff', 'GET', '/visitors')).status, 403);
});
test('visitors: expected list, currently inside, overdue alert, reports', async () => {
  const exp = ok(await c.call('guard', 'POST', '/visitors', { name: 'Interviewee', category: 'Interview candidate', purpose: 'HR interview', mobile: '9000000020', hostName: 'HR', expectedAt: new Date(Date.now() + 3 * 36e5).toISOString() }), 201); assert.equal(exp.status, 'Expected');
  const ex = ok(await c.call('guard', 'GET', '/visitors?view=expected')); assert.ok(ex.some((x) => x._id === exp._id)); ok(await c.call('guard', 'POST', `/visitors/${exp._id}/check-in`, {}));
  const inside = ok(await c.call('guard', 'GET', '/visitors?view=inside')); assert.ok(inside.length >= 2);
  await M.VisitorEntry.updateOne({ _id: st.v1._id }, { $set: { checkedInAt: new Date(Date.now() - 6 * 36e5) } }); const od = ok(await c.call('guard', 'GET', '/visitors?view=overdue')); assert.ok(od.some((x) => x._id === st.v1._id)); const n = await require('../services/phase14/visitors').sweep(); assert.ok(n >= 1); assert.ok(await M.Notification.exists({ type: 'visitor_overdue' })); assert.equal(await require('../services/phase14/visitors').sweep(), 0, 'alerted once');
  for (const t of ['daily', 'inside', 'overdue', 'categories', 'host', 'rejected', 'vendors']) ok(await c.call('sec', 'GET', `/visitors/reports/${t}`)); const dsh = ok(await c.call('guard', 'GET', '/visitors/dashboard')); assert.ok(dsh.inside >= 2);
  const dailyG = ok(await c.call('sec', 'GET', '/visitors/reports/daily')); assert.ok(dailyG.rows.every((r) => r.hostType !== 'Guest' || (r.hostRoom === undefined && r.hostName === 'Hotel guest')), 'security without viewHost never sees guest hosts');
  assert.equal((await c.call('guard', 'PUT', '/visitors/settings', { photoEnabled: true })).status, 403); const s = ok(await c.call('gm', 'PUT', '/visitors/settings', { overdueAfterMinutes: 300 })); assert.equal(s.overdueAfterMinutes, 300);
  const sec = ok(await c.call('sec', 'GET', '/security/dashboard')); assert.ok(sec.visitorsInside >= 2, 'security sees visitors inside');
});

/* ================================================================= LOST & FOUND */
test('lost & found: Phase 5 records are preserved and shown; legacy flow still works', async () => {
  const g = await checkedIn(); const legacy = ok(await c.call('hk', 'POST', '/housekeeping/reports', { kind: 'Lost & Found', title: 'Old umbrella (phase 5)', room: g.room._id, location: 'Room', clientKey: `legacy-${crypto.randomUUID()}` }), 201); st.legacy = legacy; assert.match(legacy.reportNumber, /^LNF-/);
  const list = ok(await c.call('hk', 'GET', '/lost-found/items?search=umbrella')); assert.ok(list.some((x) => x._id === legacy._id), 'hotel-wide list includes Phase 5 records'); assert.ok(!list.find((x) => x._id === legacy._id).lf?.enhanced, 'untouched legacy record is not marked as enhanced');
  const upd = await c.call('hk', 'PATCH', `/housekeeping/reports/${legacy._id}`, { status: 'In Storage' }); assert.equal(upd.status, 200, 'legacy Phase 5 update still works on an untouched record');
  const cust = ok(await c.call('hk', 'POST', `/lost-found/items/${legacy._id}/custody`, { storageLocation: 'Lost-property cupboard', custodian: 'Kavita Rao', note: 'Verified' })); assert.equal(cust.lf.enhanced, true);
  const blocked = await c.call('hk', 'PATCH', `/housekeeping/reports/${legacy._id}`, { status: 'Returned' }); assert.equal(blocked.status, 400, 'an item in the hotel-wide workflow cannot be returned through the old shortcut');
});
test('lost & found: cross-department reporting, duplicates, valuables restriction', async () => {
  const key = `lf-${crypto.randomUUID()}`; const mk = (who, b) => c.call(who, 'POST', '/lost-found/items', { clientKey: key + (b.title || ''), title: 'Phone', category: 'Electronics', department: 'Security', location: 'Lobby', ...b });
  const a = ok(await mk('guard', { title: 'Black wallet', category: 'Accessories', location: 'Parking', estimatedValue: 200 }), 201); assert.equal(a.report.lf.department, 'Security'); const a2 = ok(await mk('guard', { title: 'Black wallet', category: 'Accessories', location: 'Parking', estimatedValue: 200 }), 201); assert.equal(a2.replayed, true); st.wallet = a.report;
  const r = ok(await mk('rest', { title: 'Reading glasses', category: 'Accessories', department: 'Restaurant', location: 'Table 4' }), 201); assert.equal(r.report.lf.department, 'Restaurant'); ok(await mk('banq', { title: 'Hall scarf', category: 'Clothing', department: 'Banquet', location: 'Grand Hall' }), 201);
  const jew = ok(await mk('hk', { title: 'Gold ring', category: 'Jewellery', department: 'Housekeeping', location: 'Room', estimatedValue: 40000, storageLocation: 'Safe' }), 201); st.ring = jew.report; assert.equal(jew.report.lf.valuable, true);
  assert.equal((await c.call('hk', 'POST', '/lost-found/items', { title: 'x', clientKey: 'short' })).status, 400); assert.equal((await c.call('rec', 'POST', '/lost-found/items', { clientKey: `${key}-noloc`, title: 'Thing', category: 'Bags', department: 'Front Office' })).status, 400, 'location is required');
  const recList = ok(await c.call('rec', 'GET', '/lost-found/items')); assert.ok(!recList.some((x) => x._id === st.ring._id), 'valuables are hidden from users without lostfound.valuables.view'); assert.equal((await c.call('rec', 'GET', `/lost-found/items/${st.ring._id}`)).status, 404);
  const hkList = ok(await c.call('hk', 'GET', '/lost-found/items')); assert.ok(hkList.some((x) => x._id === st.ring._id)); assert.equal((await c.call('hkstaff', 'GET', '/lost-found/items')).status, 200);
  const dep = ok(await c.call('hk', 'GET', '/lost-found/reports/departments')); assert.ok(dep.rows.length >= 3);
  const up = await fetch(`${c.base}/api/lost-found/items/${st.wallet._id}/photos`, { method: 'POST', headers: { Authorization: `Bearer ${c.tokens.guard}`, 'Content-Type': 'image/png' }, body: PNG }); assert.equal(up.status, 201); const up2 = await fetch(`${c.base}/api/lost-found/items/${st.wallet._id}/photos`, { method: 'POST', headers: { Authorization: `Bearer ${c.tokens.store}`, 'Content-Type': 'image/png' }, body: PNG }); assert.equal(up2.status, 403, 'users without lostfound.register cannot add photos');
});
test('lost & found: guest matching without disclosure, claim, verification, approval, single return', async (t) => {
  const g = await checkedIn(); await M.HousekeepingReport.updateOne({ _id: st.ring._id }, { $set: { room: g.room._id } });
  const m = ok(await c.call('rec', 'GET', `/lost-found/match?room=${g.room.roomNumber}`)); assert.ok(m.rows.length >= 1); assert.ok(m.rows.every((r) => !('phone' in r) && !('email' in r)), 'no contact details are disclosed'); assert.equal((await c.call('rec', 'GET', '/lost-found/match')).status, 400);
  assert.equal((await c.call('hkstaff', 'GET', `/lost-found/match?room=${g.room.roomNumber}`)).status, 403);
  const own = ok(await c.call('hk', 'POST', `/lost-found/items/${st.ring._id}/owner`, { reservation: g.res._id })); assert.equal(own.status, 'Owner Identified'); assert.equal((await c.call('hk', 'POST', `/lost-found/items/${st.ring._id}/contact`, { method: 'Phone' })).status, 400);
  const ct = ok(await c.call('hk', 'POST', `/lost-found/items/${st.ring._id}/contact`, { method: 'Phone', outcome: 'Guest informed, will collect', note: 'Spoke at 6pm' })); assert.equal(ct.status, 'Guest Contacted'); assert.equal(ct.lf.contactAttempts.length, 1);
  assert.equal((await c.call('hk', 'POST', `/lost-found/items/${st.ring._id}/approve-return`)).status, 409, 'no claim yet'); ok(await c.call('hk', 'POST', `/lost-found/items/${st.ring._id}/claims`, { name: 'Real Owner', phone: '9000000099', evidence: 'Describes engraving inside the ring' }), 201);
  assert.equal((await c.call('hk', 'POST', `/lost-found/items/${st.ring._id}/claims`, { name: 'Second claimant' })).status, 409, 'one active claim at a time');
  assert.equal((await c.call('hk', 'POST', `/lost-found/items/${st.ring._id}/claims/verify`, { pass: true })).status, 400, 'identity document must be recorded'); const ver = ok(await c.call('hk', 'POST', `/lost-found/items/${st.ring._id}/claims/verify`, { pass: true, idType: 'Aadhaar', idChecked: '123412341234' })); assert.equal(ver.status, 'Under Verification'); assert.equal(ver.lf.claims[0].idChecked.endsWith('1234'), true); assert.ok(!ver.lf.claims[0].idChecked.includes('12341234'));
  const ap = ok(await c.call('hk', 'POST', `/lost-found/items/${st.ring._id}/approve-return`)); assert.equal(ap.pendingApproval, true, 'a valuable needs approval'); const ar = await M.ApprovalRequest.findOne({ type: 'Lost item return', referenceId: st.ring._id }); ok(await c.call('gm', 'POST', `/approvals/${ar._id}/approve`, {})); assert.equal((await M.HousekeepingReport.findById(st.ring._id)).status, 'Approved for Return');
  const body = { returnMethod: 'In person', recipient: 'Real Owner', acknowledgement: 'Signed on register p.4' }; assert.equal((await c.call('hk', 'POST', `/lost-found/items/${st.ring._id}/handover`, { returnMethod: 'In person' })).status, 400);
  if (c.concurrency(t)) { const rs = await Promise.all([1, 2, 3, 4].map(() => c.call('hk', 'POST', `/lost-found/items/${st.ring._id}/handover`, body))); assert.equal(rs.filter((r) => r.status === 200).length, 1, rs.map((r) => r.status).join()); } else ok(await c.call('hk', 'POST', `/lost-found/items/${st.ring._id}/handover`, body));
  assert.equal((await c.call('hk', 'POST', `/lost-found/items/${st.ring._id}/handover`, body)).status, 409, 'a returned item cannot be handed over again'); const fin = await M.HousekeepingReport.findById(st.ring._id); assert.equal(fin.status, 'Returned'); assert.equal(fin.lf.claims[0].status, 'Returned'); assert.ok(fin.lf.custody.length >= 1);
  const rej = await (async () => { const it = ok(await c.call('hk', 'POST', '/lost-found/items', { clientKey: `lf-r-${crypto.randomUUID()}`, title: 'Scarf', category: 'Clothing', department: 'Housekeeping', location: 'Room 3' }), 201).report; ok(await c.call('hk', 'POST', `/lost-found/items/${it._id}/claims`, { name: 'Chancer' }), 201); const v = ok(await c.call('hk', 'POST', `/lost-found/items/${it._id}/claims/verify`, { pass: false, reason: 'Could not describe the item' })); return v; })(); assert.equal(rej.status, 'In Storage');
});
test('lost & found: retention reminders, unclaimed, disposal approval, lost reports, reports', async () => {
  const it = ok(await c.call('hk', 'POST', '/lost-found/items', { clientKey: `lf-u-${crypto.randomUUID()}`, title: 'Old jacket', category: 'Clothing', department: 'Housekeeping', location: 'Room 8' }), 201).report;
  await M.HousekeepingReport.updateOne({ _id: it._id }, { $set: { 'lf.retentionDueAt': new Date(Date.now() + 5 * 864e5) } }); const LF = require('../services/phase14/lostfound'); assert.ok(await LF.sweep() >= 1); assert.ok(await M.Notification.exists({ type: 'lostfound_reminder' })); assert.equal(await LF.sweep(), 0, 'reminder sent once per stage');
  await M.HousekeepingReport.updateOne({ _id: it._id }, { $set: { 'lf.retentionDueAt': new Date(Date.now() - 864e5) } }); await LF.sweep(); assert.ok(await M.Notification.exists({ type: 'lostfound_escalation' }));
  const due = ok(await c.call('hk', 'GET', '/lost-found/items?due=true')); assert.ok(due.some((x) => x._id === it._id)); const un = ok(await c.call('hk', 'POST', `/lost-found/items/${it._id}/unclaimed`, { note: 'Retention over' })); assert.equal(un.status, 'Unclaimed');
  assert.equal((await c.call('hk', 'POST', `/lost-found/items/${it._id}/disposal`, { method: 'Burned', note: 'x' })).status, 400); assert.equal((await c.call('hk', 'POST', `/lost-found/items/${it._id}/disposal`, { method: 'Donated' })).status, 400, 'documentation required');
  const d = ok(await c.call('hk', 'POST', `/lost-found/items/${it._id}/disposal`, { method: 'Donated', note: 'Given to charity, receipt R-12' })); assert.equal(d.pendingApproval, true); const ar = await M.ApprovalRequest.findOne({ type: 'Lost item disposal', referenceId: it._id }); ok(await c.call('gm', 'POST', `/approvals/${ar._id}/approve`, {})); assert.equal((await M.HousekeepingReport.findById(it._id)).status, 'Disposed');
  const lr = ok(await c.call('rec', 'POST', '/lost-found/lost-reports', { reporter: { name: 'Mr Lost', phone: '9000000050' }, description: 'Blue laptop bag', roomNumber: '101' }), 201); assert.match(lr.reportNumber, /^LST-/); ok(await c.call('hk', 'POST', `/lost-found/lost-reports/${lr._id}/close`, { note: 'found elsewhere' }));
  for (const t of ['register', 'lost', 'unclaimed', 'returned', 'claims', 'departments', 'custody']) ok(await c.call('hk', 'GET', `/lost-found/reports/${t}`)); const dash = ok(await c.call('hk', 'GET', '/lost-found/dashboard')); assert.ok(dash.returned >= 1);
  const s = ok(await c.call('gm', 'PUT', '/lost-found/settings', { retentionDays: 120 })); assert.equal(s.retentionDays, 120); assert.equal((await c.call('hk', 'PUT', '/lost-found/settings', { retentionDays: 1 })).status, 403);
  assert.ok(await M.HousekeepingReport.findById(st.legacy._id), 'legacy Phase 5 record still exists');
});
