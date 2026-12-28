const { Schema, model } = require('mongoose');
const ref = (m) => ({ type: Schema.Types.ObjectId, ref: m });
const STATUSES = { Damage: ['Reported', 'Under Review', 'Resolved', 'Closed'], 'Missing Item': ['Reported', 'Under Review', 'Recovered', 'Written Off', 'Closed'], 'Lost & Found': ['Found', 'In Storage', 'Returned', 'Disposed', 'Owner Identified', 'Guest Contacted', 'Claim Requested', 'Under Verification', 'Approved for Return', 'Unclaimed'] };   // Phase 14 adds the last six; Found = Reported, In Storage = Stored
/** Damage, missing-item and lost-and-found records share one collection so a room's/task's report history is a single query. */
const schema = new Schema({
  reportNumber: { type: String, unique: true },
  kind: { type: String, enum: Object.keys(STATUSES), required: true, index: true },
  title: { type: String, required: true, trim: true },             // item / what was damaged
  description: String,
  room: { ...ref('Room'), index: true }, task: { ...ref('HousekeepingTask'), index: true },
  location: String,                                                 // non-room areas (lobby, corridor...) or detail inside the room
  eventDate: { type: Date, default: Date.now },                    // date damaged / noticed missing / found
  status: { type: String, required: true, index: true },
  severity: { type: String, enum: ['Minor', 'Moderate', 'Severe'] },  // damage
  quantity: { type: Number, default: 1 },                           // missing items
  estimatedValue: Number,
  // groundwork for Phase 10: nothing is created automatically (TBC in the PDF); a later phase can fill requestRef
  maintenance: { _id: false, required: { type: Boolean, default: false }, requestRef: ref('MaintenanceRequest') },
  // lost & found
  storageLocation: String, identifyingMarks: String,
  claim: { _id: false, name: String, phone: String, idChecked: String, returnedAt: Date, returnedBy: ref('User'), returnedByName: String, notes: String },
  disposedReason: String,
  photos: [ref('Attachment')],
  // Phase 14: hotel-wide lost-and-found fields. ALL optional - existing Phase 5 records are untouched until a Phase 14 action touches them (lf.enhanced).
  lf: { _id: false, enhanced: Boolean, category: String, department: String, brand: String, condition: String, valuable: Boolean, custodian: ref('User'), custodianName: String, guest: ref('Guest'), reservation: ref('Reservation'), guestName: String,
    contactAttempts: [{ _id: false, at: Date, by: ref('User'), byName: String, method: String, outcome: String, note: String }],
    custody: [{ _id: false, at: Date, by: ref('User'), byName: String, from: String, to: String, location: String, condition: String, note: String }],
    claims: [{ claimNumber: String, name: String, phone: String, idType: String, idChecked: String, evidence: String, status: { type: String, enum: ['Requested', 'Verified', 'Rejected', 'Approved', 'Returned'], default: 'Requested' }, requestedAt: Date, requestedBy: ref('User'), verifiedBy: ref('User'), verifiedAt: Date, rejectReason: String, approval: ref('ApprovalRequest'), returnMethod: String, recipient: String, acknowledgement: String, returnedAt: Date, returnedBy: ref('User'), returnedByName: String }],
    retentionDueAt: Date, remindedStages: [Number], disposal: { _id: false, method: String, note: String, approval: ref('ApprovalRequest'), state: { type: String, enum: ['Requested', 'Approved', 'Rejected', 'Done'] }, doneAt: Date, doneBy: ref('User'), documentation: String }, verifications: [{ _id: false, at: Date, by: ref('User'), note: String }] },
  history: [{ _id: false, at: Date, status: String, note: String, by: ref('User'), byName: String }],
  reportedBy: { ...ref('User'), index: true }, reportedByName: String,
  clientKey: { type: String, unique: true },                        // double-submit protection
}, { timestamps: true });
schema.index({ kind: 1, status: 1, createdAt: -1 });
const M = model('HousekeepingReport', schema); M.STATUSES = STATUSES;
module.exports = M;
