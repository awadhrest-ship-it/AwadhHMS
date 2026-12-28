const test = require('node:test');
const assert = require('node:assert/strict');
const helpers = require('./helpers');
const { R } = require('../services/reportCenter');

let ctx;
test.before(async () => {
  ctx = await helpers.boot({ owner: 'owner@awadhpalace.test', gm: 'gm@awadhpalace.test', s1: 'hkstaff1@awadhpalace.test', sup: 'supervisor@awadhpalace.test', tech: 'technician1@awadhpalace.test', kitchen: 'kitchen@awadhpalace.test' });
});
test.after(async () => { ctx.server.close(); await require('mongoose').disconnect(); });

test('owner can run all 36 reports and their PDFs', async () => {
  assert.equal(Object.keys(R).length, 36);
  const failures = [];
  for (const key of Object.keys(R)) {
    const r = await ctx.call('owner', 'GET', `/report-center/${key}`);
    if (r.status !== 200) { failures.push(`${key}: ${r.status} ${r.message}`); continue; }
    const pdf = await fetch(`${ctx.base}/api/report-center/${key}?format=pdf`, { headers: { Authorization: `Bearer ${ctx.tokens.owner}` } });
    const body = Buffer.from(await pdf.arrayBuffer());
    if (pdf.status !== 200 || body.subarray(0, 4).toString() !== '%PDF') failures.push(`${key}: PDF ${pdf.status}`);
  }
  assert.deepEqual(failures, []);
});
test('PDF exports are audit logged', async () => {
  const M = require('../models');
  assert.equal(await M.AuditLog.countDocuments({ action: 'export', module: 'Reports' }), 36);
});
test('report rows filter and paginate on the server', async () => {
  const get = (q) => ctx.call('owner', 'GET', `/report-center/room-status${q}`);
  const all = (await get('')).data.tables[0];
  assert.ok(all.totalRows > 0 && all.rows.length <= 50);
  const one = (await get(`?column=room&value=${all.rows[0].room}`)).data.tables[0];
  assert.ok(one.rows.every((r) => String(r.room).includes(String(all.rows[0].room))));
  assert.equal((await get('?column=secret&value=x')).status, 400);
  assert.equal((await get('?page=999')).data.tables[0].rows.length, 0);
});
test('owner dashboard is owner-only', async () => {
  const mine = await ctx.call('owner', 'GET', '/owner-dashboard');
  assert.equal(mine.status, 200, mine.message);
  assert.equal((await ctx.call('gm', 'GET', '/owner-dashboard')).status, 403);
});
test('bad dates, unknown report and no token are refused', async () => {
  assert.equal((await ctx.call('owner', 'GET', '/report-center/occupancy?from=2026-02-02&to=2026-01-01')).status, 400);
  assert.equal((await ctx.call('owner', 'GET', '/report-center/constructor')).status, 404);
  assert.equal((await ctx.call(null, 'GET', '/report-center/occupancy')).status, 401);
});

test('totals match known records', async () => {
  const M = require('../models');
  const { todayStr, toDate } = require('../utils/dates');
  const oid = () => new (require('mongoose').Types.ObjectId)();
  const get = async (path) => { const r = await ctx.call('owner', 'GET', path); assert.equal(r.status, 200, r.message); return r.data; };
  const summary = async (key) => Object.fromEntries((await get(`/report-center/${key}?from=2025-03-01&to=2025-03-02`)).summary);
  const before = await get('/owner-dashboard');

  await M.Reservation.collection.insertOne({ reservationNumber: 'T15', guest: oid(), checkIn: toDate('2025-03-01'), checkOut: toDate('2025-03-03'), status: 'Checked Out' });
  const charge = (iso, type, amount) => ({ _id: oid(), type, amount, date: new Date(iso) });
  await M.Folio.collection.insertOne({ folioNumber: 'T15', charges: [
    charge('2025-02-28T19:00:00Z', 'Room', 2000), charge('2025-03-02T10:00:00Z', 'Room', 2000), // first is 1 March IST
    charge('2025-03-02T19:00:00Z', 'Room', 999), charge('2025-03-01T10:00:00Z', 'Extra Bed', 500)] });
  const sellable = (await M.Room.find({ active: true }).lean()).filter((r) => require('../config/permissions').SELLABLE_STATUSES.includes(r.status)).length;

  assert.equal((await summary('room-revenue'))['total amount'], 4000);
  assert.equal((await summary('average-room-rate')).result, 2000);
  assert.equal((await summary('revpar')).result, Math.round((4000 / (sellable * 2)) * 100) / 100);

  const bill = { status: 'Final', settlement: 'Paid', finalisedAt: new Date(), totalMinor: 90000, totals: { gross: 1000, discount: 100, net: 900, total: 900 } };
  await M.RestaurantBill.collection.insertMany([{ ...bill, billNumber: 'T15a' }, { ...bill, billNumber: 'T15b', status: 'Cancelled' }]);
  await M.Expense.collection.insertOne({ expenseNumber: 'T15', status: 'Paid', amountMinor: 12345, expenseDate: toDate(todayStr()) });
  const after = await get('/owner-dashboard');
  assert.equal(after.restaurantSales - before.restaurantSales, 900);
  assert.equal(Math.round((after.expenses - before.expenses) * 100), 12345);
  const discounts = Object.fromEntries((await get(`/report-center/discounts?from=${todayStr()}&to=${todayStr()}`)).summary);
  assert.equal(discounts.discount, 100);
});

test('banquet food consumes stock once', async () => {
  const M = require('../models');
  const stock = require('../services/inventory/stock');
  const oid = () => new (require('mongoose').Types.ObjectId)();
  const user = await M.User.findOne({ email: 'owner@awadhpalace.test' }).populate('role');
  const item = await M.InventoryItem.findOne({ active: true });
  await stock.postMovement({ user, headers: {}, get: () => undefined }, { type: 'Stock In', trusted: true, lines: [{ item: item._id, quantity: 100, unit: item.baseUnit, toDepartment: 'Kitchen', unitPrice: 1, expiryDate: '2028-12-31' }] });
  const menuItem = oid();
  await M.Recipe.collection.insertOne({ menuItem, name: 'T15 dish', active: true, version: 1, yield: { quantity: 1 }, ingredients: [{ item: item._id, quantity: 2, unit: item.baseUnit }] });
  const booking = oid();
  await M.BanquetBooking.collection.insertOne({ _id: booking, bookingNumber: 'T15', status: 'Confirmed' });
  const listed = (await ctx.call('owner', 'GET', '/banquet/bookings')).data;
  const rows = Array.isArray(listed) ? listed : listed?.items || listed?.rows || [];
  assert.ok(rows.some((b) => String(b._id) === String(booking)), `screen can read bookings, got ${Object.keys(listed || {})}`);
  const send = () => ctx.call('owner', 'POST', `/banquet-consumption/${booking}`, { dishes: [{ menuItem: String(menuItem), portions: 3 }] });
  const movements = () => M.StockMovement.countDocuments({ idempotencyKey: `banquet-consume:${booking}` });

  assert.equal((await send()).status, 409);
  await M.BanquetBooking.collection.updateOne({ _id: booking }, { $set: { status: 'Completed' } });
  const first = await send(); assert.equal(first.status, 200, first.message);
  const second = await send(); assert.equal(second.status, 200, second.message);
  assert.equal(await movements(), 1);
  const posted = await M.StockMovement.findOne({ idempotencyKey: `banquet-consume:${booking}` }).lean();
  assert.equal(posted.lines.length, 1);
  const cost = (await ctx.call('owner', 'GET', '/kitchen/consumption/food-cost')).data.banquet;
  assert.equal(cost.events, 1);
  assert.equal(cost.foodCost, Math.round(posted.ops.filter((o) => o.kind === 'dec').reduce((t, o) => t + (o.qtyQ / require('../services/inventory/units').SCALE) * (o.unitCost || 0), 0) * 100) / 100);
  assert.ok(cost.foodCost > 0);
});

test('workflow: booking -> check-in -> checkout -> cleaning -> inspection -> room released', async () => {
  const M = require('../models');
  const { todayStr, addDays, toDate } = require('../utils/dates');
  const ymd = (n) => addDays(toDate(todayStr()), n).toISOString().slice(0, 10);
  const ok = async (who, method, path, body) => { const r = await ctx.call(who, method, path, body); assert.ok(r.status < 300, `${method} ${path}: ${r.status} ${r.message}`); return r.data; };
  const room = await M.Room.findOne({ active: true, status: { $in: ['Available', 'Vacant & Clean'] } });
  const guest = await M.Guest.findOne();
  const roomStatus = async () => (await M.Room.findById(room._id)).status;

  const res = await ok('owner', 'POST', '/reservations', { guest: String(guest._id), room: String(room._id), checkIn: ymd(0), checkOut: ymd(1), adults: 1 });
  await ok('owner', 'POST', `/reservations/${res._id}/check-in`, { idVerified: true });
  assert.equal(await roomStatus(), 'Occupied');
  await ok('owner', 'POST', `/reservations/${res._id}/check-out`, { allowOutstanding: true });
  assert.equal(await roomStatus(), 'Vacant & Dirty');
  assert.ok((await ctx.call('owner', 'POST', `/reservations/${res._id}/check-out`, { allowOutstanding: true })).status >= 400, 'second checkout refused');

  const tasks = await M.HousekeepingTask.find({ room: room._id }).lean();
  assert.equal(tasks.length, 1, 'exactly one cleaning task');
  const id = String(tasks[0]._id);
  const cleaner = await M.User.findOne({ email: 'hkstaff1@awadhpalace.test' });
  await ok('owner', 'POST', `/housekeeping/tasks/${id}/assign`, { userId: String(cleaner._id) });
  const started = await ok('s1', 'POST', `/housekeeping/tasks/${id}/start`);
  assert.equal(await roomStatus(), 'Cleaning in Progress');
  for (const it of started.checklist) await ok('s1', 'PATCH', `/housekeeping/tasks/${id}/checklist/${it._id}`, { done: true });
  await ok('s1', 'POST', `/housekeeping/tasks/${id}/submit`);
  assert.equal(await roomStatus(), 'Inspection Pending');
  assert.equal((await ctx.call('s1', 'POST', `/housekeeping/tasks/${id}/inspect`, { result: 'Approved' })).status, 403, 'cleaner cannot inspect');
  await ok('sup', 'POST', `/housekeeping/tasks/${id}/inspect`, { result: 'Approved' });
  assert.ok(['Available', 'Vacant & Clean'].includes(await roomStatus()));
  assert.ok(await M.AuditLog.countDocuments({ entityId: res._id }) > 0, 'booking has audit history');
});

test('available rooms on dashboard and report match the room records', async () => {
  const M = require('../models');
  await M.Room.updateOne({ active: true }, { $set: { status: 'Vacant & Clean' } });
  const expected = await M.Room.countDocuments({ active: true, status: { $in: ['Available', 'Vacant & Clean'] } });
  assert.equal((await ctx.call('owner', 'GET', '/owner-dashboard')).data.availableRooms, expected);
  assert.equal((await ctx.call('owner', 'GET', '/report-center/available-rooms')).data.tables[0].rows.length, expected);
});

test('workflow: room service -> kitchen -> guest folio -> recipe stock, each once', async () => {
  const M = require('../models');
  const stock = require('../services/inventory/stock');
  const { todayStr, addDays, toDate } = require('../utils/dates');
  const ymd = (n) => addDays(toDate(todayStr()), n).toISOString().slice(0, 10);
  const ok = async (method, path, body, headers) => { const r = await ctx.call('owner', method, path, body, headers); assert.ok(r.status < 300, `${method} ${path}: ${r.status} ${r.message}`); return r.data; };

  const room = await M.Room.findOne({ active: true, status: { $in: ['Available', 'Vacant & Clean'] } });
  const guest = await M.Guest.findOne();
  const res = await ok('POST', '/reservations', { guest: String(guest._id), room: String(room._id), checkIn: ymd(0), checkOut: ymd(1), adults: 1 });
  await ok('POST', `/reservations/${res._id}/check-in`, { idVerified: true });

  const dish = await M.MenuItem.findOne({ code: 'MC01' });
  const item = await M.InventoryItem.findOne({ active: true });
  const user = await M.User.findOne({ email: 'owner@awadhpalace.test' }).populate('role');
  await stock.postMovement({ user, headers: {}, get: () => undefined }, { type: 'Stock In', trusted: true, lines: [{ item: item._id, quantity: 50, unit: item.baseUnit, toDepartment: 'Kitchen', unitPrice: 1, expiryDate: '2028-12-31' }] });
  await M.Recipe.deleteMany({ menuItem: dish._id });
  await M.Recipe.collection.insertOne({ menuItem: dish._id, name: dish.name, active: true, version: 1, yield: { quantity: 1 }, ingredients: [{ item: item._id, quantity: 2, unit: item.baseUnit }] });

  const before = await M.StockMovement.countDocuments({ type: 'Consumption' });
  const order = await ok('POST', '/restaurant/orders', { type: 'Room Service', stayReservation: res._id, roomNumber: room.roomNumber, items: [{ menuItem: String(dish._id), quantity: 1 }] }, { 'Idempotency-Key': 'phase15-room-service' });
  const sent = await ok('POST', `/restaurant/orders/${order._id}/send`).catch((e) => { throw e; });
  const tickets = await M.KitchenTicket.find({ order: order._id }).lean();
  assert.ok(sent && tickets.length >= 1, 'kitchen ticket created');
  for (const t of tickets) for (const status of ['Preparing', 'Ready']) await ok('POST', `/restaurant/tickets/${t._id}/status`, { status });
  await ok('POST', `/restaurant/orders/${order._id}/serve`);
  const [bill] = await ok('POST', `/restaurant/orders/${order._id}/bills`, {});
  assert.equal(await M.StockMovement.countDocuments({ type: 'Consumption' }), before, 'nothing consumed before billing');
  await ok('POST', `/restaurant/bills/${bill._id}/finalise`);
  await ok('POST', `/restaurant/bills/${bill._id}/finalise`);

  const folio = await M.Folio.findOne({ reservation: res._id }).lean();
  const posted = folio.charges.filter((c) => String(c.sourceId) === String(bill._id));
  assert.equal(Math.round(posted.reduce((s, c) => s + c.amount, 0) * 100), Math.round(bill.totals.total * 100));
  assert.equal(await M.StockMovement.countDocuments({ type: 'Consumption' }), before + 1, 'stock consumed exactly once');
});

test('workflow: cashier shortage reaches the dashboard and the cashier report', async () => {
  const key = (k) => ({ 'Idempotency-Key': k });
  const before = (await ctx.call('owner', 'GET', '/owner-dashboard')).data.cashMismatch.shortageMinor;
  const counters = await ctx.call('owner', 'GET', '/finance/cash/counters');
  const opened = await ctx.call('owner', 'POST', '/finance/cash/shifts', { counter: String(counters.data[0]._id), openingAmount: 1000, label: 'Morning' }, key('phase15-open'));
  assert.equal(opened.status, 201, opened.message);
  const closed = await ctx.call('owner', 'POST', `/finance/cash/shifts/${opened.data._id}/close`, { countedAmount: 950, reason: 'Short by fifty', notes: 'Short by fifty' }, key('phase15-close'));
  assert.equal(closed.status, 200, closed.message);
  const after = (await ctx.call('owner', 'GET', '/owner-dashboard')).data.cashMismatch.shortageMinor;
  assert.equal(after - before, 5000);
  const report = await ctx.call('owner', 'GET', '/report-center/cashier-closing');
  assert.ok(report.data.tables.some((t) => t.rows.length > 0), 'closing listed in the report');
});

test('a guest payment raises revenue and lowers pending by the same amount', async () => {
  const M = require('../models');
  const { todayStr, addDays, toDate } = require('../utils/dates');
  const ymd = (n) => addDays(toDate(todayStr()), n).toISOString().slice(0, 10);
  const snap = async () => { const d = (await ctx.call('owner', 'GET', '/owner-dashboard')).data; const p = d.pendingPayments; return { revenue: d.todayRevenue, month: d.monthlyRevenue, pending: p.guestFolioMinor + p.restaurantBillsMinor + p.receivablesMinor }; };

  const room = await M.Room.findOne({ active: true, status: { $in: ['Available', 'Vacant & Clean'] } });
  const guest = await M.Guest.findOne();
  const res = await ctx.call('owner', 'POST', '/reservations', { guest: String(guest._id), room: String(room._id), checkIn: ymd(0), checkOut: ymd(1), adults: 1 });
  assert.equal(res.status, 201, res.message);
  assert.equal((await ctx.call('owner', 'POST', `/reservations/${res.data._id}/check-in`, { idVerified: true })).status, 200);
  const folio = await M.Folio.findOne({ reservation: res.data._id }).lean();
  assert.ok(folio.outstanding >= 100, 'the stay has a balance to pay');

  const before = await snap();
  const paid = await ctx.call('owner', 'POST', `/bills/${folio._id}/payment`, { amount: 100, method: 'UPI' });
  assert.ok(paid.status < 300, paid.message);
  const after = await snap();
  assert.equal(Math.round((after.revenue - before.revenue) * 100), 10000);
  assert.equal(Math.round((after.month - before.month) * 100), 10000);
  assert.equal(before.pending - after.pending, 10000);
});

test('workflow: night audit posts room charges once, completes and reports', async () => {
  const M = require('../models');
  const { todayStr } = require('../utils/dates');
  const d = todayStr(), at = `/night-audit/audits`;
  const started = await ctx.call('owner', 'POST', at, { businessDate: d });
  assert.ok(started.status < 300, started.message);
  const nightly = async () => (await M.Folio.find().lean()).flatMap((f) => f.charges).filter((c) => c.source === 'night-audit').length;
  const first = await ctx.call('owner', 'POST', `${at}/${d}/room-charges`);
  assert.ok(first.status < 300, first.message);
  const count = await nightly();
  await ctx.call('owner', 'POST', `${at}/${d}/room-charges`);
  assert.equal(await nightly(), count, 'a repeat run adds no charges');
  for (const step of ['occupancy', 'cashier', 'payments']) await ctx.call('owner', 'POST', `${at}/${d}/verify/${step}`, {});
  const done = await ctx.call('owner', 'POST', `${at}/${d}/complete`, { notes: 'Phase 15 test', acknowledgeDiscrepancies: true, acknowledge: true, reason: 'Phase 15 test' });
  assert.equal(done.status, 200, done.message);
  assert.match(done.data.audit.status, /^Completed/);
});

test('workflow: urgent room fault -> technician -> spare part -> verification -> room restored', async () => {
  const M = require('../models');
  const stock = require('../services/inventory/stock');
  const ok = async (method, path, body, headers) => { const r = await ctx.call('owner', method, path, body, headers); assert.ok(r.status < 300, `${method} ${path}: ${r.status} ${r.message}`); return r.data; };
  const room = await M.Room.findOne({ active: true, status: 'Available' });
  const items = await M.InventoryItem.find({ active: true }).populate('category', 'name');
  const item = items.find((x) => /maintenance/i.test(x.category?.name));
  assert.ok(item, 'a maintenance part exists');
  const user = await M.User.findOne({ email: 'owner@awadhpalace.test' }).populate('role');
  await stock.postMovement({ user, headers: {}, get: () => undefined }, { type: 'Stock In', trusted: true, lines: [{ item: item._id, quantity: 10, unit: item.baseUnit, toDepartment: 'Maintenance', unitPrice: 1, expiryDate: '2028-12-31' }] });
  const notes = await M.Notification.countDocuments();

  const raw = await ctx.call('owner', 'POST', '/maintenance/issues', { clientKey: 'phase15-fault-1', priority: 'Critical', urgent: true, category: 'Electrical', title: 'Phase 15 fault', room: String(room._id), roomImpact: { status: 'Out of Order', reason: 'Phase 15 test' } }); if (raw.status >= 300) console.log('ISSUE', JSON.stringify(raw));
  const created = raw.data;
  assert.equal((await M.Room.findById(room._id)).status, 'Out of Order');
  const issue = created.issue || created;
  assert.ok(await M.Notification.countDocuments() > notes, 'urgent alert raised');
  const tech = await M.User.findOne({ email: 'technician1@awadhpalace.test' });
  await ok('POST', `/maintenance/issues/${issue._id}/assign`, { userId: String(tech._id) });
  assert.equal((await ctx.call('tech', 'POST', `/maintenance/issues/${issue._id}/start`)).status, 200);
  const part = { item: String(item._id), quantity: 1 }, key = { 'Idempotency-Key': 'phase15-part' };
  { const r = await ctx.call('tech', 'POST', `/maintenance/issues/${issue._id}/parts`, part, key); assert.ok(r.status < 300, r.message); }
  const moved = await M.StockMovement.countDocuments();
  { const r = await ctx.call('tech', 'POST', `/maintenance/issues/${issue._id}/parts`, part, key); assert.ok(r.status < 300, r.message); }
  assert.equal(await M.StockMovement.countDocuments(), moved, 'repeat does not deduct again');
  assert.ok((await ctx.call('tech', 'PUT', `/maintenance/issues/${issue._id}/cost`, { amount: 100 })).status < 300, 'cost by technician');
  assert.ok((await ctx.call('tech', 'POST', `/maintenance/issues/${issue._id}/complete`, { notes: 'done' })).status < 300, 'complete by technician');
  await ok('POST', `/maintenance/issues/${issue._id}/verify`, {});
  assert.equal((await M.MaintenanceIssue.findById(issue._id)).status, 'Verified');
  const status = (await M.Room.findById(room._id)).status;
  assert.ok(!['Out of Order', 'Maintenance Required'].includes(status), `room restored, was ${status}`);
});

test('item and category sales include served bar drinks only', async () => {
  const M = require('../models');
  const at = new Date('2025-04-01T12:00:00Z');
  const line = { name: 'T15 Whisky', category: 'T15 Spirits', quantity: 2, lineTotal: 500 };
  await M.BarOrder.collection.insertMany([{ orderNumber: 'T15b1', idempotencyKey: 'T15b1', status: 'Served', servedAt: at, lines: [line] }, { orderNumber: 'T15b2', idempotencyKey: 'T15b2', status: 'Cancelled', servedAt: at, lines: [line] }]);
  for (const [key, name] of [['item-sales', 'T15 Whisky'], ['category-sales', 'T15 Spirits']]) {
    const rows = (await ctx.call('owner', 'GET', `/report-center/${key}?from=2025-04-01&to=2025-04-01`)).data.tables.flatMap((t) => t.rows);
    assert.deepEqual(rows.map((r) => [r.name, r.quantity, r.amount]), [[name, 2, 500]]);
  }
});

test('expense report is not cut off at the list limit', async () => {
  const M = require('../models'); const { toDate } = require('../utils/dates');
  await M.Expense.collection.insertMany(Array.from({ length: 1005 }, (_, i) => ({ expenseNumber: `BULK${i}`, idempotencyKey: `BULK${i}`, status: 'Paid', amountMinor: 100, expenseDate: toDate('2025-05-01') })));
  const r = await ctx.call('owner', 'GET', '/report-center/expenses?from=2025-05-01&to=2025-05-01');
  assert.equal(Math.max(...r.data.tables.map((t) => t.totalRows)), 1005);
});
test('a department user cannot reach finance reports or the owner dashboard', async () => {
  const list = (await ctx.call('kitchen', 'GET', '/report-center')).data.map((x) => x.key);
  assert.ok(!list.includes('profit-loss') && !list.includes('cashier-closing'));
  for (const path of ['/report-center/profit-loss', '/report-center/profit-loss?format=pdf', '/owner-dashboard']) assert.equal((await ctx.call('kitchen', 'GET', path)).status, 403, path);
});
test('owner permission migration is additive and safe to repeat', async () => {
  const M = require('../models'); const c = require('mongoose').connection;
  await M.Role.updateOne({ key: 'hotel_owner' }, { $pull: { permissions: 'dashboard.consolidated' } });
  const before = (await M.Role.findOne({ key: 'hotel_owner' }).lean()).permissions.length;
  const uri = `mongodb://127.0.0.1:27017/${c.name}?directConnection=true`;
  const run = () => require('child_process').execFileSync('node', ['migrations/phase15-owner-permission.js'], { cwd: `${__dirname}/..`, env: { ...process.env, MONGO_URI: uri, MONGODB_URI: uri } });
  run(); run();
  const after = (await M.Role.findOne({ key: 'hotel_owner' }).lean()).permissions;
  assert.equal(after.length, before + 1);
  assert.equal(after.filter((p) => p === 'dashboard.consolidated').length, 1);
});
