/**
 * Phase 14 initialisation (safe to run any number of times: create-if-missing, never deletes or overwrites).
 * Runs the migrations (Phase 14 permissions -> default roles, new Security / Laundry / Driver roles, starter laundry & transport catalogues with ZERO prices) and creates clearly-labelled DEMO logins.
 * It deliberately creates NO venues, packages, prices, vehicles, drivers, patrol routes or policies: those are hotel data entered under each module's screens / settings.
 * Usage: npm run seed:phase14 (server/). Not required for existing installations - the server runs the migration on start-up.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const bcrypt = require('bcryptjs'); const mongoose = require('mongoose'); const connectDB = require('../config/db'); const M = require('../models'); const { runMigrations } = require('../migrations');
const USERS = [['Banquet Manager (demo)', 'banquet@awadhpalace.test', 'banquet_manager', 'Sales'], ['Security Supervisor (demo)', 'security@awadhpalace.test', 'security_supervisor', 'Security'], ['Security Guard (demo)', 'guard@awadhpalace.test', 'security_guard', 'Security'], ['Laundry Supervisor (demo)', 'laundry@awadhpalace.test', 'laundry_supervisor', 'Laundry'], ['Driver (demo)', 'driver@awadhpalace.test', 'driver', 'Transport']];
async function seedPhase14({ log = console.log } = {}) {
  const migration = await runMigrations({}); let created = 0; const hash = await bcrypt.hash('Awadh@123', 10);
  for (const [name, email, key, department] of USERS) { if (await M.User.exists({ email })) continue; const role = await M.Role.findOne({ key }); if (!role) continue; await M.User.create({ name, email, password: hash, role: role._id, department, active: true }); created += 1; }
  log(`Phase 14 init: ${JSON.stringify({ demoUsersCreated: created, permissions: migration.permissions, roles: migration.roles })}`); return { demoUsersCreated: created };
}
module.exports = seedPhase14;
if (require.main === module) (async () => { try { await connectDB(process.env.MONGO_URI); await seedPhase14(); } catch (e) { console.error(e); process.exitCode = 1; } finally { await mongoose.disconnect(); } })();
