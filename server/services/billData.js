/**
 * What goes on the printed guest bill: values auto-filled from the booking, guest and folio, plus any edits
 * saved on the folio (folio.billDetails). Edits change the printed bill only, never charges or payments.
 */
const M = require('../models');
const header = require('../config/billHeader');

const FIELD_KEYS = ['name', 'address', 'city', 'mobile', 'company', 'gstin', 'nationality', 'refNo', 'refDate', 'grcNo', 'roomNo', 'roomType', 'tariff', 'pax', 'checkIn', 'checkOut', 'remark', 'checkOutTime', 'preparedBy'];
const LINE_KEYS = ['date', 'particulars', 'pax', 'rate', 'hsn', 'gross', 'cgstRate', 'cgst', 'sgstRate', 'sgst'];
const MEAL_CODE = { None: 'EP', Breakfast: 'CP', 'Breakfast + Dinner': 'MAP', 'All Meals': 'AP' };

const paise = (n) => Math.round((Number(n) || 0) * 100);
const two = (n) => Math.round(n * 100) / 100;
const up = (s) => String(s || '').trim().toUpperCase();
const parts = (d) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(d)).map((p) => [p.type, p.value]));
const day = (d) => { if (!d) return ''; const p = parts(d); return `${p.day}/${p.month.slice(0, 3)}/${p.year}`; };
const dayTime = (d) => { const p = parts(d); return `${day(d)} at ${p.hour}:${p.minute}`; };
const stamp = (d) => { const p = parts(d); return `${day(d)} ${p.hour}:${p.minute}:${p.second}`; };
/** Financial year (April to March) as "2627". */
const finYear = (d) => { const x = new Date(new Date(d).getTime() + 5.5 * 36e5); const y = x.getUTCFullYear() - (x.getUTCMonth() < 3 ? 1 : 0); return `${String(y).slice(2)}${String(y + 1).slice(2)}`; };
const digits = (s) => String(Number(String(s || '').replace(/\D/g, '')) || '');

/** Which charge lines and tax lines belong together. */
const groupKey = (c) => (c.sourceRef ? c.sourceRef.replace(/:(rev:)?(charge|room|base|tax)(:.*)?$/, ':$1') : c.source || 'manual');

/** Splits `total` (in paise) across rows by weight; the last row takes the rounding difference. */
function spread(total, weights) {
  const sum = weights.reduce((s, w) => s + w, 0); let used = 0;
  return weights.map((w, i) => { const v = i === weights.length - 1 ? total - used : Math.round(sum ? (total * w) / sum : total / weights.length); used += v; return v; });
}

function buildLines(folio, r, room, category, plan) {
  const pax = r ? (r.adults || 0) + (r.children || 0) : 1;
  const code = MEAL_CODE[plan?.mealPlan || 'None'] || '';
  const where = room ? ` (Room No.: ${room.roomNumber})` : '';
  const isVat = (c) => c.type === 'Tax' && /\bvat\b/i.test(c.description || '');
  const base = folio.charges.filter((c) => c.type !== 'Discount' && (c.type !== 'Tax' || isVat(c))).map((c) => {
    const stay = c.type === 'Room' || c.type === 'Extra Bed';
    const particulars = c.type === 'Room' ? `Room Rent ${code} ${up(category?.name)}${where}` : c.type === 'Extra Bed' ? `Extra Bed${where}` : c.description || c.type;
    const unit = c.unitPrice || c.amount;
    return {
      key: groupKey(c), amount: paise(c.amount), tax: 0, date: day(c.type === 'Extra Bed' && r ? r.checkIn : c.date), particulars,
      pax: stay ? pax : '', rate: c.type === 'Room' ? Math.max(category?.basePrice || 0, unit) : unit,
      hsn: stay ? '996311' : c.type === 'Room Service' ? '996331' : '',
    };
  });

  // GST: each tax posting goes to the charges it was raised for, otherwise it is shared by all of them.
  const taxes = new Map();
  folio.charges.filter((c) => c.type === 'Tax' && !isVat(c)).forEach((c) => taxes.set(groupKey(c), (taxes.get(groupKey(c)) || 0) + paise(c.amount)));
  for (const [key, total] of taxes) {
    let rows = base.filter((x) => x.key === key);
    if (!rows.length) rows = base;
    if (!rows.length) { rows = [{ key, amount: 0, tax: 0, date: day(new Date()), particulars: 'Tax', pax: '', rate: 0, hsn: '' }]; base.push(rows[0]); }
    spread(total, rows.map((x) => x.amount)).forEach((v, i) => { rows[i].tax += v; });
  }

  // Discounts reduce the taxable (gross) value, shared in proportion to the charges.
  const discount = -folio.charges.filter((c) => c.type === 'Discount').reduce((s, c) => s + paise(c.amount), 0);
  const off = discount && base.length ? spread(discount, base.map((x) => Math.max(0, x.amount))) : [];

  return base.map((x, i) => {
    const gross = x.amount - (off[i] || 0); const cgst = Math.round(x.tax / 2); const sgst = x.tax - cgst;
    // The percentage is worked out from the tax actually charged; common GST slabs absorb paise rounding.
    const pct = (t) => { if (!t || !gross) return 0; const p = (t / gross) * 100; const slab = [2.5, 6, 9, 14].find((s) => Math.abs((gross * s) / 100 - t) <= 1); return slab || two(p); };
    return { date: x.date, particulars: x.particulars, pax: x.pax, rate: two(x.rate), hsn: x.hsn, gross: gross / 100, cgstRate: pct(cgst), cgst: cgst / 100, sgstRate: pct(sgst), sgst: sgst / 100 };
  });
}

async function billData(folioId, user) {
  const folio = await M.Folio.findById(folioId).lean();
  if (!folio) return null;
  const [guest, room, r, prop] = await Promise.all([
    folio.guest ? M.Guest.findById(folio.guest).lean() : null,
    folio.room ? M.Room.findById(folio.room).lean() : null,
    folio.reservation ? M.Reservation.findById(folio.reservation).lean() : null,
    M.Property.findOne().lean(),
  ]);
  const [category, plan, account] = await Promise.all([
    room || r ? M.RoomCategory.findById(room?.category || r.roomCategory).lean() : null,
    r?.ratePlan ? M.RatePlan.findById(r.ratePlan).lean() : null,
    r?.corporateAccount ? M.CorporateAccount.findById(r.corporateAccount).lean() : null,
  ]);
  const final = !r || r.status === 'Checked Out';
  const lines = buildLines(folio, r, room, category, plan);
  const booked = (date, time) => (date ? `${day(date)} at ${time}` : '');
  const fields = {
    name: [guest?.title, up(`${guest?.firstName || ''} ${guest?.lastName || ''}`)].filter(Boolean).join(' '),
    address: up(guest?.address), city: up(guest?.city), mobile: guest?.phone || '',
    company: up(account?.name || guest?.corporate?.name || guest?.travelAgent?.name),
    gstin: up(guest?.gstin || account?.gstin), nationality: guest?.nationality || 'India',
    refNo: `FO${finYear(r?.checkedOutAt || new Date())}${digits(folio.folioNumber)}`, refDate: day(r?.checkedOutAt || new Date()),
    grcNo: digits(r?.reservationNumber), roomNo: room?.roomNumber || '', roomType: up(category?.name),
    tariff: r ? Math.max(category?.basePrice || 0, r.nightlyRate).toFixed(2) : '',
    pax: r ? `Adult: ${r.adults}${r.children ? `, Child: ${r.children}` : ''}` : '',
    checkIn: r?.checkedInAt ? dayTime(r.checkedInAt) : booked(r?.checkIn, prop?.settings?.checkInTime || '12:00'),
    checkOut: r?.checkedOutAt ? dayTime(r.checkedOutAt) : booked(r?.checkOut, header.checkOutTime),
    remark: '', checkOutTime: header.checkOutTime, preparedBy: up(user?.name),
  };
  const signature = folio.charges.map((c) => `${c._id}:${paise(c.amount)}`).join('|');
  return { folio, final, signature, billed: two(folio.charges.reduce((s, c) => s + c.amount, 0)), defaults: { fields, lines } };
}

/** Defaults with the saved edits applied. Edited lines are dropped once the charges behind them change. */
function merged(d) {
  const saved = d.folio.billDetails || {};
  const stale = !!saved.lines && saved.signature !== d.signature;
  return { fields: { ...d.defaults.fields, ...(saved.fields || {}) }, lines: saved.lines && !stale ? saved.lines : d.defaults.lines, linesEdited: !!saved.lines && !stale, stale };
}

const sameLines = (a, b) => a.length === b.length && a.every((x, i) => LINE_KEYS.every((k) => String(x[k] ?? '') === String(b[i][k] ?? '')));

module.exports = { billData, merged, sameLines, stamp, FIELD_KEYS };