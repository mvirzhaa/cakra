const router = require('express').Router();
const ExcelJS = require('exceljs'), PDFDocument = require('pdfkit');
const U = require('../util'), S = require('../settings');
router.use('/export', (req, res, next) => (req.me ? next() : res.status(401).end()));

function parseCell(s) {
  const t = String(s ?? '').trim();
  if (/^Rp\s?-?[\d.]+$/.test(t)) return { v: Number(t.replace(/[^\d-]/g, '')), fmt: '#,##0' };
  if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) return { v: Number(t.replace(/\./g, '')), fmt: '#,##0' };
  if (/^-?[1-9]\d{0,6}$/.test(t) || t === '0') return { v: Number(t) };
  if (/^-?\d+,\d+$/.test(t) && !/^0\d/.test(t)) return { v: Number(t.replace(',', '.')) };
  return { v: t };
}
function clean(b) {
  const columns = (Array.isArray(b.columns) ? b.columns : []).slice(0, 40).map(String);
  const rows = (Array.isArray(b.rows) ? b.rows : []).slice(0, 20000).map(r => (Array.isArray(r) ? r : []).slice(0, columns.length).map(x => String(x ?? '')));
  const footer = (Array.isArray(b.footer) ? b.footer : []).slice(0, 10).map(r => (Array.isArray(r) ? r : []).slice(0, columns.length).map(x => String(x ?? '')));
  return { title: String(b.title || 'Data').slice(0, 120), subtitle: String(b.subtitle || '').slice(0, 300), columns, rows, footer };
}
const fname = t => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'data';

router.post('/export/xlsx', async (req, res) => {
  const d = clean(req.body), set = await S.all();
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet(d.title.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31));
  ws.addRow([set.company_name]).font = { bold: true }; ws.addRow([d.title]).font = { bold: true, size: 13 };
  if (d.subtitle) ws.addRow([d.subtitle]); ws.addRow([`Dicetak ${U.longDate(U.todayStr())}`]).font = { color: { argb: 'FF666666' } }; ws.addRow([]);
  const h = ws.addRow(d.columns); h.font = { bold: true }; h.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE6EDF4' } }; c.border = { bottom: { style: 'thin' } }; });
  const first = h.number + 1;
  const put = r => { const row = ws.addRow(r.map(x => parseCell(x).v)); r.forEach((x, i) => { const p = parseCell(x); if (p.fmt) row.getCell(i + 1).numFmt = p.fmt; }); return row; };
  d.rows.forEach(put); d.footer.forEach(r => { put(r).font = { bold: true }; });
  d.columns.forEach((c, i) => { const w = Math.max(c.length, ...d.rows.slice(0, 200).map(r => (r[i] || '').length)); ws.getColumn(i + 1).width = Math.min(45, Math.max(9, w + 2)); });
  ws.views = [{ state: 'frozen', ySplit: h.number }]; ws.autoFilter = { from: { row: h.number, column: 1 }, to: { row: Math.max(first, h.number + d.rows.length), column: d.columns.length } };
  res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').set('Content-Disposition', `attachment; filename="${fname(d.title)}.xlsx"`);
  await wb.xlsx.write(res); res.end();
});

router.post('/export/pdf', async (req, res) => {
  const d = clean(req.body), set = await S.all();
  const doc = new PDFDocument({ size: 'A4', layout: d.columns.length > 6 ? 'landscape' : 'portrait', margin: 28, bufferPages: true });
  res.set('Content-Type', 'application/pdf').set('Content-Disposition', `attachment; filename="${fname(d.title)}.pdf"`);
  doc.pipe(res);
  const W = doc.page.width - 56, n = Math.max(1, d.columns.length);
  const weights = d.columns.map((c, i) => Math.min(30, Math.max(5, c.length, ...d.rows.slice(0, 120).map(r => Math.min(28, (r[i] || '').length)))));
  const tot = weights.reduce((a, b) => a + b, 0), cw = weights.map(w => Math.max(28, W * w / tot));
  const scale = W / cw.reduce((a, b) => a + b, 0), widths = cw.map(w => w * scale);
  const fs = n > 12 ? 6 : n > 8 ? 7 : 8.5;
  doc.font('Helvetica-Bold').fontSize(11).text(set.company_name); doc.fontSize(13).text(d.title);
  doc.font('Helvetica').fontSize(8).fillColor('#555'); if (d.subtitle) doc.text(d.subtitle); doc.text(`Dicetak ${U.longDate(U.todayStr())} · ${d.rows.length} baris`); doc.fillColor('#000').moveDown(0.5);
  const numeric = d.columns.map((_, i) => d.rows.slice(0, 30).every(r => !r[i] || /^(Rp\s?)?-?[\d.,]+%?$/.test(r[i])) && d.rows.some(r => r[i]));
  const cellH = (r, bold) => { doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fs); return Math.max(...r.map((t, i) => doc.heightOfString(t || ' ', { width: widths[i] - 6 }))) + 6; };
  function row(r, opt = {}) {
    const h = cellH(r, opt.bold);
    if (doc.y + h > doc.page.height - 40) { doc.addPage(); head(); }
    let x = 28; const y = doc.y;
    if (opt.fill) doc.rect(28, y, W, h).fill(opt.fill).fillColor('#000');
    r.forEach((t, i) => { doc.font(opt.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fs).text(t || '', x + 3, y + 3, { width: widths[i] - 6, align: numeric[i] ? 'right' : 'left' }); x += widths[i]; });
    doc.moveTo(28, y + h).lineTo(28 + W, y + h).strokeColor('#d5dce4').lineWidth(0.5).stroke(); doc.y = y + h; doc.x = 28;
  }
  function head() { row(d.columns, { bold: true, fill: '#e6edf4' }); }
  head(); d.rows.forEach(r => row(r)); d.footer.forEach(r => row(r, { bold: true, fill: '#f3f6f9' }));
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) { doc.switchToPage(i); doc.font('Helvetica').fontSize(7).fillColor('#888').text(`Halaman ${i + 1} / ${range.count}`, 28, doc.page.height - 24, { width: W, align: 'right', lineBreak: false }); }
  doc.end();
});
module.exports = router;
