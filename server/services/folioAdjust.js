/**
 * Changes to a guest bill at check-out: discounts (negative folio lines) and corrections to recorded payments.
 * Only while the guest is in-house. Discounts need the 'Discount' approval unless the person is an approver.
 */
const M = require('../models');
const approvals = require('./approvals');
const { audit } = require('./audit');
const { withRoomLock } = require('./availability');
const { refreshPaymentStatus } = require('./reservations');
const { financeSettings, classify, istDate } = require('./finance/core');
const { bad, conflict, notFound } = require('../utils/ApiError');

const inr = (n) => `Rs. ${n.toLocaleString('en-IN')}`;
const paise = (n) => Math.round(n * 100);

async function open(folioId) {
  const folio = await M.Folio.findById(folioId); if (!folio) throw notFound('Bill not found');
  const r = await M.Reservation.findById(folio.reservation);
  if (r?.status !== 'Checked In') throw conflict('The bill can only be changed while the guest is checked in');
  await folio.recalc();
  return { folio, r };
}
async function notAudited(date) {
  if (await M.NightAudit.exists({ businessDate: istDate(date), status: { $ne: 'In Progress' } })) throw conflict('The night audit for that date is complete, so this entry is locked');
}
const save = async (folio, r) => { await folio.recalc(); await folio.save(); await refreshPaymentStatus(r); };
const log = (req, action, folio, label, oldValue, newValue, note) => audit(req, { action, module: 'Billing', entity: 'Folio', entityId: folio._id, entityLabel: `${folio.folioNumber} ${label}`, oldValue, newValue, note });

/* ---- discounts ---- */
function checkDiscount(folio, chargeId, amount) {
  const line = chargeId ? folio.charges.id(chargeId) : null;
  if (chargeId && line?.type !== 'Discount') throw notFound('Discount not found');
  const max = folio.outstanding + (line ? -line.amount : 0);
  if (paise(amount) > paise(max)) throw bad(`The discount cannot be more than the unpaid balance (${inr(Math.max(0, max))}). Correct a payment first if the guest has overpaid.`);
  return line;
}
async function applyDiscount(req, folioId, { chargeId, amount, reason }) {
  return withRoomLock(`folio:${folioId}`, async () => {
    const { folio, r } = await open(folioId);
    let line = checkDiscount(folio, chargeId, amount);
    if (line) await notAudited(line.date);
    const before = line ? { amount: -line.amount, description: line.description } : undefined;
    const values = { type: 'Discount', description: `Discount: ${reason}`, amount: -amount, unitPrice: -amount };
    if (line) line.set(values); else folio.charges.push({ ...values, date: new Date(), source: 'front-desk-discount', postedBy: req.user._id });
    await save(folio, r);
    await log(req, line ? 'update' : 'create', folio, `discount ${inr(amount)}`, before, { amount, reason }, reason);
    return folio;
  });
}
/** Returns { approval } when it has to wait, otherwise { folio }. */
async function discount(req, folioId, input) {
  const { folio } = await open(folioId);
  checkDiscount(folio, input.chargeId, input.amount);
  if (await M.ApprovalRequest.exists({ type: 'Discount', referenceId: folio._id, status: 'Pending' })) throw conflict('A discount on this bill is already waiting for approval');
  const rule = await approvals.ruleFor('Discount', input.amount);
  const direct = !rule.required || (req.permissions.has('approvals.approve') && rule.approverRoles.includes(req.user.role.key));
  if (direct) return { folio: await applyDiscount(req, folioId, input) };
  const approval = await approvals.createRequest(req, { type: 'Discount', referenceModel: 'Folio', referenceId: folio._id, referenceLabel: `${folio.folioNumber} discount ${inr(input.amount)}`, amount: input.amount, payload: input, comments: input.reason });
  return { approval };
}
approvals.registerHandler('Discount', { apply: (ar, req) => applyDiscount(req, ar.referenceId, ar.payload) }, 'Folio');

async function removeDiscount(req, folioId, chargeId) {
  return withRoomLock(`folio:${folioId}`, async () => {
    const { folio, r } = await open(folioId);
    const line = folio.charges.id(chargeId); if (line?.type !== 'Discount') throw notFound('Discount not found');
    await notAudited(line.date);
    const before = { amount: -line.amount, description: line.description };
    line.deleteOne(); await save(folio, r);
    await log(req, 'update', folio, 'discount removed', before, { removed: true });
    return folio;
  });
}

/* ---- payment corrections ---- */
async function locked(p, newMethod) {
  const sourceRef = `gp:${p._id}`;
  if (await M.Refund.exists({ sourceRef, status: { $nin: ['Rejected', 'Cancelled'] } })) throw conflict('This payment has a refund against it, so it cannot be changed');
  if (await M.BankMatchItem.exists({ sourceRef })) throw conflict('This payment is matched to a bank statement. Undo the match first.');
  if (await M.ReceivableLink.exists({ folio: p.folio })) throw conflict('This bill is billed to a company or agent. Correct it in Finance.');
  await notAudited(p.receivedAt);
  const s = await financeSettings();
  if ([p.method, newMethod].some((m) => m && classify(m, s) === 'cash') && await M.CashierShift.exists({ cashier: p.receivedBy, status: 'Closed', openedAt: { $lte: p.receivedAt }, 'closing.closedAt': { $gte: p.receivedAt } })) {
    throw conflict('This cash belongs to a closed cashier shift. Use a cash adjustment or refund in Finance.');
  }
  return s;
}
/** change = { amount, method, reference } to edit, or null to delete. */
async function correctPayment(req, folioId, paymentId, change, reason) {
  return withRoomLock(`folio:${folioId}`, async () => {
    const { folio, r } = await open(folioId);
    const p = await M.Payment.findOne({ _id: paymentId, folio: folio._id }); if (!p) throw notFound('Payment not found');
    if (change) {
      const methods = (await M.Property.findOne()).settings.paymentMethods;
      if (change.method !== p.method && !methods.includes(change.method)) throw bad(`Payment method must be one of: ${methods.join(', ')}`);
    }
    const s = await locked(p, change?.method);
    const before = { amount: p.amount, method: p.method, reference: p.reference };
    const sourceRef = `gp:${p._id}`;
    if (change) {
      p.amount = change.amount; p.method = change.method; p.reference = change.reference; await p.save();
      // the finance read model is insert-only, so bring its row in line with the corrected payment
      await M.FinanceTxn.updateOne({ sourceRef }, { $set: { amountMinor: paise(p.amount), method: p.method, methodClass: classify(p.method, s), reference: p.reference || '' } });
    } else {
      await p.deleteOne(); await M.FinanceTxn.deleteOne({ sourceRef });
    }
    if (p.kind === 'Advance') { r.advanceAmount = Math.max(0, r.advanceAmount - before.amount + (change ? change.amount : 0)); }
    await save(folio, r);
    await log(req, change ? 'update' : 'delete', folio, change ? 'payment corrected' : 'payment deleted', before, change || { deleted: true }, reason);
    return folio;
  });
}
module.exports = { discount, removeDiscount, correctPayment };