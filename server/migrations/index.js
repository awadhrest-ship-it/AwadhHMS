/**
 * Safe, repeatable initialisation for Phases 4-5. Idempotent: running it any number of times changes nothing after the first run,
 * never deletes data, never removes a permission, and never resets a user's role assignment.
 *   - permission catalogue is upserted
 *   - missing default roles are created (existing roles are left alone except for ADDING the new Phase 4/5 permissions once)
 *   - Hotel Owner always holds every permission
 *   - default units and inventory categories are upserted by code / name
 *   - the 'Stock adjustment' approval rule is switched to "required" once (PDF section 8 requires approval)
 * Run manually with `npm run migrate` (server/), or let the server run it on start-up.
 */
const { Permission, Role, Property, Migration, Unit, InventoryCategory } = require('../models');
const { PERMISSIONS, DEFAULT_ROLES, ALL } = require('../config/permissions');
const { DEFAULT_UNITS } = require('../services/inventory/units');

const NEW_CODES = ALL.filter((c) => c.startsWith('inventory.') || c.startsWith('housekeeping.'));
const PHASE6_CODES = ALL.filter((c) => c.startsWith('restaurant.'));
const PHASE7_CODES = ALL.filter((c) => c.startsWith('kitchen.'));
const PHASE8_CODES = ALL.filter((c) => c.startsWith('bar.'));
const PHASE9_CODES = ALL.filter((c) => c.startsWith('purchase.'));
const PHASE10_CODES = ALL.filter((c) => c.startsWith('maintenance.'));
const PHASE11_CODES = ALL.filter((c) => c.startsWith('staff.'));
const PHASE12_CODES = ALL.filter((c) => c.startsWith('finance.'));
const CATEGORIES = [
  ['Food ingredients', 'food_ingredients', 'Kitchen', true], ['Soft drinks', 'soft_drinks', 'Restaurant', true], ['Liquor', 'liquor', 'Bar', false],
  ['Linen', 'linen', 'Housekeeping', false], ['Toiletries', 'toiletries', 'Housekeeping', false], ['Cleaning supplies', 'cleaning_supplies', 'Housekeeping', false],
  ['Kitchen supplies', 'kitchen_supplies', 'Kitchen', false], ['Maintenance parts', 'maintenance_parts', 'Maintenance', false],
];

async function once(key, note, fn) {
  if (await Migration.exists({ key })) return false;
  await fn();
  await Migration.updateOne({ key }, { $setOnInsert: { key, note, appliedAt: new Date() } }, { upsert: true });
  return true;
}

async function runMigrations({ log = () => {} } = {}) {
  const report = { permissions: 0, roles: 0, units: 0, categories: 0, rolePermissionGrants: 0 };
  for (const [code, label, module] of PERMISSIONS) {
    const r = await Permission.updateOne({ code }, { $set: { label, module } }, { upsert: true }); if (r.upsertedCount) report.permissions += 1;
  }
  for (const [code, name, dimension, toBase] of DEFAULT_UNITS) {
    const r = await Unit.updateOne({ code }, { $setOnInsert: { code, name, dimension, toBase, isSystem: true, active: true } }, { upsert: true }); if (r.upsertedCount) report.units += 1;
  }
  let order = 10;
  for (const [name, key, defaultDepartment, trackExpiryDefault] of CATEGORIES) {
    const r = await InventoryCategory.updateOne({ name }, { $setOnInsert: { name, key, defaultDepartment, trackExpiryDefault, sortOrder: order, isSystem: true } }, { upsert: true }); if (r.upsertedCount) report.categories += 1; order += 10;
    await InventoryCategory.updateOne({ name, key: { $in: [null, undefined, ''] } }, { $set: { key } });
  }
  for (const def of DEFAULT_ROLES) {
    const existing = await Role.findOne({ key: def.key });
    if (!existing) { await Role.create({ ...def, isSystem: true }); report.roles += 1; continue; }
    await once(`phase45-role:${def.key}`, 'Grant new Phase 4/5 permissions to the default role (additive only)', async () => {
      const add = def.permissions.filter((p) => NEW_CODES.includes(p) && !existing.permissions.includes(p));
      if (add.length) { existing.permissions = [...existing.permissions, ...add]; await existing.save(); report.rolePermissionGrants += add.length; }
    });
  }
  // Phase 6: additive, one-time grant of the restaurant permissions to the DEFAULT roles that carry them (custom roles and edits are never touched)
  for (const def of DEFAULT_ROLES) {
    const existing = await Role.findOne({ key: def.key }); if (!existing) continue;
    await once(`phase6-role:${def.key}`, 'Grant new Phase 6 restaurant permissions to the default role (additive only)', async () => {
      const add = def.permissions.filter((p) => PHASE6_CODES.includes(p) && !existing.permissions.includes(p));
      if (add.length) { existing.permissions = [...existing.permissions, ...add]; await existing.save(); report.rolePermissionGrants += add.length; }
    });
  }
  // Phase 7: additive, one-time grant of the kitchen permissions to the DEFAULT roles that carry them (custom roles and edits are never touched)
  for (const def of DEFAULT_ROLES) {
    const existing = await Role.findOne({ key: def.key }); if (!existing) continue;
    await once(`phase7-role:${def.key}`, 'Grant new Phase 7 kitchen permissions to the default role (additive only)', async () => {
      const add = def.permissions.filter((p) => PHASE7_CODES.includes(p) && !existing.permissions.includes(p));
      if (add.length) { existing.permissions = [...existing.permissions, ...add]; await existing.save(); report.rolePermissionGrants += add.length; }
    });
  }
  // Phase 8: additive, one-time grant of the bar permissions to the DEFAULT roles that carry them (custom roles and edits are never touched)
  for (const def of DEFAULT_ROLES) {
    const existing = await Role.findOne({ key: def.key }); if (!existing) continue;
    await once(`phase8-role:${def.key}`, 'Grant new Phase 8 bar permissions to the default role (additive only)', async () => {
      const add = def.permissions.filter((p) => PHASE8_CODES.includes(p) && !existing.permissions.includes(p));
      if (add.length) { existing.permissions = [...existing.permissions, ...add]; await existing.save(); report.rolePermissionGrants += add.length; }
    });
  }
  // Phase 9: additive, one-time grant of the purchase permissions to the DEFAULT roles that carry them (custom roles and edits are never touched).
  // The Purchase Manager is a purchase approver (PDF 9.1), so the default Purchase Manager role also gets approvals.approve / approvals.reject once.
  for (const def of DEFAULT_ROLES) {
    const existing = await Role.findOne({ key: def.key }); if (!existing) continue;
    await once(`phase9-role:${def.key}`, 'Grant new Phase 9 purchase permissions to the default role (additive only)', async () => {
      const add = def.permissions.filter((p) => (PHASE9_CODES.includes(p) || (def.key === 'purchase_manager' && /^approvals\.(approve|reject)$/.test(p))) && !existing.permissions.includes(p));
      if (add.length) { existing.permissions = [...existing.permissions, ...add]; await existing.save(); report.rolePermissionGrants += add.length; }
    });
  }
  // Phase 10: additive, one-time grant of the maintenance permissions to the DEFAULT roles that carry them (custom roles and edits are never touched; the Owner gets all below).
  // No Maintenance Manager role is created (the PDF names none) and verification / assignment stay with General Manager and Owner until the hotel decides.
  for (const def of DEFAULT_ROLES) {
    const existing = await Role.findOne({ key: def.key }); if (!existing) continue;
    await once(`phase10-role:${def.key}`, 'Grant new Phase 10 maintenance permissions to the default role (additive only)', async () => {
      const add = def.permissions.filter((p) => PHASE10_CODES.includes(p) && !existing.permissions.includes(p));
      if (add.length) { existing.permissions = [...existing.permissions, ...add]; await existing.save(); report.rolePermissionGrants += add.length; }
    });
  }
  // Phase 11: additive, one-time grant of the staff permissions to the DEFAULT roles that carry them (custom roles and edits are never touched; the Owner gets all below).
  // Salary permissions are in NO default bundle except Owner / General Manager (who hold every permission): Accounts Manager access is TBC.
  for (const def of DEFAULT_ROLES) {
    const existing = await Role.findOne({ key: def.key }); if (!existing) continue;
    await once(`phase11-role:${def.key}`, 'Grant new Phase 11 staff permissions to the default role (additive only)', async () => {
      const add = def.permissions.filter((p) => PHASE11_CODES.includes(p) && !existing.permissions.includes(p));
      if (add.length) { existing.permissions = [...existing.permissions, ...add]; await existing.save(); report.rolePermissionGrants += add.length; }
    });
  }
  // Phase 12: additive, one-time grant of the finance permissions to the DEFAULT roles that carry them (custom roles and edits are never touched; the Owner gets all below).
  // Sales Manager receivables access is TBC: no default grant. Salary permissions are untouched (Accounts Manager still has none).
  for (const def of DEFAULT_ROLES) {
    const existing = await Role.findOne({ key: def.key }); if (!existing) continue;
    await once(`phase12-role:${def.key}`, 'Grant new Phase 12 finance permissions to the default role (additive only)', async () => {
      const add = def.permissions.filter((p) => PHASE12_CODES.includes(p) && !existing.permissions.includes(p));
      if (add.length) { existing.permissions = [...existing.permissions, ...add]; await existing.save(); report.rolePermissionGrants += add.length; }
    });
  }
  // Phase 13: additive, one-time grant of the nightaudit.* permissions to the DEFAULT roles that carry them (Receptionist, Accounts Manager, Front Office Manager, General Manager; Owner below).
  // Custom roles and any edits to the defaults are never touched. WHO may execute / view history / advance the business date is TBC with the hotel - these are editable defaults.
  for (const def of DEFAULT_ROLES) {
    const existing = await Role.findOne({ key: def.key }); if (!existing) continue;
    await once(`phase13-role:${def.key}`, 'Grant new Phase 13 night-audit permissions to the default role (additive only)', async () => {
      const add = def.permissions.filter((p) => p.startsWith('nightaudit.') && !existing.permissions.includes(p));
      if (add.length) { existing.permissions = [...existing.permissions, ...add]; await existing.save(); report.rolePermissionGrants += add.length; }
    });
  }
  // Phase 14: additive, one-time grant of the Phase 14 permissions to DEFAULT roles that carry them (Banquet / Sales / Front Office / Housekeeping managers etc.; new Security / Laundry / Driver roles are created above; Owner below).
  // Existing custom roles and any edits to the defaults are never touched or reset.
  const P14 = require('../config/permissions14');
  for (const def of DEFAULT_ROLES) {
    const existing = await Role.findOne({ key: def.key }); if (!existing) continue;
    await once(`phase14-role:${def.key}`, 'Grant new Phase 14 permissions to the default role (additive only)', async () => {
      const add = def.permissions.filter((p) => P14.PERMS14.includes(p) && !existing.permissions.includes(p));
      if (add.length) { existing.permissions = [...existing.permissions, ...add]; await existing.save(); report.rolePermissionGrants += add.length; }
    });
  }
  // Front Office Manager: see the corporate module and add / edit corporate accounts. One-time and additive, so a later removal in Settings -> Roles sticks.
  if (await Role.exists({ key: 'front_office_manager' })) {
    await once('fom-corporate-accounts', 'Front Office Manager can view and manage corporate accounts', async () => {
      await Role.updateOne({ key: 'front_office_manager' }, { $addToSet: { permissions: { $each: ['sales.view', 'sales.bookings.view', 'sales.account.manage', 'sales.reports'] } } });
    });
  }
  await once('phase14-laundry-stock-department', 'Add the Laundry stock department to an already-configured inventory department list (linen is moved through the Phase 4 engine)', async () => {
    const p = await Property.findOne(); const inv = p?.settings?.inventory; if (!p || !inv?.stockDepartments || inv.stockDepartments.includes('Laundry')) return;
    p.set('settings.inventory', { ...inv, stockDepartments: [...inv.stockDepartments, 'Laundry'] }); p.markModified('settings'); await p.save();
  });
  // Starter catalogues (names only, price 0): the hotel sets its own prices - nothing is invented. Created once, only when the catalogue is empty.
  await once('phase14-seed-catalogues', 'Starter laundry services and transport service types (zero price; configure in the module settings)', async () => {
    const { LaundryService, TransportService } = require('../models');
    if (!(await LaundryService.countDocuments())) await LaundryService.insertMany([['WASH', 'Wash', 'Wash', 24], ['WASHIRON', 'Wash and Iron', 'Wash and Iron', 24], ['IRON', 'Iron Only', 'Iron Only', 8], ['DRYCLEAN', 'Dry Cleaning', 'Dry Cleaning', 48], ['EXPRESS', 'Express Laundry', 'Express', 6, true], ['DELICATE', 'Delicate Garment Care', 'Delicate', 48], ['SPECIAL', 'Special Treatment', 'Special Treatment', 48]].map(([code, name, kind, turnaroundHours, express]) => ({ code, name, kind, turnaroundHours, express: !!express })));
    if (!(await TransportService.countDocuments())) await TransportService.insertMany([['APT-PU', 'Airport pickup'], ['APT-DR', 'Airport drop'], ['RLY', 'Railway station pickup / drop'], ['BUS', 'Bus station pickup / drop'], ['LOCAL', 'Local transfer'], ['P2P', 'Point-to-point transfer'], ['HOURLY', 'Hourly rental', 'per-hour'], ['FULLDAY', 'Full-day vehicle service', 'per-day']].map(([code, name, basis]) => ({ code, name, basis: basis || 'flat', kind: name })));
  });
  const owner = await Role.findOne({ key: 'hotel_owner' });
  if (owner && ALL.some((c) => !owner.permissions.includes(c))) { owner.permissions = [...new Set([...owner.permissions, ...ALL])]; await owner.save(); }
  await once('phase45-approval-stock-adjustment', "Stock adjustments require approval (PDF section 8)", async () => {
    const p = await Property.findOne(); if (!p) return;
    const rules = p.settings?.approvalRules; if (rules && rules['Stock adjustment'] && rules['Stock adjustment'].required === false) {
      p.set('settings.approvalRules', { ...rules, 'Stock adjustment': { ...rules['Stock adjustment'], required: true } }); p.markModified('settings'); await p.save();
    }
  });
  await once('phase6-approval-complimentary-food', 'Complimentary food requires approval (PDF section 8)', async () => {
    const p = await Property.findOne(); if (!p) return;
    const rules = p.settings?.approvalRules; if (rules && rules['Complimentary food'] && rules['Complimentary food'].required === false) {
      p.set('settings.approvalRules', { ...rules, 'Complimentary food': { ...rules['Complimentary food'], required: true } }); p.markModified('settings'); await p.save();
    }
  });
  await once('phase8-approval-complimentary-drinks', 'Complimentary drinks require approval (PDF section 8)', async () => {
    const p = await Property.findOne(); if (!p) return;
    const rules = p.settings?.approvalRules; if (rules && rules['Complimentary drinks'] && rules['Complimentary drinks'].required === false) {
      p.set('settings.approvalRules', { ...rules, 'Complimentary drinks': { ...rules['Complimentary drinks'], required: true } }); p.markModified('settings'); await p.save();
    }
  });
  // Phase 9: purchases always require approval (PDF s8: Purchase = Yes; approvers Purchase Manager / General Manager / Owner). The rule is switched to
  // "required" and the three named approver roles are set ONLY while the stored rule is still the untouched Phase 1 default (a hotel's own configuration is never overwritten).
  // Thresholds stay empty (TBC, Q41) and the rule stays flagged as not configured until someone saves it under Purchase -> Settings.
  await once('phase9-approval-purchase', 'Purchase approval rule: required, with the PDF-named approvers (thresholds still TBC)', async () => {
    const p = await Property.findOne(); if (!p) return;
    const rules = p.settings?.approvalRules; const cur = rules?.Purchase; if (!rules || !cur || cur.configured) return;
    const isDefault = JSON.stringify([...(cur.approverRoles || [])].sort()) === JSON.stringify(['general_manager', 'hotel_owner']) && !(cur.thresholds || []).length;
    p.set('settings.approvalRules', { ...rules, Purchase: { ...cur, required: true, ...(isDefault ? { approverRoles: ['purchase_manager', 'general_manager', 'hotel_owner'] } : {}) } }); p.markModified('settings'); await p.save();
  });
  // Phase 12: expenses always require approval (PDF s8: Expense = Yes). Switched to required only while the stored rule is still the untouched default; thresholds stay empty (TBC, Q41).
  await once('phase12-approval-expense', 'Expenses require approval (PDF section 8)', async () => {
    const p = await Property.findOne(); if (!p) return;
    const rules = p.settings?.approvalRules; if (rules && rules.Expense && rules.Expense.required === false) {
      p.set('settings.approvalRules', { ...rules, Expense: { ...rules.Expense, required: true } }); p.markModified('settings'); await p.save();
    }
  });
  // Phase 12: the two cash counters named by the PDF (Reception, One common counter). Names only: what the common counter covers, who uses it and how many cashiers / shifts exist are TBC (editable in Finance).
  for (const [code, name, kind] of [['REC', 'Reception', 'Reception'], ['COM', 'Common counter', 'Common']]) {
    const { CashCounter } = require('../models'); const r = await CashCounter.updateOne({ code }, { $setOnInsert: { code, name, kind, active: true, coverageNote: kind === 'Common' ? 'Coverage not yet confirmed by the hotel' : undefined } }, { upsert: true }); if (r.upsertedCount) report.cashCounters = (report.cashCounters || 0) + 1;
  }
  // Area cleaning: one-time, additive grant to the default manager roles, and three starter places (once, so removals stick)
  for (const def of DEFAULT_ROLES) {
    if (!def.permissions.includes('areacleaning.assign')) continue;
    await once(`area-cleaning-role:${def.key}`, 'Grant area-cleaning assignment to the default role (additive only)', async () => {
      const r = await Role.updateOne({ key: def.key, permissions: { $ne: 'areacleaning.assign' } }, { $push: { permissions: 'areacleaning.assign' } });
      report.rolePermissionGrants += r.modifiedCount || 0;
    });
  }
  await once('area-cleaning-places', 'Starter list of non-room cleaning places', async () => {
    const { CleaningArea } = require('../models');
    for (const name of ['Corridor', 'Lawn', 'Reception']) await CleaningArea.updateOne({ nameKey: name.toLowerCase() }, { $setOnInsert: { name, active: true } }, { upsert: true });
  });
  // Phase 7: existing kitchen tickets get an explicit status on every item (copied from the ticket). Additive: nothing is deleted or re-interpreted.
  await once('phase7-ticket-item-status', 'Back-fill KitchenTicket item statuses', async () => {
    const { KitchenTicket } = require('../models');
    for (const t of await KitchenTicket.find({ 'items.status': { $exists: false } }).limit(5000)) {
      const items = t.toObject().items.map((i) => ({ ...i, status: i.cancelled ? 'Cancelled' : t.status }));
      await KitchenTicket.updateOne({ _id: t._id }, { $set: { items } }); report.ticketsBackfilled = (report.ticketsBackfilled || 0) + 1;
    }
  });
  // Phase 7: ingredient consumption starts NOW. Bills finalised before this moment are never consumed retroactively (their stock was never recipe-driven).
  await once('phase7-consumption-start', 'Stamp the date from which finalised bills consume recipe ingredients', async () => {
    const p = await Property.findOne(); if (!p) return;
    const cur = p.settings?.kitchen || {}; if (cur.consumption?.enabledFrom) return;
    p.set('settings.kitchen', { ...cur, consumption: { ...(cur.consumption || {}), enabledFrom: new Date().toISOString() } }); p.markModified('settings'); await p.save(); report.consumptionStartedAt = new Date().toISOString();
  });
  // Phase 11: every login gets an employee record. Idempotent and additive (only creates the missing ones, never edits or deletes), so it runs on every start rather than once:
  // logins created after the first run (or by other seed scripts) are picked up too.
  report.employeesBackfilled = await require('../services/staff/employees').backfillFromUsers(null);
  // make sure unique indexes of the new collections exist before the first write
  const M = require('../models');
  for (const name of ['Unit', 'InventoryCategory', 'InventoryItem', 'StockBalance', 'StockMovement', 'StockLedger', 'StockAlert', 'PriceHistory', 'Stocktake', 'Migration',
    'CleaningArea', 'AreaTask', 'HousekeepingTask', 'RoomInspection', 'SupplyUse', 'HousekeepingReport', 'Attachment',
    'RestaurantTable', 'RestaurantReservation', 'MenuCategory', 'MenuItem', 'RestaurantOrder', 'KitchenTicket', 'RestaurantBill', 'RestaurantPayment', 'RestaurantClosing',
    'Recipe', 'RecipeVersion', 'KitchenConsumption', 'KitchenWastage', 'KitchenPrepList', 'KitchenDelayAlert',
    'Vendor', 'PurchaseBudget', 'PurchaseRequest', 'VendorQuotation', 'QuotationComparison', 'PurchaseOrder', 'GoodsReceipt', 'PurchaseReturn', 'VendorInvoice', 'VendorPayment',
    'MaintenanceIssue', 'MaintenanceEquipment', 'MaintenancePartUse', 'PreventiveSchedule', 'PreventiveOccurrence',
    'Employee', 'ShiftTemplate', 'ShiftAssignment', 'WeeklyOff', 'Attendance', 'LeaveRequest', 'OvertimeRecord', 'SalaryRecord', 'PerformanceReview', 'EmployeeWarning', 'TrainingRecord', 'ResignationRecord', 'EmployeeTask', 'BiometricDevice', 'BiometricEvent', 'BiometricImport',
    'FinanceTxn', 'FinanceSync', 'Refund', 'RefundLedger', 'Expense', 'BudgetMeta', 'CashCounter', 'CashierShift', 'CashAdjustment', 'ReceivableLink', 'ReceivableSettlement', 'BankAccount', 'BankStatementImport', 'BankStatementLine', 'BankMatch', 'BankMatchItem', 'BankReconciliation',
    'BarMenuItem', 'BarOpenStock', 'BarOpenLedger', 'BarBottleOpening', 'BarOrder', 'BarComplimentary', 'BarLoss', 'BarReconciliation', 'BarVarianceAlert', 'BarShift',
    'NightAudit', 'NightAuditRoomCharge', 'NightAuditVerification', 'NightAuditDiscrepancy', 'NightAuditReport',
    'IdemKey', 'ResourceSlot', 'BanquetVenue', 'VenueBlock', 'BanquetPackage', 'BanquetEnquiry', 'BanquetQuotation', 'BanquetBooking', 'BanquetBEO', 'EventPlan', 'LaundryService', 'LaundryRequest', 'LaundryBatch', 'LinenMovement', 'LinenState',
    'SecurityIncident', 'SecurityLog', 'PatrolRoute', 'PatrolRun', 'KeyItem', 'KeyIssue', 'SecurityHandover', 'VisitorEntry', 'LostItemReport', 'TransportService', 'TransportProvider', 'TransportVehicle', 'TransportDriver', 'TransportTrip',
    'CorporateAccount', 'TravelAgent', 'CorporateAgreement', 'AgentAgreement', 'SalesLead', 'SalesActivity', 'AgentCommission']) { if (M[name]) await M[name].init(); }
  log(report);
  return report;
}
module.exports = { runMigrations, NEW_CODES };