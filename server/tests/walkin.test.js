// Walk-in check-in (no prior reservation), guest-form company list, Front Office Manager corporate access.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot, ymd } = require('./helpers');
let c; let M; let guest;
before(async () => {
  c = await boot({ owner: 'owner@awadhpalace.test', fom: 'fom@awadhpalace.test', rec: 'reception@awadhpalace.test', sales: 'sales@awadhpalace.test', hk: 'housekeeping@awadhpalace.test' });
  M = require('../models');
  guest = String((await M.Guest.findOne({ firstName: 'Meera' }))._id);
});
after(() => c.close());
const freeRooms = async () => (await c.call('rec', 'GET', `/rooms/availability?checkIn=${ymd(0)}&checkOut=${ymd(2)}`)).data.filter((r) => ['Available', 'Vacant & Clean'].includes(r.status));
const walk = (room, extra = {}, who = 'rec') => c.call(who, 'POST', '/reservations/walk-in', { guest, room: room._id, checkOut: ymd(2), adults: 1, idVerified: true, ...extra });
const counts = async () => [await M.Reservation.countDocuments(), await M.Folio.countDocuments(), await M.Payment.countDocuments()];

test('walk-in checks a guest in without a reservation, with the same bill and room effects', async () => {
  const [room] = await freeRooms();
  const r = await walk(room, { advanceAmount: 500, advanceMethod: 'Cash', document: { type: 'Aadhaar', number: '1234' } });
  assert.equal(r.status, 201, r.message);
  assert.equal(r.data.status, 'Checked In'); assert.equal(r.data.source, 'Walk-in'); assert.equal(r.data.room._id, room._id);
  assert.equal(r.data.paymentStatus, 'Part-paid');
  const folio = await M.Folio.findById(r.data.folio._id);
  assert.equal(folio.charges.filter((x) => x.type === 'Room').length, 2);
  assert.equal(folio.totalPaid, 500);
  assert.equal((await M.Room.findById(room._id)).status, 'Occupied');
  // normal check-out still works
  const out = await c.call('rec', 'POST', `/reservations/${r.data._id}/check-out`, { allowOutstanding: true });
  assert.equal(out.status, 200, out.message);
  assert.equal((await M.Room.findById(room._id)).status, 'Vacant & Dirty');
});

test('a refused walk-in writes nothing', async () => {
  const [room] = await freeRooms(); const before = await counts();
  const black = await M.Guest.findOne({ blacklist: true });
  for (const [extra, status] of [[{ idVerified: false }, 400], [{ guest: String(black._id) }, 409], [{ checkOut: ymd(0) }, 400], [{ adults: 9 }, 400],
    [{ checkedInAt: new Date(`${ymd(-1)}T10:00:00+05:30`).toISOString() }, 400], [{ advanceAmount: 10, advanceMethod: 'Gold' }, 400]]) {
    assert.equal((await walk(room, extra)).status, status, JSON.stringify(extra));
  }
  const occupied = await M.Room.findOne({ status: 'Occupied' });
  assert.equal((await walk({ _id: String(occupied._id) })).status, 409);
  assert.deepEqual(await counts(), before);
  assert.equal((await M.Room.findById(room._id)).status, 'Available');
});

test('a walk-in cannot take the last room a room-less booking is counting on', async () => {
  const [room] = await freeRooms(); const cat = String(room.category._id);
  const left = async () => (await c.call('rec', 'GET', `/rooms/category-availability?checkIn=${ymd(0)}&checkOut=${ymd(2)}`)).data.find((x) => x._id === cat).free;
  const n = await left(); assert.ok(n > 0);
  for (let i = 0; i < n; i += 1) assert.equal((await c.call('rec', 'POST', '/reservations', { guest, roomCategory: cat, checkIn: ymd(0), checkOut: ymd(2), adults: 1 , status: 'Confirmed' })).status, 201);
  const r = await walk(room); assert.equal(r.status, 409); assert.match(r.message, /held for existing bookings/);
});

test('two simultaneous walk-ins for one room: exactly one succeeds', async () => {
  const room = (await freeRooms()).at(-1);
  const rs = await Promise.all([walk(room), walk(room)]);
  assert.deepEqual(rs.map((r) => r.status).sort(), [201, 409], rs.map((r) => r.message).join());
  assert.equal(await M.Reservation.countDocuments({ room: room._id, status: 'Checked In' }), 1);
});

test('walk-in needs check-in rights', async () => {
  const [room] = await freeRooms();
  for (const who of ['sales', 'hk']) assert.equal((await walk(room, {}, who)).status, 403);
});

test('Front Office Manager manages corporate accounts; the guest form can list them', async () => {
  const made = await c.call('fom', 'POST', '/sales/accounts', { name: 'Walk In Industries', creditLimit: 1000 });
  assert.equal(made.status, 201, made.message);
  assert.equal((await c.call('fom', 'GET', '/sales/accounts')).status, 200);
  assert.equal((await c.call('fom', 'GET', '/sales/reports/pipeline')).status, 200);
  const list = await c.call('rec', 'GET', '/guests/companies');
  assert.equal(list.status, 200); const row = list.data.find((x) => x.name === 'Walk In Industries');
  assert.ok(row); assert.equal(row.creditLimitMinor, undefined, 'names only');
  assert.equal((await c.call('rec', 'POST', '/sales/accounts', { name: 'Nope' })).status, 403);
  // clearing the company on a guest really clears it
  await c.call('rec', 'PUT', `/guests/${guest}`, { corporate: { name: row.name } });
  await c.call('rec', 'PUT', `/guests/${guest}`, { corporate: { name: '', designation: '' }, address: '12 Civil Lines' });
  const g = await M.Guest.findById(guest); assert.equal(g.corporate.name, ''); assert.equal(g.address, '12 Civil Lines');
});

test('an existing database gets the new Front Office Manager rights once', async () => {
  const { runMigrations } = require('../migrations');
  const key = { key: 'front_office_manager' }; const has = async () => (await M.Role.findOne(key)).permissions.includes('sales.account.manage');
  await M.Role.updateOne(key, { $pull: { permissions: { $in: ['sales.account.manage', 'sales.reports'] } } });
  await M.Migration.deleteOne({ key: 'fom-corporate-accounts' });
  await runMigrations(); assert.ok(await has());
  await M.Role.updateOne(key, { $pull: { permissions: 'sales.account.manage' } });
  await runMigrations(); assert.equal(await has(), false, 'a later removal by the hotel is respected');
});