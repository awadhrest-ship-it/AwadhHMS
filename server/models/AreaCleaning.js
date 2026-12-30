// Cleaning of places that are not rooms (lawn, reception...). Kept apart from HousekeepingTask so room statuses are never touched.
const { Schema, model } = require('mongoose');
const user = { type: Schema.Types.ObjectId, ref: 'User' };
const area = new Schema({
  name: { type: String, required: true, trim: true }, nameKey: { type: String, required: true, unique: true },
  active: { type: Boolean, default: true },
}, { timestamps: true });
const task = new Schema({
  area: { type: Schema.Types.ObjectId, ref: 'CleaningArea', required: true }, areaName: { type: String, required: true },
  assignedTo: { ...user, required: true, index: true }, assignedToName: String, assignedBy: user, assignedByName: String,
  status: { type: String, enum: ['Assigned', 'Completed', 'Cancelled'], default: 'Assigned', index: true },
  openKey: { type: String, required: true, unique: true },   // place id while open, own id once closed
  notes: String, completedAt: Date, cancelledAt: Date,
}, { timestamps: true });
module.exports = { CleaningArea: model('CleaningArea', area), AreaTask: model('AreaTask', task) };