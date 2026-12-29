CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS sites (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  client TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  radius_m INT NOT NULL DEFAULT 0,
  base_wage BIGINT NOT NULL DEFAULT 0,
  qr_secret TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS employees (
  id SERIAL PRIMARY KEY,
  nik TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  position TEXT NOT NULL DEFAULT 'Anggota Security',
  grp TEXT NOT NULL DEFAULT 'security',          -- security | staff
  site_id INT REFERENCES sites(id) ON DELETE SET NULL,
  work_status TEXT NOT NULL DEFAULT 'PKWT',       -- PKWT | PKWTT
  marital TEXT NOT NULL DEFAULT 'TK',             -- TK | K
  dependents INT NOT NULL DEFAULT 0,
  birth_place TEXT NOT NULL DEFAULT '',
  birth_date DATE,
  join_date DATE,
  address TEXT NOT NULL DEFAULT '',
  ktp_no TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  mother_name TEXT NOT NULL DEFAULT '',
  bank_name TEXT NOT NULL DEFAULT 'Bank Mandiri',
  bank_account TEXT NOT NULL DEFAULT '',
  bpjs_tk_no TEXT NOT NULL DEFAULT '',
  bpjs_ks_no TEXT NOT NULL DEFAULT '',
  has_npwp BOOLEAN NOT NULL DEFAULT FALSE,
  bpjs_tk BOOLEAN NOT NULL DEFAULT TRUE,
  bpjs_ks BOOLEAN NOT NULL DEFAULT TRUE,
  base_salary BIGINT NOT NULL DEFAULT 0,
  allow_position BIGINT NOT NULL DEFAULT 0,
  allow_transport BIGINT NOT NULL DEFAULT 0,
  allow_other BIGINT NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  resign_date DATE,
  resign_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS employees_site_idx ON employees(site_id);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'pegawai',  -- admin | hr | finance | manager | danru | pegawai
  employee_id INT UNIQUE REFERENCES employees(id) ON DELETE CASCADE,
  must_change BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS contracts (
  id SERIAL PRIMARY KEY,
  employee_id INT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  number TEXT NOT NULL DEFAULT '',
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  salary BIGINT NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS shifts (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  start_time TEXT NOT NULL DEFAULT '08:00',
  end_time TEXT NOT NULL DEFAULT '20:00',
  is_off BOOLEAN NOT NULL DEFAULT FALSE,
  color TEXT NOT NULL DEFAULT '#2f7d4f',
  sort_order INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS schedules (
  id SERIAL PRIMARY KEY,
  work_date DATE NOT NULL,
  employee_id INT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  shift_id INT NOT NULL REFERENCES shifts(id) ON DELETE CASCADE,
  site_id INT REFERENCES sites(id) ON DELETE SET NULL,
  is_bko BOOLEAN NOT NULL DEFAULT FALSE,
  note TEXT NOT NULL DEFAULT '',
  UNIQUE (work_date, employee_id)
);
CREATE INDEX IF NOT EXISTS schedules_date_idx ON schedules(work_date);

CREATE TABLE IF NOT EXISTS attendance (
  id SERIAL PRIMARY KEY,
  employee_id INT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  work_date DATE NOT NULL,
  site_id INT REFERENCES sites(id) ON DELETE SET NULL,
  shift_id INT REFERENCES shifts(id) ON DELETE SET NULL,
  check_in TIMESTAMPTZ,
  check_out TIMESTAMPTZ,
  in_lat DOUBLE PRECISION, in_lng DOUBLE PRECISION,
  out_lat DOUBLE PRECISION, out_lng DOUBLE PRECISION,
  method TEXT NOT NULL DEFAULT 'qr',          -- qr | manual
  late_minutes INT NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (employee_id, work_date)
);
CREATE INDEX IF NOT EXISTS attendance_date_idx ON attendance(work_date);

CREATE TABLE IF NOT EXISTS leave_types (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  annual_quota INT,                  -- NULL = tanpa batas tahunan
  paid BOOLEAN NOT NULL DEFAULT TRUE,
  min_tenure_months INT NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS leave_requests (
  id SERIAL PRIMARY KEY,
  employee_id INT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  leave_type_id INT NOT NULL REFERENCES leave_types(id),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  days INT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',   -- pending | approved | rejected | cancelled
  reviewed_by INT REFERENCES users(id),
  reviewed_at TIMESTAMPTZ,
  review_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS overtime_requests (
  id SERIAL PRIMARY KEY,
  employee_id INT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  work_date DATE NOT NULL,
  kind TEXT NOT NULL DEFAULT 'LEMBUR',      -- LEMBUR | BKO
  shift_id INT REFERENCES shifts(id) ON DELETE SET NULL,
  start_time TEXT NOT NULL DEFAULT '',
  end_time TEXT NOT NULL DEFAULT '',
  hours NUMERIC(5,2) NOT NULL DEFAULT 0,
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by INT REFERENCES users(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (employee_id, work_date, kind)
);

CREATE TABLE IF NOT EXISTS loans (
  id SERIAL PRIMARY KEY,
  employee_id INT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  note TEXT NOT NULL DEFAULT '',
  total BIGINT NOT NULL,
  monthly BIGINT NOT NULL,
  paid BIGINT NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payroll_periods (
  id SERIAL PRIMARY KEY,
  year INT NOT NULL,
  month INT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',     -- draft | final
  finalized_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (year, month)
);

CREATE TABLE IF NOT EXISTS payroll_items (
  id SERIAL PRIMARY KEY,
  period_id INT NOT NULL REFERENCES payroll_periods(id) ON DELETE CASCADE,
  employee_id INT NOT NULL REFERENCES employees(id),
  nik TEXT NOT NULL, full_name TEXT NOT NULL, position TEXT NOT NULL DEFAULT '',
  site_name TEXT NOT NULL DEFAULT '', bank_account TEXT NOT NULL DEFAULT '',
  ptkp TEXT NOT NULL DEFAULT 'TK/0', ter_cat TEXT NOT NULL DEFAULT 'A',
  base_salary BIGINT NOT NULL DEFAULT 0,
  allow_position BIGINT NOT NULL DEFAULT 0,
  allow_transport BIGINT NOT NULL DEFAULT 0,
  allow_other BIGINT NOT NULL DEFAULT 0,
  work_days INT NOT NULL DEFAULT 0,
  absent_days NUMERIC(5,1) NOT NULL DEFAULT 0,
  absent_deduction BIGINT NOT NULL DEFAULT 0,
  overtime_hours NUMERIC(6,2) NOT NULL DEFAULT 0,
  overtime_pay BIGINT NOT NULL DEFAULT 0,
  jkk_jkm_er BIGINT NOT NULL DEFAULT 0,
  jp_er BIGINT NOT NULL DEFAULT 0,
  ks_er BIGINT NOT NULL DEFAULT 0,
  gross BIGINT NOT NULL DEFAULT 0,
  position_cost BIGINT NOT NULL DEFAULT 0,
  jht_ee BIGINT NOT NULL DEFAULT 0,
  jp_ee BIGINT NOT NULL DEFAULT 0,
  ks_ee BIGINT NOT NULL DEFAULT 0,
  tax_rate NUMERIC(6,4) NOT NULL DEFAULT 0,
  pph21 BIGINT NOT NULL DEFAULT 0,
  loan_deduction BIGINT NOT NULL DEFAULT 0,
  other_deduction BIGINT NOT NULL DEFAULT 0,
  other_addition BIGINT NOT NULL DEFAULT 0,
  take_home BIGINT NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  UNIQUE (period_id, employee_id)
);
