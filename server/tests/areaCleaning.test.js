const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot } = require('./helpers');
let ctx; let M;
before(async () => {
  ctx = await boot({ owner: 'owner@awadhpalace.test' });
  M = require('../models');
  await require('../migrations').runMigrations();
  const bcrypt = require('bcryptjs');
  const hash = await bcrypt.hash('Awadh@123', 4);
  const owner = await M.User.findOne({ email: 'owner@awadhpalace.test' }).select('+password +passwordHash').lean();
  const field = owner.passwordHash ? 'passwordHash' : 'password';
  for (const role of await M.Role.find()) {
    const email = `area-${role.key}@test.local`;
    await M.User.collection.insertOne({ name: role.name, email, [field]: hash, role: role._id, department: role.department, active: true });
    ctx.tokens[role.key] = (await ctx.call(null, 'POST', '/auth/login', { email, password: 'Awadh@123' })).token;
    assert.ok(ctx.tokens[role.key], `login ${role.key}`);
  }
});
after(() => ctx.close());

test('only manager roles and the owner may open area cleaning', async () => {
  for (const role of await M.Role.find()) {
    const allowed = role.key.endsWith('_manager') || role.key === 'hotel_owner';
    assert.equal((await ctx.call(role.key, 'GET', '/area-cleaning/areas')).status, allowed ? 200 : 403, role.key);
  }
});

test('places: add, rename, remove, restore; jobs: assign, complete, cancel', async () => {
  const mgr = 'bar_manager';
  const made = await ctx.call(mgr, 'POST', '/area-cleaning/areas', { name: 'Terrace' }); assert.equal(made.status, 201);
  const id = made.data._id;
  assert.equal((await ctx.call(mgr, 'POST', '/area-cleaning/areas', { name: ' terrace ' })).status, 409);
  assert.equal((await ctx.call(mgr, 'PATCH', `/area-cleaning/areas/${id}`, { name: 'Roof terrace' })).status, 200);
  const cleaner = await M.User.findOne({ email: 'area-housekeeping_staff@test.local' });
  const body = { area: id, userId: String(cleaner._id) };
  const job = await ctx.call(mgr, 'POST', '/area-cleaning/tasks', body); assert.equal(job.status, 201);
  assert.equal((await ctx.call(mgr, 'POST', '/area-cleaning/tasks', body)).status, 409);
  assert.equal((await ctx.call(mgr, 'DELETE', `/area-cleaning/areas/${id}`)).status, 409);
  const done = `/area-cleaning/my-tasks/${job.data._id}/complete`;
  assert.equal((await ctx.call(mgr, 'POST', done)).status, 403);
  assert.equal((await ctx.call('housekeeping_staff', 'GET', '/area-cleaning/my-tasks')).data.length, 1);
  assert.equal((await ctx.call('housekeeping_staff', 'POST', done)).status, 200);
  assert.equal((await ctx.call(mgr, 'POST', `/area-cleaning/tasks/${job.data._id}/cancel`)).status, 409);
  const finished = await ctx.call('housekeeping_staff', 'GET', '/area-cleaning/my-tasks?status=done');
  assert.deepEqual(finished.data.map((t) => t.status), ['Completed']);
  assert.equal((await ctx.call('housekeeping_staff', 'GET', '/area-cleaning/my-tasks')).data.length, 0);
  const again = await ctx.call(mgr, 'POST', '/area-cleaning/tasks', body);
  assert.equal((await ctx.call(mgr, 'POST', `/area-cleaning/tasks/${again.data._id}/cancel`)).status, 200);
  assert.equal((await ctx.call(mgr, 'DELETE', `/area-cleaning/areas/${id}`)).status, 200);
  assert.equal((await ctx.call(mgr, 'POST', '/area-cleaning/tasks', body)).status, 400);
  assert.equal((await ctx.call(mgr, 'POST', '/area-cleaning/areas', { name: 'Roof terrace' })).status, 201);
});

test('upgrading an existing database grants managers once and keeps custom permissions', async () => {
  await M.Role.updateMany({ key: { $ne: 'hotel_owner' } }, { $pull: { permissions: 'areacleaning.assign' } });
  await M.Migration.deleteMany({ key: /^area-cleaning/ });
  const count = async () => (await M.Role.findOne({ key: 'bar_manager' })).permissions.length;
  const before = await count();
  await require('../migrations').runMigrations(); await require('../migrations').runMigrations();
  assert.equal(await count(), before + 1);
  for (const role of await M.Role.find()) assert.equal(role.permissions.includes('areacleaning.assign'), role.key.endsWith('_manager') || role.key === 'hotel_owner', role.key);
});