/** Banquet food -> recipes -> Phase 4 stock. Reuses the stock engine; one posting per booking. */
const { BanquetBooking, Recipe, InventoryItem } = require('../models');
const stock = require('./inventory/stock');
const U = require('./inventory/units');
const { kitchenSettings } = require('./settings');
const { audit } = require('./audit');
const { bad, notFound, conflict } = require('../utils/ApiError');

async function consume(req, bookingId, dishes) {
  if (!Array.isArray(dishes) || !dishes.length || dishes.some((d) => !/^[a-f0-9]{24}$/i.test(d?.menuItem) || !(Number(d.portions) > 0))) throw bad('Send each dish as a menu item with a portion count above zero');
  const booking = await BanquetBooking.findById(bookingId); if (!booking) throw notFound('Booking not found');
  if (!['In Progress', 'Completed', 'Settled', 'Closed'].includes(booking.status)) throw conflict('Stock is consumed only once the event is in progress or completed');
  const units = await U.loadUnits(); const need = new Map();
  for (const d of dishes) {
    const recipe = await Recipe.findOne({ menuItem: d.menuItem, active: true }).lean();
    if (!recipe) throw bad('Every dish needs an active recipe; nothing was consumed');
    for (const g of recipe.ingredients) {
      const item = await InventoryItem.findById(g.item).lean();
      if (!item?.active) throw bad(`${recipe.name}: an ingredient is missing or inactive; nothing was consumed`);
      const qty = (U.toBase(item, g.quantity, g.unit, units).baseQty * Number(d.portions)) / (recipe.yield?.quantity || 1);
      const line = need.get(String(item._id)) || { item: item._id, quantity: 0, unit: item.baseUnit };
      line.quantity = Math.round((line.quantity + qty) * 1e6) / 1e6; need.set(String(item._id), line);
    }
  }
  if (!need.size) throw bad('These recipes have no ingredients');
  const department = (await kitchenSettings()).consumption.department || 'Kitchen';
  const out = await stock.postMovement(req, {
    type: 'Consumption', source: 'kitchen', rawKey: true, trusted: true, idempotencyKey: `banquet-consume:${booking._id}`,
    reason: 'Banquet event food', reference: { model: 'BanquetBooking', id: booking._id, label: String(booking.bookingNumber || booking._id) },
    lines: [...need.values()].map((l) => ({ ...l, fromDepartment: department })),
  });
  await audit(req, { action: 'create', module: 'Kitchen', entity: 'BanquetBooking', entityId: booking._id, entityLabel: `Banquet food consumption ${out.movement.movementNumber}`, newValue: { dishes } });
  return out;
}
module.exports = { consume };
