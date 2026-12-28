/** Phase 15.1: one registry over the module report services. Rooms and restaurant aggregates live here. */
const { SELLABLE_STATUSES } = require('../config/permissions');
const M = require('../models');
const rev = require('./finance/revenue');
const cash = require('./finance/cash');
const bar = require('./bar/reports');
const { toDate, todayStr, addDays, startOfIstDay } = require('../utils/dates');

const period = (q) => {
  const to = q.to || todayStr(), from = q.from || `${to.slice(0, 7)}-01`;
  const ok = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
  if (!ok(from) || !ok(to) || from > to || (Date.parse(to) - Date.parse(from)) / 864e5 > 366) throw Object.assign(new Error('Choose a valid date range of up to one year'), { status: 400, statusCode: 400 });
  return { from, to };
};
const days = (p) => ({ $gte: toDate(p.from), $lte: toDate(p.to) });
const stamps = (p) => ({ $gte: startOfIstDay(p.from), $lt: new Date(+startOfIstDay(p.to) + 864e5) });
const total = (a, k) => Math.round(a.reduce((s, x) => s + (x[k] || 0), 0) * 100) / 100;

const reservations = async (filter) => (await M.Reservation.find(filter).populate('guest', 'firstName lastName').populate('room', 'roomNumber').lean())
  .map((r) => ({ booking: r.reservationNumber, guest: [r.guest?.firstName, r.guest?.lastName].filter(Boolean).join(' '), room: r.room?.roomNumber || 'Unassigned', checkIn: r.checkIn.toISOString().slice(0, 10), checkOut: r.checkOut.toISOString().slice(0, 10), status: r.status, amount: r.totalAmount, reason: r.cancellationReason || '' }));

// Occupancy history uses today's room inventory: past out-of-order periods are not recorded here.
async function stay(p) {
  const rooms = await M.Room.find({ active: true }).select('status').lean();
  const sellable = rooms.filter((r) => SELLABLE_STATUSES.includes(r.status)).length;
  const res = await M.Reservation.find({ status: { $in: ['Checked In', 'Checked Out'] }, checkIn: { $lte: toDate(p.to) }, checkOut: { $gt: toDate(p.from) } }).select('checkIn checkOut').lean();
  const rows = [];
  for (let d = toDate(p.from); d <= toDate(p.to); d = addDays(d, 1)) {
    const occupied = res.filter((r) => r.checkIn <= d && r.checkOut > d).length;
    rows.push({ date: d.toISOString().slice(0, 10), occupied, sellable, occupancyPercent: sellable ? Math.round((occupied / sellable) * 1000) / 10 : 0 });
  }
  return rows;
}
async function roomCharges(p) {
  const range = stamps(p);
  const folios = await M.Folio.find({ 'charges.date': range }).select('charges').lean();
  return folios.flatMap((f) => f.charges).filter((c) => c.type === 'Room' && c.date >= range.$gte && c.date < range.$lt)
    .map((c) => ({ date: c.date.toISOString(), description: c.description, amount: c.amount, source: c.source }));
}
async function rate(p, kind) {
  const [nights, charges] = await Promise.all([stay(p), roomCharges(p)]);
  const revenue = total(charges, 'amount'), divisor = total(nights, kind === 'adr' ? 'occupied' : 'sellable');
  return { roomRevenue: revenue, [kind === 'adr' ? 'occupiedRoomNights' : 'availableRoomNights']: divisor, result: divisor ? Math.round((revenue / divisor) * 100) / 100 : 0, basis: 'Room charges by posting date (excluding extra bed and tax) divided by room nights' };
}

const orders = (p) => M.RestaurantOrder.find({ businessDate: { $gte: p.from, $lte: p.to }, status: { $ne: 'Draft' } }).lean();
const bills = async (p) => (await M.RestaurantBill.find({ status: 'Final', finalisedAt: stamps(p) }).lean())
  .map((b) => ({ bill: b.billNumber, date: b.finalisedAt.toISOString().slice(0, 10), gross: b.totals?.gross || 0, complimentary: b.totals?.complimentary || 0, discount: b.totals?.discount || 0, net: b.totals?.net || 0, tax: b.totals?.tax || 0, total: b.totals?.total || 0 }));
const billReport = async (p, key) => { const all = await bills(p); const rows = key ? all.filter((b) => b[key] > 0) : all; return { gross: total(rows, 'gross'), complimentary: total(rows, 'complimentary'), discount: total(rows, 'discount'), net: total(rows, 'net'), total: total(rows, 'total'), rows }; };
async function grouped(p, field) {
  const out = {};
  for (const o of await orders(p)) {
    if (o.status === 'Cancelled') continue;
    for (const i of o.items.filter((x) => x.status !== 'Cancelled')) {
      const name = field === 'waiter' ? o.createdByName || 'Not recorded' : i[field] || 'Not recorded';
      const g = (out[name] ||= { name, quantity: 0, menuValue: 0 });
      g.quantity += i.quantity; g.menuValue += i.quantity * i.unitPrice;
    }
  }
  return { basis: 'Restaurant items ordered at menu price, before discounts and complimentary adjustments', rows: Object.values(out) };
}
async function barGrouped(p, field) {
  const out = {};
  for (const o of await M.BarOrder.find({ status: 'Served', servedAt: stamps(p) }).lean()) {
    for (const l of o.lines) {
      const name = l[field] || 'Not recorded';
      const g = (out[name] ||= { name, quantity: 0, amount: 0 });
      g.quantity += l.quantity; g.amount = Math.round((g.amount + (l.lineTotal || 0)) * 100) / 100;
    }
  }
  return { basis: 'Served drink orders', rows: Object.values(out) };
}
const both = async (p, field) => ({ restaurant: await grouped(p, field), bar: await barGrouped(p, field) });
const cancelled = async (p) => (await orders(p)).flatMap((o) => o.items.filter((i) => o.status === 'Cancelled' || i.status === 'Cancelled')
  .map((i) => ({ date: o.businessDate, order: o.orderNumber, item: i.name, quantity: i.quantity, value: i.quantity * i.unitPrice, reason: i.cancelReason || o.cancelReason || '' })));

const staff = (type) => (req, q) => require('./staff/reports').run(req, type, q);
const R = {};
const add = (group, perm, list) => list.forEach(([key, title, run]) => { R[key] = { key, group, title, perm, run }; });
add('Rooms', 'rooms.view', [
  ['occupancy', 'Occupancy', (_r, q) => stay(period(q))],
  ['available-rooms', 'Available rooms (now)', async () => (await M.Room.find({ active: true, status: { $in: ['Available', 'Vacant & Clean'] } }).lean()).map((r) => ({ room: r.roomNumber, floor: r.floor, status: r.status }))],
  ['room-status', 'Room status (now)', async () => (await M.Room.find({ active: true }).lean()).map((r) => ({ room: r.roomNumber, floor: r.floor, status: r.status }))],
]);
add('Rooms', 'reservations.view', [
  ['arrivals', 'Arrivals', (_r, q) => reservations({ checkIn: days(period(q)), status: { $ne: 'Cancelled' } })],
  ['departures', 'Departures', (_r, q) => reservations({ checkOut: days(period(q)), status: { $ne: 'Cancelled' } })],
  ['cancellations', 'Cancellations', (_r, q) => reservations({ status: 'Cancelled', cancelledAt: stamps(period(q)) })],
]);
add('Rooms', 'bills.view', [
  ['room-revenue', 'Room revenue (charges posted)', async (_r, q) => { const rows = await roomCharges(period(q)); return { totalAmount: total(rows, 'amount'), rows }; }],
  ['average-room-rate', 'Average room rate', (_r, q) => rate(period(q), 'adr')],
  ['revpar', 'Revenue per available room', (_r, q) => rate(period(q), 'revpar')],
]);
add('Restaurant and bar', 'restaurant.close', [
  ['daily-sales', 'Daily sales (restaurant bills and bar)', async (_r, q) => ({ restaurant: await billReport(period(q)), bar: (await rev.chargesRaised({ start: stamps(period(q)).$gte, end: new Date(+stamps(period(q)).$lt - 1) }, 'Bar')).bar })],
  ['item-sales', 'Item-wise sales (restaurant and bar)', (_r, q) => both(period(q), 'name')],
  ['category-sales', 'Category-wise sales (restaurant and bar)', (_r, q) => both(period(q), 'category')],
  ['waiter-sales', 'Sales by order taker (restaurant)', (_r, q) => grouped(period(q), 'waiter')],
  ['cancelled-items', 'Cancelled items (restaurant)', async (_r, q) => cancelled(period(q))],
  ['complimentary', 'Complimentary items (bill values)', (_r, q) => billReport(period(q), 'complimentary')],
  ['discounts', 'Discounts (restaurant)', (_r, q) => billReport(period(q), 'discount')],
]);
add('Restaurant and bar', 'kitchen.wastage.view', [['food-wastage', 'Food wastage', (_r, q) => require('./kitchen/wastage').report(period(q))]]);
add('Restaurant and bar', 'bar.reports', [
  ['liquor-stock', 'Liquor stock (now)', () => bar.liquorStock()],
  ['peg-variance', 'Peg variance', (_r, q) => bar.variance(period(q))],
  ['bar-closing', 'Bar closing', (req, q) => bar.shiftClosing(req, period(q))],
]);
add('Finance', 'finance.revenue.view', [
  ['daily-revenue', 'Daily revenue (cash basis)', async (req, q) => { const o = await rev.overview(req, period(q)); return { totals: o.totals, daily: o.daily, basis: o.basisNote }; }],
  ['department-revenue', 'Department-wise revenue', async (req, q) => { const o = await rev.overview(req, period(q)); return { totals: o.totals, byDepartment: o.byDepartment }; }],
  ['payment-methods', 'Payment methods', async (req, q) => { const o = await rev.overview(req, period(q)); return { totals: o.totals, byMethod: o.byMethod }; }],
]);
add('Finance', 'finance.gst.view', [['tax', 'Tax', (req, q) => require('./finance/gst').report(req, period(q))]]);
add('Finance', 'finance.expense.view', [['expenses', 'Expenses', (req, q) => { req.reportAll = true; return require('./finance/expenses').list(req, period(q), true); }]]);
add('Finance', 'finance.refund.view', [['refunds', 'Refunds', (req, q) => { req.reportAll = true; return require('./finance/refunds').list(req, period(q)); }]]);
add('Finance', 'finance.payments.view', [['pending-payments', 'Pending payments (all outstanding now, not date filtered)', (req) => rev.pending(req, {})]]);
add('Finance', 'finance.cash.report.view', [['cashier-closing', 'Cashier closing', (req, q) => cash.closingReport(req, period(q))]]);
add('Finance', 'finance.pnl.view', [['profit-loss', 'Profit and loss', (req, q) => require('./finance/pnl').report(req, period(q))]]);
add('Staff', 'staff.attendance.view', [['attendance', 'Attendance', staff('attendance')], ['late-arrivals', 'Late arrivals', async (req, q) => { const r = await staff('attendance')(req, q); const c = r.columns.find((x) => /late/i.test(x.key)); if (!c) return { note: 'Lateness is not recorded in the attendance report', rows: [] }; return { columns: r.columns, rows: r.rows.filter((x) => x[c.key] && x[c.key] !== '0') }; }]]);
add('Staff', 'staff.reports.view', [['leave', 'Leave', staff('leave')], ['overtime', 'Overtime', staff('overtime')], ['task-completion', 'Task completion', staff('tasks')], ['employee-performance', 'Employee performance', staff('performance')],
  ['department-performance', 'Department performance (tasks)', async (req, q) => { const r = await staff('tasks')(req, q); const out = {}; for (const x of r.rows) { const g = (out[x.department || 'Not recorded'] ||= { department: x.department || 'Not recorded', tasks: 0, completed: 0 }); g.tasks += 1; if (/completed|verified/i.test(x.status || '')) g.completed += 1; } return { rows: Object.values(out) }; }]]);

/** Turns any service result into summary pairs plus tables, so screen and PDF share one layout. */
function shape(data) {
  const summary = [], tables = [];
  const label = (k) => k.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  const walk = (v, path, parent) => {
    if (Array.isArray(v)) {
      if (!v.length) return;
      const rows = v.map((x) => (x && typeof x === 'object' ? x : { value: x }));
      const keys = [...new Set(rows.flatMap((x) => Object.keys(x)))].filter((k) => k !== '_id' && k !== '__v' && !(k.endsWith('Minor') && k.slice(0, -5) in rows[0]) && rows.some((x) => x[k] !== null && typeof x[k] !== 'object' && !/^[a-f0-9]{24}$/.test(x[k])));
      tables.push({ title: path || 'details', columns: keys.map((k) => ({ key: k, label: label(k) })), rows: rows.map((x) => Object.fromEntries(keys.map((k) => [k, x[k] ?? '']))) });
    } else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) if (k !== 'columns' && !(k.endsWith('Minor') && k.slice(0, -5) in v)) walk(x, path ? `${path} ${label(k)}` : label(k), v);
    } else if (v !== null && v !== undefined && !/^[a-f0-9]{24}$/.test(v)) summary.push([path, v]);
  };
  walk(JSON.parse(JSON.stringify(data ?? [])), '');
  return { summary, tables };
}
module.exports = { R, period, shape };
