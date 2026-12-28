/** Phase 14 background sweeps (all idempotent: notifications carry dedupe keys, status changes are conditional updates). */
const sweeps = () => [
  ['banquet', require('./banquet').sweep], ['events', require('./events').sweep], ['laundry', require('./laundry').sweep], ['security-patrols', () => require('./security').sweepPatrols()],
  ['visitors', require('./visitors').sweep], ['lost-found', require('./lostfound').sweep], ['transport', require('./transport').sweep], ['sales', require('./sales').sweep],
];
async function sweepAll(log = console.error) { const out = {}; for (const [name, fn] of sweeps()) { try { out[name] = await fn(); } catch (e) { out[name] = `failed: ${e.message}`; log(`phase14 ${name} sweep failed:`, e.message); } } return out; }
function start() { const run = () => sweepAll(); run(); return setInterval(run, 60 * 1000).unref(); }
module.exports = { sweepAll, start };
