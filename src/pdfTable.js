const PDFDocument = require('pdfkit');
const B = require('./brand'), U = require('./util');
// Membuat PDF tabel berkop PT Cakra (logo, garis, footer + nomor halaman, margin 40 pt) dan mengalirkannya sebagai unduhan.
function tablePdf(res, set, { title, subtitle = '', columns, rows, footer = [], filename }) {
  const M = 40, n = Math.max(1, columns.length);
  const doc = new PDFDocument({ size: 'A4', layout: n > 6 ? 'landscape' : 'portrait', margins: { top: 40, bottom: 56, left: M, right: M }, bufferPages: true, info: { Title: title, Author: set.company_name || 'PT Cakra Manggala Bhakti' } });
  res.set('Content-Type', 'application/pdf').set('Content-Disposition', `attachment; filename="${filename}"`);
  doc.pipe(res);
  const W = doc.page.width - 2 * M, bottom = () => doc.page.height - 62;
  const weights = columns.map((c, i) => Math.min(30, Math.max(5, c.length, ...rows.slice(0, 120).map(r => Math.min(28, (r[i] || '').length)))));
  const tot = weights.reduce((a, b) => a + b, 0), widths = weights.map(w => Math.max(26, W * w / tot)), sc = W / widths.reduce((a, b) => a + b, 0);
  widths.forEach((w, i) => { widths[i] = w * sc; });
  const fs = n > 12 ? 6 : n > 8 ? 7 : 8.5;
  const numeric = columns.map((c, i) => c === 'No' || (rows.slice(0, 30).every(r => !r[i] || /^(Rp\s?)?-?[\d.,]+%?$/.test(r[i])) && rows.some(r => r[i])));
  const centered = columns.map(c => c === 'No');
  const cellH = (r, bold) => { doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fs); return Math.max(...r.map((t, i) => doc.heightOfString(t || ' ', { width: widths[i] - 8 }))) + 8; };
  function row(r, opt = {}) {
    const h = cellH(r, opt.bold);
    if (doc.y + h > bottom()) { doc.addPage(); B.pdfHeader(doc, set, { left: M, right: M }); head(); }
    let x = M; const y = doc.y;
    if (opt.fill) doc.rect(M, y, W, h).fill(opt.fill);
    r.forEach((t, i) => {
      doc.fillColor(opt.color || '#000').font(opt.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fs)
        .text(t || '', x + 4, y + 4, { width: widths[i] - 8, align: opt.head || centered[i] ? 'center' : numeric[i] ? 'right' : 'left', lineBreak: true });
      doc.rect(x, y, widths[i], h).lineWidth(0.4).strokeColor('#9aa7b5').stroke(); x += widths[i];
    });
    doc.fillColor('#000'); doc.y = y + h; doc.x = M;
  }
  const head = () => row(columns, { bold: true, fill: B.BLUE, color: '#fff', head: true });
  B.pdfHeader(doc, set, { left: M, right: M });
  doc.font('Helvetica-Bold').fontSize(13).fillColor('#000').text(title, M, doc.y, { width: W });
  doc.font('Helvetica').fontSize(8).fillColor('#555');
  if (subtitle) doc.text(subtitle, M, doc.y, { width: W });
  doc.text(`Dicetak ${U.longDate(U.todayStr())} · ${rows.length} baris`, M, doc.y, { width: W }); doc.fillColor('#000').moveDown(0.6);
  head(); rows.forEach(r => row(r)); footer.forEach(r => row(r, { bold: true, fill: '#eef2f7' }));
  B.pdfFooters(doc, set, title, { left: M, right: M });
  doc.end();
}
module.exports = { tablePdf };
