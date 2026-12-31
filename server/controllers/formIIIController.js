const { z } = require('zod');
const { FormIII } = require('../models');
const svc = require('../services/formIII');
const storage = require('../services/storage');
const { audit } = require('../services/audit');
const { wrap, parse } = require('../utils/wrap');
const { bad, notFound } = require('../utils/ApiError');

// Passport and visa values are deliberately left out of the audit log (more roles can read it than need them).
const log = (req, r, note) => audit(req, { action: 'update', module: 'Reservations', entity: 'FormIII', entityId: r._id, entityLabel: `${r.reservationNumber} Form III`, note });
const slotOf = (req) => { if (!svc.SLOTS.includes(req.params.slot)) throw notFound('Unknown document'); return req.params.slot; };

exports.hotel = wrap(async (_req, res) => res.json({ success: true, data: await svc.hotelDetails() }));
exports.prefill = wrap(async (req, res) => {
  const { guest } = parse(z.object({ guest: z.string().length(24) }), req.query);
  res.json({ success: true, data: await svc.prefill(guest) });
});
exports.get = wrap(async (req, res) => res.json({ success: true, data: await svc.view(req, req.params.id) }));
exports.save = wrap(async (req, res) => {
  const { data } = parse(z.object({ data: z.record(z.record(z.any())) }), req.body);
  const { reservation } = await svc.save(req, req.params.id, data);
  await log(req, reservation, 'Form III details saved');
  res.json({ success: true, data: await svc.view(req, req.params.id), message: 'Form III saved' });
});
exports.upload = wrap(async (req, res) => {
  const slot = slotOf(req); const r = await svc.loadReservation(req.params.id);
  if (r.status === 'Cancelled') throw bad('This reservation is cancelled');
  const claimed = req.headers['content-type'];
  const mime = slot === 'photo' ? storage.validateImage(req.body, claimed) : storage.validateDocument(req.body, claimed);
  const storageKey = await storage.store(req.body, mime);
  const old = (await FormIII.findOne({ reservation: r._id }).lean())?.files?.[slot];
  const originalName = String(req.query.name || `${slot}`).slice(0, 150);
  await FormIII.updateOne({ reservation: r._id }, { $set: { [`files.${slot}`]: { storageKey, mimeType: mime, originalName, size: req.body.length, uploadedAt: new Date() }, updatedBy: req.user._id }, $setOnInsert: { guest: r.guest._id } }, { upsert: true });
  if (old) await storage.remove(old.storageKey).catch(() => {});
  await log(req, r, `Form III ${slot} copy uploaded`);
  res.status(201).json({ success: true, data: { originalName, mimeType: mime } });
});
exports.file = wrap(async (req, res) => {
  const slot = slotOf(req);
  const f = (await FormIII.findOne({ reservation: req.params.id }).lean())?.files?.[slot];
  if (!f) throw notFound('No file uploaded');
  const buf = await storage.read(f.storageKey).catch(() => { throw notFound('The file is missing from storage'); });
  res.set({ 'Content-Type': f.mimeType, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }).send(buf);
});