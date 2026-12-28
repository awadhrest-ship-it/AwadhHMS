const router = require('express').Router();
const PDF = require('pdfkit');
const { requirePermission } = require('../middleware/auth');
const { audit } = require('../services/audit');
const { wrap } = require('../utils/wrap');
const { R, period, shape } = require('../services/reportCenter');

const allowed = (req, perm) => new Promise((done) => requirePermission(perm)(req, null, (e) => done(!e)));

function pdf(res, def, p, out) {
  const doc = new PDF({ size: 'A4', layout: 'landscape', margin: 36, bufferPages: true });
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${def.key}-${p.from}-${p.to}.pdf"` });
  doc.pipe(res);
  doc.fontSize(16).text('Awadh Palace').fontSize(13).text(def.title);
  doc.fontSize(9).text(`Period ${p.from} to ${p.to}. Generated ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}. Amounts in INR.`).moveDown();
  out.summary.forEach(([k, v]) => doc.text(`${k}: ${v}`));
  for (const t of out.tables) {
    doc.moveDown().fontSize(11).text(t.title, 36).fontSize(8);
    const width = (doc.page.width - 72) / (t.columns.length || 1);
    const line = (cells, isHeader) => {
      const h = Math.max(...cells.map((c) => doc.heightOfString(c, { width: width - 4 })), 10) + 3;
      if (doc.y + h > doc.page.height - 50) { doc.addPage(); if (!isHeader) line(t.columns.map((c) => c.label), true); }
      const y = doc.y;
      cells.forEach((c, i) => doc.text(c, 36 + i * width, y, { width: width - 4, height: h }));
      doc.y = y + h;
    };
    if (!t.columns.length) continue;
    line(t.columns.map((c) => c.label), true);
    t.rows.forEach((r) => line(t.columns.map((c) => String(r[c.key] ?? '').slice(0, 200))));
  }
  if (!out.summary.length && !out.tables.length) doc.text('No records for this period.');
  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i += 1) { doc.switchToPage(i); doc.page.margins.bottom = 0; doc.text(`Page ${i + 1} of ${count}`, 36, doc.page.height - 30, { lineBreak: false }); }
  doc.end();
}

router.get('/', wrap(async (req, res) => {
  const list = [];
  for (const { key, group, title, perm } of Object.values(R)) if (await allowed(req, perm)) list.push({ key, group, title });
  res.json({ success: true, data: list });
}));
router.get('/:key', wrap(async (req, res) => {
  const def = Object.hasOwn(R, req.params.key) ? R[req.params.key] : null;
  if (!def) return res.status(404).json({ success: false, message: 'Unknown report' });
  if (!(await allowed(req, def.perm))) return res.status(403).json({ success: false, message: 'You do not have access to this report' });
  const p = period(req.query);
  const { format, page, column, value, ...filters } = req.query;
  const out = shape(await def.run(req, { ...filters, ...p }));
  out.filterColumns = [...new Map(out.tables.flatMap((t) => t.columns).filter((c) => /department|employee|room|category|status|name|guest|item/i.test(c.key)).map((c) => [c.key, c])).values()];
  if (column && value) {
    if (!out.filterColumns.some((c) => c.key === column)) return res.status(400).json({ success: false, message: 'This report cannot be filtered by that column' });
    const needle = String(value).toLowerCase();
    out.tables = out.tables.filter((t) => t.columns.some((c) => c.key === column)).map((t) => ({ ...t, rows: t.rows.filter((r) => String(r[column]).toLowerCase().includes(needle)) }));
    out.summary.push(['rows filtered by', `${column} contains "${value}". Totals above still cover the whole period.`]);
  }
  if (req.query.format === 'pdf') {
    await audit(req, { action: 'export', module: 'Reports', entity: 'Report', entityLabel: `${def.title} PDF`, newValue: { report: def.key, ...p, column, value } });
    return pdf(res, def, p, out);
  }
  const current = Math.max(1, Math.trunc(Number(page)) || 1);
  out.page = current;
  out.pages = Math.max(1, ...out.tables.map((t) => Math.ceil(t.rows.length / 50)));
  out.tables = out.tables.map((t) => ({ ...t, totalRows: t.rows.length, rows: t.rows.slice((current - 1) * 50, current * 50) }));
  res.json({ success: true, data: { title: def.title, period: p, generatedAt: new Date(), ...out } });
}));
module.exports = router;
