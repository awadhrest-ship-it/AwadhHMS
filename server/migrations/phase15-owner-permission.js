// Additive, idempotent. Run: node migrations/phase15-owner-permission.js
require('dotenv').config();
const mongoose = require('mongoose');
(async () => {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI);
  const { Role } = require('../models');
  const r = await Role.updateOne({ key: 'hotel_owner' }, { $addToSet: { permissions: 'dashboard.consolidated' } });
  console.log('Owner roles matched:', r.matchedCount);
  await mongoose.disconnect();
})();
