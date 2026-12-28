/** Phase 14 routes. Every route has requirePermission(...) (department restriction included); services add record-level rules (own incidents, own patrols, own trips, valuables...). */
const { authenticate, requirePermission: rp } = require('../middleware/auth');
const { wrap } = require('../utils/wrap'); const { bad } = require('../utils/ApiError');
const K = require('../services/phase14/kit'); const B = require('../services/phase14/banquet'); const E = require('../services/phase14/events'); const L = require('../services/phase14/laundry'); const S = require('../services/phase14/security');
const V = require('../services/phase14/visitors'); const F = require('../services/phase14/lostfound'); const T = require('../services/phase14/transport'); const SA = require('../services/phase14/sales'); const PDF = require('../services/phase14/pdf');
const { BanquetBooking, BanquetBEO, BanquetQuotation, Property, Employee, User } = require('../models');
module.exports = (router) => {
  router.param('id', (req, _res, next, v) => (/^[a-f0-9]{24}$/i.test(v) ? next() : next(bad('Invalid id'))));
  const o = (fn, status = 200) => wrap(async (req, res) => { const data = await fn(req); res.status(status).json({ success: true, data }); });
  const pg = (fn) => wrap(async (req, res) => { const r = await fn(req); if (r && Array.isArray(r.rows) && r.total !== undefined) return res.json({ success: true, data: r.rows, meta: { total: r.total, page: r.page, pages: r.pages, limit: r.limit } }); res.json({ success: true, data: r }); });
  const A = authenticate; const body = (req) => req.body || {}; const key = (req) => req.headers['idempotency-key'] || body(req).clientKey;
  const settingsRoutes = (path, section, view, conf) => { router.get(`${path}/settings`, A, rp(view, conf), o(() => K.settings(section))); router.put(`${path}/settings`, A, rp(conf), o((req) => K.saveSettings(req, section, body(req)))); };

  /* ================= people pickers (limited fields) ================= */
  router.get('/phase14/people', A, rp('banquet.view', 'events.view', 'visitor.register', 'laundry.view', 'security.handover', 'transport.view', 'sales.view', 'agents.view', 'lostfound.view'), o(async (req) => (await User.find({ active: true, ...(req.query.department ? { department: req.query.department } : {}) }).select('name department').sort({ name: 1 }).limit(300).lean())));
  router.get('/phase14/employees', A, rp('transport.fleet.manage', 'banquet.task.assign', 'events.task.assign'), o(async (req) => (await Employee.find({ status: { $ne: 'Resigned' }, ...(req.query.department ? { department: req.query.department } : {}), ...(req.query.withLogin ? { user: { $ne: null } } : {}) }).select('fullName department designation').sort({ fullName: 1 }).limit(300).lean())));   // minimal picker (no phone / salary / documents)

  router.get('/phase14/room-categories', A, rp('sales.agreement.manage', 'agents.agreement.manage', 'sales.view'), o(async () => (await require('../models').RoomCategory.find().select('name').sort({ name: 1 }).lean())));   // minimal pickers for users without the rooms module
  router.get('/phase14/vendors', A, rp('events.vendor.manage', 'transport.fleet.manage'), o(async () => (await require('../models').Vendor.find().select('name').sort({ name: 1 }).limit(300).lean())));

  /* ================= 14.1 Banquet ================= */
  router.get('/banquet/venues', A, rp('banquet.view'), o((req) => B.venueList(req.query)));
  router.post('/banquet/venues', A, rp('banquet.venue.manage'), o((req) => B.venueSave(req, null, body(req)), 201));
  router.put('/banquet/venues/:id', A, rp('banquet.venue.manage'), o((req) => B.venueSave(req, req.params.id, body(req))));
  router.post('/banquet/blocks', A, rp('banquet.venue.manage'), o((req) => B.blockCreate(req, body(req)), 201));
  router.post('/banquet/blocks/:id/release', A, rp('banquet.venue.manage'), o((req) => B.blockRelease(req, req.params.id)));
  router.get('/banquet/calendar', A, rp('banquet.view'), o((req) => B.calendar(req, req.query)));
  router.get('/banquet/availability', A, rp('banquet.view'), o((req) => B.availability(req, req.query)));
  router.get('/banquet/enquiries', A, rp('banquet.enquiry.view'), pg((req) => B.enquiryList(req, req.query)));
  router.post('/banquet/enquiries', A, rp('banquet.enquiry.manage'), o((req) => B.enquiryCreate(req, body(req)), 201));
  router.get('/banquet/enquiries/:id', A, rp('banquet.enquiry.view'), o((req) => B.enquiryGet(req.params.id)));
  router.put('/banquet/enquiries/:id', A, rp('banquet.enquiry.manage'), o((req) => B.enquiryUpdate(req, req.params.id, body(req))));
  router.post('/banquet/enquiries/:id/status', A, rp('banquet.enquiry.manage'), o((req) => B.enquiryStatus(req, req.params.id, body(req).status, body(req).note)));
  router.post('/banquet/enquiries/:id/activities', A, rp('banquet.enquiry.manage'), o((req) => B.enquiryActivity(req, req.params.id, body(req))));
  router.post('/banquet/enquiries/:id/tasks', A, rp('banquet.enquiry.manage'), o((req) => B.enquiryTask(req, req.params.id, body(req))));
  router.post('/banquet/enquiries/:id/tasks/:taskId/done', A, rp('banquet.enquiry.manage'), o((req) => B.enquiryTaskDone(req, req.params.id, req.params.taskId)));
  router.get('/banquet/packages', A, rp('banquet.view'), o((req) => B.packageList(req.query)));
  router.post('/banquet/packages', A, rp('banquet.quote.manage'), o((req) => B.packageSave(req, null, body(req)), 201));
  router.put('/banquet/packages/:id', A, rp('banquet.quote.manage'), o((req) => B.packageSave(req, req.params.id, body(req))));
  router.get('/banquet/quotations', A, rp('banquet.quote.manage', 'banquet.financial.view'), pg((req) => B.quotationList(req, req.query)));
  router.post('/banquet/quotations', A, rp('banquet.quote.manage'), o((req) => B.quotationCreate(req, body(req)), 201));
  router.get('/banquet/quotations/:id', A, rp('banquet.quote.manage', 'banquet.financial.view'), o((req) => B.quotationGet(req.params.id)));
  router.get('/banquet/quotations/:id/pdf', A, rp('banquet.quote.manage', 'banquet.financial.view'), wrap(async (req, res) => { const q = await B.quotationGet(req.params.id); const buf = await PDF.quotation(q); res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${q.quotationNumber}.pdf"` }).send(buf); }));
  router.post('/banquet/quotations/:id/revise', A, rp('banquet.quote.manage'), o((req) => B.quotationRevise(req, req.params.id, body(req))));
  router.post('/banquet/quotations/:id/send', A, rp('banquet.quote.manage'), o((req) => B.quotationSend(req, req.params.id, body(req))));
  router.post('/banquet/quotations/:id/reject', A, rp('banquet.quote.manage'), o((req) => B.quotationReject(req, req.params.id, body(req).reason)));
  router.get('/banquet/bookings', A, rp('banquet.view'), pg((req) => B.bookingList(req, req.query)));
  router.post('/banquet/bookings', A, rp('banquet.booking.manage'), o((req) => B.createBooking(req, body(req)), 201));
  router.get('/banquet/bookings/:id', A, rp('banquet.view'), o((req) => B.bookingGet(req, req.params.id)));
  router.post('/banquet/bookings/:id/confirm', A, rp('banquet.booking.manage'), o((req) => B.confirmHold(req, req.params.id)));
  router.post('/banquet/bookings/:id/payments', A, rp('banquet.payment.record'), o((req) => B.payment(req, req.params.id, body(req), key(req)), 201));
  router.post('/banquet/bookings/:id/extra-charges', A, rp('banquet.payment.record'), o((req) => B.addExtra(req, req.params.id, body(req), key(req)), 201));
  router.post('/banquet/bookings/:id/readiness/:idx', A, rp('banquet.event.close'), o((req) => B.readiness(req, req.params.id, Number(req.params.idx), body(req).done !== false)));
  router.post('/banquet/bookings/:id/setup-confirmed', A, rp('banquet.event.close'), o((req) => B.setupConfirm(req, req.params.id)));
  router.post('/banquet/bookings/:id/guest-count', A, rp('banquet.event.close', 'banquet.booking.manage'), o((req) => B.guestCount(req, req.params.id, body(req).count, body(req).note)));
  router.post('/banquet/bookings/:id/fb-requests', A, rp('banquet.event.close', 'banquet.booking.manage'), o((req) => B.fbRequest(req, req.params.id, body(req))));
  router.post('/banquet/bookings/:id/incidents', A, rp('banquet.event.close', 'banquet.booking.manage'), o((req) => B.incident(req, req.params.id, body(req))));
  router.post('/banquet/bookings/:id/start', A, rp('banquet.event.close'), o((req) => B.start(req, req.params.id, body(req))));
  router.post('/banquet/bookings/:id/complete', A, rp('banquet.event.close'), o((req) => B.complete(req, req.params.id)));
  router.get('/banquet/bookings/:id/final-bill', A, rp('banquet.financial.view'), o((req) => B.finalBill(req, req.params.id)));
  router.post('/banquet/bookings/:id/settle', A, rp('banquet.payment.record'), o((req) => B.settle(req, req.params.id)));
  router.post('/banquet/bookings/:id/close', A, rp('banquet.event.close'), o((req) => B.close(req, req.params.id)));
  router.post('/banquet/bookings/:id/cancel', A, rp('banquet.booking.manage'), o((req) => B.cancel(req, req.params.id, body(req).reason)));
  router.post('/banquet/bookings/:id/reschedule', A, rp('banquet.booking.manage'), o((req) => B.reschedule(req, req.params.id, body(req))));
  router.get('/banquet/bookings/:id/beo', A, rp('banquet.view'), o((req) => B.beoLatest(req, req.params.id, req.query.version)));
  router.put('/banquet/bookings/:id/beo', A, rp('banquet.beo.manage'), o((req) => B.beoSave(req, req.params.id, body(req))));
  router.get('/banquet/bookings/:id/beo/pdf', A, rp('banquet.view'), wrap(async (req, res) => { const d = await B.beoLatest(req, req.params.id, req.query.version); if (!d.beo) throw bad('No event order yet'); const buf = await PDF.beo(d.booking, d.beo); res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${d.beo.beoNumber}.pdf"` }).send(buf); }));
  router.post('/banquet/beo/:id/approve', A, rp('banquet.beo.approve'), o((req) => B.beoApprove(req, req.params.id)));
  router.post('/banquet/beo/:id/issue', A, rp('banquet.beo.manage'), o((req) => B.beoIssue(req, req.params.id)));
  router.get('/banquet/bookings/:id/tasks', A, rp('banquet.view'), o((req) => B.bookingTasks(req.params.id)));
  router.post('/banquet/bookings/:id/tasks', A, rp('banquet.task.assign'), o((req) => B.createTasks(req, req.params.id, body(req).tasks), 201));
  router.post('/banquet/bookings/:id/maintenance-issue', A, rp('banquet.event.close', 'banquet.booking.manage'), o((req) => B.maintenanceIssue(req, req.params.id, body(req)), 201));
  router.get('/banquet/reports/:type', A, rp('banquet.reports'), o((req) => B.reports(req, req.params.type, req.query)));
  settingsRoutes('/banquet', 'banquet', 'banquet.view', 'banquet.configure');

  /* ================= 14.2 Events ================= */
  router.get('/events', A, rp('events.view'), pg((req) => E.list(req, req.query)));
  router.post('/events', A, rp('events.manage'), o((req) => E.create(req, body(req)), 201));
  router.get('/events/calendar', A, rp('events.view'), o((req) => E.calendar(req, req.query)));
  router.get('/events/reports/:type', A, rp('events.reports'), o((req) => E.reports(req, req.params.type, req.query)));
  settingsRoutes('/events', 'events', 'events.view', 'banquet.configure');
  router.get('/events/:id', A, rp('events.view'), o((req) => E.get(req, req.params.id)));
  router.put('/events/:id', A, rp('events.manage'), o((req) => E.update(req, req.params.id, body(req))));
  router.post('/events/:id/status', A, rp('events.manage', 'events.close', 'events.approve'), o((req) => E.status(req, req.params.id, body(req).status, body(req).note)));
  for (const [p, fn] of [['milestones', 'addMilestone'], ['checklist', 'addChecklist'], ['resources', 'addResource']]) router.post(`/events/:id/${p}`, A, rp('events.manage'), o((req) => E[fn](req, req.params.id, body(req)), 201));
  router.post('/events/:id/communications', A, rp('events.manage'), o((req) => E.addComm(req, req.params.id, body(req)), 201));
  router.post('/events/:id/incidents', A, rp('events.manage', 'events.close'), o((req) => E.addIncident(req, req.params.id, body(req)), 201));
  router.post('/events/:id/changes', A, rp('events.manage', 'events.close'), o((req) => E.addOnDay(req, req.params.id, body(req)), 201));
  router.post('/events/:id/:kind(milestones|checklist|resources)/:itemId/toggle', A, rp('events.manage', 'events.close'), o((req) => E.toggle(req, req.params.id, req.params.kind, req.params.itemId, body(req).done !== false)));
  router.post('/events/:id/attendance', A, rp('events.close', 'events.manage'), o((req) => E.attendance(req, req.params.id, body(req).count)));
  router.post('/events/:id/review', A, rp('events.close'), o((req) => E.review(req, req.params.id, body(req))));
  router.post('/events/:id/vendors', A, rp('events.vendor.manage'), o((req) => E.vendorAdd(req, req.params.id, body(req)), 201));
  router.put('/events/:id/vendors/:vid', A, rp('events.vendor.manage'), o((req) => E.vendorUpdate(req, req.params.id, req.params.vid, body(req))));
  router.post('/events/:id/expenses', A, rp('events.vendor.manage'), o((req) => E.expenseAdd(req, req.params.id, body(req)), 201));
  router.post('/events/:id/tasks', A, rp('events.task.assign'), o((req) => E.createTasks(req, req.params.id, body(req).tasks), 201));

  /* ================= 14.3 Laundry ================= */
  router.get('/laundry/services', A, rp('laundry.view', 'laundry.request'), o((req) => L.serviceList(req.query)));
  router.post('/laundry/services', A, rp('laundry.catalogue.manage'), o((req) => L.serviceSave(req, null, body(req)), 201));
  router.put('/laundry/services/:id', A, rp('laundry.catalogue.manage'), o((req) => L.serviceSave(req, req.params.id, body(req))));
  router.get('/laundry/requests', A, rp('laundry.view'), pg((req) => L.list(req, req.query)));
  router.post('/laundry/requests', A, rp('laundry.request'), o((req) => L.create(req, body(req), key(req)), 201));
  router.get('/laundry/queue', A, rp('laundry.view'), o(() => L.queue()));
  router.get('/laundry/requests/:id', A, rp('laundry.view'), o((req) => L.get(req.params.id)));
  router.post('/laundry/requests/:id/status', A, rp('laundry.request', 'laundry.process'), o((req) => L.move(req, req.params.id, body(req).status, body(req))));
  router.put('/laundry/requests/:id/items/:itemId', A, rp('laundry.request', 'laundry.process'), o((req) => L.itemUpdate(req, req.params.id, req.params.itemId, body(req))));
  router.post('/laundry/requests/:id/photos', A, rp('laundry.request', 'laundry.process'), o((req) => L.addPhoto(req, req.params.id, req.query.item), 201));
  router.post('/laundry/requests/:id/post-charge', A, rp('laundry.charge'), o((req) => L.postCharge(req, req.params.id)));
  router.post('/laundry/requests/:id/waive', A, rp('laundry.charge'), o((req) => L.waive(req, req.params.id, body(req).reason)));
  router.get('/laundry/batches', A, rp('laundry.view', 'laundry.process'), pg((req) => L.batchList(req.query)));
  router.post('/laundry/batches', A, rp('laundry.process'), o((req) => L.batchCreate(req, body(req)), 201));
  router.post('/laundry/batches/:id/start', A, rp('laundry.process'), o((req) => L.batchStart(req, req.params.id)));
  router.post('/laundry/batches/:id/quality', A, rp('laundry.process'), o((req) => L.batchQuality(req, req.params.id, body(req))));
  router.get('/laundry/linen', A, rp('laundry.linen.view', 'laundry.linen.request'), o((req) => L.linenOverview(req)));
  router.get('/laundry/linen/movements', A, rp('laundry.linen.view'), pg((req) => L.linenMovements(req.query)));
  router.post('/laundry/linen/movements', A, rp('laundry.linen.manage', 'laundry.linen.request'), wrap(async (req, res) => { const kind = body(req).kind; const hk = ['request-clean', 'send-soiled', 'shortage', 'damaged', 'loss'].includes(kind); if (!req.permissions.has('laundry.linen.manage') && !(hk && req.permissions.has('laundry.linen.request'))) throw require('../utils/ApiError').forbidden('That linen movement needs laundry.linen.manage'); res.status(201).json({ success: true, data: await L.linenMove(req, { ...body(req), key: `${req.user._id}:${key(req) || ''}` }) }); }));
  router.get('/laundry/reports/:type', A, rp('laundry.reports'), o((req) => L.reports(req, req.params.type, req.query)));
  settingsRoutes('/laundry', 'laundry', 'laundry.view', 'laundry.configure');

  /* ================= 14.4 Security ================= */
  router.get('/security/dashboard', A, rp('security.dashboard.view'), o((req) => S.dashboard(req)));
  router.get('/security/incidents', A, rp('security.incident.record', 'security.incident.investigate'), pg((req) => S.incidentList(req, req.query)));
  router.post('/security/incidents', A, rp('security.incident.record'), o((req) => S.incidentCreate(req, body(req), key(req)), 201));
  router.get('/security/incidents/:id', A, rp('security.incident.record', 'security.incident.investigate'), o((req) => S.incidentGet(req, req.params.id)));
  router.post('/security/incidents/:id/status', A, rp('security.incident.investigate', 'security.incident.close'), o((req) => { if (body(req).status === 'Closed' && !req.permissions.has('security.incident.close')) throw require('../utils/ApiError').forbidden('Closing needs security.incident.close'); return S.incidentMove(req, req.params.id, body(req).status, body(req)); }));
  router.post('/security/incidents/:id/actions', A, rp('security.incident.investigate', 'security.incident.record'), o((req) => S.incidentAction(req, req.params.id, body(req).note), 201));
  router.post('/security/incidents/:id/checklist/:idx', A, rp('security.incident.investigate', 'security.incident.record'), o((req) => S.incidentChecklist(req, req.params.id, Number(req.params.idx), body(req).done !== false)));
  router.post('/security/incidents/:id/photos', A, rp('security.incident.record'), o((req) => S.incidentPhoto(req, req.params.id), 201));
  router.get('/security/log', A, rp('security.log.view'), pg((req) => S.logList(req, req.query)));
  router.post('/security/log', A, rp('security.log.write'), o((req) => S.logWrite(req, body(req)), 201));
  router.get('/security/patrol-routes', A, rp('security.patrol.manage', 'security.patrol.perform'), o(() => S.routeList()));
  router.post('/security/patrol-routes', A, rp('security.patrol.manage'), o((req) => S.routeSave(req, null, body(req)), 201));
  router.put('/security/patrol-routes/:id', A, rp('security.patrol.manage'), o((req) => S.routeSave(req, req.params.id, body(req))));
  router.get('/security/patrol-runs', A, rp('security.patrol.manage', 'security.patrol.perform'), pg((req) => S.runList(req.query)));
  router.post('/security/patrol-routes/:id/start', A, rp('security.patrol.perform'), o((req) => S.runStart(req, req.params.id), 201));
  router.post('/security/patrol-runs/:id/scan', A, rp('security.patrol.perform'), o((req) => S.scan(req, req.params.id, body(req))));
  router.post('/security/patrol-runs/:id/finish', A, rp('security.patrol.perform', 'security.patrol.manage'), o((req) => S.runFinish(req, req.params.id)));
  router.post('/security/patrol-runs/:id/photos', A, rp('security.patrol.perform'), o((req) => S.runPhoto(req, req.params.id), 201));
  router.get('/security/keys', A, rp('security.keys.manage'), pg((req) => S.keyList(req.query)));
  router.post('/security/keys', A, rp('security.keys.manage'), o((req) => S.keySave(req, null, body(req)), 201));
  router.put('/security/keys/:id', A, rp('security.keys.manage'), o((req) => S.keySave(req, req.params.id, body(req))));
  router.post('/security/keys/:id/issue', A, rp('security.keys.manage'), o((req) => S.keyIssue(req, req.params.id, body(req)), 201));
  router.post('/security/keys/:id/return', A, rp('security.keys.manage'), o((req) => S.keyReturn(req, req.params.id, body(req))));
  router.post('/security/keys/:id/report', A, rp('security.keys.manage'), o((req) => S.keyReport(req, req.params.id, body(req).status, body(req).note)));
  router.get('/security/key-history', A, rp('security.keys.manage', 'security.reports'), pg((req) => S.keyHistory(req.query)));
  router.get('/security/handovers', A, rp('security.handover'), pg((req) => S.handoverList(req.query)));
  router.post('/security/handovers', A, rp('security.handover'), o((req) => S.handoverCreate(req, body(req)), 201));
  router.post('/security/handovers/:id/acknowledge', A, rp('security.handover'), o((req) => S.handoverAck(req, req.params.id, body(req).note)));
  router.get('/security/reports/:type', A, rp('security.reports'), o((req) => S.reports(req, req.params.type, req.query)));
  settingsRoutes('/security', 'security', 'security.dashboard.view', 'security.configure');

  /* ================= 14.5 Visitors ================= */
  router.get('/visitors/dashboard', A, rp('visitor.view'), o((req) => V.dashboard(req)));
  router.get('/visitors', A, rp('visitor.view', 'visitor.register'), pg((req) => V.list(req, req.query)));
  router.post('/visitors', A, rp('visitor.register'), o((req) => V.register(req, body(req), key(req)), 201));
  router.get('/visitors/host-lookup', A, rp('visitor.viewHost'), o((req) => V.hostLookup(req, req.query.room)));
  router.get('/visitors/reports/:type', A, rp('visitor.reports'), o((req) => V.reports(req, req.params.type, req.query)));
  settingsRoutes('/visitors', 'visitor', 'visitor.view', 'visitor.configure');
  router.get('/visitors/:id', A, rp('visitor.view', 'visitor.approve'), o((req) => V.get(req, req.params.id)));
  router.post('/visitors/:id/approve', A, rp('visitor.approve'), o((req) => V.decide(req, req.params.id, true, body(req).note)));
  router.post('/visitors/:id/reject', A, rp('visitor.approve'), o((req) => V.decide(req, req.params.id, false, body(req).reason)));
  router.post('/visitors/:id/acknowledge', A, rp('visitor.approve', 'visitor.view'), o((req) => V.hostAck(req, req.params.id)));
  router.post('/visitors/:id/check-in', A, rp('visitor.gate'), o((req) => V.checkIn(req, req.params.id, body(req))));
  router.post('/visitors/:id/check-out', A, rp('visitor.gate'), o((req) => V.checkOut(req, req.params.id, body(req))));
  router.post('/visitors/:id/cancel', A, rp('visitor.register', 'visitor.gate'), o((req) => V.cancel(req, req.params.id, body(req).reason)));
  router.post('/visitors/:id/photo', A, rp('visitor.register', 'visitor.gate'), o((req) => V.photo(req, req.params.id), 201));

  /* ================= 14.6 Lost & found (hotel-wide; Phase 5 records are extended) ================= */
  router.get('/lost-found/dashboard', A, rp('lostfound.view'), o((req) => F.dashboard(req)));
  router.get('/lost-found/items', A, rp('lostfound.view', 'lostfound.register'), pg((req) => F.list(req, req.query)));
  router.post('/lost-found/items', A, rp('lostfound.register'), o((req) => F.register(req, body(req)), 201));
  router.get('/lost-found/match', A, rp('lostfound.match'), o((req) => F.matchSearch(req, req.query)));
  router.get('/lost-found/lost-reports', A, rp('lostfound.view'), pg((req) => F.lostList(req, req.query)));
  router.post('/lost-found/lost-reports', A, rp('lostfound.register'), o((req) => F.lostCreate(req, body(req)), 201));
  router.post('/lost-found/lost-reports/:id/close', A, rp('lostfound.close'), o((req) => F.lostClose(req, req.params.id, body(req).note)));
  router.get('/lost-found/reports/:type', A, rp('lostfound.reports'), o((req) => F.reports(req, req.params.type, req.query)));
  settingsRoutes('/lost-found', 'lostfound', 'lostfound.view', 'lostfound.configure');
  router.get('/lost-found/items/:id', A, rp('lostfound.view', 'lostfound.register'), o((req) => F.get(req, req.params.id)));
  router.post('/lost-found/items/:id/custody', A, rp('lostfound.custody'), o((req) => F.custody(req, req.params.id, body(req))));
  router.post('/lost-found/items/:id/owner', A, rp('lostfound.match'), o((req) => F.linkOwner(req, req.params.id, body(req))));
  router.post('/lost-found/items/:id/contact', A, rp('lostfound.match'), o((req) => F.contactAttempt(req, req.params.id, body(req))));
  router.post('/lost-found/items/:id/claims', A, rp('lostfound.register', 'lostfound.claim.verify'), o((req) => F.claimRequest(req, req.params.id, body(req)), 201));
  router.post('/lost-found/items/:id/claims/verify', A, rp('lostfound.claim.verify'), o((req) => F.claimVerify(req, req.params.id, body(req))));
  router.post('/lost-found/items/:id/approve-return', A, rp('lostfound.claim.verify', 'lostfound.return.approve'), o((req) => F.approveReturn(req, req.params.id)));
  router.post('/lost-found/items/:id/handover', A, rp('lostfound.return.handover'), o((req) => F.handover(req, req.params.id, body(req))));
  router.post('/lost-found/items/:id/unclaimed', A, rp('lostfound.close'), o((req) => F.markUnclaimed(req, req.params.id, body(req).note)));
  router.post('/lost-found/items/:id/reopen', A, rp('lostfound.close'), o((req) => F.reopen(req, req.params.id)));
  router.post('/lost-found/items/:id/disposal', A, rp('lostfound.close'), o((req) => F.disposal(req, req.params.id, body(req))));
  router.post('/lost-found/items/:id/photos', A, rp('lostfound.register'), o((req) => F.addPhoto(req, req.params.id), 201));

  /* ================= 14.7 Transport ================= */
  router.get('/transport/services', A, rp('transport.view'), o((req) => T.serviceList(req.query)));
  router.post('/transport/services', A, rp('transport.rates.manage'), o((req) => T.serviceSave(req, null, body(req)), 201));
  router.put('/transport/services/:id', A, rp('transport.rates.manage'), o((req) => T.serviceSave(req, req.params.id, body(req))));
  router.get('/transport/providers', A, rp('transport.view'), o(() => T.providerList()));
  router.post('/transport/providers', A, rp('transport.fleet.manage'), o((req) => T.providerSave(req, null, body(req)), 201));
  router.put('/transport/providers/:id', A, rp('transport.fleet.manage'), o((req) => T.providerSave(req, req.params.id, body(req))));
  router.get('/transport/vehicles', A, rp('transport.view'), o((req) => T.vehicleList(req.query)));
  router.post('/transport/vehicles', A, rp('transport.fleet.manage'), o((req) => T.vehicleSave(req, null, body(req)), 201));
  router.put('/transport/vehicles/:id', A, rp('transport.fleet.manage'), o((req) => T.vehicleSave(req, req.params.id, body(req))));
  router.post('/transport/vehicles/:id/blocks', A, rp('transport.fleet.manage'), o((req) => T.vehicleBlock(req, req.params.id, body(req)), 201));
  router.get('/transport/drivers', A, rp('transport.view'), o((req) => T.driverList(req)));
  router.post('/transport/drivers', A, rp('transport.fleet.manage'), o((req) => T.driverSave(req, null, body(req)), 201));
  router.put('/transport/drivers/:id', A, rp('transport.fleet.manage'), o((req) => T.driverSave(req, req.params.id, body(req))));
  router.get('/transport/availability', A, rp('transport.assign', 'transport.view'), o((req) => T.availability(req, req.query)));
  router.get('/transport/schedule', A, rp('transport.view'), o((req) => T.schedule(req, req.query)));
  router.get('/transport/trips', A, rp('transport.view'), pg((req) => T.list(req, req.query)));
  router.post('/transport/trips', A, rp('transport.request'), o((req) => T.create(req, body(req), key(req)), 201));
  router.get('/transport/reports/:type', A, rp('transport.reports'), o((req) => T.reports(req, req.params.type, req.query)));
  settingsRoutes('/transport', 'transport', 'transport.view', 'transport.configure');
  router.get('/transport/trips/:id', A, rp('transport.view'), o((req) => T.get(req, req.params.id)));
  router.put('/transport/trips/:id', A, rp('transport.request'), o((req) => T.update(req, req.params.id, body(req))));
  router.post('/transport/trips/:id/confirm', A, rp('transport.dispatch'), o((req) => T.confirm(req, req.params.id)));
  router.post('/transport/trips/:id/assign', A, rp('transport.assign'), o((req) => T.assign(req, req.params.id, body(req))));
  router.post('/transport/trips/:id/unassign', A, rp('transport.assign'), o((req) => T.unassign(req, req.params.id)));
  router.post('/transport/trips/:id/status', A, rp('transport.dispatch', 'transport.drive', 'transport.complete'), o((req) => T.move(req, req.params.id, body(req).status, body(req))));
  router.post('/transport/trips/:id/bill', A, rp('transport.complete'), o((req) => T.bill(req, req.params.id, body(req))));

  /* ================= 14.8 Corporate sales ================= */
  const party = (base, kind, view, manage, apr, permRoot) => {
    router.get(`${base}`, A, rp(view), pg((req) => SA.partyList(kind, req, req.query)));
    router.post(`${base}`, A, rp(manage), o((req) => SA.partySave(kind, req, null, body(req)), 201));
    router.get(`${base}/:id`, A, rp(view), o((req) => SA.partyGet(kind, req, req.params.id)));
    router.put(`${base}/:id`, A, rp(manage), o((req) => SA.partySave(kind, req, req.params.id, body(req))));
    router.post(`${base}/:id/documents`, A, rp(manage), o((req) => SA.partyPhoto(kind, req, req.params.id), 201));
    router.get(`${base}/:id/bookings`, A, rp(permRoot === 'sales' ? 'sales.bookings.view' : 'agents.view'), o((req) => SA.bookings(kind, req, req.params.id, req.query)));
    router.get(`${base}/:id/statement`, A, rp(permRoot === 'sales' ? 'sales.receivables.view' : 'agents.receivables.view'), o((req) => SA.statement(kind, req, req.params.id)));
  };
  party('/sales/accounts', 'corporate', 'sales.view', 'sales.account.manage', 'sales.agreement.approve', 'sales');
  party('/agents/profiles', 'agent', 'agents.view', 'agents.profile.manage', 'agents.agreement.approve', 'agents');
  for (const [base, kind, pre] of [['/sales/agreements', 'corporate', 'sales'], ['/agents/agreements', 'agent', 'agents']]) {
    router.get(base, A, rp(`${pre}.view`), pg((req) => SA.agreementList(kind, req, req.query)));
    router.post(base, A, rp(`${pre}.agreement.manage`), o((req) => SA.agreementCreate(kind, req, body(req)[kind === 'corporate' ? 'account' : 'agent'], body(req)), 201));
    router.get(`${base}/:id`, A, rp(`${pre}.view`), o((req) => SA.agreementGet(kind, req.params.id)));
    router.post(`${base}/:id/revise`, A, rp(`${pre}.agreement.manage`), o((req) => SA.agreementRevise(kind, req, req.params.id, body(req))));
    router.post(`${base}/:id/submit`, A, rp(`${pre}.agreement.manage`), o((req) => SA.agreementSubmit(kind, req, req.params.id)));
    router.post(`${base}/:id/approve`, A, rp(`${pre}.agreement.approve`), o((req) => SA.agreementDecide(kind, req, req.params.id, true, body(req).note)));
    router.post(`${base}/:id/reject`, A, rp(`${pre}.agreement.approve`), o((req) => SA.agreementDecide(kind, req, req.params.id, false, body(req).reason)));
    router.post(`${base}/:id/terminate`, A, rp(`${pre}.agreement.approve`), o((req) => SA.agreementTerminate(kind, req, req.params.id, body(req).reason)));
    router.post(`${base}/:id/renew`, A, rp(`${pre}.agreement.manage`), o((req) => SA.renew(kind, req, req.params.id, body(req)), 201));
  }
  router.get('/sales/leads', A, rp('sales.view'), pg((req) => SA.leadList(req, req.query)));
  router.post('/sales/leads', A, rp('sales.lead.manage'), o((req) => SA.leadSave(req, null, body(req)), 201));
  router.get('/sales/leads/:id', A, rp('sales.view'), o((req) => SA.leadGet(req.params.id)));
  router.put('/sales/leads/:id', A, rp('sales.lead.manage'), o((req) => SA.leadSave(req, req.params.id, body(req))));
  router.post('/sales/leads/:id/status', A, rp('sales.lead.manage'), o((req) => SA.leadStatus(req, req.params.id, body(req).status, body(req).note)));
  router.post('/sales/leads/:id/convert', A, rp('sales.account.manage'), o((req) => SA.leadConvert(req, req.params.id)));
  router.get('/sales/activities', A, rp('sales.view', 'agents.view'), pg((req) => SA.activityList(req, req.query)));
  router.post('/sales/activities', A, rp('sales.activity.manage'), o((req) => SA.activityCreate(req, body(req)), 201));
  router.post('/sales/activities/:id/done', A, rp('sales.activity.manage'), o((req) => SA.activityDone(req, req.params.id)));
  router.get('/sales/reports/:type', A, rp('sales.reports'), o((req) => SA.reports('corporate', req, req.params.type, req.query)));
  settingsRoutes('/sales', 'sales', 'sales.view', 'sales.configure');

  /* ================= 14.9 Travel agents ================= */
  router.post('/agents/link-reservation', A, rp('agents.booking.link', 'sales.account.manage'), o((req) => SA.linkReservation(req, body(req).reservation, body(req))));
  router.post('/agents/unlink-reservation', A, rp('agents.booking.link', 'sales.account.manage'), o((req) => SA.unlinkReservation(req, body(req).reservation, body(req).kind)));
  router.get('/agents/bookings', A, rp('agents.view'), pg((req) => SA.agentBookings(req, req.query)));
  router.get('/agents/commissions', A, rp('agents.commission.manage'), pg((req) => SA.commissionList(req, req.query)));
  router.post('/agents/commissions/:id/:action(approve|payable|link-expense|adjust)', A, rp('agents.commission.manage'), o((req) => SA.commissionAction(req, req.params.id, req.params.action, body(req))));
  router.get('/agents/reports/:type', A, rp('agents.reports'), o((req) => SA.reports('agent', req, req.params.type, req.query)));
  settingsRoutes('/agents', 'agents', 'agents.view', 'agents.profile.manage');
};
