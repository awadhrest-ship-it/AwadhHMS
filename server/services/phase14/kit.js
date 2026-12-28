/** Phase 14 shared kit: configuration, ids, history, resource slots (overlap-proof), idempotency, standalone folios & idempotent folio postings, paging. */
const { Property, Counter, Folio, Payment, Guest, Reservation, ResourceSlot, IdemKey } = require('../../models');
const { bad, conflict, notFound, forbidden } = require('../../utils/ApiError');
const { audit } = require('../audit');
const { notify } = require('../notify');
const { todayStr } = require('../../utils/dates');

/* ------------------------------------------------------------------ configuration (Property.settings.phase14). Every value is a provisional, editable default - never a hotel policy. */
const DEFAULTS = {
  banquet: { bufferBeforeMin: 60, bufferAfterMin: 60, holdExpiryHours: 48, quotationValidityDays: 15, depositPercent: 50, discountApprovalAbovePercent: 0, taxes: [], eventTypes: ['Wedding', 'Reception', 'Conference', 'Meeting', 'Training', 'Birthday / Private party', 'Corporate gathering', 'Cultural', 'Other'], leadSources: ['Direct enquiry', 'Website', 'Referral', 'Existing customer', 'Travel partner', 'Walk-in', 'Corporate outreach', 'Other'], maxBookingDays: 7,
    cancellationTiers: [{ daysBefore: 30, penaltyPercent: 0 }, { daysBefore: 7, penaltyPercent: 50 }, { daysBefore: 0, penaltyPercent: 100 }], cancellationApprovalRequired: true, departments: ['Restaurant', 'Kitchen', 'Housekeeping', 'Maintenance', 'Stores', 'Purchase', 'Accounts', 'Front Office', 'Security'], readinessChecklist: ['Venue cleaned and set up as per BEO', 'Seating / layout confirmed', 'Audio-visual tested', 'Menu and kitchen preparation confirmed', 'Staff briefed', 'Decoration complete', 'Security informed', 'Payment status checked'] },
  events: { categories: ['Wedding', 'Conference', 'Business meeting', 'Training session', 'Corporate gathering', 'Cultural event', 'Private celebration', 'Hotel-organised', 'Outdoor', 'Promotional', 'Other'], defaultChecklist: ['Venue confirmed', 'Schedule shared with departments', 'Equipment arranged', 'Vendors confirmed', 'Staff assigned', 'Final guest count confirmed'] },
  laundry: { defaultTurnaroundHours: 24, expressTurnaroundHours: 6, taxPercent: 0, garmentCategories: ['Shirt', 'Trousers', 'Suit', 'Dress', 'Saree', 'Traditional wear', 'Innerwear', 'Socks', 'Towel', 'Other'], machines: [{ name: 'Washer 1', capacityKg: 10, minutesPerCycle: 60 }, { name: 'Dryer 1', capacityKg: 10, minutesPerCycle: 45 }], waiveRequiresApproval: true, postCharge: 'on-delivery', linenDepartment: 'Laundry', housekeepingDepartment: 'Housekeeping', linenCategories: ['Bedsheets', 'Pillow covers', 'Towels', 'Bath mats', 'Blankets', 'Duvet covers', 'Table linen', 'Staff uniforms', 'Other'], overdueGraceMinutes: 0 },
  security: { severities: ['Low', 'Medium', 'High', 'Critical'], categories: ['Guest-related', 'Theft', 'Property damage', 'Suspicious activity', 'Safety concern', 'Medical emergency', 'Fire / smoke', 'Disturbance', 'Unauthorized access', 'Staff incident', 'Lost property', 'Vehicle incident', 'Other'], escalation: { Critical: ['security.incident.close', 'dashboard.owner'], High: ['security.incident.investigate'] }, patrolGraceMinutes: 15, shifts: ['Morning', 'Evening', 'Night'],
    checklists: { 'Fire / smoke': ['Raise the alarm per hotel procedure', 'Inform General Manager / duty manager', 'Guide guests to the hotel-defined assembly point', 'Call emergency services as per hotel procedure'], 'Medical emergency': ['Call the hotel first-aid contact', 'Call emergency services as per hotel procedure', 'Keep the area clear', 'Inform duty manager'], Theft: ['Secure the area', 'Record persons / witnesses', 'Inform duty manager', 'Preserve evidence / CCTV'] }, checklistNote: 'Checklists are editable operational prompts, not a legally binding emergency procedure.' },
  visitor: { categories: [{ name: 'Guest visitor', approvalRequired: true, idPolicy: 'optional' }, { name: 'Business visitor', approvalRequired: true, idPolicy: 'optional' }, { name: 'Vendor', approvalRequired: false, idPolicy: 'required' }, { name: 'Contractor', approvalRequired: false, idPolicy: 'required' }, { name: 'Interview candidate', approvalRequired: false, idPolicy: 'optional' }, { name: 'Delivery personnel', approvalRequired: false, idPolicy: 'never' }, { name: 'Event visitor', approvalRequired: false, idPolicy: 'never' }, { name: 'Official visitor', approvalRequired: true, idPolicy: 'required' }, { name: 'Other', approvalRequired: false, idPolicy: 'optional' }], gates: ['Main gate'], idTypes: ['Aadhaar', 'Driving Licence', 'Voter ID', 'Passport', 'Company ID'], overdueAfterMinutes: 240, photoEnabled: false, mobileRequired: true, storeIdReference: 'last4' },
  lostfound: { categories: ['Electronics', 'Jewellery', 'Clothing', 'Documents', 'Bags', 'Accessories', 'Cash / valuables', 'Personal belongings', 'Other'], valuableCategories: ['Jewellery', 'Cash / valuables', 'Electronics', 'Documents'], valuableValueMinor: 500000, returnApprovalAboveMinor: 1000000, retentionDays: 90, reminderDaysBefore: [30, 7], disposalRequiresApproval: true, disposalMethods: ['Donated', 'Handed to authorities', 'Destroyed', 'Transferred to management'], departments: ['Housekeeping', 'Front Office', 'Security', 'Restaurant', 'Bar', 'Banquet', 'Laundry', 'Transport', 'Other'], documentsRequired: ['Claimant identity checked', 'Ownership description matched'] },
  transport: { kinds: ['Airport pickup', 'Airport drop', 'Railway station pickup / drop', 'Bus station pickup / drop', 'Local transfer', 'Point-to-point', 'Hourly rental', 'Full-day vehicle'], defaultDurationMinutes: 90, reminderMinutes: 120, expiryWarnDays: 30, allowDriverTripReject: true },
  sales: { stageProbability: { New: 10, Contacted: 20, Qualified: 40, 'Proposal Sent': 60, Negotiation: 75, Won: 100, Lost: 0, 'On Hold': 10 }, leadSources: ['Website', 'Direct enquiry', 'Referral', 'Existing customer', 'Travel partner', 'Walk-in', 'Corporate outreach', 'Other'], expiryWarnDays: [60, 30, 7], categories: ['Corporate', 'Government', 'PSU', 'SME', 'Startup', 'Other'], creditApprovalAboveMinor: 0 },
  agents: { commissionEnabled: false, defaultBasis: 'room-revenue', creditWarnPercent: 80, expiryWarnDays: [60, 30, 7], agencyTypes: ['Online', 'Offline', 'Corporate travel', 'Tour operator', 'Other'] },
};
const deep = (a, b) => { if (Array.isArray(b) || typeof b !== 'object' || b === null) return b === undefined ? a : b; const o = { ...a }; for (const k of Object.keys(b)) o[k] = k in a && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k]) ? deep(a[k], b[k]) : b[k]; return o; };
async function settings(section) { const p = await Property.findOne().lean(); const cur = p?.settings?.phase14 || {}; const all = {}; for (const k of Object.keys(DEFAULTS)) all[k] = deep(DEFAULTS[k], cur[k] || {}); return section ? all[section] : all; }
async function saveSettings(req, section, patch) {
  if (!DEFAULTS[section]) throw bad('Unknown settings section'); if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw bad('Send an object of settings');
  const bogus = Object.keys(patch).filter((k) => !(k in DEFAULTS[section])); if (bogus.length) throw bad(`Unknown setting(s): ${bogus.join(', ')}`);
  const p = await Property.findOne(); const before = p.settings?.phase14?.[section] || {}; const next = { ...before, ...patch };
  p.set(`settings.phase14.${section}`, next); p.markModified('settings'); await p.save();
  await audit(req, { action: 'update', module: 'Phase 14 settings', entity: 'Property', entityId: p._id, entityLabel: `${section} settings`, oldValue: before, newValue: next }); return settings(section);
}

/* ------------------------------------------------------------------ small helpers */
const hist = (req, action, note, extra = {}) => ({ at: new Date(), by: req?.user?._id, byName: req?.user?.name, action, note, ...extra });
const num = (prefix, key, pad = 4) => Counter.next(key, pad, prefix);
const toMinor = (v, label = 'Amount', { allowZero = true } = {}) => { const n = typeof v === 'string' ? Number(v.replace(/,/g, '')) : Number(v); if (!Number.isFinite(n) || n < 0) throw bad(`${label} must be a valid amount`); const m = Math.round(n * 100); if (!allowZero && m <= 0) throw bad(`${label} must be greater than zero`); return m; };
const rupees = (m) => Math.round(m) / 100;
const inr = (m) => `₹${rupees(m || 0).toLocaleString('en-IN')}`;
const date = (v, label = 'Date') => { const d = new Date(v); if (!v || Number.isNaN(d.getTime())) throw bad(`${label} is not a valid date/time`); return d; };
const isDup = (e) => e && (e.code === 11000 || /E11000/.test(e.message || ''));
const page = (q = {}, max = 100) => { const limit = Math.min(Math.max(parseInt(q.limit, 10) || 25, 1), max); const p = Math.max(parseInt(q.page, 10) || 1, 1); return { limit, skip: (p - 1) * limit, page: p }; };
async function paged(Model, filter, q, { sort = { createdAt: -1 }, populate, select, lean = true } = {}) {
  const { limit, skip, page: pg } = page(q); let cur = Model.find(filter).sort(sort).skip(skip).limit(limit); if (populate) cur = cur.populate(populate); if (select) cur = cur.select(select); if (lean) cur = cur.lean();
  const [rows, total] = await Promise.all([cur, Model.countDocuments(filter)]); return { rows, total, page: pg, pages: Math.max(1, Math.ceil(total / limit)), limit };
}
const re = (s) => new RegExp(String(s).slice(0, 60).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
const must = (doc, what = 'Record') => { if (!doc) throw notFound(`${what} not found`); return doc; };
const assertTransition = (map, from, to, what = 'status') => { if (!(map[from] || []).includes(to)) throw conflict(`A ${what} of "${from}" cannot move to "${to}"`); };
const can = (req, c) => req.permissions.has(c);

/* ------------------------------------------------------------------ idempotency */
async function once(key, fn) {
  if (!key) return fn();
  let rec;
  try { rec = await IdemKey.create({ key }); } catch (e) { if (!isDup(e)) throw e; const ex = await IdemKey.findOne({ key }); if (ex?.state === 'done') return { ...(ex.result || {}), replayed: true }; if (ex && Date.now() - new Date(ex.updatedAt).getTime() > 120000) { rec = ex; } else throw conflict('This operation is already being processed - retry in a moment'); }
  try { const r = await fn(); await IdemKey.updateOne({ _id: rec._id }, { $set: { state: 'done', result: JSON.parse(JSON.stringify(r ?? {})) } }); return r; }
  catch (e) { await IdemKey.deleteOne({ _id: rec._id, state: 'pending' }); throw e; }
}
const userKey = (req, k) => { const key = String(k || req.headers?.['idempotency-key'] || '').trim(); return key ? `${req.user._id}:${key.slice(0, 100)}` : null; };

/* ------------------------------------------------------------------ resource slots (venue 30 min, transport 15 min): unique-index based, overlap is impossible */
const GRAIN = { venue: 30 * 60000, vehicle: 15 * 60000, driver: 15 * 60000 };
const slotsOf = (kind, start, end) => { const g = GRAIN[kind]; const a = Math.floor(new Date(start).getTime() / g); const b = Math.ceil(new Date(end).getTime() / g); const out = []; for (let s = a; s < b; s += 1) out.push(s); return out; };
async function claim(kind, resource, start, end, owner, ownerType, { expiresAt, note, maxSlots = 6000 } = {}) {
  if (new Date(end) <= new Date(start)) throw bad('End must be after start');
  const slots = slotsOf(kind, start, end); if (slots.length > maxSlots) throw bad('That period is too long to schedule');
  await ResourceSlot.deleteMany({ kind, resource, expiresAt: { $lt: new Date() } });                 // lapsed holds free their slots
  try { await ResourceSlot.insertMany(slots.map((slot) => ({ kind, resource, slot, owner, ownerType, note, ...(expiresAt ? { expiresAt } : {}) })), { ordered: false }); }
  catch (e) {
    await ResourceSlot.deleteMany({ kind, resource, owner, ownerType });                              // give back whatever we did get
    if (isDup(e) || e.writeErrors || e.code === 11000) { const hit = await ResourceSlot.findOne({ kind, resource, slot: { $in: slots } }).lean(); throw conflict(`That ${kind} is already booked or blocked for part of this period${hit?.note ? ` (${hit.note})` : ''}`, { conflictOwner: hit?.owner, ownerType: hit?.ownerType }); }
    throw e;
  }
  return slots.length;
}
const release = (owner, ownerType) => ResourceSlot.deleteMany({ owner, ...(ownerType ? { ownerType } : {}) });
const keepSlots = (owner, ownerType) => ResourceSlot.updateMany({ owner, ownerType }, { $unset: { expiresAt: 1 } });   // a hold that becomes a confirmation stops expiring
async function slotConflicts(kind, resource, start, end, ignoreOwner) {
  const slots = slotsOf(kind, start, end); const f = { kind, resource, slot: { $in: slots }, $or: [{ expiresAt: { $exists: false } }, { expiresAt: null }, { expiresAt: { $gt: new Date() } }] }; if (ignoreOwner) f.owner = { $ne: ignoreOwner };
  return ResourceSlot.find(f).lean();
}

/* ------------------------------------------------------------------ Phase 3 folio integration (the ONLY place Phase 14 touches money: a Phase 3 Folio / Payment; Phase 12 reads them) */
async function standaloneGuest(req, { name, phone, email, organization }) {
  const ph = String(phone || '').trim(); if (!name || !ph) throw bad('Customer name and phone are required');
  let g = await Guest.findOne({ phone: ph }); if (g) return g;
  const parts = String(name).trim().split(/\s+/); return Guest.create({ guestId: await Counter.next('GST', 4), firstName: parts[0], lastName: parts.slice(1).join(' '), phone: ph, email: email || undefined, notes: organization ? `Organisation: ${organization} (created by Phase 14)` : 'Created by Phase 14 for a banquet / service customer', ...(organization ? { corporate: { name: organization } } : {}) });
}
async function standaloneFolio(req, { guest, kind, department, label }) { return Folio.create({ folioNumber: await Counter.next('FOL', 4), guest: guest._id || guest, kind, department, label }); }
async function refreshFolio(folioId) { const f = await Folio.findById(folioId); await f.recalc(); await f.save(); if (f.reservation) { const r = await Reservation.findById(f.reservation); if (r) await require('../reservations').refreshPaymentStatus(r); } return f; }
/** Idempotent: the charges carry `sourceRef`; the conditional update only happens while no charge with the first ref exists, so a retry / double click / race can never post twice. */
async function postCharges(req, folioId, charges) {
  if (!charges.length) return { posted: false };
  const first = charges[0].sourceRef; if (!first) throw bad('Charges need a sourceRef');
  const docs = charges.map((c) => ({ type: c.type || 'Other', description: c.description, date: c.date || new Date(), quantity: 1, unitPrice: rupees(c.amountMinor), amount: rupees(c.amountMinor), source: c.source || 'phase14', sourceRef: c.sourceRef, sourceModel: c.sourceModel, sourceId: c.sourceId, postedBy: req?.user?._id }));
  const r = await Folio.updateOne({ _id: folioId, status: 'Open', 'charges.sourceRef': { $ne: first } }, { $push: { charges: { $each: docs } } });
  if (!r.matchedCount) { if (await Folio.exists({ _id: folioId, 'charges.sourceRef': first })) return { posted: false, replayed: true }; const f = await Folio.findById(folioId).select('folioNumber status'); throw conflict(`Folio ${f?.folioNumber || ''} is ${String(f?.status || 'unavailable').toLowerCase()} - the charge cannot be posted`); }
  await refreshFolio(folioId); return { posted: true };
}
async function paymentMethods() { const p = await Property.findOne().lean(); return p?.settings?.paymentMethods || []; }
/** Records a normal Phase 3 Payment (money). Retry-safe through `key`. Phase 12's projection reads it automatically (department comes from Folio.department). */
async function recordPayment(req, folioId, { amountMinor, method, reference, kind = 'Payment' }, key) {
  const methods = await paymentMethods(); if (methods.length && !methods.includes(method)) throw bad(`Payment method must be one of: ${methods.join(', ')}`);
  return once(key && `pay:${key}`, async () => {
    const f = must(await Folio.findById(folioId), 'Folio'); if (f.status === 'Closed') throw conflict('The folio is closed');
    const p = await Payment.create({ folio: f._id, guest: f.guest, reservation: f.reservation, amount: rupees(amountMinor), kind, method, reference, receivedBy: req.user._id });
    await refreshFolio(f._id); return { payment: p.toObject() };
  });
}

/** Notification helper with a stable dedupe key so sweeps can run repeatedly. */
const alert = (o) => notify(o);
module.exports = { forbidden, DEFAULTS, settings, saveSettings, hist, num, toMinor, rupees, inr, date, isDup, page, paged, re, must, assertTransition, can, once, userKey, claim, release, keepSlots, slotConflicts, slotsOf, standaloneGuest, standaloneFolio, refreshFolio, postCharges, recordPayment, paymentMethods, alert, audit, bad, conflict, notFound, todayStr };
