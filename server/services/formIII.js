/**
 * Foreign guest registration - Form III (earlier Form C).
 * Section 1 comes from the hotel profile, stay details come from the reservation, everything else is stored per reservation.
 * This system only records the form; staff still file it on the government portal and note the acknowledgement here.
 */
const { FormIII, Guest, Property, Reservation } = require('../models');
const billHeader = require('../config/billHeader');
const { bad, notFound } = require('../utils/ApiError');
const { fmt, todayStr } = require('../utils/dates');

const HOTEL_KEYS = ['name', 'address', 'state', 'city', 'pin', 'contact', 'mobile', 'email'];
const FIELDS = {
  guest: ['fullName', 'dob', 'gender', 'nationality', 'residenceCountry', 'permanentAddress', 'city', 'state', 'country', 'postalCode', 'contactIndia', 'email'],
  passport: ['number', 'issuingCountry', 'placeOfIssue', 'issueDate', 'expiryDate'],
  visa: ['number', 'type', 'authority', 'issueDate', 'expiryDate'],
  arrival: ['indiaDate', 'from', 'mode', 'transport', 'purpose', 'prevPlace', 'prevHotel', 'prevAddress'],
  address: ['address', 'city', 'state', 'pin', 'contact', 'localContact'],
  departure: ['destination', 'address', 'city', 'state', 'country', 'contact'],
  additional: ['oci', 'family', 'accompanying', 'emName', 'emRelation', 'emNumber', 'emCountry'],
  declaration: ['name', 'date', 'place'],
  office: ['passportVerified', 'visaVerified', 'photoCollected', 'signatureObtained', 'formSubmitted', 'formDate', 'formTime', 'ackNumber', 'depSubmitted', 'depDate', 'depReference', 'verifiedBy', 'remarks'],
};
const DATE_FIELDS = ['guest.dob', 'passport.issueDate', 'passport.expiryDate', 'visa.issueDate', 'visa.expiryDate', 'arrival.indiaDate', 'declaration.date', 'office.formDate', 'office.depDate'];
const REQUIRED_TO_SUBMIT = [['guest.fullName', 'Full name'], ['guest.dob', 'Date of birth'], ['guest.gender', 'Gender'], ['guest.nationality', 'Nationality'], ['passport.number', 'Passport number'], ['passport.expiryDate', 'Passport expiry date'], ['visa.number', 'Visa / OCI number'], ['arrival.indiaDate', 'Date of arrival in India']];
const REUSED = ['guest', 'passport', 'visa', 'additional']; // carried over from the guest's previous stay
const SLOTS = ['photo', 'passport', 'visa'];

const at = (data, path) => path.split('.').reduce((o, k) => o?.[k], data);

/** Defaults come from the guest bill letterhead until someone saves the Form III hotel details. */
async function hotelDetails() {
  const p = await Property.findOne().select('settings.formIII').lean();
  const defaults = { name: billHeader.name, address: billHeader.address, state: 'Madhya Pradesh', city: 'Bhopal', pin: '462041', contact: billHeader.phone, mobile: '', email: billHeader.email };
  return { ...defaults, ...(p?.settings?.formIII || {}) };
}

/** Fill only the blanks: anything already typed wins. */
function fill(data, defaults) {
  const out = {};
  for (const s of Object.keys(FIELDS)) {
    out[s] = { ...(data?.[s] || {}) };
    for (const [k, v] of Object.entries(defaults[s] || {})) if (!out[s][k] && v) out[s][k] = String(v);
  }
  return out;
}

async function previousData(guestId, excludeReservation) {
  const prev = await FormIII.findOne({ guest: guestId, 'data.guest': { $exists: true }, ...(excludeReservation ? { reservation: { $ne: excludeReservation } } : {}) }).sort({ updatedAt: -1 }).lean();
  return prev ? Object.fromEntries(REUSED.map((s) => [s, { ...(prev.data?.[s] || {}) }])) : null;
}

function defaultsFor(guest, hotel) {
  const name = `${guest.firstName} ${guest.lastName || ''}`.trim();
  return {
    guest: { fullName: name, nationality: /^(india|indian)$/i.test((guest.nationality || '').trim()) ? '' : guest.nationality, permanentAddress: guest.address, city: guest.city, contactIndia: guest.phone, email: guest.email },
    address: { address: hotel.address, city: hotel.city, state: hotel.state, pin: hotel.pin, contact: guest.phone },
    declaration: { place: hotel.city },
  };
}

async function prefill(guestId) {
  const guest = await Guest.findById(guestId); if (!guest) throw notFound('Guest not found');
  const hotel = await hotelDetails(); const prev = await previousData(guest._id);
  return { hotel, reused: !!prev, data: fill(prev || {}, defaultsFor(guest, hotel)) };
}

const ist = (v) => (v ? new Date(new Date(v).getTime() + 5.5 * 36e5).toISOString() : '');
/** Read-only values that always follow the booking, so they are never typed twice or left stale. */
function systemValues(r) {
  const inAt = ist(r.checkedInAt), outAt = ist(r.checkedOutAt);
  return {
    bookingId: r.reservationNumber, room: r.room?.roomNumber || '',
    hotelArrivalDate: inAt ? inAt.slice(0, 10) : fmt(r.checkIn), hotelArrivalTime: inAt.slice(11, 16),
    expectedDeparture: fmt(r.checkOut), duration: `${r.numberOfNights} night${r.numberOfNights > 1 ? 's' : ''}`,
    departureDate: outAt.slice(0, 10), departureTime: outAt.slice(11, 16),
  };
}

/** Both reports are due within 24 hours of the event (Immigration and Foreigners Rules, 2025). */
function deadlines(r, data) {
  const one = (when, done) => ({ due: when ? new Date(new Date(when).getTime() + 864e5) : null, done: done === 'Yes' });
  return { arrival: one(r.checkedInAt, data.office?.formSubmitted), departure: one(r.checkedOutAt, data.office?.depSubmitted) };
}

async function loadReservation(id) {
  const r = await Reservation.findById(id).populate('guest').populate('room', 'roomNumber');
  if (!r) throw notFound('Reservation not found');
  return r;
}

async function view(req, id) {
  const r = await loadReservation(id);
  const saved = await FormIII.findOne({ reservation: r._id }).lean();
  const typed = saved && Object.keys(saved.data || {}).length ? saved.data : null;
  const hotel = saved?.hotel || await hotelDetails();
  const prev = typed ? null : await previousData(r.guest._id, r._id);
  const others = r.adults + (r.children || 0) - 1;
  const sys = systemValues(r);
  const defaults = defaultsFor(r.guest, hotel);
  defaults.declaration = { ...defaults.declaration, name: at(typed || prev, 'guest.fullName') || defaults.guest.fullName, date: sys.hotelArrivalDate };
  defaults.additional = { accompanying: String(others) };
  defaults.office = { verifiedBy: req.user.name, photoCollected: saved?.files?.photo ? 'Yes' : '' };
  // on a returning guest, this booking's party size replaces the one from last time
  if (prev?.additional) delete prev.additional.accompanying;
  const data = fill(typed || prev || {}, defaults);
  return {
    exists: !!saved, reused: !!prev, hotel, data, system: sys, deadlines: deadlines(r, data), status: r.status,
    files: Object.fromEntries(SLOTS.filter((s) => saved?.files?.[s]).map((s) => [s, { originalName: saved.files[s].originalName, mimeType: saved.files[s].mimeType }])),
    reservation: { _id: r._id, reservationNumber: r.reservationNumber, guestName: r.guest.fullName },
  };
}

function validate(data, r) {
  const errors = []; const err = (field, message) => errors.push({ field, message });
  for (const f of DATE_FIELDS) { const v = at(data, f); if (v && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v)))) err(f, `Invalid date: ${f}`); }
  const today = todayStr(); const sys = systemValues(r);
  const { dob } = data.guest || {}; if (dob && dob > today) err('guest.dob', 'Date of birth cannot be in the future');
  for (const s of ['passport', 'visa']) { const { issueDate, expiryDate } = data[s] || {}; if (issueDate && expiryDate && expiryDate <= issueDate) err(`${s}.expiryDate`, `The ${s} expiry date must be after its issue date`); }
  const india = at(data, 'arrival.indiaDate'); if (india && india > sys.hotelArrivalDate) err('arrival.indiaDate', 'Arrival in India cannot be after arrival at the hotel');
  const o = data.office || {};
  if (o.formSubmitted === 'Yes') {
    if (!['Checked In', 'Checked Out'].includes(r.status)) err('office.formSubmitted', 'Form III can be marked submitted only after the guest has checked in');
    const missing = REQUIRED_TO_SUBMIT.filter(([f]) => !at(data, f)).map(([, l]) => l);
    if (missing.length) err('office.formSubmitted', `Fill these before marking Form III submitted: ${missing.join(', ')}`);
    if (!o.formDate || !o.formTime || !o.ackNumber) err('office.ackNumber', 'Enter the submission date, time and acknowledgement number');
  }
  if (o.depSubmitted === 'Yes') {
    if (r.status !== 'Checked Out') err('office.depSubmitted', 'Departure can be marked submitted only after check-out');
    if (o.formSubmitted !== 'Yes') err('office.depSubmitted', 'Mark Form III (arrival) as submitted first');
    if (!at(data, 'departure.destination') || !at(data, 'departure.address')) err('departure.destination', 'Enter the next destination and its address');
    if (!o.depDate || !o.depReference) err('office.depReference', 'Enter the departure submission date and reference number');
  }
  if (errors.length) throw bad(errors.map((e) => e.message).join('. '), errors);
}

async function save(req, id, incoming) {
  const r = await loadReservation(id);
  if (r.status === 'Cancelled') throw bad('This reservation is cancelled');
  const data = Object.fromEntries(Object.entries(FIELDS).map(([s, keys]) => [s, Object.fromEntries(keys.map((k) => [k, String(incoming?.[s]?.[k] ?? '').trim().slice(0, 500)]))]));
  validate(data, r);
  const doc = await FormIII.findOne({ reservation: r._id }) || new FormIII({ reservation: r._id, guest: r.guest._id });
  doc.data = data; doc.updatedBy = req.user._id;
  // drafts follow the current hotel profile; a submitted form keeps what was actually sent
  if (data.office.formSubmitted !== 'Yes') doc.hotel = undefined;
  else if (!doc.hotel) doc.hotel = await hotelDetails();
  doc.markModified('data');
  await doc.save();
  return { reservation: r, doc };
}

module.exports = { HOTEL_KEYS, FIELDS, SLOTS, hotelDetails, prefill, view, save, loadReservation };