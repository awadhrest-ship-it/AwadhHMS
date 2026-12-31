/**
 * Phase 14 permission catalogue + role bundles (Banquet, Events, Laundry, Security, Visitor Entry, Lost-and-Found, Transport, Corporate Sales, Travel Agents).
 * The PDF names applicable roles for Phase 14 but defines NO per-action rights (all "to be finalized"): every bundle below is an editable demo default
 * (Settings -> Roles). Owner / General Manager hold everything. Nothing here is a confirmed hotel policy.
 */
const P = [
  // Banquet
  ['banquet.view', 'View banquet venues, calendar, bookings & event orders (own-department view of BEO)', 'Banquet'], ['banquet.venue.manage', 'Create / edit venues, blocks & maintenance periods', 'Banquet'],
  ['banquet.enquiry.view', 'View banquet enquiries & leads', 'Banquet'], ['banquet.enquiry.manage', 'Create / edit enquiries, follow-ups & communication history', 'Banquet'],
  ['banquet.quote.manage', 'Create & revise quotations; manage packages; request discounts (needs approval above the configured threshold)', 'Banquet'],
  ['banquet.booking.manage', 'Hold, confirm, reschedule & cancel banquet bookings', 'Banquet'], ['banquet.payment.record', 'Record banquet deposits, extra charges & settlement payments', 'Banquet'],
  ['banquet.beo.manage', 'Create, revise & issue Banquet Event Orders', 'Banquet'], ['banquet.beo.approve', 'Approve Banquet Event Orders', 'Banquet'],
  ['banquet.task.assign', 'Create departmental event tasks from a booking / BEO', 'Banquet'], ['banquet.event.close', 'Run readiness, complete & close banquet events', 'Banquet'],
  ['banquet.financial.view', 'See prices, payments & customer financial details of banquet bookings', 'Banquet'], ['banquet.reports', 'View banquet reports', 'Banquet'], ['banquet.configure', 'Configure banquet defaults (buffers, hold expiry, deposit, cancellation, validity)', 'Banquet'],
  // Events
  ['events.view', 'View events, calendar & planning', 'Events'], ['events.manage', 'Create / edit events, milestones, checklists & resources', 'Events'], ['events.task.assign', 'Create & assign event tasks (uses Staff tasks)', 'Events'],
  ['events.vendor.manage', 'Manage event vendors & costs', 'Events'], ['events.approve', 'Approve event plans', 'Events'], ['events.close', 'Run readiness, complete & close events', 'Events'], ['events.reports', 'View event reports', 'Events'],
  // Laundry
  ['laundry.view', 'View guest laundry requests & the laundry dashboard', 'Laundry'], ['laundry.request', 'Create guest laundry requests & record collection / delivery', 'Laundry'],
  ['laundry.process', 'Work the laundry queue: receive, batch, process, quality-check, rewash, report issues', 'Laundry'], ['laundry.catalogue.manage', 'Manage laundry services, garment categories & prices', 'Laundry'],
  ['laundry.charge', 'Post guest laundry charges to the folio & waive / adjust through approval', 'Laundry'],
  ['laundry.linen.view', 'View hotel linen stock states & movements', 'Laundry'], ['laundry.linen.request', 'Housekeeping: request clean linen, send soiled linen, report shortages & damage', 'Laundry'],
  ['laundry.linen.manage', 'Record linen movements, loss, condemnation & replacements (through the Phase 4 stock engine)', 'Laundry'], ['laundry.reports', 'View laundry reports', 'Laundry'], ['laundry.configure', 'Configure laundry machines, targets & rules', 'Laundry'],
  // Security
  ['security.dashboard.view', 'View the security dashboard', 'Security'], ['security.incident.record', 'Report security incidents', 'Security'], ['security.incident.investigate', 'Acknowledge, investigate, escalate & resolve incidents', 'Security'],
  ['security.incident.viewSensitive', 'See sensitive incident details (persons involved, guest / employee links)', 'Security'], ['security.incident.close', 'Close resolved incidents', 'Security'],
  ['security.log.write', 'Write to the occurrence book', 'Security'], ['security.log.view', 'Read the occurrence book', 'Security'],
  ['security.patrol.manage', 'Create patrol routes & checkpoints and see compliance', 'Security'], ['security.patrol.perform', 'Record checkpoint scans on assigned patrols', 'Security'],
  ['security.keys.manage', 'Operate the key & access-device register', 'Security'], ['security.handover', 'Create & acknowledge security shift handovers', 'Security'], ['security.reports', 'View security reports', 'Security'], ['security.configure', 'Configure severities, escalation, checklists & patrol rules', 'Security'],
  // Visitors
  ['visitor.register', 'Register visitors & issue passes', 'Visitor Entry'], ['visitor.approve', 'Approve / reject visitors (as host or gate approver)', 'Visitor Entry'], ['visitor.gate', 'Check visitors in & out, return passes', 'Visitor Entry'],
  ['visitor.view', 'View the gate dashboard, inside / expected lists & history', 'Visitor Entry'], ['visitor.viewHost', 'See the guest / room a visitor is meeting (otherwise only a host label is shown)', 'Visitor Entry'],
  ['visitor.reports', 'View visitor reports', 'Visitor Entry'], ['visitor.configure', 'Configure visitor categories, approval & ID policy', 'Visitor Entry'],
  // Lost & found (extends Phase 5)
  ['lostfound.view', 'View found items & lost reports (valuables excluded)', 'Lost & Found'], ['lostfound.register', 'Register found items & lost reports (any department)', 'Lost & Found'],
  ['lostfound.custody', 'Change custody / storage, record condition & verification', 'Lost & Found'], ['lostfound.match', 'Search guest records for a possible owner & record contact attempts', 'Lost & Found'],
  ['lostfound.claim.verify', 'Verify claims & claimant identity', 'Lost & Found'], ['lostfound.return.approve', 'Approve returns (needed above the configured value / for valuables)', 'Lost & Found'],
  ['lostfound.return.handover', 'Hand over an approved item and record the acknowledgement', 'Lost & Found'], ['lostfound.valuables.view', 'See valuable / sensitive found items', 'Lost & Found'],
  ['lostfound.close', 'Close records, mark unclaimed & request disposal', 'Lost & Found'], ['lostfound.reports', 'View lost-and-found reports', 'Lost & Found'], ['lostfound.configure', 'Configure categories, retention, reminders & valuables rules', 'Lost & Found'],
  // Transport
  ['transport.view', 'View transport requests, schedule & trips', 'Transport'], ['transport.request', 'Create & edit transport requests', 'Transport'], ['transport.assign', 'Assign drivers & vehicles / providers', 'Transport'],
  ['transport.dispatch', 'Dispatch, cancel & reschedule trips', 'Transport'], ['transport.drive', 'Driver actions on own trips: accept, en route, pick-up, drop, delay / incident', 'Transport'],
  ['transport.complete', 'Complete trips & record fare, billing destination and provider cost', 'Transport'], ['transport.fleet.manage', 'Manage vehicles, drivers, providers & blocking periods', 'Transport'],
  ['transport.rates.manage', 'Manage transport services & rates', 'Transport'], ['transport.financial.view', 'See fares, billing & provider costs', 'Transport'], ['transport.reports', 'View transport reports', 'Transport'], ['transport.configure', 'Configure transport defaults', 'Transport'],
  // Corporate sales
  ['sales.view', 'View corporate accounts, leads, agreements & activity', 'Corporate Sales'], ['sales.lead.manage', 'Manage leads & the sales pipeline', 'Corporate Sales'], ['sales.account.manage', 'Manage corporate accounts & contacts', 'Corporate Sales'],
  ['sales.agreement.manage', 'Create & revise corporate rate agreements & contracts', 'Corporate Sales'], ['sales.agreement.approve', 'Approve corporate agreements & exceptional credit terms', 'Corporate Sales'],
  ['sales.activity.manage', 'Log calls, meetings, proposals & follow-ups', 'Corporate Sales'], ['sales.bookings.view', 'View corporate bookings, room nights & revenue', 'Corporate Sales'], ['sales.receivables.view', 'View corporate receivables (read-only view of Phase 12)', 'Corporate Sales'],
  ['sales.reports', 'View corporate sales reports', 'Corporate Sales'], ['sales.configure', 'Configure sales stages, probabilities & reminders', 'Corporate Sales'],
  // Travel agents
  ['agents.view', 'View travel agents, agreements & bookings', 'Travel Agents'], ['agents.profile.manage', 'Manage travel-agent profiles', 'Travel Agents'], ['agents.agreement.manage', 'Create & revise agent agreements', 'Travel Agents'],
  ['agents.agreement.approve', 'Approve agent agreements & exceptional credit terms', 'Travel Agents'], ['agents.booking.link', 'Link reservations to an agent & record voucher references', 'Travel Agents'], ['agents.receivables.view', 'View agent receivables, ageing & statements (read-only view of Phase 12)', 'Travel Agents'],
  ['agents.commission.manage', 'Configure & approve agent commission', 'Travel Agents'], ['agents.reports', 'View travel-agent reports', 'Travel Agents'],
];
const codes = P.map((p) => p[0]); const mod = (m) => codes.filter((c) => c.startsWith(`${m}.`));
const pick = (...xs) => xs.flat();
const BANQ_VIEW = ['banquet.view'];
const BANQ_MANAGER = [...mod('banquet'), ...mod('events'), 'lostfound.view', 'lostfound.register', 'visitor.register', 'sales.view', 'sales.lead.manage', 'sales.activity.manage'];
const SALES_MANAGER = [...mod('sales').filter((c) => !['sales.agreement.approve', 'sales.configure'].includes(c)), ...mod('agents').filter((c) => !['agents.agreement.approve', 'agents.commission.manage'].includes(c)), 'banquet.view', 'banquet.enquiry.view', 'banquet.enquiry.manage', 'banquet.quote.manage', 'transport.view', 'transport.request', 'lostfound.register'];
const FRONT_OFFICE = ['banquet.view', 'laundry.view', 'laundry.request', 'laundry.charge', 'transport.view', 'transport.request', 'transport.assign', 'transport.dispatch', 'transport.complete', 'visitor.register', 'visitor.approve', 'visitor.gate', 'visitor.view', 'visitor.viewHost', 'lostfound.view', 'lostfound.register', 'lostfound.custody', 'lostfound.match', 'lostfound.claim.verify', 'lostfound.return.handover', 'agents.view', 'agents.booking.link', 'sales.view', 'sales.bookings.view', 'sales.account.manage', 'sales.reports'];
const RECEPTIONIST = ['laundry.view', 'laundry.request', 'transport.view', 'transport.request', 'visitor.register', 'visitor.approve', 'visitor.gate', 'visitor.view', 'visitor.viewHost', 'lostfound.view', 'lostfound.register', 'lostfound.match', 'agents.booking.link'];
const SEC_GUARD = ['security.dashboard.view', 'security.incident.record', 'security.log.write', 'security.log.view', 'security.patrol.perform', 'security.handover', 'visitor.register', 'visitor.gate', 'visitor.view', 'lostfound.view', 'lostfound.register'];
const SEC_SUP = [...mod('security').filter((c) => c !== 'security.configure'), ...mod('visitor').filter((c) => !['visitor.configure', 'visitor.viewHost'].includes(c)), 'lostfound.view', 'lostfound.register', 'lostfound.custody', 'lostfound.valuables.view', 'lostfound.claim.verify', 'lostfound.return.handover'];
const HK = ['laundry.view', 'laundry.linen.view', 'laundry.linen.request', 'laundry.process', 'laundry.reports', 'lostfound.view', 'lostfound.register', 'lostfound.custody', 'lostfound.match', 'lostfound.claim.verify', 'lostfound.return.handover', 'lostfound.reports', 'lostfound.close', 'lostfound.valuables.view', 'banquet.view'];
const HK_STAFF = ['laundry.linen.request', 'lostfound.register'];
const LAUNDRY_SUP = [...mod('laundry').filter((c) => c !== 'laundry.configure'), 'lostfound.register'];
const DRIVER = ['transport.view', 'transport.drive'];
const DEPT_REPORT = ['lostfound.register', 'banquet.view'];          // every other department can report found items and read the event order tasks they own
const BARISH = ['lostfound.register'];
const ROLE_ADD = {
  banquet_manager: BANQ_MANAGER, sales_manager: SALES_MANAGER, front_office_manager: FRONT_OFFICE, receptionist: RECEPTIONIST,
  housekeeping_manager: HK, housekeeping_staff: HK_STAFF, supervisor: ['lostfound.register', 'lostfound.view'],
  restaurant_manager: [...DEPT_REPORT], kitchen_manager: ['banquet.view', 'lostfound.register'], head_chef: ['banquet.view'], chef: [], bar_manager: BARISH, bartender: BARISH, captain: BARISH,
  store_manager: ['banquet.view', 'laundry.linen.view'], purchase_manager: ['banquet.view'], accounts_manager: ['banquet.view', 'banquet.financial.view', 'banquet.reports', 'transport.view', 'transport.financial.view', 'sales.view', 'sales.receivables.view', 'agents.view', 'agents.receivables.view', 'sales.reports', 'agents.reports', 'laundry.view', 'laundry.reports'],
  technician: ['banquet.view'], director: ['banquet.view', 'banquet.financial.view', 'banquet.reports', 'events.view', 'events.reports', 'laundry.reports', 'security.reports', 'visitor.reports', 'lostfound.reports', 'transport.reports', 'transport.financial.view', 'sales.view', 'sales.reports', 'sales.bookings.view', 'agents.view', 'agents.reports'],
  cashier: [],
};
const NEW_ROLES = [
  { key: 'security_supervisor', name: 'Security Supervisor', department: 'Security', crossDepartment: false, permissions: SEC_SUP },
  { key: 'security_guard', name: 'Security Guard', department: 'Security', crossDepartment: false, permissions: SEC_GUARD },
  { key: 'laundry_supervisor', name: 'Laundry Supervisor', department: 'Laundry', crossDepartment: false, permissions: LAUNDRY_SUP },
  { key: 'driver', name: 'Driver', department: 'Transport', crossDepartment: false, permissions: DRIVER },
];
const MODULE_DEPARTMENT = { banquet: 'Sales', events: 'Sales', laundry: 'Housekeeping', security: 'Security', visitor: 'Security', transport: 'Front Office', sales: 'Sales', agents: 'Sales' };
const ALLD = ['Management', 'Front Office', 'Housekeeping', 'Restaurant', 'Kitchen', 'Bar', 'Accounts', 'Stores', 'Purchase', 'Maintenance', 'Sales', 'Security', 'Laundry', 'Transport'];
const MODULE_EXTRA_DEPARTMENTS = {
  banquet: ALLD, events: ALLD, laundry: ['Laundry', 'Front Office', 'Stores', 'Accounts'], security: ['Front Office', 'Housekeeping'], visitor: ['Front Office', 'Sales', 'Housekeeping', 'Restaurant', 'Kitchen', 'Bar', 'Accounts', 'Maintenance', 'Purchase', 'Stores'],
  transport: ['Transport', 'Sales', 'Accounts'], sales: ['Accounts', 'Front Office'], agents: ['Accounts', 'Front Office'],
};
const APPROVAL_TYPES_14 = ['Banquet discount', 'Banquet cancellation', 'Banquet refund', 'Lost item return', 'Lost item disposal', 'Agent commission adjustment', 'Exceptional credit terms', 'Laundry charge waiver'];
module.exports = { P, PERMS14: codes, ROLE_ADD, NEW_ROLES, MODULE_DEPARTMENT, MODULE_EXTRA_DEPARTMENTS, APPROVAL_TYPES_14, EXTRA_DEPARTMENTS: ['Security', 'Laundry', 'Transport'] };