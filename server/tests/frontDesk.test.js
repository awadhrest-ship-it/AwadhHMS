const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot, ymd } = require('./helpers');
let c; let M; let cat; let guest;
before(async () => {
  c = await boot({ owner: 'owner@awadhpalace.test', fom: 'fom@awadhpalace.test', rec: 'reception@awadhpalace.test' });
  M = require('../models');
  cat = await M.RoomCategory.findOne().sort({ basePrice: 1 });
  guest = (await M.Guest.findOne({ blacklist: { $ne: true } }))._id;
});
after(() => c.close());
const book = (from, to, extra = {}) => c.call('rec', 'POST', '/reservations', { guest: String(guest), roomCategory: String(cat._id), checkIn: ymd(from), checkOut: ymd(to), adults: 1, status: 'Confirmed', ...extra });
const freeFor = async (from, to) => (await c.call('rec', 'GET', `/rooms/category-availability?checkIn=${ymd(from)}&checkOut=${ymd(to)}`)).data.find((x) => x._id === String(cat._id)).free;

test('a category can be booked without a room, but never more often than it has rooms', async () => {
  const n = await freeFor(40, 42); assert.ok(n > 0);
  for (let i = 0; i < n; i += 1) assert.equal((await book(40, 42)).status, 201);
  assert.equal(await freeFor(40, 42), 0);
  assert.equal((await book(40, 42)).status, 409);
  assert.equal((await book(42, 43)).status, 201);
});

test('check-in time, discounts with approval, payment corrections, invoice and check-out', async () => {
  const made = await book(0, 2, { advanceAmount: 500, advanceMethod: 'Card' }); assert.equal(made.status, 201);
  const id = made.data._id; assert.ok(!made.data.room);
  const free = (await c.call('rec', 'GET', `/rooms/availability?checkIn=${ymd(0)}&checkOut=${ymd(2)}`)).data;
  const room = free.find((r) => r.category._id === String(cat._id) && ['Available', 'Vacant & Clean'].includes(r.status));
  const go = (checkedInAt) => c.call('rec', 'POST', `/reservations/${id}/check-in`, { room: room._id, idVerified: true, checkedInAt });
  assert.equal((await go(`${ymd(1)}T10:00:00+05:30`)).status, 400);
  assert.equal((await go(`${ymd(-1)}T10:00:00+05:30`)).status, 400);
  const at = new Date(`${ymd(0)}T00:01:00+05:30`).toISOString();
  const inRes = await go(at); assert.equal(inRes.status, 200); assert.equal(inRes.data.checkedInAt, at);
  const fid = inRes.data.folio._id;
  const bill = async () => (await c.call('owner', 'GET', `/bills/${fid}`)).data;
  const start = (await bill()).outstanding;

  const d = { amount: 100, reason: 'Loyal guest' };
  assert.equal((await c.call('rec', 'POST', `/bills/${fid}/discounts`, d)).status, 403);
  const asked = await c.call('fom', 'POST', `/bills/${fid}/discounts`, d); assert.equal(asked.status, 202);
  assert.equal((await bill()).outstanding, start);
  assert.equal((await c.call('rec', 'POST', `/reservations/${id}/check-out`, { allowOutstanding: true })).status, 409);
  const ar = await M.ApprovalRequest.findOne({ referenceId: fid, status: 'Pending' });
  assert.equal((await c.call('owner', 'POST', `/approvals/${ar._id}/approve`, {})).status, 200);
  assert.equal((await bill()).outstanding, start - 100);
  const line = (await bill()).charges.find((x) => x.type === 'Discount');
  assert.equal((await c.call('owner', 'PUT', `/bills/${fid}/discounts/${line._id}`, { amount: 150, reason: 'Manager offer' })).status, 200);
  assert.equal((await bill()).outstanding, start - 150);
  assert.equal((await c.call('owner', 'POST', `/bills/${fid}/discounts`, { amount: start + 1, reason: 'too much' })).status, 400);
  assert.equal((await c.call('owner', 'DELETE', `/bills/${fid}/discounts/${line._id}`)).status, 200);

  const pay = (await bill()).payments[0];
  const edit = { amount: 700, method: 'UPI', reason: 'Typed wrong' };
  assert.equal((await c.call('rec', 'PUT', `/bills/${fid}/payments/${pay._id}`, edit)).status, 403);
  await c.call('owner', 'GET', '/finance/payments');                       // project into finance first
  assert.equal((await c.call('fom', 'PUT', `/bills/${fid}/payments/${pay._id}`, edit)).status, 200);
  assert.equal((await bill()).totalPaid, 700);
  const txn = await M.FinanceTxn.findOne({ sourceRef: `gp:${pay._id}` });
  if (txn) assert.equal(txn.amountMinor, 70000);
  const pdf = await c.raw('rec', 'GET', `/bills/${fid}/invoice`);
  assert.equal(pdf.status, 200); assert.ok(pdf.text.startsWith('%PDF'));
  // cash that was counted in a closed cashier shift is locked
  const cash = await c.call('rec', 'POST', `/bills/${fid}/payment`, { amount: 50, method: 'Cash' }); assert.equal(cash.status, 201);
  const taken = await M.Payment.findOne({ folio: fid, method: 'Cash' });
  await M.CashierShift.collection.insertOne({ shiftNumber: 'T-1', cashier: taken.receivedBy, status: 'Closed', openKey: 't-1', openedAt: new Date(taken.receivedAt - 6e4), closing: { closedAt: new Date(+taken.receivedAt + 6e4) } });
  assert.equal((await c.call('owner', 'DELETE', `/bills/${fid}/payments/${taken._id}`, { reason: 'Entered twice' })).status, 409);
  await M.CashierShift.collection.deleteMany({ shiftNumber: 'T-1' }); await M.Payment.deleteOne({ _id: taken._id });
  assert.equal((await c.call('fom', 'DELETE', `/bills/${fid}/payments/${pay._id}`, { reason: 'Entered twice' })).status, 200);
  assert.equal((await bill()).totalPaid, 0);
  assert.equal(await M.FinanceTxn.countDocuments({ sourceRef: `gp:${pay._id}` }), 0);
  assert.equal((await c.call('rec', 'POST', `/reservations/${id}/check-out`, { allowOutstanding: true })).status, 200);
  assert.equal((await c.call('owner', 'POST', `/bills/${fid}/discounts`, d)).status, 409);
});