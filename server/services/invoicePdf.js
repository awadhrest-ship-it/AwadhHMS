/** Printable guest invoice (pdfkit), laid out to the hotel's own A4 bill. Positions are in points. */
const path = require('path');
const PDFDocument = require('pdfkit');
const header = require('../config/billHeader');
const { billData, merged, stamp } = require('./billData');

const asset = (f) => path.join(__dirname, '..', 'assets', 'bill', f);
const FONTS = { r: 'DejaVuSansCondensed.ttf', b: 'DejaVuSansCondensed-Bold.ttf', m: 'DejaVuSansMono.ttf', mb: 'DejaVuSansMono-Bold.ttf' };
const MONO_SCALE = 91.3; // narrows the monospace letterhead font to the original's width
const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? '' : Number(v).toFixed(2));
const sum = (rows, k) => rows.reduce((s, x) => s + Math.round((Number(x[k]) || 0) * 100), 0) / 100;

function render(fields, lines, final) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: [595, 841], margin: 0 }); const chunks = [];
    doc.on('data', (c) => chunks.push(c)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject);
    Object.entries(FONTS).forEach(([k, f]) => doc.registerFont(k, asset(f)));

    /** Draws one line of text with its baseline at y. maxWidth shrinks long values so they never cross a border. */
    const text = (s, x, y, { font = 'r', size = 6.6, align = 'left', maxWidth } = {}) => {
      const str = String(s ?? ''); if (!str) return;
      let scale = font.startsWith('m') ? MONO_SCALE : 100;
      doc.font(font).fontSize(size).fillColor('#000000');
      let w = (doc.widthOfString(str) * scale) / 100;
      if (maxWidth && w > maxWidth) { scale *= maxWidth / w; w = maxWidth; }
      const left = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
      doc.text(str, left, y, { lineBreak: false, baseline: 'alphabetic', horizontalScaling: scale });
    };
    const line = (x1, y1, x2, y2) => doc.moveTo(x1, y1).lineTo(x2, y2).lineWidth(1).strokeColor('#000000').stroke();
    const wrap = (s, width) => {
      doc.font('r').fontSize(6.6); const out = []; let cur = '';
      for (const word of String(s ?? '').split(/\s+/).filter(Boolean)) {
        const next = cur ? `${cur} ${word}` : word;
        if (cur && doc.widthOfString(next) > width) { out.push(cur); cur = word; } else cur = next;
      }
      return cur ? [...out, cur] : out;
    };

    const page = () => {
      doc.image(asset('logo.png'), 36, 40.6, { width: 54, height: 54 });
      for (const [f, x, y, w] of [['pin', 90, 52.6, 12], ['mail', 240, 72.6, 12], ['phone', 233, 88.6, 12], ['globe', 223, 102.6, 14]]) doc.image(asset(`${f}.png`), x, y, { width: w, height: 12 });
      text(header.name, 213.3, 32.7, { font: 'mb', size: 20.5 });
      text(header.unit, 208.2, 50.8, { font: 'm', size: 9.4 });
      text(header.address, 137.8, 62.8, { font: 'm', size: 9.4 });
      text(header.email, 262.7, 80.8, { font: 'm', size: 9.4 });
      text(header.phone, 257.5, 97.8, { font: 'm', size: 9.4 });
      text(header.website, 249.4, 110.8, { font: 'm', size: 9.4 });
      text(`GSTIN No.: ${header.gstin}`, 36, 122.7, { font: 'mb', size: 9.4 });
      text(final ? 'TAX INVOICE' : 'PROVISIONAL BILL', 312, 122.7, { font: 'm', size: 9.4, align: 'center' });

      doc.rect(36.8, 122.4, 543.8, 682.2).lineWidth(1).strokeColor('#000000').stroke();
      line(309.2, 122.4, 309.2, 233.4);
      const label = (s, x, y, colonX) => { text(s, x, y, { font: 'b' }); text(':', colonX, y + 1.9, { font: 'b', size: 8.3 }); };
      for (const [l, y] of [['Name', 135.5], ['Address', 146.9], ['City', 170.7], ['Mobile No.', 181.7], ['Company', 193.3], ['GSTIN No.', 204.1], ['Nationality', 214.7]]) label(l, 42, y, 97.2);
      for (const [l, y] of [['Ref. No. & Date', 135.5], ['GRC No.', 146.9], ['Room No. / Type', 158.4], ['Room Tariff', 170.7], ['PAX', 181.7], ['CheckIn Date & Time', 193.3], ['CheckOut Date & Time', 204.1], ['Remark', 225.4]]) label(l, 313.8, y, 413.8);
      const left = (v, y) => text(v, 105.2, y, { maxWidth: 200 });
      const right = (v, y, maxWidth = 153) => text(v, 421.8, y, { maxWidth });
      left(fields.name, 136.4);
      wrap(fields.address, 200).slice(0, 2).forEach((s, i) => left(s, 147.9 + i * 9));
      left(fields.city, 171.6); left(fields.mobile, 182.6); left(fields.company, 194.2); left(fields.gstin, 205); left(fields.nationality, 215.6);
      right(fields.refNo, 136.4, 52); text(fields.refDate, 476.2, 136.4, { maxWidth: 100 });
      right(fields.grcNo, 147.9);
      right(fields.roomNo, 159.4, 52); text(fields.roomType, 476.2, 159.4, { maxWidth: 100 });
      right(fields.tariff, 171.6); right(fields.pax, 182.6); right(fields.checkIn, 194.2); right(fields.checkOut, 205);
      wrap(fields.remark, 153).slice(0, 2).forEach((s, i) => right(s, 226.3 + i * 8));

      // table frame
      line(36, 233.4, 579, 233.4); line(36.8, 262.1, 579.8, 262.1); line(383, 248.6, 506.8, 248.6);
      line(85.2, 233.4, 85.2, 645.3); line(225.8, 233.4, 225.8, 658.9);
      for (const x of [246.8, 293.5, 340.2, 382, 446, 508.8, 537.8]) line(x, 233.4, x, 658.9);
      for (const x of [407, 472]) line(x, 248.6, x, 658.9);
      line(36.8, 645.3, 580.5, 645.3); line(36.8, 658.9, 580.5, 658.9);
      for (const [s, x, y] of [['Date', 38, 243.9], ['Particulars', 90.8, 243.9], ['PAX', 227, 243.7], ['DECLARED', 251.6, 243.9], ['Rate', 262.7, 253.7], ['HSN / SAC', 298.6, 243.7], ['Code', 308.9, 253.4], ['Gross', 350.8, 243.9], ['Amount', 348.1, 253.7], ['CGST', 403.8, 244.2], ['SGST', 465.8, 244.2], ['CESS', 510.8, 243.7], ['Amount', 550.6, 243.9], ['Rate', 384, 259.2], ['Amount', 410.2, 258.7], ['Rate', 448, 259.2], ['Amount', 474.2, 258.7]]) text(s, x, y, { font: 'b' });

      // footer
      line(36.8, 706.6, 579.8, 706.6); line(37.5, 753.3, 580.5, 753.3);
      ['HAVE YOU DEPOSITED YOUR ROOM KEY', 'AND LOCKERS KEY?', '( ) YES OR ( ) NO'].forEach((s, i) => text(s, 41.2, 716.4 + i * 9.75));
      text(`CHECK OUT TIME : ${fields.checkOutTime}`, 300.2, 716.6, { font: 'b', size: 7.5 });
      ['I AGREE THAT I AM RESPONSIBLE FOR THE FULL PAYMENT OF THIS BILL IN', 'THE EVENTS, IF IT IS NOT PAID (BY THE COMPANY/ORGANISATION OR', 'PERSON INDICATED)'].forEach((s, i) => text(s, 300, 728.1 + i * 9.75));
      text('FRONT OFFICE MANAGER', 42, 766.1, { font: 'b', size: 7.5 }); text('CASHIER', 288.6, 766.1, { font: 'b', size: 7.5 }); text('Guest Sign.', 518.1, 766.1, { font: 'b', size: 7.5 });
      text(`Prepared By : ${fields.preparedBy} on ${stamp(new Date())}`, 38.5, 815);
    };

    page();
    let y = 270.6;
    for (const x of lines) {
      const desc = wrap(x.particulars, 134);
      const height = Math.max(1, desc.length) * 8 + 3;
      if (y + height > 644) { doc.addPage(); page(); y = 270.6; }
      text(x.date, 38.8, y, { maxWidth: 45 });
      desc.forEach((s, i) => text(s, 89.2, y + i * 8, { maxWidth: 135 }));
      text(x.pax, 236.6, y + 0.8, { align: 'center' });
      text(num(x.rate), 283.5, y + 1, { align: 'right' });
      text(x.hsn, 317.6, y + 0.8, { align: 'center', maxWidth: 44 });
      text(num(x.gross), 379.8, y + 1, { align: 'right' });
      if (Number(x.cgst)) { text(x.cgstRate, 401.3, y + 0.8, { align: 'right' }); text(num(x.cgst), 439.3, y + 0.8, { align: 'right' }); }
      if (Number(x.sgst)) { text(x.sgstRate, 465, y + 0.5, { align: 'right' }); text(num(x.sgst), 503.3, y + 0.8, { align: 'right' }); }
      text(num(sum([x], 'gross') + sum([x], 'cgst') + sum([x], 'sgst')), 577, y + 2, { align: 'right' });
      y += height;
    }

    // totals (last page only). As on the hotel's bill, the "Total" row's last column is the gross total.
    const gross = sum(lines, 'gross'), cgst = sum(lines, 'cgst'), sgst = sum(lines, 'sgst');
    const b = { font: 'b', align: 'right' };
    text('Total :', 295.8, 653.9, { font: 'b' });
    text(num(gross), 380.1, 653.9, b); text(num(cgst), 444.3, 653.9, b); text(num(sgst), 508.3, 653.9, b); text(num(gross), 578, 653.9, b);
    [['Gross Amount :', gross, 669.4], ['CGST :', cgst, 680.8], ['SGST :', sgst, 691.9], ['Net Amount :', sum([{ v: gross }, { v: cgst }, { v: sgst }], 'v'), 703.1]].forEach(([l, v, ty]) => { text(l, 440.8, ty, { font: 'b' }); text(num(v), 577.4, ty, b); });
    doc.end();
  });
}

async function invoice(folioId, user) {
  const d = await billData(folioId, user); if (!d) return null;
  const m = merged(d);
  const buffer = await render(m.fields, m.lines, d.final);
  return { buffer, filename: `${d.final ? 'Invoice' : 'Bill'}-${d.folio.folioNumber}.pdf` };
}
module.exports = { invoice };