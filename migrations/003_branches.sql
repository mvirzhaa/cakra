CREATE TABLE IF NOT EXISTS branches (
  id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, address TEXT DEFAULT '', active BOOLEAN NOT NULL DEFAULT true
);
ALTER TABLE sites ADD COLUMN IF NOT EXISTS branch_id INT REFERENCES branches(id);
ALTER TABLE users ADD COLUMN IF NOT EXISTS branch_id INT REFERENCES branches(id);
UPDATE users SET role='superadmin' WHERE username='admin' AND role='admin';
