-- Hospital Management System - Idempotent Seed Data
-- Note: Default Admin user is created by src/db/seed.js using ADMIN_* env vars
-- so the password is securely hashed with bcrypt at seed time.

-- 1. Roles
INSERT INTO roles (role_name)
VALUES
  ('Admin'),
  ('Staff')
ON CONFLICT (role_name) DO NOTHING;

-- 2. Common Symptoms
INSERT INTO symptoms (symptom_name, description)
VALUES
  ('Fever', 'Elevated body temperature above normal range (37.5°C / 99.5°F)'),
  ('Cough', 'Dry or productive cough irritating the airways'),
  ('Headache', 'Pain or discomfort in the head, scalp, or neck region'),
  ('Fatigue', 'Persistent tiredness, weakness, or lack of energy'),
  ('Nausea', 'Sensation of uneasiness with an urge to vomit'),
  ('Body Ache', 'Generalized muscle soreness or joint pain'),
  ('Sore Throat', 'Pain, scratchiness, or irritation of the throat'),
  ('Shortness of Breath', 'Difficulty breathing or feeling winded'),
  ('Dizziness', 'Lightheadedness, unsteadiness, or vertigo'),
  ('Acidity', 'Heartburn, acid reflux, or upper abdominal discomfort'),
  ('Diarrhea', 'Frequent loose or watery stools'),
  ('Runny Nose', 'Nasal congestion or excess mucus discharge')
ON CONFLICT (symptom_name) DO NOTHING;

-- 3. Pre-seeded Most-Used Medicines (Products)
INSERT INTO products (
  product_name,
  generic_name,
  category,
  unit_price,
  stock_quantity,
  reorder_level,
  is_common,
  expiry_date
)
VALUES
  ('Paracetamol 500mg', 'Acetaminophen', 'Analgesic / Antipyretic', 2.50, 500, 100, TRUE, '2027-12-31'),
  ('Pantoprazole 40mg', 'Pantoprazole Sodium', 'Antacid / PPI', 6.00, 300, 75, TRUE, '2027-10-31'),
  ('Amoxicillin 500mg', 'Amoxicillin Trihydrate', 'Antibiotic', 8.50, 200, 60, TRUE, '2027-08-31'),
  ('Cetirizine 10mg', 'Cetirizine Hydrochloride', 'Antihistamine', 3.00, 40, 50, TRUE, '2028-03-31'),
  ('Ibuprofen 400mg', 'Ibuprofen', 'NSAID / Pain Relief', 4.00, 350, 80, TRUE, '2027-11-30'),
  ('Azithromycin 500mg', 'Azithromycin Dihydrate', 'Antibiotic', 18.00, 35, 50, TRUE, '2027-09-30'),
  ('ORS Powder 21g', 'Oral Rehydration Salts', 'Electrolyte / Hydration', 12.00, 250, 60, TRUE, '2028-01-31')
ON CONFLICT (product_name) DO NOTHING;
