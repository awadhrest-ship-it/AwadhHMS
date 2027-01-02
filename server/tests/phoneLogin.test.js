const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot } = require('./helpers');
const M = require('../models');
const { phoneKey } = require('../utils/phone');

let c;
before(async () => { c = await boot({ owner: 'owner@awadhpalace.test' }); });
after(async () => { await c.close(); });
const signIn = (phone, password = 'Awadh@123') => c.call(null, 'POST', '/auth/login', { phone, password });

test('phone formats normalise to one key', () => {
  for (const p of ['9876543210', '+91 98765-43210', '098765 43210', '0091 (98765) 43210']) assert.equal(phoneKey(p), '9876543210');
  for (const p of ['', '12345', '9876543210 / 9876500000', 'abc9876543210']) assert.equal(phoneKey(p), null);
});

test('create, sign in, edit, and duplicate protection', async () => {
  const role = await M.Role.findOne({ key: 'receptionist' });
  const mk = (email, phone) => c.call('owner', 'POST', '/users', { name: 'Phone User', email, phone, password: 'Awadh@123', role: String(role._id), department: 'Front Office' });
  const a = await mk('p1@awadhpalace.test', '+91 98765 43210'); assert.equal(a.status, 201, JSON.stringify(a));
  assert.equal((await signIn('9876543210')).status, 200);
  assert.equal((await signIn('9876543210', 'wrong')).status, 401);
  assert.equal((await signIn('9000000000')).status, 401);
  assert.equal((await c.call(null, 'POST', '/auth/login', { password: 'x' })).status, 400);
  assert.equal((await mk('p2@awadhpalace.test', '09876543210')).status, 409);
  assert.equal((await mk('p3@awadhpalace.test', '123')).status, 400);
  assert.equal((await mk('p4@awadhpalace.test', '')).status, 201);
  assert.equal((await c.call('owner', 'PUT', `/users/${a.data._id}`, { phone: '9123456780' })).status, 200);
  assert.equal((await signIn('9876543210')).status, 401);
  assert.equal((await signIn('9123456780')).status, 200);
  await c.call('owner', 'PUT', `/users/${a.data._id}`, { active: false });
  assert.equal((await signIn('9123456780')).status, 401);
});

test('numbers already in the database: shared and malformed', async () => {
  const [x, y, z] = await M.User.find({ email: { $in: ['reception@awadhpalace.test', 'reception2@awadhpalace.test', 'chef@awadhpalace.test'] } });
  await M.User.updateOne({ _id: x._id }, { phone: '9111111111' });
  await M.User.updateOne({ _id: y._id }, { phone: '+919111111111' });
  await M.User.updateOne({ _id: z._id }, { phone: 'ask at desk' });
  assert.equal((await signIn('9111111111')).status, 401);
  const rows = (await c.call('owner', 'GET', '/users')).data;
  const issue = (u) => rows.find((r) => r._id === String(u._id)).phoneIssue;
  assert.equal(issue(x), 'shared'); assert.equal(issue(z), 'invalid');
  assert.ok(rows.every((r) => !('password' in r)));
  // an untouched bad number must not block editing other fields
  assert.equal((await c.call('owner', 'PUT', `/users/${z._id}`, { name: 'Renamed Chef', phone: 'ask at desk' })).status, 200);
  assert.equal((await c.call('owner', 'PUT', `/users/${y._id}`, { phone: '' })).status, 200);
  assert.equal((await signIn('9111111111')).status, 200);
});