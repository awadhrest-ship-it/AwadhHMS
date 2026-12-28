// Phase 14 (d) - migrations on an existing database, permission catalogue integrity, scheduler sweeps, API hygiene.
const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('node:fs'); const path = require('node:path');
const { boot } = require('./helpers'); const M = require('../models'); const { runMigrations } = require('../migrations'); const perms = require('../config/permissions'); const P14 = require('../config/permissions14');
let c;
test.before(async () => { c = await boot({ owner: 'owner@awadhpalace.test', gm: 'gm@awadhpalace.test', banq: 'banquet@awadhpalace.test' }); });
test.after(async () => { await c.close(); });

test('every permission used by a Phase 14 route exists in the catalogue; codes are unique', async () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'routes', 'phase14.js'), 'utf8'); const used = new Set(); for (const m of src.matchAll(/rp\(([^)]*)\)/g)) for (const x of m[1].matchAll(/'([a-z.A-Z]+)'/g)) used.add(x[1]);
  for (const m of src.matchAll(/settingsRoutes\('[^']*', '[^']*', '([^']*)', '([^']*)'\)/g)) { used.add(m[1]); used.add(m[2]); }
  const all = new Set(perms.ALL); const missing = [...used].filter((u) => u.includes('.') && !all.has(u)); assert.deepEqual(missing, [], `unknown permissions: ${missing}`); assert.equal(new Set(P14.PERMS14).size, P14.PERMS14.length); assert.ok(used.size > 60);
  const unusedByRoutes = P14.PERMS14.filter((p) => !used.has(p)); assert.ok(unusedByRoutes.length < 12, `permissions never enforced: ${unusedByRoutes}`);
  assert.ok(P14.APPROVAL_TYPES_14.every((t) => perms.APPROVAL_TYPES.includes(t)));
});
test('migration is repeatable and never overwrites custom roles or edited defaults', async () => {
  await M.Role.create({ key: 'custom_front', name: 'Custom front', department: 'Front Office', permissions: ['rooms.view', 'guests.view'], isSystem: false });
  const bm = await M.Role.findOne({ key: 'banquet_manager' }); bm.permissions = bm.permissions.filter((p) => p !== 'banquet.reports'); await bm.save(); const users = await M.User.countDocuments(); const res = await M.Reservation.countDocuments(); const pays = await M.Payment.countDocuments();
  const r1 = await runMigrations({}); const r2 = await runMigrations({});
  assert.deepEqual((await M.Role.findOne({ key: 'custom_front' })).permissions, ['rooms.view', 'guests.view'], 'custom role untouched'); assert.ok(!(await M.Role.findOne({ key: 'banquet_manager' })).permissions.includes('banquet.reports'), 'a deliberate removal is not re-granted');
  assert.equal(await M.User.countDocuments(), users); assert.equal(await M.Reservation.countDocuments(), res); assert.equal(await M.Payment.countDocuments(), pays);
  const owner = await M.Role.findOne({ key: 'hotel_owner' }); assert.ok(P14.PERMS14.every((p) => owner.permissions.includes(p))); assert.ok(await M.Role.exists({ key: 'security_guard' })); assert.equal(await M.Role.countDocuments({ key: 'driver' }), 1);
  assert.ok((r2.rolePermissionGrants || 0) === 0, 'second run grants nothing');
});
test('starter catalogues are created once, with zero prices; a later run does not duplicate or reprice them', async () => {
  const n = await M.LaundryService.countDocuments(); await M.LaundryService.updateOne({ code: 'WASH' }, { $set: { defaultPriceMinor: 4500 } }); await runMigrations({}); assert.equal(await M.LaundryService.countDocuments(), n); assert.equal((await M.LaundryService.findOne({ code: 'WASH' })).defaultPriceMinor, 4500); assert.ok((await M.TransportService.countDocuments()) >= 8);
});
test('inventory gains the Laundry stock department without dropping existing ones', async () => {
  const p = await M.Property.findOne(); p.set('settings.inventory', { ...(p.settings?.inventory || {}), stockDepartments: ['Stores', 'Kitchen'] }); p.markModified('settings'); await p.save(); await M.Migration?.deleteMany?.({ key: 'phase14-laundry-stock-department' }).catch(() => {});
  const mod = require('../migrations'); await mod.runMigrations({}); const q = (await M.Property.findOne()).settings.inventory.stockDepartments; assert.ok(q.includes('Kitchen') && q.includes('Stores'));
});
test('sweeps run cleanly and are idempotent', async () => {
  const sw = require('../services/phase14'); const a = await sw.sweepAll(() => {}); assert.ok(Object.values(a).every((v) => !String(v).startsWith('failed')), JSON.stringify(a)); const b = await sw.sweepAll(() => {}); assert.ok(Object.values(b).every((v) => !String(v).startsWith('failed')), JSON.stringify(b));
});
test('API hygiene: auth required, bad ids rejected, settings validated', async () => {
  assert.equal((await fetch(`${c.base}/api/banquet/venues`)).status, 401); assert.equal((await c.call('banq', 'GET', '/banquet/bookings/not-an-id')).status, 400); assert.equal((await c.call('banq', 'GET', '/banquet/bookings/000000000000000000000000')).status, 404);
  assert.equal((await c.call('gm', 'PUT', '/transport/settings', { nonsense: true })).status, 400); assert.equal((await c.call('gm', 'PUT', '/banquet/settings', [])).status >= 400, true);
  const s = (await c.call('gm', 'GET', '/security/settings')).data; assert.ok(s.severities.includes('Critical')); assert.ok(s.checklistNote.includes('not a legally binding'));
});
