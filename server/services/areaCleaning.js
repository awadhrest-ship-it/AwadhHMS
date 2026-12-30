const { CleaningArea, AreaTask, User } = require('../models');
const hk = require('./housekeeping');
const { audit } = require('./audit');
const { notify } = require('./notify');
const { bad, conflict, notFound } = require('../utils/ApiError');

const isDup = (e) => e && (e.code === 11000 || /E11000|duplicate key/i.test(e.message || ''));
const log = (req, action, entity, doc, label, extra = {}) => audit(req, { action, module: 'Housekeeping', entity, entityId: doc._id, entityLabel: label, ...extra });
const clean = (name) => name.trim().replace(/\s+/g, ' ');

const listAreas = () => CleaningArea.find({ active: true }).sort({ nameKey: 1 }).lean();

/** Adding a name that was removed earlier brings that place back. */
async function addArea(req, raw) {
  const name = clean(raw); const nameKey = name.toLowerCase();
  let a = await CleaningArea.findOne({ nameKey });
  if (a?.active) throw conflict(`${a.name} is already in the list`);
  try {
    if (a) { a.name = name; a.active = true; await a.save(); } else a = await CleaningArea.create({ name, nameKey });
  } catch (e) { if (isDup(e)) throw conflict(`${name} is already in the list`); throw e; }
  await log(req, 'create', 'CleaningArea', a, `Cleaning place added: ${name}`);
  return a;
}
async function renameArea(req, id, raw) {
  const a = await CleaningArea.findOne({ _id: id, active: true }); if (!a) throw notFound('Place not found');
  const name = clean(raw); const old = a.name;
  a.name = name; a.nameKey = name.toLowerCase();
  try { await a.save(); } catch (e) { if (isDup(e)) throw conflict(`${name} is already used (it may be a removed place; add it again instead)`); throw e; }
  await AreaTask.updateMany({ area: a._id, status: 'Assigned' }, { $set: { areaName: name } });   // finished jobs keep the old name
  await log(req, 'update', 'CleaningArea', a, `Cleaning place renamed: ${old} to ${name}`, { oldValue: { name: old }, newValue: { name } });
  return a;
}
/** Soft delete: history stays. Refused while a job is open, so nobody is left cleaning a place that vanished. */
async function removeArea(req, id) {
  const a = await CleaningArea.findOne({ _id: id, active: true }); if (!a) throw notFound('Place not found');
  if (await AreaTask.exists({ area: a._id, status: 'Assigned' })) throw conflict(`${a.name} has an open cleaning job. Finish or cancel it first.`);
  a.active = false; await a.save();
  await log(req, 'update', 'CleaningArea', a, `Cleaning place removed: ${a.name}`, { oldValue: { active: true }, newValue: { active: false } });
  return { _id: a._id };
}

/** Same people who can be given rooms (active + housekeeping.work). */
async function staff(req) {
  const users = await hk.staff(req, { all: req.query.all === '1' });
  const rows = await AreaTask.find({ status: 'Assigned', assignedTo: { $in: users.map((u) => u._id) } }).select('assignedTo').lean();
  return users.map((u) => ({ ...u, openTasks: u.openTasks + rows.filter((r) => String(r.assignedTo) === String(u._id)).length }));
}

async function assign(req, { area, userId, notes }) {
  const a = await CleaningArea.findOne({ _id: area, active: true }); if (!a) throw bad('That place is not in the list any more');
  const u = await User.findById(userId).populate('role');
  if (!u || !u.active || !u.role?.permissions.includes('housekeeping.work')) throw bad('That person cannot be given cleaning work');
  let t;
  try { t = await AreaTask.create({ area: a._id, openKey: String(a._id), areaName: a.name, assignedTo: u._id, assignedToName: u.name, assignedBy: req.user._id, assignedByName: req.user.name, notes }); }
  catch (e) { if (isDup(e)) throw conflict(`${a.name} already has an open cleaning job. Cancel it to give it to someone else.`); throw e; }
  await log(req, 'create', 'AreaTask', t, `${a.name} assigned to ${u.name}`, { newValue: { assignedTo: u.name, notes } });
  await notify({ type: 'hk_task', title: `${a.name} assigned to you`, message: notes || 'Area cleaning', link: '/housekeeping/my-tasks', user: u._id });
  return t;
}

const list = () => AreaTask.find().sort({ createdAt: -1 }).limit(100).lean();
/** Own jobs only: open ones by default, finished / cancelled ones with ?status=done. */
const mine = (req) => (req.query.status === 'done'
  ? AreaTask.find({ assignedTo: req.user._id, status: { $in: ['Completed', 'Cancelled'] } }).sort({ updatedAt: -1 }).limit(100).lean()
  : AreaTask.find({ assignedTo: req.user._id, status: 'Assigned' }).sort({ createdAt: 1 }).lean());

async function close(req, filter, status, stamp) {
  const t = await AreaTask.findOneAndUpdate({ ...filter, status: 'Assigned' }, { $set: { status, openKey: String(filter._id), [stamp]: new Date() } }, { new: true });
  if (!t) throw conflict('This job is not open any more. Refresh and try again.');
  await log(req, 'status', 'AreaTask', t, `${t.areaName} ${status.toLowerCase()}`, { oldValue: { status: 'Assigned' }, newValue: { status } });
  return t;
}
async function complete(req, id) {
  const t = await close(req, { _id: id, assignedTo: req.user._id }, 'Completed', 'completedAt');
  await notify({ type: 'hk_task', title: `${t.areaName} cleaned`, message: `Done by ${req.user.name}`, link: '/housekeeping/areas', user: t.assignedBy });
  return t;
}
async function cancel(req, id) {
  const t = await close(req, { _id: id }, 'Cancelled', 'cancelledAt');
  await notify({ type: 'hk_task', title: `Cancelled: ${t.areaName}`, message: `Cancelled by ${req.user.name}`, link: '/housekeeping/my-tasks', user: t.assignedTo });
  return t;
}
module.exports = { listAreas, addArea, renameArea, removeArea, staff, assign, list, mine, complete, cancel };