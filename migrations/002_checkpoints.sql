CREATE TABLE IF NOT EXISTS checkpoints (
  id SERIAL PRIMARY KEY,
  site_id INT NOT NULL REFERENCES sites(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  lat DOUBLE PRECISION, lng DOUBLE PRECISION,
  radius_m INT NOT NULL DEFAULT 0,
  secret TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  created_by INT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (site_id, code)
);
CREATE TABLE IF NOT EXISTS checkpoint_scans (
  id BIGSERIAL PRIMARY KEY,
  checkpoint_id INT NOT NULL REFERENCES checkpoints(id),
  employee_id INT NOT NULL REFERENCES employees(id),
  scanned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  lat DOUBLE PRECISION, lng DOUBLE PRECISION,
  distance_m INT,
  source TEXT NOT NULL DEFAULT 'web',
  note TEXT DEFAULT ''
);
CREATE INDEX IF NOT EXISTS checkpoint_scans_emp ON checkpoint_scans(employee_id, scanned_at DESC);
CREATE INDEX IF NOT EXISTS checkpoint_scans_cp ON checkpoint_scans(checkpoint_id, scanned_at DESC);
