const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot } = require('./helpers');
const M = require('../models');
const closing = require('../services/restaurant/closing');

let c;
before(async () => { c = await boot({ owner: 'owner@awadhpalace.test' }); });
after(async () => { await c.close(); });
const ist = (date, time) => new Date(`${date}T${time}:00+05:30`);
const closed = (businessDate) => M.RestaurantClosing.findOne({ businessDate });

test('closes at 1 AM IST, never earlier, never history, never twice', async () => {
  await M.RestaurantClosing.deleteMany({}); await M.Migration.deleteMany({ key: 'restaurant-autoclose-start' });
  assert.deepEqual(await closing.autoCloseDue(ist('2025-03-10', '12:00')), []);   // first run: older days stay open
  assert.equal(await closed('2025-03-09'), null);
  assert.deepEqual(await closing.autoCloseDue(ist('2025-03-11', '00:59')), []);
  assert.deepEqual(await closing.autoCloseDue(ist('2025-03-11', '01:00')), ['2025-03-10']);
  assert.deepEqual(await closing.autoCloseDue(ist('2025-03-11', '01:01')), []);
  const r = await closed('2025-03-10');
  assert.equal(r.auto, true); assert.equal(r.closedByName, 'Automatic closing (1 AM)');
  assert.ok(await M.AuditLog.exists({ entityId: r._id }));
});

test('catches up after downtime, closes despite open orders, and leaves manual closings alone', async () => {
  await M.RestaurantOrder.collection.insertOne({ orderNumber: 'T-AUTO-1', type: 'Takeaway', status: 'Draft', businessDate: '2025-03-12', items: [], subtotal: 0, idempotencyKey: 'auto-test-1' });
  const manual = await c.call('owner', 'POST', '/restaurant/closing', { businessDate: '2025-03-11' }, { 'Idempotency-Key': 'manual-close-1' });
  assert.equal(manual.status, 201, JSON.stringify(manual));
  assert.equal((await c.call('owner', 'POST', '/restaurant/closing', { businessDate: '2025-03-12' }, { 'Idempotency-Key': 'manual-close-2' })).status, 409);  // manual still refuses blockers
  assert.deepEqual(await closing.autoCloseDue(ist('2025-03-14', '09:00')), ['2025-03-12', '2025-03-13']);
  assert.equal((await closed('2025-03-11')).auto, false);
  assert.ok((await closed('2025-03-12')).exceptions.some((e) => e.code === 'OPEN_ORDERS'));
  assert.ok(await M.Notification.exists({ dedupeKey: 'restaurant-autoclose:2025-03-12:restaurant.close' }));
});