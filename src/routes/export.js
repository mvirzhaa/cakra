const router = require('express').Router();
const ExcelJS = require('exceljs');
const U = require('../util'), S = require('../settings'), B = require('../brand'), { tablePdf } = require('../pdfTable');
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
  ws.addRow(d.columns);
  const put = r => { const row = ws.addRow(r.map(x => parseCell(x).v)); r.forEach((x, i) => { const p = parseCell(x); if (p.fmt) row.getCell(i + 1).numFmt = p.fmt; }); return row; };
  d.rows.forEach(put); d.footer.forEach(put);
  d.columns.forEach((c, i) => { const w = Math.max(c.length, ...d.rows.slice(0, 200).map(r => (r[i] || '').length)); ws.getColumn(i + 1).width = c === 'No' ? 6 : Math.min(45, Math.max(10, w + 3)); });
  ws.getColumn(1).alignment = d.columns[0] === 'No' ? { horizontal: 'center' } : undefined;
  B.decorateSheet(wb, ws, set, { title: d.title, subtitle: d.subtitle, headerRow: 1, ncols: d.columns.length, landscape: d.columns.length > 6, footerRows: d.footer.length });
  res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').set('Content-Disposition', `attachment; filename="${fname(d.title)}.xlsx"`);
  await wb.xlsx.write(res); res.end();
});

router.post('/export/pdf', async (req, res) => {
  const d = clean(req.body), set = await S.all();
  tablePdf(res, set, { ...d, filename: `${fname(d.title)}.pdf` });
});
module.exports = router;
