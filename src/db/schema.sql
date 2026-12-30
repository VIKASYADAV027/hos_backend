-- Hospital Management System - PostgreSQL Schema (Neon-Compatible)
-- Idempotent DDL using GENERATED ALWAYS AS IDENTITY, CHECK constraints, and proper indexes.

-- Sequence for auto-generated 5+ digit patient codes (e.g., '98710', '98711', ...)
CREATE SEQUENCE IF NOT EXISTS patient_code_seq START WITH 98710 INCREMENT BY 1;

-- 1. Roles
CREATE TABLE IF NOT EXISTS roles (
  role_id   INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  role_name VARCHAR(50) NOT NULL UNIQUE,
  CONSTRAINT chk_roles_name CHECK (role_name IN ('Admin', 'Staff'))
);

-- Rename legacy `users` table to `staff` if it already exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'users'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'staff'
  ) THEN
    ALTER TABLE users RENAME TO staff;
  END IF;
END $$;

-- 2. Staff (Staff accounts use unhashed password; Admin records also mirrored here for FK integrity)
CREATE TABLE IF NOT EXISTS staff (
  user_id       INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  role_id       INT NOT NULL REFERENCES roles(role_id) ON DELETE RESTRICT,
  full_name     VARCHAR(150) NOT NULL,
  username      VARCHAR(80) NOT NULL UNIQUE,
  email         VARCHAR(150) NOT NULL UNIQUE,
  phone         VARCHAR(20),
  password      TEXT,
  password_hash TEXT,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Migrate existing staff tables: add unhashed password column, allow nullable password_hash
ALTER TABLE staff
  ADD COLUMN IF NOT EXISTS password TEXT;
ALTER TABLE staff
  ALTER COLUMN password_hash DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_staff_role_id ON staff(role_id);
CREATE INDEX IF NOT EXISTS idx_staff_is_active ON staff(is_active);

-- 2b. Admins (separate table for Doctor/Admin accounts with bcrypt hashed passwords)
CREATE TABLE IF NOT EXISTS admins (
  admin_id      INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       INT UNIQUE REFERENCES staff(user_id) ON DELETE CASCADE,
  full_name     VARCHAR(150) NOT NULL,
  username      VARCHAR(80) NOT NULL UNIQUE,
  email         VARCHAR(150) NOT NULL UNIQUE,
  phone         VARCHAR(20),
  password_hash TEXT NOT NULL,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admins_user_id ON admins(user_id);
CREATE INDEX IF NOT EXISTS idx_admins_is_active ON admins(is_active);

-- 3. Patients
CREATE TABLE IF NOT EXISTS patients (
  patient_id    INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  patient_code  VARCHAR(30) NOT NULL UNIQUE DEFAULT nextval('patient_code_seq')::TEXT,
  full_name     VARCHAR(150) NOT NULL,
  date_of_birth DATE,
  gender        VARCHAR(10) NOT NULL,
  phone         VARCHAR(20),
  address       TEXT,
  blood_group   VARCHAR(5),
  registered_by INT REFERENCES staff(user_id) ON DELETE SET NULL,
  assigned_to   INT REFERENCES staff(user_id) ON DELETE SET NULL,
  assigned_by   INT REFERENCES staff(user_id) ON DELETE SET NULL,
  assigned_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_patients_gender CHECK (gender IN ('Male', 'Female', 'Other')),
  CONSTRAINT chk_patients_blood_group CHECK (
    blood_group IS NULL OR blood_group IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')
  )
);

-- Ensure assignment columns exist on previously initialized databases
ALTER TABLE patients
  ADD COLUMN IF NOT EXISTS assigned_to INT REFERENCES staff(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assigned_by INT REFERENCES staff(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assigned_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_patients_full_name ON patients(full_name);
CREATE INDEX IF NOT EXISTS idx_patients_phone ON patients(phone);
CREATE INDEX IF NOT EXISTS idx_patients_registered_by ON patients(registered_by);
CREATE INDEX IF NOT EXISTS idx_patients_assigned_to ON patients(assigned_to);
CREATE INDEX IF NOT EXISTS idx_patients_assigned_by ON patients(assigned_by);
CREATE INDEX IF NOT EXISTS idx_patients_created_at ON patients(created_at DESC);

-- Trigger function to auto-update updated_at on patients
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_patients_updated_at ON patients;
CREATE TRIGGER trg_patients_updated_at
  BEFORE UPDATE ON patients
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- 4. Relatives (shared contact numbers: one row per unique phone)
CREATE TABLE IF NOT EXISTS relatives (
  relative_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  full_name   VARCHAR(150) NOT NULL,
  phone       VARCHAR(20) NOT NULL UNIQUE,
  address     TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Patient-Relatives junction table
CREATE TABLE IF NOT EXISTS patient_relatives (
  patient_id   INT NOT NULL REFERENCES patients(patient_id) ON DELETE CASCADE,
  relative_id  INT NOT NULL REFERENCES relatives(relative_id) ON DELETE CASCADE,
  relationship VARCHAR(80) NOT NULL,
  is_emergency BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (patient_id, relative_id)
);

CREATE INDEX IF NOT EXISTS idx_patient_relatives_relative_id ON patient_relatives(relative_id);

-- 6. Symptoms (master list)
CREATE TABLE IF NOT EXISTS symptoms (
  symptom_id   INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  symptom_name VARCHAR(120) NOT NULL UNIQUE,
  category     VARCHAR(100),
  description  TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ensure newer symptom columns exist on previously initialized databases
ALTER TABLE symptoms
  ADD COLUMN IF NOT EXISTS category VARCHAR(100);
ALTER TABLE symptoms
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_symptoms_category ON symptoms(category);

-- 7. Diagnoses
CREATE TABLE IF NOT EXISTS diagnoses (
  diagnosis_id    INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  patient_id      INT NOT NULL REFERENCES patients(patient_id) ON DELETE CASCADE,
  diagnosed_by    INT REFERENCES staff(user_id) ON DELETE SET NULL,
  diagnosis_title VARCHAR(200) NOT NULL,
  notes           TEXT,
  status          VARCHAR(30) NOT NULL DEFAULT 'Active',
  diagnosed_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_diagnoses_status CHECK (status IN ('Active', 'Recovered', 'Under Observation'))
);

CREATE INDEX IF NOT EXISTS idx_diagnoses_patient_id ON diagnoses(patient_id);
CREATE INDEX IF NOT EXISTS idx_diagnoses_diagnosed_by ON diagnoses(diagnosed_by);
CREATE INDEX IF NOT EXISTS idx_diagnoses_status ON diagnoses(status);
CREATE INDEX IF NOT EXISTS idx_diagnoses_diagnosed_at ON diagnoses(diagnosed_at DESC);

-- 8. Diagnosis Symptoms (junction table)
CREATE TABLE IF NOT EXISTS diagnosis_symptoms (
  diagnosis_id INT NOT NULL REFERENCES diagnoses(diagnosis_id) ON DELETE CASCADE,
  symptom_id   INT NOT NULL REFERENCES symptoms(symptom_id) ON DELETE RESTRICT,
  severity     VARCHAR(20) NOT NULL DEFAULT 'Moderate',
  PRIMARY KEY (diagnosis_id, symptom_id),
  CONSTRAINT chk_diagnosis_symptoms_severity CHECK (severity IN ('Mild', 'Moderate', 'Severe'))
);

CREATE INDEX IF NOT EXISTS idx_diagnosis_symptoms_symptom_id ON diagnosis_symptoms(symptom_id);

-- 9. Products (pre-stored master catalog of most-used medicines)
CREATE TABLE IF NOT EXISTS products (
  product_id     INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_name   VARCHAR(150) NOT NULL UNIQUE,
  generic_name   VARCHAR(150),
  category       VARCHAR(100),
  unit_price     NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  stock_quantity INT NOT NULL DEFAULT 0,
  reorder_level  INT NOT NULL DEFAULT 50,
  is_common      BOOLEAN NOT NULL DEFAULT TRUE,
  expiry_date    DATE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_products_unit_price CHECK (unit_price >= 0),
  CONSTRAINT chk_products_stock_quantity CHECK (stock_quantity >= 0),
  CONSTRAINT chk_products_reorder_level CHECK (reorder_level >= 0)
);

CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_products_is_common ON products(is_common);
CREATE INDEX IF NOT EXISTS idx_products_low_stock ON products(stock_quantity, reorder_level);

-- 10. Diagnosis Products (prescribed medicines per diagnosis)
CREATE TABLE IF NOT EXISTS diagnosis_products (
  id           INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  diagnosis_id INT NOT NULL REFERENCES diagnoses(diagnosis_id) ON DELETE CASCADE,
  product_id   INT NOT NULL REFERENCES products(product_id) ON DELETE RESTRICT,
  quantity     INT NOT NULL,
  dosage_notes TEXT,
  CONSTRAINT chk_diagnosis_products_quantity CHECK (quantity > 0)
);

CREATE INDEX IF NOT EXISTS idx_diagnosis_products_diagnosis_id ON diagnosis_products(diagnosis_id);
CREATE INDEX IF NOT EXISTS idx_diagnosis_products_product_id ON diagnosis_products(product_id);
