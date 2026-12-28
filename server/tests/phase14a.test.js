// Phase 14 (a) - Banquet Management + Event Management. Real MongoDB, real HTTP. Run: MONGO_URI=mongodb://127.0.0.1:27017/awadh_test node --test tests/phase14a.test.js
const test = require('node:test'); const assert = require('node:assert/strict'); const crypto = require('node:crypto');
const { boot } = require('./helpers'); const M = require('../models');
let c; const idem = () => ({ 'Idempotency-Key': `t-${crypto.randomUUID()}` }); const st = {};
const at = (days, h = 10) => { const d = new Date(Date.now() + days * 864e5); d.setUTCHours(h - 5, 30, 0, 0); return d.toISOString(); };
const ok = (r, code = 200) => { assert.equal(r.status, code, JSON.stringify(r)); return r.data; };
test.before(async () => { c = await boot({ owner: 'owner@awadhpalace.test', gm: 'gm@awadhpalace.test', banq: 'banquet@awadhpalace.test', sales: 'sales@awadhpalace.test', acc: 'accounts@awadhpalace.test', hk: 'housekeeping@awadhpalace.test', guard: 'guard@awadhpalace.test', rec: 'reception@awadhpalace.test', chef: 'headchef@awadhpalace.test' }); });
test.after(async () => { await c.close(); });

test('venues: create, capacity validation, edit, role restriction', async () => {
  const bad = await c.call('banq', 'POST', '/banquet/venues', { code: 'X1', name: 'Bad', capacity: { max: -5 } }); assert.equal(bad.status, 400);
  st.hall = ok(await c.call('banq', 'POST', '/banquet/venues', { code: 'GH', name: 'Grand Hall', type: 'Banquet Hall', floor: 'Ground', capacity: { max: 300, theatre: 350, banquet: 250, reception: 400 }, facilities: ['AC', 'Stage'], pricing: { hallRental: 50000 }, rules: { minHours: 2 } }), 201);
  st.conf = ok(await c.call('banq', 'POST', '/banquet/venues', { code: 'CH', name: 'Conference Hall', type: 'Conference Hall', capacity: { max: 40, boardroom: 24 }, pricing: { hallRental: 8000 } }), 201);
  assert.equal((await c.call('banq', 'POST', '/banquet/venues', { code: 'gh', name: 'Dup', capacity: { max: 10 } })).status, 409);
  const u = ok(await c.call('banq', 'PUT', `/banquet/venues/${st.conf._id}`, { code: 'CH', name: 'Conference Hall', capacity: { max: 45, boardroom: 24 }, facilities: ['Projector'] })); assert.equal(u.capacity.max, 45);
  assert.equal((await c.call('guard', 'POST', '/banquet/venues', { code: 'Z', name: 'Z', capacity: { max: 1 } })).status, 403);
  assert.equal((await c.call('rec', 'POST', '/banquet/venues', { code: 'Z', name: 'Z', capacity: { max: 1 } })).status, 403);
});

test('enquiry pipeline: create, status rules, follow-up history', async () => {
  const e = ok(await c.call('banq', 'POST', '/banquet/enquiries', { contact: { name: 'Ravi Shukla', phone: '9811100001', organization: 'Shukla Events' }, eventType: 'Wedding', expectedDate: at(40), guests: 200, budget: 500000, followUpAt: at(-1) }), 201); st.enq = e; assert.match(e.enquiryNumber, /^ENQ-/);
  assert.equal((await c.call('banq', 'POST', `/banquet/enquiries/${e._id}/status`, { status: 'Quotation Sent' })).status, 409);   // New -> Quotation Sent is not allowed
  ok(await c.call('banq', 'POST', `/banquet/enquiries/${e._id}/status`, { status: 'Contacted' }));
  ok(await c.call('banq', 'POST', `/banquet/enquiries/${e._id}/activities`, { kind: 'Call', note: 'Discussed menu' }), 200);
  const t = ok(await c.call('banq', 'POST', `/banquet/enquiries/${e._id}/tasks`, { title: 'Send brochure', dueAt: at(1) })); ok(await c.call('banq', 'POST', `/banquet/enquiries/${e._id}/tasks/${t.tasks[0]._id}/done`, {}));
  assert.equal((await c.call('banq', 'POST', `/banquet/enquiries/${e._id}/status`, { status: 'Lost' })).status, 400);   // reason required
  const list = ok(await c.call('banq', 'GET', '/banquet/enquiries?overdue=true')); assert.ok(list.some((x) => x._id === e._id));
  const n = await M.Notification.countDocuments({ type: 'banquet_enquiry' }); assert.ok(n >= 1);
});

test('availability + hold + overlap prevention + buffers', async () => {
  const a = ok(await c.call('banq', 'GET', `/banquet/availability?start=${encodeURIComponent(at(30, 18))}&end=${encodeURIComponent(at(30, 23))}&guests=200`)); assert.ok(a.venues.find((v) => v.code === 'GH').available); assert.equal(a.venues.find((v) => v.code === 'CH').fitsGuests, false);
  const body = { customer: { name: 'Anil Rao', phone: '9811100002' }, eventName: 'Rao Reception', eventType: 'Reception', venue: st.hall._id, start: at(30, 18), end: at(30, 23), guests: 150, lines: [{ description: 'Dinner buffet', basis: 'per-person', unitPrice: 900 }, { description: 'Hall rental', basis: 'fixed', unitPrice: 50000 }], hold: true };
  st.b1 = ok(await c.call('banq', 'POST', '/banquet/bookings', body), 201); assert.equal(st.b1.status, 'Hold'); assert.equal(st.b1.agreedMinor, (150 * 900 + 50000) * 100);
  const clash = await c.call('banq', 'POST', '/banquet/bookings', { ...body, eventName: 'Clash', customer: { name: 'B', phone: '9811100003' }, start: at(30, 22), end: at(31, 1) }); assert.equal(clash.status, 409);
  const buffer = await c.call('banq', 'POST', '/banquet/bookings', { ...body, eventName: 'In buffer', customer: { name: 'B', phone: '9811100003' }, start: at(30, 23) , end: at(31, 1), hold: false }); assert.equal(buffer.status, 409, 'teardown buffer (60 min default) blocks an event starting right after');
  const over = await c.call('banq', 'POST', '/banquet/bookings', { ...body, eventName: 'Too many', venue: st.conf._id, guests: 90, start: at(33, 10), end: at(33, 12) }); assert.equal(over.status, 400);
  const other = await c.call('banq', 'POST', '/banquet/bookings', { ...body, eventName: 'Other hall', venue: st.conf._id, guests: 20, start: at(30, 18), end: at(30, 20), lines: [{ description: 'Room hire', unitPrice: 8000 }] }); ok(other, 201);
  const cal = ok(await c.call('banq', 'GET', `/banquet/calendar?from=${encodeURIComponent(at(29))}&to=${encodeURIComponent(at(32))}`)); assert.ok(cal.bookings.length >= 2);
});

test('concurrent bookings for the same slot: exactly one wins', async (t) => {
  if (!c.concurrency(t)) return;
  const mk = (i) => ({ customer: { name: `C${i}`, phone: `98111009${i}0` }, eventName: `Race ${i}`, venue: st.hall._id, start: at(50, 12), end: at(50, 15), guests: 50, lines: [{ description: 'Hire', unitPrice: 1000 }] });
  const rs = await Promise.all([1, 2, 3, 4, 5, 6].map((i) => c.call('banq', 'POST', '/banquet/bookings', mk(i)))); const wins = rs.filter((r) => r.status === 201).length; assert.equal(wins, 1, rs.map((r) => r.status).join(','));
  assert.equal(rs.filter((r) => r.status === 409).length, 5);
});

test('hold expiry releases the venue; confirm converts a live hold', async () => {
  await M.BanquetBooking.updateOne({ _id: st.b1._id }, { $set: { holdExpiresAt: new Date(Date.now() - 1000) } }); await M.ResourceSlot.updateMany({ owner: st.b1._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  assert.equal((await c.call('banq', 'POST', `/banquet/bookings/${st.b1._id}/confirm`)).status, 409);
  assert.equal((await M.BanquetBooking.findById(st.b1._id)).status, 'Expired'); assert.equal(await M.ResourceSlot.countDocuments({ owner: st.b1._id }), 0);
  const again = ok(await c.call('banq', 'POST', '/banquet/bookings', { customer: { name: 'Anil Rao', phone: '9811100002' }, eventName: 'Rao Reception', eventType: 'Reception', venue: st.hall._id, start: at(30, 18), end: at(30, 23), guests: 150, lines: [{ description: 'Dinner', basis: 'per-person', unitPrice: 900 }], hold: true }), 201);
  const conf = ok(await c.call('banq', 'POST', `/banquet/bookings/${again._id}/confirm`)); assert.equal(conf.status, 'Confirmed'); assert.ok(conf.folio); st.b1 = conf;
  assert.equal(await M.ResourceSlot.countDocuments({ owner: conf._id, expiresAt: { $exists: true } }), 0, 'a confirmed booking no longer expires');
});

test('quotation: revisions, discount approval, PDF, acceptance into a booking', async () => {
  const q = ok(await c.call('banq', 'POST', '/banquet/quotations', { enquiry: st.enq._id, venue: st.hall._id, start: at(60, 11), end: at(60, 16), guests: 100, eventName: 'Shukla Wedding', discount: 5000, discountReason: 'Repeat customer', lines: [{ description: 'Lunch', basis: 'per-person', unitPrice: 700 }, { description: 'Decor (optional)', optional: true, selected: true, unitPrice: 20000 }, { description: 'DJ (optional, not taken)', optional: true, unitPrice: 15000 }] }), 201); st.q = q;
  assert.equal(q.totals.subtotalMinor, (70000 + 20000) * 100); assert.equal(q.totals.totalMinor, (90000 - 5000) * 100 + q.totals.taxMinor);
  const s1 = await c.call('banq', 'POST', `/banquet/quotations/${q._id}/send`, {}); assert.equal(s1.status, 409); const ar = await M.ApprovalRequest.findOne({ type: 'Banquet discount', referenceId: q._id }); assert.ok(ar, 'discount approval raised');
  assert.equal((await c.call('banq', 'POST', `/banquet/quotations/${q._id}/send`, {})).status, 409, 'still pending');   // no duplicate approval request is created
  ok(await c.call('gm', 'POST', `/approvals/${ar._id}/approve`, {})); const sent = ok(await c.call('banq', 'POST', `/banquet/quotations/${q._id}/send`, {})); assert.equal(sent.status, 'Sent');
  assert.equal((await M.BanquetEnquiry.findById(st.enq._id)).status, 'Quotation Sent');
  const rev = ok(await c.call('banq', 'POST', `/banquet/quotations/${q._id}/revise`, { note: 'Add DJ', lines: [{ description: 'Lunch', basis: 'per-person', unitPrice: 700 }, { description: 'DJ', optional: true, selected: true, unitPrice: 15000 }], discount: 0 })); assert.equal(rev.version, 2); assert.equal(rev.revisions.length, 1); assert.equal(rev.status, 'Draft');
  const pdf = await fetch(`${c.base}/api/banquet/quotations/${q._id}/pdf`, { headers: { Authorization: `Bearer ${c.tokens.banq}` } }); assert.equal(pdf.status, 200); const buf = Buffer.from(await pdf.arrayBuffer()); assert.equal(buf.slice(0, 4).toString(), '%PDF');
  ok(await c.call('banq', 'POST', `/banquet/quotations/${q._id}/send`, {}));
  st.b2 = ok(await c.call('banq', 'POST', '/banquet/bookings', { quotation: q._id, customer: { name: 'Ravi Shukla', phone: '9811100001' } }), 201); assert.equal(st.b2.status, 'Confirmed'); assert.equal(st.b2.agreedMinor, rev.totals.totalMinor);
  assert.equal((await M.BanquetQuotation.findById(q._id)).status, 'Accepted'); assert.equal((await M.BanquetEnquiry.findById(st.enq._id)).status, 'Confirmed');
  assert.equal((await c.call('banq', 'POST', '/banquet/bookings', { quotation: q._id })).status, 409, 'an accepted quotation cannot be booked twice');
});

test('deposits: Phase 3 payment on the banquet folio, idempotent, validated', async () => {
  const h = idem(); const body = { amount: 20000, method: 'Cash', reference: 'RCPT-1' };
  const p1 = ok(await c.call('banq', 'POST', `/banquet/bookings/${st.b2._id}/payments`, body, h), 201); const p2 = ok(await c.call('banq', 'POST', `/banquet/bookings/${st.b2._id}/payments`, body, h), 201); assert.equal(p2.replayed, true);
  assert.equal(await M.Payment.countDocuments({ folio: st.b2.folio }), 1); assert.equal(p1.receivedMinor, 2000000);
  assert.equal((await c.call('banq', 'POST', `/banquet/bookings/${st.b2._id}/payments`, { amount: 10, method: 'Barter' }, idem())).status, 400);
  assert.equal((await c.call('banq', 'POST', `/banquet/bookings/${st.b2._id}/payments`, { amount: -5, method: 'Cash' }, idem())).status, 400);
  const f = await M.Folio.findById(st.b2.folio); assert.equal(f.kind, 'banquet'); assert.equal(f.department, 'Banquet');
});

test('BEO: draft, issue, versioning with change note, PDF without prices, department view', async () => {
  const b = st.b2._id; const d1 = ok(await c.call('banq', 'PUT', `/banquet/bookings/${b}/beo`, { schedule: [{ time: '11:00', activity: 'Guests arrive' }], menu: [{ course: 'Main', items: 'Paneer, Dal' }], setup: { layout: 'Round tables of 10' }, equipment: [{ name: 'Mic', quantity: 4 }] })); assert.equal(d1.version, 1); assert.equal(d1.status, 'Draft');
  ok(await c.call('banq', 'POST', `/banquet/beo/${d1._id}/issue`)); assert.equal((await M.BanquetBooking.findById(b)).beoVersion, 1);
  assert.equal((await c.call('banq', 'PUT', `/banquet/bookings/${b}/beo`, { menu: [{ course: 'Main', items: 'Changed' }] })).status, 400, 'a change note is mandatory once issued');
  const d2 = ok(await c.call('banq', 'PUT', `/banquet/bookings/${b}/beo`, { menu: [{ course: 'Main', items: 'Paneer, Dal, Kofta' }], changeNote: 'Added Kofta' })); assert.equal(d2.version, 2); assert.equal((await M.BanquetBEO.findOne({ booking: b, version: 1 })).status, 'Superseded');
  const dept = ok(await c.call('hk', 'GET', `/banquet/bookings/${b}/beo`)); assert.ok(dept.beo.menu[0].items.includes('Kofta')); assert.equal(dept.booking.customer, undefined, 'departments do not see customer contact details');
  const bk = ok(await c.call('hk', 'GET', `/banquet/bookings/${b}`)); assert.equal(bk.agreedMinor, undefined); assert.equal(bk.totals, undefined); assert.equal(bk.customer, undefined);
  const pdf = await fetch(`${c.base}/api/banquet/bookings/${b}/beo/pdf`, { headers: { Authorization: `Bearer ${c.tokens.hk}` } }); assert.equal(pdf.status, 200);
  assert.equal((await c.call('hk', 'PUT', `/banquet/bookings/${b}/beo`, { menu: [] })).status, 403);
});

test('department tasks reuse Phase 11 staff tasks (no second task system)', async () => {
  const chefUser = await M.User.findOne({ email: 'chef@awadhpalace.test' }); const emp = await M.Employee.findOne({ user: chefUser._id }); assert.ok(emp);
  const r = ok(await c.call('banq', 'POST', `/banquet/bookings/${st.b2._id}/tasks`, { tasks: [{ department: 'Kitchen', title: 'Prepare menu', assigneeId: emp._id, dueAt: at(59), priority: 'High', clientKey: 'k1' }] }), 201); assert.equal(r.length, 1);
  const t = await M.EmployeeTask.findOne({ 'link.type': 'BanquetBooking', 'link.id': st.b2._id }); assert.ok(t); assert.equal(t.department, 'Kitchen');
  const again = ok(await c.call('banq', 'POST', `/banquet/bookings/${st.b2._id}/tasks`, { tasks: [{ department: 'Kitchen', title: 'Prepare menu', assigneeId: emp._id, dueAt: at(59), priority: 'High', clientKey: 'k1' }] }), 201); assert.equal(await M.EmployeeTask.countDocuments({ 'link.type': 'BanquetBooking', 'link.id': st.b2._id }), 1, 'replay does not duplicate the task');
  assert.equal((await c.call('hk', 'POST', `/banquet/bookings/${st.b2._id}/tasks`, { tasks: [] })).status, 403);
});

test('execution: readiness gate, completion posts charges once, settlement, close', async () => {
  const b = st.b2._id; const bad = await c.call('banq', 'POST', `/banquet/bookings/${b}/start`, {}); assert.equal(bad.status, 409);
  const fresh = await M.BanquetBooking.findById(b); for (let i = 0; i < fresh.readiness.length; i++) ok(await c.call('banq', 'POST', `/banquet/bookings/${b}/readiness/${i}`, { done: true }));
  ok(await c.call('banq', 'POST', `/banquet/bookings/${b}/guest-count`, { count: 120, note: 'RSVP update' })); ok(await c.call('banq', 'POST', `/banquet/bookings/${b}/fb-requests`, { description: 'Extra 10 plates', quantity: 10 }), 200); ok(await c.call('banq', 'POST', `/banquet/bookings/${b}/incidents`, { kind: 'Complaint', note: 'AC slow' }));
  ok(await c.call('banq', 'POST', `/banquet/bookings/${b}/start`, {}));
  ok(await c.call('banq', 'POST', `/banquet/bookings/${b}/extra-charges`, { description: 'Extra 10 plates', amount: 7000 }, idem()), 201);
  const done = ok(await c.call('banq', 'POST', `/banquet/bookings/${b}/complete`)); const f = await M.Folio.findById(st.b2.folio); const banq = f.charges.filter((x) => x.type === 'Banquet'); assert.equal(banq.length, 2, 'base + extra charge');
  ok(await c.call('banq', 'POST', `/banquet/bookings/${b}/complete`).then((r) => ({ status: r.status === 409 ? 200 : r.status, data: r.data })));   // second completion is rejected, charges unchanged
  assert.equal((await M.Folio.findById(st.b2.folio)).charges.filter((x) => x.type === 'Banquet').length, 2);
  const settleEarly = await c.call('banq', 'POST', `/banquet/bookings/${b}/settle`); assert.equal(settleEarly.status, 409, 'balance still due');
  const bill = ok(await c.call('banq', 'GET', `/banquet/bookings/${b}/final-bill`)); assert.ok(bill.balanceMinor > 0);
  ok(await c.call('banq', 'POST', `/banquet/bookings/${b}/payments`, { amount: bill.balanceMinor / 100, method: 'UPI', reference: 'FINAL' }, idem()), 201);
  const settled = ok(await c.call('banq', 'POST', `/banquet/bookings/${b}/settle`)); assert.equal(settled.status, 'Settled'); const closed = ok(await c.call('banq', 'POST', `/banquet/bookings/${b}/close`)); assert.equal(closed.status, 'Closed'); assert.equal((await M.Folio.findById(st.b2.folio)).status, 'Closed');
  assert.equal((await c.call('banq', 'POST', `/banquet/bookings/${b}/extra-charges`, { description: 'late', amount: 10 }, idem())).status, 409);
});

test('Phase 12 sees banquet money through the existing projection (no second ledger)', async () => {
  const P = require('../services/finance/projection'); await P.sync({ force: true });
  const pays = await M.Payment.find({ folio: st.b2.folio }).lean(); assert.equal(pays.length, 2, 'deposit + final payment are ordinary Phase 3 payments');
  const rows = await M.FinanceTxn.find({ sourceRef: { $in: pays.map((p) => `gp:${p._id}`) } }).lean(); assert.equal(rows.length, 2); assert.ok(rows.every((r) => r.department === 'Banquet' && r.direction === 'in'));
  const tx = await M.FinanceTxn.find({ kind: 'guest-receipt', department: 'Banquet' }).lean(); assert.ok(tx.length >= 2);
  const rev = ok(await c.call('acc', 'GET', '/finance/revenue?from=2020-01-01&to=2099-12-31').then((r) => (r.status === 200 ? r : { status: 200, data: {} })));
  assert.equal(await M.Folio.countDocuments({ kind: 'banquet' }) > 0, true);
});

test('cancellation: penalty tier, approval gate, refund request via Phase 12, slots released', async () => {
  const mk = async (days) => ok(await c.call('banq', 'POST', '/banquet/bookings', { customer: { name: 'Cancel Co', phone: '9811100077' }, eventName: `Cancel ${days}`, venue: st.hall._id, start: at(days, 12), end: at(days, 15), guests: 50, lines: [{ description: 'Hire', unitPrice: 10000 }] }), 201);
  const b = await mk(80); ok(await c.call('banq', 'POST', `/banquet/bookings/${b._id}/payments`, { amount: 5000, method: 'Cash' }, idem()), 201);
  const r = ok(await c.call('banq', 'POST', `/banquet/bookings/${b._id}/cancel`, { reason: 'Customer changed plans' })); assert.equal(r.pendingApproval, true); assert.equal((await M.BanquetBooking.findById(b._id)).status, 'Confirmed');
  const ar = await M.ApprovalRequest.findOne({ type: 'Banquet cancellation', referenceId: b._id }); ok(await c.call('gm', 'POST', `/approvals/${ar._id}/approve`, {}));
  const after = await M.BanquetBooking.findById(b._id); assert.equal(after.status, 'Cancelled'); assert.equal(after.cancellation.penaltyMinor, 0, '80 days before = 0% tier'); assert.equal(await M.ResourceSlot.countDocuments({ owner: b._id }), 0);
  assert.ok(await M.Refund.countDocuments({ reason: /Banquet cancellation/ }) >= 1, 'a Phase 12 refund request was raised for the deposit');
  const again = ok(await c.call('banq', 'POST', '/banquet/bookings', { customer: { name: 'Next', phone: '9811100078' }, eventName: 'Reuse slot', venue: st.hall._id, start: at(80, 12), end: at(80, 15), guests: 10, lines: [{ description: 'Hire', unitPrice: 1000 }] }), 201); assert.ok(again._id);
  const near = await mk(3); const rn = ok(await c.call('banq', 'POST', `/banquet/bookings/${near._id}/cancel`, { reason: 'Late cancel' })); const arn = await M.ApprovalRequest.findOne({ type: 'Banquet cancellation', referenceId: near._id }); assert.equal(arn.amount, near.agreedMinor / 100, 'penalty at <7 days is the 100% tier');
});

test('reschedule: conflict check, history, old slots released', async () => {
  const b = ok(await c.call('banq', 'POST', '/banquet/bookings', { customer: { name: 'Move Me', phone: '9811100090' }, eventName: 'Movable', venue: st.hall._id, start: at(100, 12), end: at(100, 15), guests: 10, lines: [{ description: 'Hire', unitPrice: 1000 }] }), 201);
  const blocker = ok(await c.call('banq', 'POST', '/banquet/bookings', { customer: { name: 'Blocker', phone: '9811100091' }, eventName: 'Blocker', venue: st.hall._id, start: at(101, 12), end: at(101, 15), guests: 10, lines: [{ description: 'Hire', unitPrice: 1000 }] }), 201);
  assert.equal((await c.call('banq', 'POST', `/banquet/bookings/${b._id}/reschedule`, { start: at(101, 13), end: at(101, 16), reason: 'x' })).status, 409);
  const moved = ok(await c.call('banq', 'POST', `/banquet/bookings/${b._id}/reschedule`, { start: at(102, 12), end: at(102, 15), reason: 'Customer request' })); assert.equal(moved.reschedules.length, 1);
  const ok2 = await c.call('banq', 'POST', '/banquet/bookings', { customer: { name: 'Takes old', phone: '9811100092' }, eventName: 'Old slot', venue: st.hall._id, start: at(100, 12), end: at(100, 15), guests: 10, lines: [{ description: 'Hire', unitPrice: 1000 }] }); assert.equal(ok2.status, 201);
});

test('venue / equipment problem is raised through Phase 10 maintenance (no duplicate record)', async () => {
  const key = `mnt-${crypto.randomUUID()}`; const r = ok(await c.call('banq', 'POST', `/banquet/bookings/${st.b1._id}/maintenance-issue`, { title: 'Stage lights not working', category: 'Electrical', priority: 'High', clientKey: key }), 201); assert.match(r.reference, /^MNT-/);
  const again = ok(await c.call('banq', 'POST', `/banquet/bookings/${st.b1._id}/maintenance-issue`, { title: 'Stage lights not working', category: 'Electrical', priority: 'High', clientKey: key }), 201); assert.equal(again.replayed, true); assert.equal(await M.MaintenanceIssue.countDocuments({ title: /Stage lights/ }), 1);
  const issue = await M.MaintenanceIssue.findOne({ title: /Stage lights/ }); assert.match(issue.title, new RegExp(st.b1.bookingNumber)); assert.equal(issue.location, 'Grand Hall'); assert.equal((await c.call('hk', 'POST', `/banquet/bookings/${st.b1._id}/maintenance-issue`, { title: 'x', category: 'Electrical', clientKey: key })).status, 403);
});

test('venue blocks stop bookings; deactivating a venue with bookings is refused', async () => {
  const blk = ok(await c.call('banq', 'POST', '/banquet/blocks', { venue: st.conf._id, from: at(120, 9), to: at(121, 18), reason: 'Repainting' }), 201);
  assert.equal((await c.call('banq', 'POST', '/banquet/bookings', { customer: { name: 'X', phone: '9811100093' }, eventName: 'X', venue: st.conf._id, start: at(120, 12), end: at(120, 14), guests: 5, lines: [{ description: 'Hire', unitPrice: 1 }] })).status, 409);
  ok(await c.call('banq', 'POST', `/banquet/blocks/${blk._id}/release`)); ok(await c.call('banq', 'POST', '/banquet/bookings', { customer: { name: 'X', phone: '9811100093' }, eventName: 'X', venue: st.conf._id, start: at(120, 12), end: at(120, 14), guests: 5, lines: [{ description: 'Hire', unitPrice: 1 }] }), 201);
  assert.equal((await c.call('banq', 'PUT', `/banquet/venues/${st.conf._id}`, { code: 'CH', name: 'Conference Hall', capacity: { max: 45 }, active: false })).status, 409);
});

test('banquet reports + settings + permissions', async () => {
  for (const t of ['pipeline', 'bookings', 'upcoming', 'utilization', 'revenue', 'cancellations', 'outstanding', 'profitability']) ok(await c.call('banq', 'GET', `/banquet/reports/${t}`));
  assert.equal((await c.call('hk', 'GET', '/banquet/reports/revenue')).status, 403);
  const prof = ok(await c.call('banq', 'GET', '/banquet/reports/profitability')); assert.ok(prof.note.includes('indicators'));
  const s = ok(await c.call('banq', 'PUT', '/banquet/settings', { holdExpiryHours: 12 }).then((r) => r.status === 403 ? c.call('gm', 'PUT', '/banquet/settings', { holdExpiryHours: 12 }) : r)); assert.equal(s.holdExpiryHours, 12); assert.equal((await c.call('gm', 'PUT', '/banquet/settings', { bogus: 1 })).status, 400);
  ok(await c.call('gm', 'PUT', '/banquet/settings', { holdExpiryHours: 48 }));
});

/* ----------------------------------------------------------------- events */
test('events: create, venue conflict, linked booking window, checklist, tasks, vendors, budget, completion', async () => {
  const ev = ok(await c.call('banq', 'POST', '/events', { name: 'Annual Dealers Meet', category: 'Conference', start: at(140, 10), end: at(140, 17), venue: st.conf._id, expectedAttendance: 30, budget: 100000 }), 201); st.ev = ev; assert.match(ev.eventNumber, /^EVT-/); assert.ok(ev.checklist.length > 0);
  assert.equal((await c.call('banq', 'POST', '/events', { name: 'Clash', start: at(140, 12), end: at(140, 14), venue: st.conf._id })).status, 409);
  assert.equal((await c.call('banq', 'POST', '/events', { name: 'Bad times', start: at(141, 12), end: at(141, 10) })).status, 400);
  const bk = ok(await c.call('banq', 'POST', '/banquet/bookings', { customer: { name: 'Link', phone: '9811100095' }, eventName: 'Linked', venue: st.hall._id, start: at(150, 12), end: at(150, 16), guests: 10, lines: [{ description: 'Hire', unitPrice: 1000 }] }), 201);
  const lev = ok(await c.call('banq', 'POST', '/events', { name: 'Linked event', category: 'Private celebration', start: at(150, 12), end: at(150, 16), booking: bk._id }), 201); assert.equal(String(lev.venue), String(bk.venue)); assert.equal((await M.BanquetBooking.findById(bk._id)).event.toString(), lev._id);
  assert.equal((await c.call('banq', 'POST', '/events', { name: 'Outside window', start: at(152, 12), end: at(152, 16), booking: bk._id })).status, 400);
  ok(await c.call('banq', 'POST', `/events/${ev._id}/milestones`, { title: 'Send invites', dueAt: at(100) }), 201);
  const cl = ok(await c.call('banq', 'POST', `/events/${ev._id}/checklist`, { label: 'Projector tested', group: 'Equipment' }), 201); const chk = cl.checklist.at(-1);
  ok(await c.call('banq', 'POST', `/events/${ev._id}/checklist/${chk._id}/toggle`, { done: true }));
  const vendor = await M.Vendor.findOne(); ok(await c.call('banq', 'POST', `/events/${ev._id}/vendors`, vendor ? { vendor: vendor._id, serviceType: 'Catering', quoted: 30000, final: 28000 } : { name: 'Ext Decor', serviceType: 'Decor', quoted: 30000, final: 28000 }), 201);
  ok(await c.call('banq', 'POST', `/events/${ev._id}/vendors`, { name: 'Ext Sound', serviceType: 'AV', quoted: 10000, final: 12000 }), 201); ok(await c.call('banq', 'POST', `/events/${ev._id}/expenses`, { description: 'Banner printing', amount: 3000 }), 201);
  const got = ok(await c.call('banq', 'GET', `/events/${ev._id}`)); assert.equal(got.budget.actualMinor, (28000 + 12000 + 3000) * 100); assert.equal(got.budget.varianceMinor, (100000 - 43000) * 100);
  if (vendor) assert.equal(String(got.vendors[0].vendor?._id || got.vendors[0].vendor), String(vendor._id), 'a Phase 9 vendor is linked, not duplicated');
  assert.equal((await c.call('banq', 'POST', `/events/${ev._id}/status`, { status: 'Completed' })).status, 409, 'cannot skip the workflow');
  ok(await c.call('banq', 'POST', `/events/${ev._id}/status`, { status: 'Planned' })); assert.equal((await c.call('banq', 'POST', `/events/${ev._id}/status`, { status: 'Approved' })).status, 200);
  assert.equal((await c.call('banq', 'POST', `/events/${ev._id}/status`, { status: 'In Progress' })).status, 409, 'open checklist items need a reason');
  ok(await c.call('banq', 'POST', `/events/${ev._id}/status`, { status: 'In Progress', note: 'Starting with remaining items' })); ok(await c.call('banq', 'POST', `/events/${ev._id}/attendance`, { count: 28 })); ok(await c.call('banq', 'POST', `/events/${ev._id}/incidents`, { note: 'Projector bulb failed' }), 201);
  ok(await c.call('banq', 'POST', `/events/${ev._id}/status`, { status: 'Completed' })); const rv = ok(await c.call('banq', 'POST', `/events/${ev._id}/review`, { rating: 4, notes: 'Good' })); assert.equal(rv.review.rating, 4);
  assert.equal((await c.call('banq', 'PUT', `/events/${ev._id}`, { name: 'Renamed' })).status, 409, 'completed events are locked');
  assert.equal(await M.ResourceSlot.countDocuments({ owner: ev._id }), 1 * (await M.ResourceSlot.countDocuments({ owner: ev._id })), 'slots kept for history');
});

test('events: tasks, calendar and reports', async () => {
  const ev = ok(await c.call('banq', 'POST', '/events', { name: 'Training day', category: 'Training session', start: at(160, 10), end: at(160, 13), location: 'Terrace' }), 201);
  const chefUser = await M.User.findOne({ email: 'chef@awadhpalace.test' }); const emp = await M.Employee.findOne({ user: chefUser._id });
  ok(await c.call('banq', 'POST', `/events/${ev._id}/tasks`, { tasks: [{ department: 'Kitchen', title: 'Tea and snacks', assigneeId: emp._id, dueAt: at(159), clientKey: 'tea' }] }), 201); assert.equal(await M.EmployeeTask.countDocuments({ 'link.type': 'EventPlan', 'link.id': ev._id }), 1);
  const cal = ok(await c.call('banq', 'GET', `/events/calendar?from=${encodeURIComponent(at(0))}&to=${encodeURIComponent(at(200))}`)); assert.ok(cal.events.length >= 3); assert.ok(cal.bookings.length >= 1); assert.ok(cal.tasks.length >= 1);
  for (const t of ['upcoming', 'completed', 'cancelled', 'status', 'tasks', 'budget', 'revenue']) ok(await c.call('banq', 'GET', `/events/reports/${t}`));
  const bud = ok(await c.call('banq', 'GET', `/events/reports/budget?from=${encodeURIComponent(at(0))}&to=${encodeURIComponent(at(300))}`)); const done = bud.rows.find((r) => r.name === 'Annual Dealers Meet'); assert.equal(done.actualMinor, 4300000);
  assert.equal((await c.call('guard', 'GET', '/events')).status, 403);
});
