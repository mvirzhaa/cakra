// Kop surat & tata letak cetak PT Cakra Manggala Bhakti untuk ekspor PDF dan Excel.
const fs = require('fs'), path = require('path');
const LOGO_PATH = path.join(__dirname, '..', 'public', 'img', 'logo.jpg');
const LOGO = fs.readFileSync(LOGO_PATH), LOGO_RATIO = 248 / 520;   // tinggi/lebar
const RED = '#B82025', BLUE = '#0F4C9C', TAGLINE = 'Security Solutions Integrity & Trust';
const argb = h => 'FF' + h.slice(1);

// ---------- PDF ----------
// Menggambar kop (logo kiri, nama + alamat kanan, garis ganda merah-biru). Mengembalikan y di bawah kop.
function pdfHeader(doc, set, { left = 40, right = 40, top = 34 } = {}) {
  const W = doc.page.width - left - right, lw = Math.min(88, W * 0.2), lh = lw * LOGO_RATIO;
  doc.image(LOGO, left, top, { width: lw });
  const tx = left + lw + 12, tw = W - lw - 12;
  doc.font('Helvetica-Bold').fontSize(13).fillColor(BLUE).text(set.company_name || 'PT Cakra Manggala Bhakti', tx, top + 2, { width: tw, lineBreak: false });
  doc.font('Helvetica-Oblique').fontSize(8).fillColor(RED).text(TAGLINE, tx, top + 19, { width: tw, lineBreak: false });
  doc.font('Helvetica').fontSize(8).fillColor('#444').text(set.company_address || '', tx, top + 31, { width: tw, lineBreak: false });
  const y = top + Math.max(lh, 44) + 6;
  doc.moveTo(left, y).lineTo(left + W, y).lineWidth(2).strokeColor(RED).stroke();
  doc.moveTo(left, y + 3).lineTo(left + W, y + 3).lineWidth(0.8).strokeColor(BLUE).stroke();
  doc.fillColor('#000').lineWidth(0.5); doc.x = left; doc.y = y + 12;
  return y + 12;
}
// Footer di setiap halaman (dipanggil setelah semua halaman dibuat, dengan bufferPages).
function pdfFooters(doc, set, label, { left = 40, right = 40 } = {}) {
  const range = doc.bufferedPageRange(), W = doc.page.width - left - right;
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(i); const b = doc.page.margins.bottom; doc.page.margins.bottom = 0;
    const y = doc.page.height - 34;
    doc.moveTo(left, y - 4).lineTo(left + W, y - 4).lineWidth(0.5).strokeColor('#bbb').stroke();
    doc.font('Helvetica').fontSize(7).fillColor('#777');
    doc.text(`${set.company_name || ''} · ${label}`, left, y, { width: W * 0.7, lineBreak: false, align: 'left' });
    doc.text(`Halaman ${i + 1} dari ${range.count}`, left, y, { width: W, lineBreak: false, align: 'right' });
    doc.page.margins.bottom = b;
  }
  doc.fillColor('#000');
}

// ---------- Excel ----------
// Dipanggil SETELAH tabel dibuat (baris judul kolom di `headerRow`, data sampai baris terakhir).
// Menyisipkan kop berlogo di atas, memberi garis tepi, membekukan judul kolom, dan mengatur halaman cetak A4 dengan margin.
function decorateSheet(wb, ws, set, { title, subtitle = '', headerRow = 1, ncols, landscape = true, freezeCols = 0, footerRows = 0 }) {
  const INS = 7, hr = headerRow + INS;
  // lebar kolom otomatis dari isi (maks 48) agar tidak terpotong
  for (let c = 1; c <= (ncols || ws.columnCount); c++) {
    let m = 0; ws.getColumn(c).eachCell({ includeEmpty: false }, cell => { const v = cell.value; const t = v == null ? '' : typeof v === 'number' ? Number(v).toLocaleString('id-ID') : typeof v === 'object' && v.text ? String(v.text) : String(v); m = Math.max(m, ...t.split('\n').map(x => x.length)); });
    const col = ws.getColumn(c); col.width = Math.min(48, Math.max(col.width !== undefined && col.width < 8 ? col.width : 8, m + 3));
  }
  ws.spliceRows(1, 0, ...Array.from({ length: INS }, () => []));
  const n = ncols || ws.columnCount, last = ws.lastRow.number;
  // kolom teks kop: setelah lebar gambar (~150 px)
  const px = c => (ws.getColumn(c).width || 9) * 7 + 5; let acc = 0, tc = 1; while (tc < n && acc < 160) { acc += px(tc); tc++; }
  for (let r = 1; r <= 4; r++) ws.getRow(r).height = 20;
  ws.addImage(wb.addImage({ buffer: LOGO, extension: 'jpeg' }), { tl: { col: 0.1, row: 0.15 }, ext: { width: 150, height: Math.round(150 * LOGO_RATIO) } });
  const put = (r, text, font) => { const c = ws.getCell(r, tc); c.value = text; c.font = font; c.alignment = { vertical: 'middle' }; };
  put(1, set.company_name || 'PT Cakra Manggala Bhakti', { bold: true, size: 15, color: { argb: argb(BLUE) } });
  put(2, TAGLINE, { italic: true, size: 9, color: { argb: argb(RED) } });
  put(3, set.company_address || '', { size: 9, color: { argb: 'FF444444' } });
  for (let c = 1; c <= n; c++) { ws.getCell(4, c).border = { bottom: { style: 'medium', color: { argb: argb(RED) } } }; ws.getCell(5, c).border = { top: { style: 'thin', color: { argb: argb(BLUE) } } }; }
  ws.getCell(5, 1).value = title; ws.getCell(5, 1).font = { bold: true, size: 13 }; ws.getRow(5).height = 24; ws.getCell(5, 1).alignment = { vertical: 'middle', horizontal: 'left' };
  ws.getCell(6, 1).value = [subtitle, `Dicetak ${require('./util').longDate(require('./util').todayStr())}`].filter(Boolean).join('  ·  '); ws.getCell(6, 1).font = { size: 9, color: { argb: 'FF666666' } }; ws.getCell(6, 1).alignment = { horizontal: 'left' };
  // judul kolom & garis tepi tabel
  const thin = { style: 'thin', color: { argb: 'FF9AA7B5' } }, box = { top: thin, left: thin, bottom: thin, right: thin };
  for (let r = hr; r <= last; r++) for (let c = 1; c <= n; c++) {
    const cell = ws.getCell(r, c); cell.border = box;
    if (r === hr) { cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(BLUE) } }; cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; }
    else if (r > last - footerRows) { cell.font = { ...(cell.font || {}), bold: true }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2F7' } }; }
    else cell.alignment = { ...(cell.alignment || {}), vertical: 'top' };
  }
  ws.getRow(hr).height = 24;
  ws.views = [{ state: 'frozen', xSplit: freezeCols, ySplit: hr, showGridLines: false }];
  ws.autoFilter = { from: { row: hr, column: 1 }, to: { row: Math.max(hr, last - footerRows), column: n } };
  ws.pageSetup = { paperSize: 9, orientation: landscape ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true,
    margins: { left: 0.6, right: 0.6, top: 0.7, bottom: 0.8, header: 0.3, footer: 0.35 }, printTitlesRow: `${hr}:${hr}`, printArea: undefined };
  ws.headerFooter = { oddFooter: `&L&8${(set.company_name || '').replace(/&/g, '&&')}&C&8Halaman &P dari &N&R&8Dicetak &D` };
}
module.exports = { pdfHeader, pdfFooters, decorateSheet, LOGO, LOGO_RATIO, RED, BLUE, TAGLINE };
