const PDFDocument = require('pdfkit');
const U = require('./util');
function slipPdf(res, it, p, set) {
  const doc = new PDFDocument({ size: 'A5', margin: 30 });
  doc.pipe(res);
  doc.fontSize(13).font('Helvetica-Bold').text(set.company_name, { align: 'center' });
  doc.fontSize(8).font('Helvetica').text(set.company_address, { align: 'center' });
  doc.moveDown(0.5).fontSize(11).font('Helvetica-Bold').text(`SLIP GAJI - ${U.MONTHS[p.month - 1].toUpperCase()} ${p.year}`, { align: 'center' });
  doc.fontSize(8).font('Helvetica').text(`Periode ${U.dmy(p.start_date)} s.d. ${U.dmy(p.end_date)}`, { align: 'center' }).moveDown(0.6);
  const info = [['Nama', it.full_name], ['NIK', it.nik], ['Jabatan', it.position], ['Penempatan', it.site_name], ['PTKP', it.ptkp]];
  info.forEach(([k, v]) => doc.text(`${k.padEnd(12)}: ${v || '-'}`));
  doc.moveDown(0.5);
  const row = (k, v, bold) => { const y = doc.y; doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').text(k, 30, y, { width: 220 }); doc.text(U.idr(v), 250, y, { width: 100, align: 'right' }); doc.moveDown(0.15); };
  const head = t => { doc.moveDown(0.3).font('Helvetica-Bold').fontSize(9).text(t, 30); doc.moveTo(30, doc.y).lineTo(350, doc.y).stroke('#999'); doc.moveDown(0.2).fontSize(8); };
  head('PENERIMAAN');
  row('Gaji pokok', it.base_salary);
  if (it.allow_position) row('Tunjangan jabatan', it.allow_position);
  if (it.allow_transport) row('Tunjangan transport', it.allow_transport);
  if (it.allow_other) row('Tunjangan lainnya', it.allow_other);
  if (it.overtime_pay) row(`Lembur / BKO (${it.overtime_hours} jam)`, it.overtime_pay);
  if (it.other_addition) row('Penambahan lain', it.other_addition);
  (it.comp_detail || []).filter(c => c.kind === 'earning').forEach(c => row(c.name, c.amount));
  head('POTONGAN');
  if (it.absent_deduction) row(`Potongan absen (${it.absent_days} hari)`, it.absent_deduction);
  row('BPJS Ketenagakerjaan JHT 2%', it.jht_ee);
  row('BPJS Ketenagakerjaan JP 1%', it.jp_ee);
  row('BPJS Kesehatan 1%', it.ks_ee);
  if (it.pph21) row('PPh 21', it.pph21);
  if (it.loan_deduction) row('Angsuran pinjaman', it.loan_deduction);
  if (it.other_deduction) row('Potongan lain', it.other_deduction);
  (it.comp_detail || []).filter(c => c.kind === 'deduction').forEach(c => row(c.name, c.amount));
  doc.moveDown(0.4).fontSize(10);
  row('GAJI DITERIMA', it.take_home, true);
  doc.moveDown(0.5).fontSize(7).font('Helvetica').fillColor('#555')
    .text(`Iuran perusahaan: JKK/JKM ${U.num(it.jkk_jkm_er)}, JP ${U.num(it.jp_er)}, BPJS Kesehatan ${U.num(it.ks_er)}. Ditransfer ke rekening ${it.bank_account || '-'}.`, 30);
  doc.end();
}
module.exports = { slipPdf };
