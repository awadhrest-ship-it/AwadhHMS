const { z } = require('zod');
const { wrap, parse } = require('../utils/wrap');
const { categoryAvailability } = require('../services/availability');
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
module.exports = wrap(async (req, res) => {
  const q = parse(z.object({ checkIn: date, checkOut: date }), req.query);
  res.json({ success: true, data: await categoryAvailability(q) });
});