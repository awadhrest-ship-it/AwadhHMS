/**
 * Permission catalogue + demo default roles.
 * TBC (requirements §10 / Q06): the exact role x module rights were NOT provided by the client.
 * The matrices below are DEMO DEFAULTS only. They are editable at runtime in Settings > Roles.
 */
const PERMISSIONS = [
  // [code, label, module]
  ['users.view', 'View users', 'Users'], ['users.create', 'Create users', 'Users'],
  ['users.edit', 'Edit users', 'Users'], ['users.delete', 'Deactivate users', 'Users'],
  ['roles.view', 'View roles', 'Roles'], ['roles.create', 'Create custom roles', 'Roles'], ['roles.edit', 'Edit roles', 'Roles'],
  ['property.view', 'View property setup', 'Property'], ['property.edit', 'Edit property setup & configuration', 'Property'],
  ['rooms.view', 'View rooms', 'Rooms'], ['rooms.create', 'Create rooms & categories', 'Rooms'],
  ['rooms.edit', 'Edit rooms & categories', 'Rooms'], ['rooms.delete', 'Delete rooms', 'Rooms'],
  ['rooms.status', 'Change room status / block / out of order', 'Rooms'],
  ['rates.view', 'View rate plans', 'Pricing'], ['rates.create', 'Create rate plans', 'Pricing'], ['rates.edit', 'Edit rate plans', 'Pricing'],
  ['reservations.view', 'View reservations', 'Reservations'], ['reservations.create', 'Create reservations', 'Reservations'],
  ['reservations.edit', 'Edit reservations', 'Reservations'], ['reservations.cancel', 'Request cancellation', 'Reservations'],
  ['reservations.checkin', 'Check guests in', 'Front Desk'], ['reservations.checkout', 'Check guests out', 'Front Desk'],
  ['guests.view', 'View guests', 'Guests'], ['guests.create', 'Create guests', 'Guests'], ['guests.edit', 'Edit guests', 'Guests'],
  ['bills.view', 'View guest bills', 'Billing'], ['bills.payment', 'Record payments', 'Billing'], ['bills.edit', 'Request bill edits', 'Billing'],
  ['complaints.view', 'View complaints', 'Complaints'], ['complaints.create', 'Register complaints', 'Complaints'], ['complaints.edit', 'Update / resolve complaints', 'Complaints'],
  ['approvals.view', 'View approval requests', 'Approvals'], ['approvals.approve', 'Approve requests', 'Approvals'], ['approvals.reject', 'Reject requests', 'Approvals'],
  ['audit.view', 'View audit log', 'Audit'],
  ['dashboard.owner', 'View management dashboard', 'Dashboard'], ['dashboard.frontoffice', 'View front-office dashboard', 'Dashboard'],
  // Phase 4 - Inventory & Stores
  ['inventory.view', 'View inventory items & stock', 'Inventory'], ['inventory.create', 'Create items, categories & units', 'Inventory'],
  ['inventory.edit', 'Edit items, categories, units & minimum levels', 'Inventory'], ['inventory.delete', 'Deactivate inventory items', 'Inventory'],
  ['inventory.move', 'Record stock-in, stock-out, transfers, wastage & breakage', 'Inventory'], ['inventory.adjust', 'Request manual stock adjustments (needs approval)', 'Inventory'],
  ['inventory.stocktake', 'Run physical-stock verification', 'Inventory'], ['inventory.prices', 'Record purchase prices', 'Inventory'],
  ['inventory.reports', 'View stock reports, valuation & price history', 'Inventory'], ['inventory.alerts', 'Receive low-stock & expiry alerts', 'Inventory'],
  // Phase 5 - Housekeeping
  ['housekeeping.view', 'View all housekeeping tasks & boards', 'Housekeeping'], ['housekeeping.work', 'Work on own assigned cleaning tasks', 'Housekeeping'],
  ['housekeeping.assign', 'Create, assign & reassign cleaning tasks', 'Housekeeping'], ['housekeeping.inspect', 'Inspect cleaned rooms (supervisor)', 'Housekeeping'],
  ['housekeeping.stock', 'View housekeeping stock, issues & usage', 'Housekeeping'], ['housekeeping.reports', 'Manage damage, missing-item & lost-and-found records', 'Housekeeping'],
  ['housekeeping.performance', 'View housekeeping staff performance', 'Housekeeping'], ['housekeeping.configure', 'Configure housekeeping checklists & targets', 'Housekeeping'],
  // Phase 6 - Restaurant, Room Service & POS (TBC: who may do what was not defined by the client - editable demo defaults)
  ['restaurant.view', 'View restaurant tables, menu, orders, bills & kitchen tickets', 'Restaurant'], ['restaurant.tables', 'Create, edit & take tables in or out of service', 'Restaurant'],
  ['restaurant.reservations', 'Create & manage table reservations', 'Restaurant'], ['restaurant.menu', 'Create & edit menu categories and items', 'Restaurant'],
  ['restaurant.availability', 'Mark menu items available / unavailable', 'Restaurant'], ['restaurant.orders', 'Take, edit, send, serve & transfer orders', 'Restaurant'],
  ['restaurant.kitchen', 'Move kitchen tickets to preparing / ready', 'Restaurant'], ['restaurant.billing', 'Generate, split & finalise bills; request discounts & complimentary items', 'Restaurant'],
  ['restaurant.payment', 'Record restaurant bill payments', 'Restaurant'], ['restaurant.void', 'Cancel sent orders & items; void bills (approval)', 'Restaurant'],
  ['restaurant.close', 'Run & confirm restaurant daily closing', 'Restaurant'], ['restaurant.configure', 'Configure restaurant taxes, payment methods & rules', 'Restaurant'],
  // Phase 7 - Kitchen & Kitchen Display (TBC: exact role x module rights were not defined by the client - editable demo defaults)
  ['kitchen.view', 'View the kitchen display, tickets & kitchen dashboard', 'Kitchen'], ['kitchen.allStations', 'See every kitchen station (otherwise only the stations assigned to the user)', 'Kitchen'],
  ['kitchen.update', 'Mark kitchen items / tickets preparing or ready', 'Kitchen'], ['kitchen.assign', 'Assign tickets and preparation work to kitchen staff', 'Kitchen'],
  ['kitchen.stations', 'Assign menu items to kitchen stations', 'Kitchen'],
  ['kitchen.recipes.view', 'View recipes & food cost', 'Kitchen'], ['kitchen.recipes.edit', 'Create, edit & activate recipes', 'Kitchen'],
  ['kitchen.consumption.view', 'View ingredient-consumption history', 'Kitchen'], ['kitchen.consumption.resolve', 'Retry or waive failed ingredient consumption', 'Kitchen'],
  ['kitchen.wastage.record', 'Record kitchen wastage', 'Kitchen'], ['kitchen.wastage.view', 'View wastage history & wastage reports', 'Kitchen'],
  ['kitchen.prep.manage', 'Create & edit daily preparation lists', 'Kitchen'], ['kitchen.prep.work', 'Work on assigned preparation tasks', 'Kitchen'],
  ['kitchen.performance.view', 'View chef performance', 'Kitchen'], ['kitchen.configure', 'Configure delay thresholds, alert recipients & kitchen rules', 'Kitchen'],
  // Phase 8 - Bar Management (TBC: exact role x module rights were not defined by the client - the matrix follows PDF Phase 8 "Applicable roles"; editable demo defaults)
  ['bar.view', 'View the bar overview, menu, orders & bottle inventory', 'Bar'], ['bar.menu.manage', 'Create & edit bar menu items, servings, mixers & availability', 'Bar'],
  ['bar.orders', 'Take, edit, serve & cancel drink orders', 'Bar'], ['bar.bottles.open', 'Record bottle openings', 'Bar'],
  ['bar.variance.view', 'View stock counts, variance reports & variance alerts', 'Bar'], ['bar.variance.record', 'Record physical stock counts (stock reconciliation)', 'Bar'],
  ['bar.variance.adjust', 'Request a stock adjustment from a counted variance (needs approval)', 'Bar'],
  ['bar.comp.view', 'View complimentary-drink requests', 'Bar'], ['bar.comp.request', 'Request complimentary drinks (needs General Manager / Owner approval)', 'Bar'],
  ['bar.comp.issue', 'Issue approved complimentary drinks', 'Bar'],
  ['bar.loss.view', 'View bar wastage & breakage records', 'Bar'], ['bar.loss.record', 'Record bar wastage & breakage', 'Bar'],
  ['bar.shift.work', 'Start and close own bartender shift', 'Bar'], ['bar.shift.manage', 'View all shifts, close another bartender\'s shift & correct closed shifts', 'Bar'],
  ['bar.reports', 'View bar reports (liquor stock, consumption, variance, complimentary, wastage, breakage, shift closing)', 'Bar'],
  ['bar.configure', 'Configure happy hour, variance tolerance & alert recipients, shifts and bar rules', 'Bar'],
  // Phase 9 - Purchase & Vendor Management (TBC: the PDF names the applicable roles per module but not create/edit/delete rights - the matrix follows PDF Phase 9; editable demo defaults)
  ['purchase.view', 'Open the Purchase module; see own-department purchase requests & budget', 'Purchase'], ['purchase.viewAll', 'See every department\'s purchase requests, budgets, vendors, quotations, orders, receipts, invoices & payments', 'Purchase'],
  ['purchase.request.create', 'Create, edit, submit & withdraw purchase requests (own department)', 'Purchase'], ['purchase.budget.manage', 'Create & edit department budgets', 'Purchase'],
  ['purchase.vendor.manage', 'Create, edit & deactivate vendors', 'Purchase'], ['purchase.quote.manage', 'Record vendor quotations, compare them & record the selected quotation', 'Purchase'],
  ['purchase.order.manage', 'Create, issue, amend, cancel & close purchase orders', 'Purchase'], ['purchase.receive', 'Record goods receipts (accepted & rejected goods) into stock', 'Purchase'],
  ['purchase.return', 'Create purchase returns to vendors', 'Purchase'], ['purchase.invoice.manage', 'Record, verify, dispute & void vendor invoices', 'Purchase'],
  ['purchase.payment.record', 'Record vendor payments against invoices', 'Purchase'], ['purchase.payment.reverse', 'Reverse a recorded vendor payment (auditable correction)', 'Purchase'],
  ['purchase.reports', 'View purchase reports', 'Purchase'], ['purchase.configure', 'Configure purchase approval rules, budget enforcement & purchase rules', 'Purchase'],
  // Phase 10 - Maintenance (TBC: the PDF names applicable roles but not per-module rights, and names NO Maintenance Manager role - editable demo defaults, see DEFAULT_ROLES)
  ['maintenance.issue.view', 'View maintenance issues reported by or for your own department, or assigned to you', 'Maintenance'], ['maintenance.issue.viewAll', 'View every maintenance issue', 'Maintenance'],
  ['maintenance.issue.create', 'Report maintenance issues', 'Maintenance'], ['maintenance.issue.edit', 'Edit issue details (category, priority, location, room / equipment link)', 'Maintenance'],
  ['maintenance.issue.urgent', 'Mark or clear the urgent flag on an issue', 'Maintenance'], ['maintenance.issue.assign', 'Assign & reassign technicians', 'Maintenance'],
  ['maintenance.issue.updateStatus', 'Cancel or reopen maintenance issues', 'Maintenance'],
  ['maintenance.repair.update', 'Work on repairs assigned to you: start, photos, spare parts, repair cost, mark complete (also makes a user assignable as a technician)', 'Maintenance'],
  ['maintenance.repair.verify', 'Verify (or send back) completed repairs', 'Maintenance'],
  ['maintenance.equipment.view', 'View the equipment register', 'Maintenance'], ['maintenance.equipment.manage', 'Create, edit & deactivate equipment', 'Maintenance'],
  ['maintenance.schedule.view', 'View preventive-maintenance schedules', 'Maintenance'], ['maintenance.schedule.manage', 'Create & edit preventive-maintenance schedules and generate maintenance work', 'Maintenance'],
  ['maintenance.roomStatus.manage', 'Put rooms out of order / maintenance required through an issue, release the hold and see room maintenance history', 'Maintenance'],
  ['maintenance.reports.view', 'View the maintenance dashboard, reports and repair-cost listing', 'Maintenance'], ['maintenance.configure', 'Configure maintenance priorities, urgency criteria, notification recipients and verification rules', 'Maintenance'],
];
const ALL = PERMISSIONS.map((p) => p[0]);
const mod = (m) => ALL.filter((c) => c.startsWith(m + '.'));

const FRONT_OFFICE = [
  ...mod('rooms').filter((c) => c !== 'rooms.delete'), 'rates.view',
  ...mod('reservations'), ...mod('guests'), ...mod('bills'), ...mod('complaints'),
  'dashboard.frontoffice', 'approvals.view',
];

// Department-level inventory rights (own department's stock only - enforced in services/inventory/access.js).
const INV_DEPT = ['inventory.view', 'inventory.move', 'inventory.adjust', 'inventory.stocktake'];
const RESTAURANT_ALL = ALL.filter((c) => c.startsWith('restaurant.'));
const RESTAURANT_KITCHEN = ['restaurant.view', 'restaurant.availability', 'restaurant.kitchen'];
const KITCHEN_ALL = ALL.filter((c) => c.startsWith('kitchen.'));
const KITCHEN_CHEF = ['kitchen.view', 'kitchen.update', 'kitchen.recipes.view', 'kitchen.wastage.record', 'kitchen.prep.work'];
const KITCHEN_HEAD = KITCHEN_ALL.filter((c) => c !== 'kitchen.configure' && c !== 'kitchen.consumption.resolve');
const BAR_ALL = ALL.filter((c) => c.startsWith('bar.'));
// PDF Phase 8: bartender = menu/orders, bottle & peg inventory, shift closing. Wastage/breakage and variance are Bar Manager / General Manager / Owner functions.
const BAR_BARTENDER = ['bar.view', 'bar.orders', 'bar.bottles.open', 'bar.comp.view', 'bar.comp.request', 'bar.comp.issue', 'bar.shift.work'];
// Phase 9: department managers raise purchase requests for their own department (PDF 9.1: "Department managers (requesters)").
const PUR_REQUESTER = ['purchase.view', 'purchase.request.create'];
// Phase 9 role bundles (PDF Phase 9 "Applicable roles"): Purchase Manager = quotations, orders, invoices, payment tracking and a purchase approver; Store Manager = goods receipt & returns; Accounts Manager = invoices & payment tracking.
const PUR_MANAGER = [...PUR_REQUESTER, 'purchase.viewAll', 'purchase.vendor.manage', 'purchase.quote.manage', 'purchase.order.manage', 'purchase.return', 'purchase.invoice.manage', 'purchase.payment.record', 'purchase.reports', 'approvals.approve', 'approvals.reject'];
const PUR_STORE = [...PUR_REQUESTER, 'purchase.viewAll', 'purchase.receive', 'purchase.return'];
const PUR_ACCOUNTS = ['purchase.view', 'purchase.viewAll', 'purchase.invoice.manage', 'purchase.payment.record', 'purchase.payment.reverse', 'purchase.reports'];
// Phase 10: the PDF says "Department managers report issues" and names a Technician and the General Manager. It names NO Maintenance Manager (and the verifying manager is TBC),
// so verification / assignment / schedules are NOT given to any manager by default - only General Manager and Owner (everything) hold them until the hotel decides.
const MNT_REPORTER = ['maintenance.issue.view', 'maintenance.issue.create', 'maintenance.issue.urgent'];
const MNT_TECHNICIAN = ['maintenance.issue.view', 'maintenance.repair.update', 'maintenance.equipment.view', 'maintenance.schedule.view'];
const HK_MANAGER = ['housekeeping.view', 'housekeeping.assign', 'housekeeping.inspect', 'housekeeping.stock', 'housekeeping.reports', 'housekeeping.performance', 'housekeeping.configure'];

// crossDepartment: may use modules belonging to other departments (TBC - Q07).
const DEFAULT_ROLES = [
  { key: 'hotel_owner', name: 'Hotel Owner', department: 'Management', crossDepartment: true, permissions: ALL },
  { key: 'director', name: 'Director', department: 'Management', crossDepartment: true,
    permissions: ['rooms.view', 'reservations.view', 'guests.view', 'bills.view', 'complaints.view', 'audit.view', 'dashboard.owner', 'approvals.view',
      'inventory.view', 'inventory.reports', 'housekeeping.view', 'housekeeping.performance', 'restaurant.view'] }, // TBC Q08
  { key: 'general_manager', name: 'General Manager', department: 'Management', crossDepartment: true,
    permissions: ALL.filter((c) => !['users.delete'].includes(c)) },
  { key: 'front_office_manager', name: 'Front Office Manager', department: 'Front Office', crossDepartment: false,
    permissions: [...MNT_REPORTER, 'maintenance.issue.viewAll', 'maintenance.roomStatus.manage', ...FRONT_OFFICE, 'rates.create', 'rates.edit', 'rooms.delete', 'restaurant.view', ...PUR_REQUESTER] }, // TBC (PDF Phase 6): front-office responsibility for room bills - view only until confirmed
  { key: 'receptionist', name: 'Receptionist', department: 'Front Office', crossDepartment: false,
    permissions: ['rooms.view', 'rates.view', 'reservations.view', 'reservations.create', 'reservations.edit', 'reservations.cancel',
      'reservations.checkin', 'reservations.checkout', 'guests.view', 'guests.create', 'guests.edit', 'bills.view', 'bills.payment',
      'complaints.view', 'complaints.create', 'complaints.edit', 'dashboard.frontoffice'] },
  { key: 'sales_manager', name: 'Sales Manager', department: 'Sales', crossDepartment: false,
    permissions: [...MNT_REPORTER, 'guests.view', 'guests.create', 'guests.edit', 'reservations.view', 'reservations.create', 'rates.view', 'rooms.view'] },
  { key: 'accounts_manager', name: 'Accounts Manager', department: 'Accounts', crossDepartment: false,
    permissions: [...MNT_REPORTER, 'bills.view', 'bills.payment', 'guests.view', 'audit.view', 'approvals.view', 'restaurant.view', ...PUR_ACCOUNTS] },
  { key: 'housekeeping_manager', name: 'Housekeeping Manager', department: 'Housekeeping', crossDepartment: false,
    // TBC Q46-Q49: the form says the General Manager assigns housekeeping tasks, so assign is NOT granted here (grant 'housekeeping.assign' in Roles if the hotel confirms the manager may assign).
    permissions: [...MNT_REPORTER, 'rooms.view', 'rooms.status', ...HK_MANAGER, ...INV_DEPT, ...PUR_REQUESTER] },
  { key: 'supervisor', name: 'Supervisor', department: 'Housekeeping', crossDepartment: false, // TBC: which role is the supervisor (Q49). Inspection is permission-based, so any role holding housekeeping.inspect can inspect.
    permissions: ['housekeeping.view', 'housekeeping.inspect'] },
  { key: 'restaurant_manager', name: 'Restaurant Manager', department: 'Restaurant', crossDepartment: false, permissions: [...MNT_REPORTER, 'rooms.view', ...INV_DEPT, ...RESTAURANT_ALL, 'approvals.view', 'kitchen.view', 'kitchen.allStations', 'kitchen.stations', 'kitchen.recipes.view', 'kitchen.consumption.view', 'kitchen.wastage.view', 'kitchen.performance.view', 'kitchen.configure', ...PUR_REQUESTER] },
  { key: 'kitchen_manager', name: 'Kitchen Manager', department: 'Kitchen', crossDepartment: false, permissions: [...MNT_REPORTER, ...INV_DEPT, ...RESTAURANT_KITCHEN, ...KITCHEN_ALL, ...PUR_REQUESTER] },
  { key: 'head_chef', name: 'Head Chef', department: 'Kitchen', crossDepartment: false, permissions: ['inventory.view', 'inventory.move', ...RESTAURANT_KITCHEN, ...KITCHEN_HEAD] },
  { key: 'bar_manager', name: 'Bar Manager', department: 'Bar', crossDepartment: false, permissions: [...MNT_REPORTER, ...INV_DEPT, ...BAR_ALL, 'approvals.view', ...PUR_REQUESTER] },
  { key: 'store_manager', name: 'Store Manager', department: 'Stores', crossDepartment: false, permissions: [...MNT_REPORTER, ...mod('inventory'), 'housekeeping.stock', 'approvals.view', 'kitchen.recipes.view', 'kitchen.consumption.view', 'kitchen.consumption.resolve', 'kitchen.wastage.view', 'bar.view', ...PUR_STORE] }, // PDF 8.2: the Store Manager works with the bottle & peg-wise inventory (view only; reports come from the Bar Manager)
  { key: 'purchase_manager', name: 'Purchase Manager', department: 'Purchase', crossDepartment: false, permissions: [...MNT_REPORTER, 'approvals.view', 'inventory.view', 'inventory.reports', 'inventory.prices', 'inventory.alerts', ...PUR_MANAGER] },
  { key: 'banquet_manager', name: 'Banquet Manager', department: 'Sales', crossDepartment: false, permissions: [...MNT_REPORTER] },
  // TBC (Q23): whether the Captain or waiters enter orders / prepare bills is not confirmed. Provisional: the Captain does tables, reservations, orders and bills; payments/void/closing stay with the manager and cashier.
  { key: 'captain', name: 'Captain', department: 'Restaurant', crossDepartment: false, permissions: ['restaurant.view', 'restaurant.reservations', 'restaurant.orders', 'restaurant.billing'] },
  { key: 'chef', name: 'Chef', department: 'Kitchen', crossDepartment: false, permissions: [...RESTAURANT_KITCHEN, ...KITCHEN_CHEF] },
  { key: 'housekeeping_staff', name: 'Housekeeping Staff', department: 'Housekeeping', crossDepartment: false, permissions: ['housekeeping.work'] }, // least privilege: own tasks only (no rooms.view)
  { key: 'bartender', name: 'Bartender', department: 'Bar', crossDepartment: false, permissions: BAR_BARTENDER },
  { key: 'cashier', name: 'Cashier', department: 'Accounts', crossDepartment: false, permissions: ['bills.view', 'bills.payment', 'restaurant.view', 'restaurant.billing', 'restaurant.payment'] },
  { key: 'technician', name: 'Technician', department: 'Maintenance', crossDepartment: false, permissions: [...MNT_TECHNICIAN] },
];

const DEPARTMENTS = ['Management', 'Front Office', 'Housekeeping', 'Restaurant', 'Kitchen', 'Bar', 'Accounts', 'Stores', 'Purchase', 'Maintenance', 'Sales'];

// Which department "owns" each API module. Used by department restriction middleware.
const MODULE_DEPARTMENT = {
  rooms: 'Front Office', reservations: 'Front Office', guests: 'Front Office', bills: 'Front Office',
  complaints: 'Front Office', rates: 'Front Office',
  inventory: 'Stores', maintenance: 'Maintenance', housekeeping: 'Housekeeping', restaurant: 'Restaurant', kitchen: 'Kitchen', bar: 'Bar', purchase: 'Purchase',
};
// Departments that may legitimately touch a module besides the owning department (TBC - demo default).
const MODULE_EXTRA_DEPARTMENTS = {
  rooms: ['Housekeeping', 'Maintenance', 'Restaurant'],
  guests: ['Sales', 'Accounts'], reservations: ['Sales'], bills: ['Accounts'], rates: ['Sales'],
  inventory: ['Purchase', 'Housekeeping', 'Kitchen', 'Restaurant', 'Bar', 'Maintenance'],
  housekeeping: ['Stores'],
  maintenance: ['Management', 'Front Office', 'Housekeeping', 'Restaurant', 'Kitchen', 'Bar', 'Accounts', 'Stores', 'Purchase', 'Sales'], // every department reports faults; WHAT a user sees / does is decided by permissions + services/maintenance/core.js (own-department issues only)
  kitchen: ['Restaurant', 'Stores'], // the restaurant manager oversees the kitchen; the store manager reviews ingredient consumption (TBC)
  bar: ['Stores', 'Accounts'], // the store manager sees bottle inventory; accounts will consume bar sales in Phase 12 (TBC)
  purchase: ['Stores', 'Accounts', 'Front Office', 'Housekeeping', 'Restaurant', 'Kitchen', 'Bar', 'Maintenance', 'Sales'], // every department raises requests; what each user may see/do is decided by permissions + services/purchase/access.js
  restaurant: ['Kitchen', 'Front Office', 'Accounts'], // kitchen staff work the tickets; front office sees room bills; cashiers take payments (TBC)
};

// Approval types (requirements §8). Thresholds are TBC (Q41) -> empty by default and editable.
const APPROVAL_TYPES = [
  'Booking cancellation', 'Booking price change', 'Complimentary room', 'Late-checkout waiver', 'Discount',
  'Refund', 'Bill editing', 'Complimentary food', 'Complimentary drinks', 'Expense', 'Purchase', 'Stock adjustment',
];
const PURCHASE_APPROVERS = ['purchase_manager', 'general_manager', 'hotel_owner']; // PDF 9.1 / s8: Purchase Manager, General Manager and Owner are the purchase approvers. Which one acts at which value is TBC (Q41) - thresholds stay empty.
const DEFAULT_APPROVAL_RULES = Object.fromEntries(APPROVAL_TYPES.map((t) => [t, t === 'Purchase' ? { required: true, approverRoles: PURCHASE_APPROVERS, thresholds: [] } : {
  required: ['Booking cancellation', 'Booking price change', 'Complimentary room', 'Late-checkout waiver', 'Discount', 'Refund', 'Bill editing', 'Stock adjustment', 'Complimentary food', 'Complimentary drinks'].includes(t), // PDF s8: complimentary food and complimentary drinks need approval
  approverRoles: ['general_manager', 'hotel_owner'],
  thresholds: [], // TBC Q41: [{ minAmount, approverRoles }] - not invented
}]));

const ROOM_STATUSES = ['Available', 'Reserved', 'Occupied', 'Vacant & Clean', 'Vacant & Dirty', 'Cleaning in Progress',
  'Inspection Pending', 'Maintenance Required', 'Out of Order', 'Blocked'];
const SELLABLE_STATUSES = ['Available', 'Reserved', 'Occupied', 'Vacant & Clean', 'Vacant & Dirty', 'Cleaning in Progress', 'Inspection Pending'];
// PDF Module 10.1: the ten issue categories (fixed by the PDF).
const MAINTENANCE_CATEGORIES = ['Electrical', 'Plumbing', 'Air conditioning', 'Television', 'Wi-Fi', 'Furniture', 'Door lock', 'Lift', 'Kitchen equipment', 'Fire-safety equipment'];
const RATE_PLAN_TYPES = ['Room Only', 'Room with Breakfast', 'Corporate Rate', 'Travel Agent Rate', 'Group Booking Rate', 'Long Stay Rate', 'Special Package'];

module.exports = { PURCHASE_APPROVERS, PERMISSIONS, ALL, DEFAULT_ROLES, DEPARTMENTS, MODULE_DEPARTMENT, MODULE_EXTRA_DEPARTMENTS,
  APPROVAL_TYPES, DEFAULT_APPROVAL_RULES, ROOM_STATUSES, SELLABLE_STATUSES, RATE_PLAN_TYPES, MAINTENANCE_CATEGORIES };
