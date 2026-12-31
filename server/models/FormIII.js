const { Schema, model } = require('mongoose');
/** Foreign guest registration (Form III, earlier Form C): one per reservation. Kept apart from Reservation so passport data never travels with booking lists. */
module.exports = model('FormIII', new Schema({
  reservation: { type: Schema.Types.ObjectId, ref: 'Reservation', required: true, unique: true },
  guest: { type: Schema.Types.ObjectId, ref: 'Guest', required: true, index: true },
  data: { type: Schema.Types.Mixed, default: {} },   // sections 2-10, see services/formIII.js FIELDS
  hotel: Schema.Types.Mixed,                          // section 1, frozen once the form has been submitted
  files: { type: Schema.Types.Mixed, default: {} },  // photo | passport | visa -> { storageKey, mimeType, originalName, size, uploadedAt }
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true, minimize: false }));