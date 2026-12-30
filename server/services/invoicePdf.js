/** Printable guest invoice (pdfkit). Helvetica has no rupee sign, so amounts are written as Rs. */
const PDFDocument = require('pdfkit');
const M = require('../models');

const NAVY = '#101a2e', ACCENT = '#4338ca', MUTED = '#64748b', LINE = '#e2e8f0', SOFT = '#f1f5f9';
const inr = (n) => `${n < 0 ? '- ' : ''}Rs. ${Math.abs(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric' }) : '-');
const time = (d) => new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

async function invoice(folioId) {
  const f = await M.Folio.findById(folioId).populate('guest', 'firstName lastName phone email').populate('room', 'roomNumber').populate('reservation');
  if (!f) return null;
  const pays = await M.Payment.find({ folio: f._id }).sort({ receivedAt: 1 }).lean();
  const hotel = await M.Property.findOne().lean(); const r = f.reservation;
  const final = !r || r.status === 'Checked Out';
  const sum = (rows) => rows.reduce((s, c) => s + c.amount, 0);
  const items = f.charges.filter((c) => c.type !== 'Discount'), discounts = f.charges.filter((c) => c.type === 'Discount');
  const total = sum(f.charges), paid = sum(pays), due = Math.round((total - paid) * 100) / 100;

  const buffer = await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 0 }); const chunks = [];
    doc.on('data', (c) => chunks.push(c)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject);
    const L = 44, R = 551, W = R - L; let y = 0;
    const text = (s, x, ty, o = {}, size = 10, color = NAVY, bold = false) => doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(color).text(String(s ?? ''), x, ty, { lineBreak: !!o.width, ...o });
    const room = (need) => { if (y + need > 790) { doc.addPage(); y = 44; } };

    doc.rect(0, 0, 595, 112).fill(NAVY); doc.rect(0, 112, 595, 5).fill(ACCENT);
    text(hotel?.name || 'Hotel', L, 36, { width: 300 }, 22, '#ffffff', true);
    text(hotel?.location || '', L, doc.y + 4, { width: 300 }, 10, '#cbd5e1');
    text(final ? 'INVOICE' : 'PROVISIONAL BILL', 300, 36, { width: R - 300, align: 'right' }, 18, '#ffffff', true);
    text(`${f.folioNumber}\n${time(new Date())}`, 300, 64, { width: R - 300, align: 'right' }, 10, '#cbd5e1');

    text('Billed to', L, 140, {}, 9, MUTED);
    text(`${f.guest?.firstName || ''} ${f.guest?.lastName || ''}`.trim(), L, 154, { width: 230 }, 13, NAVY, true);
    text([f.guest?.phone, f.guest?.email].filter(Boolean).join('\n'), L, doc.y + 3, { width: 230 }, 10, MUTED);
    const left = doc.y; y = 140;
    for (const [k, v] of [['Booking', r?.reservationNumber], ['Room', f.room?.roomNumber], ['Arrival', r?.checkedInAt ? time(r.checkedInAt) : day(r?.checkIn)], ['Departure', r?.checkedOutAt ? time(r.checkedOutAt) : day(r?.checkOut)], ['Nights', r?.numberOfNights]]) {
      text(k, 320, y, {}, 9, MUTED); text(v ?? '-', 390, y, { width: R - 390, align: 'right' }, 10); y = doc.y + 4;
    }
    y = Math.max(y, left) + 18;

    const table = (title, rows) => {
      room(48); doc.rect(L, y, W, 22).fill(SOFT); text(title, L + 10, y + 6, {}, 10, NAVY, true); text('Amount', L, y + 6, { width: W - 10, align: 'right' }, 10, NAVY, true); y += 28;
      for (const [label, amount] of rows) {
        doc.font('Helvetica').fontSize(10); const h = doc.heightOfString(label, { width: 370 }) + 10; room(h);
        text(label, L + 10, y, { width: 370 }); text(inr(amount), L, y, { width: W - 10, align: 'right' }); y += h;
        doc.moveTo(L, y - 5).lineTo(R, y - 5).lineWidth(0.5).strokeColor(LINE).stroke();
      }
      y += 10;
    };
    table('Charges', items.length ? items.map((c) => [c.description || c.type, c.amount]) : [['No charges posted', 0]]);
    if (discounts.length) table('Discounts', discounts.map((c) => [c.description, c.amount]));
    if (pays.length) table('Payments received', pays.map((p) => [`${time(p.receivedAt)}  |  ${p.method}${p.kind === 'Advance' ? ' (advance)' : ''}${p.reference ? `  |  Ref ${p.reference}` : ''}`, p.amount]));

    room(130);
    for (const [k, v] of [['Charges', sum(items)], ['Discount', sum(discounts)], ['Total', total], ['Paid', paid]]) {
      const bold = k === 'Total'; text(k, 330, y, {}, bold ? 12 : 10, bold ? NAVY : MUTED, bold); text(inr(v), 330, y, { width: R - 340, align: 'right' }, bold ? 12 : 10, NAVY, bold); y += bold ? 20 : 17;
    }
    const color = due > 0 ? '#b91c1c' : '#15803d';
    doc.roundedRect(320, y + 4, R - 320, 34, 5).fill(color);
    text(due > 0 ? 'Balance due' : due < 0 ? 'To be returned' : 'Paid in full', 332, y + 15, {}, 11, '#ffffff', true);
    text(inr(Math.abs(due)), 320, y + 14, { width: R - 332, align: 'right' }, 13, '#ffffff', true);
    y += 70; room(30);
    text('Thank you for staying with us.', L, y, { width: W, align: 'center' }, 11, ACCENT, true);
    doc.end();
  });
  return { buffer, filename: `${final ? 'Invoice' : 'Bill'}-${f.folioNumber}.pdf` };
}
module.exports = { invoice };