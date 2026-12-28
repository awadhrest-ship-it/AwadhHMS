/**
 * Phase 14 models - Banquet, Events, Laundry, Security, Visitor Entry, Lost-and-Found (extension), Transport, Corporate Sales, Travel Agents.
 * Rules (same as Phases 12-13): money = integer paise (`*Minor`); financial truth stays in Phase 3 Folio / Payment and Phase 12 (receivables, projection) -
 * nothing here is a second ledger; stock stays in Phase 4 (StockMovement/StockBalance); staff work stays in Phase 11 (EmployeeTask); every status change is recorded in `history`.
 */
const { Schema, model } = require('mongoose');
const { DEPARTMENTS } = require('../config/permissions');
const ref = (m, o = {}) => ({ type: Schema.Types.ObjectId, ref: m, ...o });
const minor = { type: Number, default: 0, validate: { validator: Number.isSafeInteger, message: 'must be an integer number of paise' } };
const hist = new Schema({ at: { type: Date, default: Date.now }, by: ref('User'), byName: String, action: String, note: String, from: String, to: String }, { _id: false });
const money = { amountMinor: minor };
const T = { timestamps: true };

/* ---------------------------------------------------------------- shared: concurrency-safe resource slots (venue / vehicle / driver)
 * One row per resource per time slot with a UNIQUE index. A booking inserts all of its slots; a duplicate-key error means somebody else holds one of them,
 * so overlap can never be created, even by simultaneous requests on a standalone MongoDB (no transactions needed). */
const ResourceSlot = model('ResourceSlot', new Schema({ kind: { type: String, enum: ['venue', 'vehicle', 'driver'], required: true }, resource: ref('Object', { required: true }), slot: { type: Number, required: true }, owner: Schema.Types.ObjectId, ownerType: String, note: String, expiresAt: Date }, { versionKey: false }).index({ kind: 1, resource: 1, slot: 1 }, { unique: true }).index({ owner: 1 }).index({ expiresAt: 1 }));

/** Generic idempotency store for Phase 14 money / stock side effects: the first caller of a key owns it; later callers get the stored result or a 409 while it is still running. */
const IdemKey = model('Phase14Key', new Schema({ key: { type: String, required: true, unique: true }, state: { type: String, enum: ['pending', 'done'], default: 'pending' }, result: Schema.Types.Mixed }, T));

/* ---------------------------------------------------------------- 14.1 Banquet */
const cap = { max: Number, theatre: Number, classroom: Number, boardroom: Number, ushape: Number, banquet: Number, reception: Number };
const BanquetVenue = model('BanquetVenue', new Schema({
  code: { type: String, required: true, unique: true, trim: true, uppercase: true, maxlength: 12 }, name: { type: String, required: true, trim: true, maxlength: 80 },
  type: { type: String, default: 'Banquet Hall', trim: true }, floor: String, description: { type: String, maxlength: 1000 },
  capacity: cap, facilities: [String], equipment: [{ _id: false, name: String, quantity: Number }], images: [ref('Attachment')],
  pricing: { _id: false, hallRentalMinor: minor, perHourMinor: minor, notes: String },
  rules: { _id: false, minHours: Number, maxHours: Number, bufferBeforeMin: Number, bufferAfterMin: Number, notes: String },
  active: { type: Boolean, default: true }, history: [hist],
}, T));
const VenueBlock = model('VenueBlock', new Schema({ venue: ref('BanquetVenue', { required: true, index: true }), from: { type: Date, required: true }, to: { type: Date, required: true }, kind: { type: String, enum: ['Maintenance', 'Blocked'], default: 'Maintenance' }, reason: { type: String, required: true }, status: { type: String, enum: ['Active', 'Released'], default: 'Active', index: true }, createdBy: ref('User'), releasedBy: ref('User'), history: [hist] }, T));
const BanquetPackage = model('BanquetPackage', new Schema({
  name: { type: String, required: true, trim: true, unique: true }, category: { type: String, default: 'Custom' }, basis: { type: String, enum: ['per-person', 'fixed', 'per-hour'], default: 'per-person' },
  unitPriceMinor: minor, minGuests: Number, description: String, inclusions: [String], optional: { type: Boolean, default: false }, active: { type: Boolean, default: true },
}, T));
const lineSchema = new Schema({ kind: { type: String, enum: ['venue', 'package', 'item', 'service'], default: 'item' }, description: { type: String, required: true }, basis: { type: String, enum: ['per-person', 'fixed', 'per-hour'], default: 'fixed' }, quantity: { type: Number, default: 1 }, unitPriceMinor: minor, optional: { type: Boolean, default: false }, selected: { type: Boolean, default: true }, amountMinor: minor, package: ref('BanquetPackage') }, { _id: false });
const totalsSchema = new Schema({ subtotalMinor: minor, discountMinor: minor, taxableMinor: minor, taxMinor: minor, totalMinor: minor, taxes: [{ _id: false, code: String, name: String, ratePercent: Number, amountMinor: Number }] }, { _id: false });
const BanquetEnquiry = model('BanquetEnquiry', new Schema({
  enquiryNumber: { type: String, unique: true }, contact: { _id: false, name: { type: String, required: true }, phone: { type: String, required: true }, email: String, organization: String },
  eventType: { type: String, required: true }, expectedDate: { type: Date, index: true }, alternativeDates: [Date], guests: Number, preferredVenue: ref('BanquetVenue'), facilities: [String],
  foodBeverage: String, accommodation: String, budgetMinor: minor, specialRequests: String, source: { type: String, default: 'Direct enquiry' },
  assignedTo: ref('User', { index: true }), assignedName: String, followUpAt: { type: Date, index: true }, followUpNotifiedAt: Date, corporateAccount: ref('CorporateAccount'), travelAgent: ref('TravelAgent'),
  status: { type: String, enum: ['New', 'Contacted', 'Site Visit Scheduled', 'Quotation in Progress', 'Quotation Sent', 'Negotiation', 'Confirmed', 'Lost', 'Cancelled'], default: 'New', index: true },
  lostReason: String, booking: ref('BanquetBooking'),
  activities: [{ _id: false, at: { type: Date, default: Date.now }, by: ref('User'), byName: String, kind: { type: String, default: 'Note' }, note: String }],
  tasks: [{ title: String, dueAt: Date, done: { type: Boolean, default: false }, doneAt: Date, createdBy: ref('User') }], history: [hist], createdBy: ref('User'),
}, T));
const BanquetQuotation = model('BanquetQuotation', new Schema({
  quotationNumber: { type: String, unique: true }, enquiry: ref('BanquetEnquiry', { index: true }), customer: { _id: false, name: String, phone: String, email: String, organization: String },
  eventName: String, eventType: String, venue: ref('BanquetVenue'), venueName: String, start: Date, end: Date, guests: Number, version: { type: Number, default: 1 }, lines: [lineSchema], discountMinor: minor, discountReason: String, discountApproval: ref('ApprovalRequest'), discountApproved: { type: Boolean, default: false }, totals: totalsSchema,
  validUntil: Date, terms: String, status: { type: String, enum: ['Draft', 'Pending Discount Approval', 'Sent', 'Accepted', 'Rejected', 'Expired', 'Superseded'], default: 'Draft', index: true },
  revisions: [{ _id: false, version: Number, at: Date, by: ref('User'), byName: String, note: String, lines: [lineSchema], discountMinor: Number, totals: totalsSchema, validUntil: Date }], sentAt: Date, sentVia: String, booking: ref('BanquetBooking'), history: [hist], createdBy: ref('User'),
}, T));
const BanquetBooking = model('BanquetBooking', new Schema({
  bookingNumber: { type: String, unique: true }, quotation: ref('BanquetQuotation'), enquiry: ref('BanquetEnquiry'),
  customer: { _id: false, name: { type: String, required: true }, phone: { type: String, required: true }, email: String, organization: String }, guest: ref('Guest'), corporateAccount: ref('CorporateAccount'), travelAgent: ref('TravelAgent'),
  eventName: { type: String, required: true }, eventType: String, venue: ref('BanquetVenue', { required: true, index: true }), venueName: String,
  start: { type: Date, required: true, index: true }, end: { type: Date, required: true }, setupMinutes: { type: Number, default: 0 }, teardownMinutes: { type: Number, default: 0 }, blockStart: Date, blockEnd: Date,
  guests: Number, packageName: String, lines: [lineSchema], totals: totalsSchema, agreedMinor: minor,
  extraCharges: [{ description: String, amountMinor: Number, taxMinor: { type: Number, default: 0 }, at: { type: Date, default: Date.now }, by: ref('User'), byName: String, key: String, posted: { type: Boolean, default: false }, sourceRef: String }],
  advanceRequiredMinor: minor, paymentSchedule: [{ label: String, dueDate: Date, amountMinor: Number }], cancellationTerms: String, specialConditions: String,
  folio: ref('Folio'), baseChargePosted: { type: Boolean, default: false }, receivedMinor: minor, refundedMinor: minor,
  status: { type: String, enum: ['Hold', 'Confirmed', 'In Progress', 'Completed', 'Settled', 'Closed', 'Cancelled', 'Expired'], default: 'Confirmed', index: true },
  holdExpiresAt: { type: Date, index: true }, readiness: [{ label: String, done: { type: Boolean, default: false }, doneAt: Date, doneBy: ref('User') }], venueSetupConfirmedAt: Date,
  guestCountLog: [{ _id: false, at: Date, by: ref('User'), count: Number, note: String }], incidents: [{ _id: false, at: { type: Date, default: Date.now }, by: ref('User'), byName: String, kind: { type: String, enum: ['Incident', 'Complaint'] }, note: String }],
  fbRequests: [{ _id: false, at: { type: Date, default: Date.now }, by: ref('User'), description: String, quantity: Number, status: { type: String, default: 'Requested' } }],
  cancellation: { _id: false, at: Date, by: ref('User'), reason: String, penaltyMinor: Number, approval: ref('ApprovalRequest'), state: { type: String, enum: ['Requested', 'Approved', 'Rejected', 'Applied'] } },
  reschedules: [{ _id: false, at: Date, by: ref('User'), fromStart: Date, fromEnd: Date, toStart: Date, toEnd: Date, reason: String }], beoVersion: { type: Number, default: 0 }, event: ref('EventPlan'),
  completedAt: Date, closedAt: Date, history: [hist], createdBy: ref('User'),
}, T).index({ venue: 1, start: 1 }));
const BanquetBEO = model('BanquetBEO', new Schema({
  booking: ref('BanquetBooking', { required: true, index: true }), beoNumber: String, version: { type: Number, required: true }, status: { type: String, enum: ['Draft', 'Pending Approval', 'Approved', 'Issued', 'Superseded'], default: 'Draft', index: true },
  schedule: [{ _id: false, time: String, activity: String, note: String }], setup: { _id: false, layout: String, seating: String, notes: String }, guests: Number, menu: [{ _id: false, course: String, items: String, menuItem: ref('MenuItem') }], beverages: String, decoration: String, audioVisual: String, equipment: [{ _id: false, name: String, quantity: Number }],
  specialInstructions: String, staffing: [{ _id: false, role: String, count: Number, department: String }], times: { _id: false, setup: Date, service: Date, breakdown: Date }, responsible: [{ _id: false, department: String, user: ref('User'), name: String }],
  departmentTasks: [{ _id: false, department: String, title: String, task: ref('EmployeeTask'), dueAt: Date }], changeNote: String, approvedBy: ref('User'), approvedAt: Date, issuedAt: Date, createdBy: ref('User'), createdByName: String,
}, T).index({ booking: 1, version: 1 }, { unique: true }));

/* ---------------------------------------------------------------- 14.2 Events */
const EventPlan = model('EventPlan', new Schema({
  eventNumber: { type: String, unique: true }, name: { type: String, required: true, trim: true }, category: { type: String, default: 'Other' }, description: String, internal: { type: Boolean, default: false },
  owner: { _id: false, name: String, phone: String, email: String, organization: String }, manager: ref('User'), managerName: String, start: { type: Date, required: true, index: true }, end: { type: Date, required: true },
  venue: ref('BanquetVenue'), location: String, expectedAttendance: Number, actualAttendance: Number, budgetMinor: minor, instructions: String, booking: ref('BanquetBooking'),
  status: { type: String, enum: ['Draft', 'Planned', 'Approved', 'In Progress', 'Completed', 'Cancelled'], default: 'Draft', index: true }, approval: { _id: false, by: ref('User'), at: Date, note: String },
  milestones: [{ title: String, dueAt: Date, done: { type: Boolean, default: false }, doneAt: Date }], checklist: [{ label: String, group: { type: String, default: 'Planning' }, done: { type: Boolean, default: false }, doneAt: Date, doneBy: ref('User') }],
  resources: [{ name: String, kind: { type: String, default: 'Equipment' }, quantity: Number, ready: { type: Boolean, default: false }, note: String }], tasks: [ref('EmployeeTask')],
  vendors: [{ vendor: ref('Vendor'), name: String, contact: String, serviceType: String, agreedService: String, quotedMinor: minor, finalMinor: minor, paymentStatus: { type: String, enum: ['Unpaid', 'Part-paid', 'Paid'], default: 'Unpaid' }, paymentRef: String, schedule: Date, notes: String, external: { type: Boolean, default: false } }],
  expenses: [{ description: String, amountMinor: Number, expenseRef: ref('Expense'), at: { type: Date, default: Date.now }, by: ref('User') }],
  communications: [{ _id: false, at: { type: Date, default: Date.now }, by: ref('User'), byName: String, note: String }], incidents: [{ _id: false, at: { type: Date, default: Date.now }, by: ref('User'), byName: String, note: String }], onDayChanges: [{ _id: false, at: { type: Date, default: Date.now }, by: ref('User'), note: String }],
  review: { _id: false, at: Date, by: ref('User'), rating: Number, notes: String }, completedAt: Date, cancelReason: String, history: [hist], createdBy: ref('User'),
}, T));

/* ---------------------------------------------------------------- 14.3 Laundry */
const LaundryService = model('LaundryService', new Schema({ code: { type: String, required: true, unique: true, uppercase: true, trim: true }, name: { type: String, required: true }, kind: { type: String, default: 'Custom' }, turnaroundHours: { type: Number, default: 24 }, express: { type: Boolean, default: false }, active: { type: Boolean, default: true }, notes: String, restrictedCategories: [String], prices: [{ _id: false, category: String, priceMinor: Number }], defaultPriceMinor: minor }, T));
const LaundryRequest = model('LaundryRequest', new Schema({
  requestNumber: { type: String, unique: true }, guest: ref('Guest', { required: true, index: true }), reservation: ref('Reservation', { index: true }), room: ref('Room'), roomNumber: String, guestName: String, requestedBy: ref('User'), requestedByName: String,
  pickupAt: Date, expectedDeliveryAt: Date, specialInstructions: String, express: { type: Boolean, default: false },
  items: [{ description: { type: String, required: true }, category: String, quantity: { type: Number, default: 1, min: 1 }, colour: String, brand: String, condition: String, stains: String, service: ref('LaundryService'), serviceName: String, unitPriceMinor: minor, amountMinor: minor, tag: String, status: { type: String, enum: ['Collected', 'Processing', 'Ready', 'Delivered', 'Missing', 'Damaged', 'Disputed', 'Rewash'], default: 'Collected' }, note: String, photos: [ref('Attachment')] }],
  status: { type: String, enum: ['Requested', 'Pickup Scheduled', 'Collected', 'Received at Laundry', 'Processing', 'Quality Check', 'Ready for Delivery', 'Out for Delivery', 'Delivered', 'Cancelled', 'Issue Reported'], default: 'Requested', index: true },
  subtotalMinor: minor, taxMinor: minor, totalMinor: minor, charge: { _id: false, state: { type: String, enum: ['None', 'Posting', 'Posted', 'Waived', 'Failed'], default: 'None' }, folio: ref('Folio'), postedAt: Date, sourceRef: String, error: String, approval: ref('ApprovalRequest') },
  collectedBy: ref('User'), collectedAt: Date, receivedAt: Date, deliveredBy: ref('User'), deliveredAt: Date, deliveryAck: { _id: false, name: String, note: String, at: Date }, batch: ref('LaundryBatch'), issues: [{ _id: false, at: Date, by: ref('User'), kind: String, note: String }],
  custody: [{ _id: false, at: Date, by: ref('User'), byName: String, holder: String, status: String, note: String }], idempotencyKey: { type: String, unique: true, sparse: true }, overdueNotifiedAt: Date, history: [hist],
}, T));
const LaundryBatch = model('LaundryBatch', new Schema({
  batchNumber: { type: String, unique: true }, kind: { type: String, enum: ['Guest', 'Linen', 'Uniform'], required: true, index: true }, status: { type: String, enum: ['Open', 'In Process', 'Quality Check', 'Completed', 'Cancelled'], default: 'Open', index: true },
  machine: String, workstation: String, assignedTo: ref('User'), assignedName: String, requests: [ref('LaundryRequest')], linen: [{ _id: false, item: ref('InventoryItem'), itemName: String, quantity: Number }], startedAt: Date, completedAt: Date, estimatedMinutes: Number, capacityKg: Number, weightKg: Number,
  quality: { _id: false, passed: Boolean, note: String, by: ref('User'), at: Date, rewash: [{ _id: false, request: ref('LaundryRequest'), item: String, reason: String }] }, rewashOf: ref('LaundryBatch'), history: [hist], createdBy: ref('User'),
}, T));
const LinenMovement = model('LinenMovement', new Schema({
  movementNumber: { type: String, unique: true }, kind: { type: String, enum: ['request-clean', 'issue-clean', 'send-soiled', 'receive-soiled', 'start-process', 'finish-process', 'return-clean', 'damaged', 'loss', 'condemn', 'replacement', 'shortage'], required: true, index: true },
  item: ref('InventoryItem', { required: true, index: true }), itemName: String, quantity: { type: Number, required: true, min: 0.001 }, fromDepartment: String, toDepartment: String, room: ref('Room'), roomNumber: String, batch: ref('LaundryBatch'),
  state: { type: String, enum: ['recorded', 'applied', 'failed'], default: 'recorded' }, stockMovement: ref('StockMovement'), reason: String, idempotencyKey: { type: String, required: true, unique: true }, by: ref('User'), byName: String, error: String,
}, T));
/** Per item + state counts for hotel linen that is NOT plain department stock (soiled / in-process / damaged awaiting decision / condemned). Clean stock lives in Phase 4 (department balances). Changed only by a LinenMovement. */
const LinenState = model('LinenState', new Schema({ item: ref('InventoryItem', { required: true }), state: { type: String, enum: ['soiled', 'in-process', 'damaged', 'condemned', 'lost'], required: true }, department: { type: String, default: 'Laundry' }, quantity: { type: Number, default: 0 } }, T).index({ item: 1, state: 1, department: 1 }, { unique: true }));

/* ---------------------------------------------------------------- 14.4 Security */
const SecurityIncident = model('SecurityIncident', new Schema({
  incidentNumber: { type: String, unique: true }, occurredAt: { type: Date, required: true, index: true }, location: { type: String, required: true }, category: { type: String, required: true, index: true }, severity: { type: String, required: true, index: true }, description: { type: String, required: true },
  persons: [{ _id: false, name: String, role: String, note: String }], witnesses: [{ _id: false, name: String, contact: String }], guest: ref('Guest'), reservation: ref('Reservation'), employee: ref('Employee'), visitor: ref('VisitorEntry'),
  photos: [ref('Attachment')], reportedBy: ref('User'), reportedByName: String, assignedTo: ref('User'), assignedName: String, actions: [{ _id: false, at: { type: Date, default: Date.now }, by: ref('User'), byName: String, note: String }],
  escalations: [{ _id: false, at: Date, by: ref('User'), byName: String, to: String, note: String, level: Number }], checklist: [{ label: String, done: { type: Boolean, default: false }, doneAt: Date, doneBy: ref('User') }],
  status: { type: String, enum: ['Reported', 'Acknowledged', 'Under Investigation', 'Escalated', 'Action Required', 'Resolved', 'Closed'], default: 'Reported', index: true }, resolution: String, resolvedAt: Date, closedAt: Date, closedBy: ref('User'), history: [hist], idempotencyKey: { type: String, unique: true, sparse: true },
}, T));
const SecurityLog = model('SecurityLog', new Schema({ at: { type: Date, default: Date.now, index: true }, shift: String, by: ref('User'), byName: String, location: String, observation: { type: String, required: true }, action: String, incident: ref('SecurityIncident'), handoverNote: Boolean, entryNumber: { type: String, unique: true }, businessDate: { type: String, index: true } }, { timestamps: { createdAt: true, updatedAt: false } }));   // append-only: no update route exists
const PatrolRoute = model('PatrolRoute', new Schema({ name: { type: String, required: true, unique: true }, shift: String, frequencyMinutes: { type: Number, default: 120 }, instructions: String, assignedTo: [ref('User')], active: { type: Boolean, default: true }, windowStart: { type: String, default: '00:00' }, windowEnd: { type: String, default: '23:59' },
  checkpoints: [{ code: { type: String, required: true }, name: { type: String, required: true }, location: String, tokenHash: { type: String, select: false }, tokenPrefix: String, photoRequired: { type: Boolean, default: false }, order: Number }] }, T));
const PatrolRun = model('PatrolRun', new Schema({ route: ref('PatrolRoute', { required: true, index: true }), routeName: String, guard: ref('User', { index: true }), guardName: String, businessDate: { type: String, index: true }, slotKey: { type: String, unique: true, sparse: true }, dueAt: Date, startedAt: Date, completedAt: Date, status: { type: String, enum: ['Scheduled', 'In Progress', 'Completed', 'Missed', 'Partial'], default: 'Scheduled', index: true },
  scans: [{ _id: false, code: String, name: String, at: Date, note: String, photo: ref('Attachment'), verified: Boolean }], expected: Number, missedNotifiedAt: Date }, T));
const KeyItem = model('KeyItem', new Schema({ identifier: { type: String, required: true, unique: true, trim: true }, kind: { type: String, default: 'Key' }, area: String, room: ref('Room'), description: String, status: { type: String, enum: ['Available', 'Issued', 'Lost', 'Damaged', 'Retired'], default: 'Available', index: true }, current: { _id: false, issue: ref('KeyIssue'), holder: String, issuedAt: Date }, active: { type: Boolean, default: true } }, T));   // never stores codes or credentials
const KeyIssue = model('KeyIssue', new Schema({ key: ref('KeyItem', { required: true, index: true }), identifier: String, issuedTo: { type: String, required: true }, issuedToUser: ref('User'), purpose: String, issuedBy: ref('User'), issuedByName: String, issuedAt: { type: Date, default: Date.now }, returnedAt: Date, returnedTo: ref('User'), status: { type: String, enum: ['Issued', 'Returned', 'Lost', 'Damaged'], default: 'Issued', index: true }, note: String, expectedReturnAt: Date }, T));
const SecurityHandover = model('SecurityHandover', new Schema({ handoverNumber: { type: String, unique: true }, outgoing: ref('User'), outgoingName: String, incoming: ref('User'), incomingName: String, shift: String, snapshot: { _id: false, openIncidents: [Schema.Types.Mixed], visitorsInside: Number, visitorsInsideList: [Schema.Types.Mixed], keysOut: [Schema.Types.Mixed], patrol: Schema.Types.Mixed }, observations: String, pendingTasks: String, notes: String, status: { type: String, enum: ['Pending Acknowledgement', 'Acknowledged'], default: 'Pending Acknowledgement', index: true }, acknowledgedAt: Date, acknowledgeNote: String }, T));

/* ---------------------------------------------------------------- 14.5 Visitors */
const visitorSchema = new Schema({
  entryNumber: { type: String, unique: true }, name: { type: String, required: true, trim: true }, mobile: { type: String, trim: true }, email: String, organization: String, category: { type: String, required: true, index: true },
  idType: String, idRef: String, hostType: { type: String, enum: ['Guest', 'Employee', 'Department', 'Other'], default: 'Other' }, hostName: String, hostUser: ref('User', { index: true }), hostGuest: ref('Guest'), hostReservation: ref('Reservation'), hostRoom: String, department: String,
  purpose: { type: String, required: true }, companions: { type: Number, default: 0 }, vehicle: String, gate: String, expectedAt: { type: Date, index: true }, expectedExitAt: Date, photo: ref('Attachment'), pass: String,
  approval: { _id: false, required: { type: Boolean, default: false }, status: { type: String, enum: ['Not Required', 'Pending', 'Approved', 'Rejected'], default: 'Not Required' }, by: ref('User'), byName: String, at: Date, reason: String, hostAcknowledgedAt: Date },
  status: { type: String, enum: ['Expected', 'Pending Approval', 'Approved', 'Rejected', 'Inside', 'Checked Out', 'Cancelled', 'No Show'], default: 'Expected', index: true }, checkedInAt: { type: Date, index: true }, checkedInBy: ref('User'), checkedOutAt: Date, checkedOutBy: ref('User'), passReturned: Boolean, overdueNotifiedAt: Date, businessDate: { type: String, index: true },
  registeredBy: ref('User'), history: [hist], idempotencyKey: { type: String, unique: true, sparse: true },
}, T);
visitorSchema.index({ pass: 1 }, { unique: true, partialFilterExpression: { status: 'Inside', pass: { $type: 'string' } } });
visitorSchema.index({ mobile: 1 }, { unique: true, partialFilterExpression: { status: 'Inside', mobile: { $type: 'string' } } });
const VisitorEntry = model('VisitorEntry', visitorSchema);

/* ---------------------------------------------------------------- 14.6 Lost & found (Phase 5 records are extended, not replaced - see services/phase14/lostfound.js) */
const LostItemReport = model('LostItemReport', new Schema({ reportNumber: { type: String, unique: true }, reporter: { _id: false, name: { type: String, required: true }, phone: String, email: String }, guest: ref('Guest'), reservation: ref('Reservation'), description: { type: String, required: true }, category: String, lostAt: String, lostDate: Date, roomNumber: String, status: { type: String, enum: ['Open', 'Matched', 'Closed'], default: 'Open', index: true }, matchedItem: ref('HousekeepingReport'), notes: String, createdBy: ref('User'), history: [hist] }, T));

/* ---------------------------------------------------------------- 14.7 Transport */
const TransportService = model('TransportService', new Schema({ code: { type: String, required: true, unique: true, uppercase: true }, name: { type: String, required: true }, kind: { type: String, default: 'Custom' }, basis: { type: String, enum: ['flat', 'per-km', 'per-hour', 'per-day'], default: 'flat' }, rateMinor: minor, taxPercent: { type: Number, default: 0 }, active: { type: Boolean, default: true }, notes: String }, T));
const TransportProvider = model('TransportProvider', new Schema({ name: { type: String, required: true, unique: true }, contact: String, phone: String, vendor: ref('Vendor'), notes: String, active: { type: Boolean, default: true } }, T));
const TransportVehicle = model('TransportVehicle', new Schema({ registration: { type: String, required: true, unique: true, uppercase: true, trim: true }, type: String, make: String, model: String, seats: Number, luggage: Number, owner: { type: String, enum: ['Hotel', 'Provider'], default: 'Hotel' }, provider: ref('TransportProvider'), driver: ref('TransportDriver'), active: { type: Boolean, default: true },
  blocks: [{ from: Date, to: Date, reason: String }], documents: [{ kind: String, expiresOn: Date, note: String }], expiryNotifiedAt: Date, custom: Schema.Types.Mixed }, T));
const TransportDriver = model('TransportDriver', new Schema({ name: { type: String, required: true }, phone: { type: String, required: true }, employee: ref('Employee'), user: ref('User', { index: true }), provider: ref('TransportProvider'), vehicle: ref('TransportVehicle'), licence: { _id: false, number: String, expiresOn: Date }, documents: [{ kind: String, expiresOn: Date, note: String }], active: { type: Boolean, default: true }, available: { type: Boolean, default: true }, expiryNotifiedAt: Date }, T));
const TransportTrip = model('TransportTrip', new Schema({
  tripNumber: { type: String, unique: true }, service: ref('TransportService'), serviceName: String, direction: { type: String, enum: ['Pickup', 'Drop', 'Transfer'], default: 'Pickup' },
  guest: ref('Guest', { index: true }), reservation: ref('Reservation', { index: true }), customerName: String, contactPhone: String, corporateAccount: ref('CorporateAccount'), travelAgent: ref('TravelAgent'),
  pickupAt: { type: Date, required: true, index: true }, estimatedMinutes: { type: Number, default: 60 }, pickupLocation: String, destination: String, flightTrain: String, passengers: { type: Number, default: 1 }, luggage: Number, vehiclePreference: String, specialRequests: String,
  driver: ref('TransportDriver', { index: true }), vehicle: ref('TransportVehicle', { index: true }), provider: ref('TransportProvider'),
  fareMinor: minor, taxMinor: minor, billingTo: { type: String, enum: ['Guest folio', 'Corporate', 'Travel agent', 'Direct payment', 'External provider', 'Not billed'], default: 'Guest folio' },
  providerCostMinor: minor, providerPayableRef: String, providerVendorInvoice: ref('VendorInvoice'),
  status: { type: String, enum: ['Requested', 'Confirmed', 'Assigned', 'Driver Notified', 'Driver Accepted', 'En Route', 'Arrived at Pickup', 'Guest Picked Up', 'In Transit', 'Completed', 'Cancelled', 'No Show', 'Incident Reported'], default: 'Requested', index: true },
  actualPickupAt: Date, actualDropAt: Date, notes: String, incidents: [{ _id: false, at: Date, by: ref('User'), kind: String, note: String }], cancelReason: String, delayMinutes: Number,
  charge: { _id: false, state: { type: String, enum: ['None', 'Posting', 'Posted', 'Failed', 'Not billed'], default: 'None' }, folio: ref('Folio'), sourceRef: String, postedAt: Date, error: String, payment: ref('Payment'), receivable: ref('ReceivableLink') },
  reminderSentAt: Date, history: [hist], createdBy: ref('User'), idempotencyKey: { type: String, unique: true, sparse: true },
}, T));

/* ---------------------------------------------------------------- 14.8 / 14.9 Corporate sales & travel agents (Phase 3 only holds a NAME on the guest profile, so the master record is created here, keyed to that name) */
const party = (extra = {}) => ({ name: { type: String, required: true, trim: true }, nameKey: { type: String, required: true, unique: true }, contacts: [{ name: String, role: { type: String, default: 'Contact' }, phone: String, email: String, decisionMaker: Boolean, finance: Boolean }],
  phone: String, email: String, address: String, billingAddress: String, taxId: String, registration: String, salesOwner: ref('User'), salesOwnerName: String, status: { type: String, enum: ['Prospect', 'Active', 'On Hold', 'Inactive'], default: 'Active', index: true }, communicationPreferences: String, notes: String, documents: [ref('Attachment')],
  creditLimitMinor: minor, creditDays: Number, paymentConditions: String, history: [hist], ...extra });
const CorporateAccount = model('CorporateAccount', new Schema(party({ category: String, industry: String, decisionMakers: String }), T));
const TravelAgent = model('TravelAgent', new Schema(party({ agencyType: String, commission: { _id: false, enabled: { type: Boolean, default: false }, basis: { type: String, enum: ['room-revenue', 'total-revenue', 'per-room-night', 'fixed'], default: 'room-revenue' }, ratePercent: Number, fixedMinor: Number } }), T));
const agreementBody = { agreementNumber: { type: String, unique: true }, title: String, version: { type: Number, default: 1 }, effectiveFrom: { type: Date, required: true }, effectiveTo: { type: Date, required: true, index: true },
  roomCategories: [ref('RoomCategory')], rates: [{ _id: false, roomCategory: ref('RoomCategory'), rateMinor: Number, label: String }], daysOfWeek: [Number], blackoutDates: [Date], roomNightCommitment: Number, bookingConditions: String, cancellationTerms: String, paymentTerms: String, creditDays: Number, creditLimitMinor: minor,
  ratePlan: ref('RatePlan'), status: { type: String, enum: ['Draft', 'Pending Approval', 'Active', 'Expired', 'Terminated', 'Superseded', 'Rejected'], default: 'Draft', index: true }, approval: ref('ApprovalRequest'), documents: [ref('Attachment')], terms: String, renewalOf: ref('CorporateAgreement'), expiryNotifiedAt: Date,
  revisions: [{ _id: false, version: Number, at: Date, by: ref('User'), byName: String, snapshot: Schema.Types.Mixed, note: String }], history: [hist], createdBy: ref('User') };
const CorporateAgreement = model('CorporateAgreement', new Schema({ account: ref('CorporateAccount', { required: true, index: true }), ...agreementBody }, T));
const AgentAgreement = model('AgentAgreement', new Schema({ agent: ref('TravelAgent', { required: true, index: true }), ...agreementBody, commissionOverride: { _id: false, enabled: Boolean, ratePercent: Number, fixedMinor: Number }, paymentSchedule: String }, T));
const SalesLead = model('SalesLead', new Schema({ leadNumber: { type: String, unique: true }, company: { type: String, required: true }, account: ref('CorporateAccount'), contact: { _id: false, name: String, phone: String, email: String }, source: { type: String, default: 'Direct enquiry' }, requirement: String, roomNights: Number, expectedRevenueMinor: minor, services: [String], banquetPotential: Boolean,
  followUpAt: { type: Date, index: true }, followUpNotifiedAt: Date, owner: ref('User', { index: true }), ownerName: String, probability: Number, expectedClosure: Date, status: { type: String, enum: ['New', 'Contacted', 'Qualified', 'Proposal Sent', 'Negotiation', 'Won', 'Lost', 'On Hold'], default: 'New', index: true }, lostReason: String, notes: String, history: [hist] }, T));
const SalesActivity = model('SalesActivity', new Schema({ kind: { type: String, enum: ['Call', 'Meeting', 'Email', 'Site Visit', 'Proposal', 'Follow-up', 'Complaint', 'Renewal', 'Note'], default: 'Note' }, account: ref('CorporateAccount', { index: true }), agent: ref('TravelAgent', { index: true }), lead: ref('SalesLead', { index: true }), subject: { type: String, required: true }, notes: String, at: { type: Date, default: Date.now, index: true }, dueAt: Date, done: { type: Boolean, default: true }, by: ref('User'), byName: String }, T));
const AgentCommission = model('AgentCommission', new Schema({ commissionNumber: { type: String, unique: true }, agent: ref('TravelAgent', { required: true, index: true }), reservation: ref('Reservation', { required: true, unique: true }), reservationNumber: String, basis: String, baseMinor: minor, ratePercent: Number, amountMinor: minor, adjustedMinor: minor,
  status: { type: String, enum: ['Accrued', 'Approved', 'Payable', 'Reversed', 'Paid'], default: 'Accrued', index: true }, approvedBy: ref('User'), approvedAt: Date, expense: ref('Expense'), history: [hist] }, T));

module.exports = { IdemKey, ResourceSlot, BanquetVenue, VenueBlock, BanquetPackage, BanquetEnquiry, BanquetQuotation, BanquetBooking, BanquetBEO, EventPlan, LaundryService, LaundryRequest, LaundryBatch, LinenMovement, LinenState,
  SecurityIncident, SecurityLog, PatrolRoute, PatrolRun, KeyItem, KeyIssue, SecurityHandover, VisitorEntry, LostItemReport, TransportService, TransportProvider, TransportVehicle, TransportDriver, TransportTrip,
  CorporateAccount, TravelAgent, CorporateAgreement, AgentAgreement, SalesLead, SalesActivity, AgentCommission };
