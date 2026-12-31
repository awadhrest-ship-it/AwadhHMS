const { z } = require('zod');
const { Folio, Payment, Property, Guest, Reservation } = require('../models');
const { audit } = require('../services/audit');
const { refreshPaymentStatus } = require('../services/reservations');
const { wrap, parse } = require('../utils/wrap');
const { notFound, bad, forbidden } = require('../utils/ApiError');
const adjust = require('../services/folioAdjust');
const { invoice } = require('../services/invoicePdf');
const { billData, merged, sameLines, FIELD_KEYS } = require('../services/billData');

const pop = [{ path: 'guest', select: 'guestId firstName lastName phone' }, { path: 'room', select: 'roomNumber' }, { path: 'reservation', select: 'reservationNumber checkIn checkOut status totalAmount' }];

exports.list = wrap(async (req, res) => {
  const f = {};
  if (req.query.status) f.status = req.query.status;
  if (req.query.due === 'true') f.outstanding = { $gt: 0 };
  const data = await Folio.find(f).sort({ createdAt: -1 }).limit(200).populate(pop);
  res.json({ success: true, data: data.filter((d) => d.reservation && (req.query.includeEmpty === 'true' || d.charges.length || d.totalPaid)) });
});
exports.get = wrap(async (req, res) => {
  const f = await Folio.findById(req.params.id).populate(pop); if (!f) throw notFound('Bill not found');
  const payments = await Payment.find({ folio: f._id }).sort({ receivedAt: -1 }).populate('receivedBy', 'name');
  res.json({ success: true, data: { ...f.toObject(), payments } });
});
exports.addPayment = wrap(async (req, res) => {
  const prop = await Property.findOne();
  const b = parse(z.object({ amount: z.number().positive(), method: z.string(), reference: z.string().optional() }), req.body);
  if (!prop.settings.paymentMethods.includes(b.method)) throw bad(`Payment method must be one of: ${prop.settings.paymentMethods.join(', ')}`);
  const f = await Folio.findById(req.params.id); if (!f) throw notFound('Bill not found');
  const before = { totalPaid: f.totalPaid, outstanding: f.outstanding };
  const p = await Payment.create({ folio: f._id, guest: f.guest, reservation: f.reservation, receivedBy: req.user._id, ...b });
  await f.recalc(); if (f.outstanding <= 0.009 && f.status === 'Open' && f.charges.length) { const r = await Reservation.findById(f.reservation); if (r?.status === 'Checked Out') f.status = 'Closed'; }
  await f.save();
  const r = await Reservation.findById(f.reservation); if (r) await refreshPaymentStatus(r);
  if (r?.status === 'Checked Out') { // settle guest-level outstanding after late payment
    const g = await Guest.findById(f.guest); g.outstandingBalance = Math.max(0, Math.round((g.outstandingBalance - b.amount) * 100) / 100); await g.save();
  }
  await audit(req, { action: 'create', module: 'Billing', entity: 'Payment', entityId: p._id, entityLabel: `${f.folioNumber} ${b.method} ${b.amount}`, oldValue: before, newValue: { totalPaid: f.totalPaid, outstanding: f.outstanding } });
  res.status(201).json({ success: true, data: f, message: 'Payment recorded' });
});

const oid = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const ids = (req) => Object.values(req.params).forEach((v) => { if (!oid.safeParse(v).success) throw notFound('Not found'); });
const money = z.number().positive().max(100000000).refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, 'At most 2 decimals');
const why = z.string().trim().min(3, 'Give a reason').max(200);

exports.invoice = wrap(async (req, res) => {
  ids(req);
  const out = await invoice(req.params.id, req.user); if (!out) throw notFound('Bill not found');
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${out.filename}"`, 'Cache-Control': 'private, no-store' }).send(out.buffer);
});
const amount = z.number().finite().min(-100000000).max(100000000);
const percent = z.number().min(0).max(100);
const billLine = z.object({ date: z.string().max(20), particulars: z.string().max(200), pax: z.union([z.number().int().min(0).max(999), z.literal('')]), rate: amount, hsn: z.string().max(12), gross: amount, cgstRate: percent, cgst: amount, sgstRate: percent, sgst: amount });
const billBody = z.object({ fields: z.object(Object.fromEntries(FIELD_KEYS.map((k) => [k, z.string().trim().max(200).optional()]))), lines: z.array(billLine).max(200).nullable() });
const billView = (d) => ({ ...merged(d), final: d.final, billed: d.billed, defaults: d.defaults });

/** The auto-filled and edited values of the printed bill. */
exports.billDetails = wrap(async (req, res) => {
  ids(req);
  const d = await billData(req.params.id, req.user); if (!d) throw notFound('Bill not found');
  res.json({ success: true, data: billView(d) });
});
/** Saves only what differs from the auto-filled values, so everything else keeps following the booking. */
exports.saveBillDetails = wrap(async (req, res) => {
  ids(req);
  const b = parse(billBody, req.body);
  const d = await billData(req.params.id, req.user); if (!d) throw notFound('Bill not found');
  const fields = Object.fromEntries(Object.entries(b.fields).filter(([k, v]) => v !== undefined && v !== String(d.defaults.fields[k] ?? '')));
  const lines = b.lines && !sameLines(b.lines, d.defaults.lines) ? b.lines : null;
  const before = d.folio.billDetails || {};
  const current = merged(d);
  // Changing what the printed lines say (or putting them back) needs the bill-edit permission.
  if (!sameLines(lines || d.defaults.lines, current.lines) && !req.permissions.has('bills.edit')) throw forbidden('Missing permission: bills.edit');
  const billDetails = { fields, lines, signature: lines ? d.signature : undefined };
  await Folio.updateOne({ _id: d.folio._id }, { $set: { billDetails } });
  await audit(req, { action: 'update', module: 'Billing', entity: 'Folio', entityId: d.folio._id, entityLabel: `${d.folio.folioNumber} printed bill details`, oldValue: before, newValue: billDetails });
  res.json({ success: true, data: billView({ ...d, folio: { ...d.folio, billDetails } }) });
});
const saveDiscount = wrap(async (req, res) => {
  ids(req);
  const b = parse(z.object({ amount: money, reason: why }), req.body);
  const r = await adjust.discount(req, req.params.id, { ...b, chargeId: req.params.chargeId });
  res.status(r.approval ? 202 : 200).json({ success: true, approvalRequired: !!r.approval, message: r.approval ? 'Discount sent for approval' : 'Discount saved' });
});
exports.addDiscount = saveDiscount; exports.editDiscount = saveDiscount;
exports.removeDiscount = wrap(async (req, res) => { ids(req); await adjust.removeDiscount(req, req.params.id, req.params.chargeId); res.json({ success: true }); });
exports.editPayment = wrap(async (req, res) => {
  ids(req);
  const { reason, ...change } = parse(z.object({ amount: money, method: z.string(), reference: z.string().max(80).optional(), reason: why }), req.body);
  await adjust.correctPayment(req, req.params.id, req.params.paymentId, change, reason); res.json({ success: true });
});
exports.deletePayment = wrap(async (req, res) => {
  ids(req);
  const { reason } = parse(z.object({ reason: why }), req.body || {});
  await adjust.correctPayment(req, req.params.id, req.params.paymentId, null, reason); res.json({ success: true });
});