CREATE TABLE IF NOT EXISTS pay_components (
  id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('earning','deduction')),
  taxable BOOLEAN NOT NULL DEFAULT true,          -- earning: masuk bruto PPh21; deduction: true = potongan sebelum pajak (mis. DPLK)
  default_amount BIGINT NOT NULL DEFAULT 0,
  percent_base NUMERIC(6,3) NOT NULL DEFAULT 0,   -- >0: nominal = persen x gaji pokok bila nominal penetapan kosong
  note TEXT DEFAULT '', active BOOLEAN NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS employee_components (
  id SERIAL PRIMARY KEY,
  employee_id INT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  component_id INT NOT NULL REFERENCES pay_components(id),
  amount BIGINT,                                  -- null = pakai default komponen
  start_ym TEXT NOT NULL, end_ym TEXT,            -- 'YYYY-MM'; satu kali = start sama dengan end
  note TEXT DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS employee_components_emp ON employee_components(employee_id);
ALTER TABLE payroll_items ADD COLUMN IF NOT EXISTS comp_taxable BIGINT NOT NULL DEFAULT 0;
ALTER TABLE payroll_items ADD COLUMN IF NOT EXISTS comp_nontax BIGINT NOT NULL DEFAULT 0;
ALTER TABLE payroll_items ADD COLUMN IF NOT EXISTS comp_pretax BIGINT NOT NULL DEFAULT 0;
ALTER TABLE payroll_items ADD COLUMN IF NOT EXISTS comp_ded BIGINT NOT NULL DEFAULT 0;
ALTER TABLE payroll_items ADD COLUMN IF NOT EXISTS comp_detail JSONB NOT NULL DEFAULT '[]';
ALTER TABLE sites ADD COLUMN IF NOT EXISTS bko_rate BIGINT;  -- tarif BKO per shift 12 jam; null = pakai pengaturan umum
INSERT INTO pay_components(code,name,kind,taxable,default_amount,percent_base,note) VALUES
 ('THR','Tunjangan Hari Raya','earning',true,0,100,'Satu bulan gaji; proporsional bila masa kerja < 12 bulan (gunakan tombol Buat THR)'),
 ('BONUS','Bonus / insentif','earning',true,0,0,''),
 ('MAKAN','Tunjangan makan','earning',true,0,0,''),
 ('REIMB','Penggantian biaya (non-pajak)','earning',false,0,0,'Tidak masuk bruto PPh21'),
 ('KOP','Iuran / angsuran koperasi','deduction',false,0,0,''),
 ('DPLK','Iuran DPLK (pegawai)','deduction',true,0,0,'Dipotong sebelum pajak'),
 ('SERAGAM','Cicilan seragam / perlengkapan','deduction',false,0,0,''),
 ('KASBON','Kasbon / potongan lain','deduction',false,0,0,'')
ON CONFLICT (code) DO NOTHING;
