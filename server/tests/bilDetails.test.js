const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot, ymd } = require('./helpers');
let c; let M;
before(async () => { c = await boot({ owner: 'owner@awadhpalace.test', rec: 'reception@awadhpalace.test' }); M = require('../models'); });
after(() => c.close());

test('printed bill: auto-filled, editable, and edits never change the charges', async () => {
  await M.Property.updateOne({}, { $set: { 'settings.taxRatePercent': 5 } });
  const cat = await M.RoomCategory.findOne().sort({ basePrice: 1 });
  const guest = await M.Guest.findOne({ blacklist: { $ne: true } });
  assert.equal((await c.call('rec', 'PUT', `/guests/${guest._id}`, { title: 'Mr.', city: 'Agra' })).status, 200);
  const free = (await c.call('rec', 'GET', `/rooms/availability?checkIn=${ymd(0)}&checkOut=${ymd(1)}`)).data;
  const room = free.find((r) => r.category._id === String(cat._id) && ['Available', 'Vacant & Clean'].includes(r.status));
  const made = await c.call('rec', 'POST', '/reservations/walk-in', { guest: String(guest._id), room: room._id, checkOut: ymd(1), adults: 1, idVerified: true });
  assert.equal(made.status, 201, JSON.stringify(made));
  const fid = made.data.folio._id; const url = `/bills/${fid}/invoice-details`;

  const d = (await c.call('rec', 'GET', url)).data;
  assert.equal(d.fields.city, 'AGRA'); assert.ok(d.fields.name.startsWith('Mr. ')); assert.equal(d.fields.roomNo, room.roomNumber);
  assert.equal(d.lines.length, 1); assert.equal(d.lines[0].cgstRate, 2.5); assert.equal(d.lines[0].sgstRate, 2.5);
  assert.equal(d.lines[0].gross + d.lines[0].cgst + d.lines[0].sgst, d.billed);

  const saved = await c.call('rec', 'PUT', url, { fields: { ...d.fields, company: 'K.P GROUP' }, lines: d.lines });
  assert.equal(saved.status, 200); assert.equal(saved.data.fields.company, 'K.P GROUP'); assert.equal(saved.data.linesEdited, false);
  const changed = [{ ...d.lines[0], particulars: 'Room Rent' }];
  assert.equal((await c.call('rec', 'PUT', url, { fields: d.fields, lines: changed })).status, 403);
  assert.equal((await c.call('owner', 'PUT', url, { fields: d.fields, lines: changed })).data.lines[0].particulars, 'Room Rent');
  const pdf = await c.raw('rec', 'GET', `/bills/${fid}/invoice`); assert.equal(pdf.status, 200); assert.ok(pdf.text.startsWith('%PDF'));
  assert.equal((await M.Folio.findById(fid)).totalCharges, d.billed);

  // a new charge makes the saved lines stale, so they are filled again
  await M.Folio.updateOne({ _id: fid }, { $push: { charges: { type: 'Other', description: 'Late check-out', amount: 100 } } });
  const fresh = (await c.call('rec', 'GET', url)).data; assert.equal(fresh.stale, true); assert.equal(fresh.lines.length, 2);
});