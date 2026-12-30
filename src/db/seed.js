import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { pool } from '../config/db.js';
import { env } from '../config/env.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

async function seedDatabase() {
  const seedPath = join(__dirname, 'seed.sql');
  const seedSql = await readFile(seedPath, 'utf8');

  console.log('Running idempotent seed SQL...');
  await pool.query(seedSql);

  // Seed default Admin user securely using env vars
  const roleResult = await pool.query(
    'SELECT role_id FROM roles WHERE role_name = $1 LIMIT 1',
    ['Admin']
  );

  if (roleResult.rowCount === 0) {
    throw new Error('Admin role not found after running seed.sql');
  }

  const adminRoleId = roleResult.rows[0].role_id;
  const passwordHash = await bcrypt.hash(env.ADMIN_PASSWORD, 12);

  const insertAdminResult = await pool.query(
    `INSERT INTO staff (role_id, full_name, username, email, phone, password_hash, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, TRUE)
     ON CONFLICT DO NOTHING
     RETURNING user_id, username, email`,
    [
      adminRoleId,
      env.ADMIN_FULL_NAME,
      env.ADMIN_USERNAME,
      env.ADMIN_EMAIL,
      env.ADMIN_PHONE,
      passwordHash,
    ]
  );

  if (insertAdminResult.rowCount > 0) {
    console.log(
      `Default Admin user created: ${insertAdminResult.rows[0].username} (${insertAdminResult.rows[0].email})`
    );
  } else {
    console.log(`Default Admin user (${env.ADMIN_USERNAME} / ${env.ADMIN_EMAIL}) already exists. Skipping.`);
  }

  // Resolve Admin user_id for registered_by / assigned_by and sync into `admins` table
  const adminUserResult = await pool.query(
    'SELECT user_id, full_name, username, email, phone, password_hash, is_active FROM staff WHERE username = $1 OR email = $2 LIMIT 1',
    [env.ADMIN_USERNAME, env.ADMIN_EMAIL]
  );
  const adminUserRow = adminUserResult.rows[0] ?? null;
  const adminUserId = adminUserRow?.user_id ?? null;

  if (adminUserRow) {
    await pool.query(
      `INSERT INTO admins (user_id, full_name, username, email, phone, password_hash, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (username) DO UPDATE SET
         user_id = EXCLUDED.user_id,
         email = EXCLUDED.email,
         password_hash = COALESCE(admins.password_hash, EXCLUDED.password_hash)`,
      [
        adminUserRow.user_id,
        adminUserRow.full_name,
        adminUserRow.username,
        adminUserRow.email,
        adminUserRow.phone,
        adminUserRow.password_hash || passwordHash,
        adminUserRow.is_active,
      ]
    );
  }

  // Seed sample Staff members (idempotent, unhashed password stored for Admin visibility)
  const staffRoleResult = await pool.query(
    'SELECT role_id FROM roles WHERE role_name = $1 LIMIT 1',
    ['Staff']
  );
  const staffRoleId = staffRoleResult.rows[0].role_id;
  const defaultStaffPassword = 'Staff@12345';

  const sampleStaff = [
    {
      full_name: 'Dr. Ananya Verma',
      username: 'ananya.verma',
      email: 'ananya.verma@hospital.local',
      phone: '9876501001',
    },
    {
      full_name: 'Rohit Kulkarni',
      username: 'rohit.kulkarni',
      email: 'rohit.kulkarni@hospital.local',
      phone: '9876501002',
    },
  ];

  const staffIdByUsername = {};
  for (const member of sampleStaff) {
    await pool.query(
      `INSERT INTO staff (role_id, full_name, username, email, phone, password, password_hash, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, NULL, TRUE)
       ON CONFLICT (username) DO UPDATE SET
         password = COALESCE(staff.password, EXCLUDED.password)`,
      [staffRoleId, member.full_name, member.username, member.email, member.phone, defaultStaffPassword]
    );

    const fetched = await pool.query(
      'SELECT user_id FROM staff WHERE username = $1 LIMIT 1',
      [member.username]
    );
    if (fetched.rowCount > 0) {
      staffIdByUsername[member.username] = fetched.rows[0].user_id;
    }
  }

  // Seed sample patients with staff assignments (idempotent)
  const samplePatients = [
    {
      patient_code: '98710',
      full_name: 'Aarav Sharma',
      date_of_birth: '1995-04-12',
      gender: 'Male',
      phone: '9810010001',
      address: '14 MG Road, Bengaluru',
      blood_group: 'O+',
      assigned_to_username: 'ananya.verma',
    },
    {
      patient_code: '98711',
      full_name: 'Meera Iyer',
      date_of_birth: '1988-09-23',
      gender: 'Female',
      phone: '9810010002',
      address: '22 Anna Nagar, Chennai',
      blood_group: 'A+',
      assigned_to_username: 'ananya.verma',
    },
    {
      patient_code: '98712',
      full_name: 'Vikram Patel',
      date_of_birth: '1979-11-05',
      gender: 'Male',
      phone: '9810010003',
      address: '7 CG Road, Ahmedabad',
      blood_group: 'B+',
      assigned_to_username: 'rohit.kulkarni',
    },
    {
      patient_code: '98713',
      full_name: 'Sneha Reddy',
      date_of_birth: '2001-02-18',
      gender: 'Female',
      phone: '9810010004',
      address: '45 Banjara Hills, Hyderabad',
      blood_group: 'AB+',
      assigned_to_username: 'rohit.kulkarni',
    },
    {
      patient_code: '98714',
      full_name: 'Karan Malhotra',
      date_of_birth: '1992-07-30',
      gender: 'Male',
      phone: '9810010005',
      address: '88 Rajouri Garden, New Delhi',
      blood_group: 'O-',
      assigned_to_username: null, // unassigned
    },
    {
      patient_code: '98715',
      full_name: 'Priya Nair',
      date_of_birth: '1997-12-08',
      gender: 'Female',
      phone: '9810010006',
      address: '11 Panampilly Nagar, Kochi',
      blood_group: 'A-',
      assigned_to_username: null, // unassigned
    },
    // 10 additional patients
    {
      patient_code: '98716',
      full_name: 'Rohan Deshmukh',
      date_of_birth: '1986-03-14',
      gender: 'Male',
      phone: '9810010007',
      address: '5 FC Road, Pune',
      blood_group: 'B+',
      assigned_to_username: 'ananya.verma',
    },
    {
      patient_code: '98717',
      full_name: 'Neha Joshi',
      date_of_birth: '1994-06-21',
      gender: 'Female',
      phone: '9810010008',
      address: '19 Vaishali Nagar, Jaipur',
      blood_group: 'O+',
      assigned_to_username: 'ananya.verma',
    },
    {
      patient_code: '98718',
      full_name: 'Arjun Menon',
      date_of_birth: '1982-10-02',
      gender: 'Male',
      phone: '9810010009',
      address: '33 Marine Drive, Kochi',
      blood_group: 'A+',
      assigned_to_username: 'rohit.kulkarni',
    },
    {
      patient_code: '98719',
      full_name: 'Divya Krishnan',
      date_of_birth: '1999-01-27',
      gender: 'Female',
      phone: '9810010010',
      address: '41 Indiranagar, Bengaluru',
      blood_group: 'AB-',
      assigned_to_username: 'rohit.kulkarni',
    },
    {
      patient_code: '98720',
      full_name: 'Siddharth Gupta',
      date_of_birth: '1975-08-19',
      gender: 'Male',
      phone: '9810010011',
      address: '12 Salt Lake, Kolkata',
      blood_group: 'B-',
      assigned_to_username: 'ananya.verma',
    },
    {
      patient_code: '98721',
      full_name: 'Pooja Bhatia',
      date_of_birth: '1990-05-11',
      gender: 'Female',
      phone: '9810010012',
      address: '77 Sector 17, Chandigarh',
      blood_group: 'O+',
      assigned_to_username: 'rohit.kulkarni',
    },
    {
      patient_code: '98722',
      full_name: 'Nikhil Rao',
      date_of_birth: '1989-12-03',
      gender: 'Male',
      phone: '9810010013',
      address: '28 Jubilee Hills, Hyderabad',
      blood_group: 'A+',
      assigned_to_username: 'ananya.verma',
    },
    {
      patient_code: '98723',
      full_name: 'Kavya Hegde',
      date_of_birth: '2000-07-07',
      gender: 'Female',
      phone: '9810010014',
      address: '9 Koramangala, Bengaluru',
      blood_group: 'O-',
      assigned_to_username: 'rohit.kulkarni',
    },
    {
      patient_code: '98724',
      full_name: 'Manish Tiwari',
      date_of_birth: '1984-02-25',
      gender: 'Male',
      phone: '9810010015',
      address: '63 Gomti Nagar, Lucknow',
      blood_group: 'B+',
      assigned_to_username: null, // unassigned
    },
    {
      patient_code: '98725',
      full_name: 'Anjali Sinha',
      date_of_birth: '1996-11-16',
      gender: 'Female',
      phone: '9810010016',
      address: '18 Boring Road, Patna',
      blood_group: 'AB+',
      assigned_to_username: null, // unassigned
    },
  ];

  let patientsInserted = 0;
  for (const p of samplePatients) {
    const assignedTo = p.assigned_to_username ? staffIdByUsername[p.assigned_to_username] ?? null : null;
    const assignedBy = assignedTo ? adminUserId : null;

    const insertedPatient = await pool.query(
      `INSERT INTO patients (
         patient_code, full_name, date_of_birth, gender, phone, address, blood_group,
         registered_by, assigned_to, assigned_by, assigned_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, CASE WHEN $9::INT IS NOT NULL THEN NOW() ELSE NULL END)
       ON CONFLICT (patient_code) DO NOTHING
       RETURNING patient_id`,
      [
        p.patient_code,
        p.full_name,
        p.date_of_birth,
        p.gender,
        p.phone,
        p.address,
        p.blood_group,
        adminUserId,
        assignedTo,
        assignedBy,
      ]
    );
    if (insertedPatient.rowCount > 0) {
      patientsInserted += 1;
    }
  }

  // Keep the patient_code sequence ahead of explicit numeric codes seeded above so
  // auto-generated patient codes never collide with existing rows.
  await pool.query(
    `SELECT setval(
       'patient_code_seq',
       GREATEST(
         COALESCE(
           (SELECT MAX(patient_code::BIGINT) FROM patients WHERE patient_code ~ '^[0-9]+$'),
           0
         ),
         98709
       ),
       true
     )`
  );

  // Keep patient_code_seq ahead of seeded numeric patient_code values
  await pool.query(`
    SELECT setval(
      'patient_code_seq',
      GREATEST(
        COALESCE((SELECT MAX(patient_code::BIGINT) FROM patients WHERE patient_code ~ '^[0-9]+$'), 98709),
        (SELECT last_value FROM patient_code_seq)
      ),
      TRUE
    )
  `);

  console.log(`Sample staff ensured: ${Object.keys(staffIdByUsername).join(', ')} (default password: Staff@12345)`);
  console.log(`Sample patients inserted: ${patientsInserted}`);

  // Seed sample diagnoses with symptoms & prescribed medicines (idempotent)
  const patientRows = await pool.query('SELECT patient_id, patient_code FROM patients');
  const patientIdByCode = Object.fromEntries(patientRows.rows.map((r) => [r.patient_code, r.patient_id]));

  const symptomRows = await pool.query('SELECT symptom_id, symptom_name FROM symptoms');
  const symptomIdByName = Object.fromEntries(symptomRows.rows.map((r) => [r.symptom_name, r.symptom_id]));

  const productRows = await pool.query('SELECT product_id, product_name FROM products');
  const productIdByName = Object.fromEntries(productRows.rows.map((r) => [r.product_name, r.product_id]));

  const sampleDiagnoses = [
    {
      patient_code: '98710',
      diagnosed_by_username: 'ananya.verma',
      diagnosis_title: 'Viral Fever',
      notes: 'Advise bed rest, plenty of fluids, and monitor temperature every 6 hours.',
      status: 'Active',
      days_ago: 0,
      symptoms: [
        { name: 'Fever', severity: 'Moderate' },
        { name: 'Body Ache', severity: 'Mild' },
        { name: 'Headache', severity: 'Mild' },
      ],
      products: [
        { name: 'Paracetamol 500mg', quantity: 10, dosage_notes: '1 tablet twice daily after meals' },
        { name: 'ORS Powder 21g', quantity: 3, dosage_notes: 'Mix 1 sachet in 1L water daily' },
      ],
    },
    {
      patient_code: '98711',
      diagnosed_by_username: 'ananya.verma',
      diagnosis_title: 'Acute Gastritis',
      notes: 'Avoid spicy and oily foods for 5 days. Review if pain persists.',
      status: 'Under Observation',
      days_ago: 0,
      symptoms: [
        { name: 'Acidity', severity: 'Severe' },
        { name: 'Nausea', severity: 'Moderate' },
      ],
      products: [
        { name: 'Pantoprazole 40mg', quantity: 10, dosage_notes: '1 tablet before breakfast' },
      ],
    },
    {
      patient_code: '98712',
      diagnosed_by_username: 'rohit.kulkarni',
      diagnosis_title: 'Upper Respiratory Infection',
      notes: 'Warm saline gargles twice daily. Complete full antibiotic course.',
      status: 'Active',
      days_ago: 0,
      symptoms: [
        { name: 'Cough', severity: 'Moderate' },
        { name: 'Sore Throat', severity: 'Moderate' },
        { name: 'Runny Nose', severity: 'Mild' },
      ],
      products: [
        { name: 'Amoxicillin 500mg', quantity: 15, dosage_notes: '1 capsule thrice daily for 5 days' },
        { name: 'Cetirizine 10mg', quantity: 5, dosage_notes: '1 tablet at bedtime' },
      ],
    },
    {
      patient_code: '98713',
      diagnosed_by_username: 'rohit.kulkarni',
      diagnosis_title: 'Seasonal Allergic Rhinitis',
      notes: 'Avoid dust exposure. Follow up after 1 week.',
      status: 'Recovered',
      days_ago: 2,
      symptoms: [
        { name: 'Runny Nose', severity: 'Moderate' },
        { name: 'Headache', severity: 'Mild' },
      ],
      products: [
        { name: 'Cetirizine 10mg', quantity: 10, dosage_notes: '1 tablet once daily at night' },
      ],
    },
    {
      patient_code: '98716',
      diagnosed_by_username: 'ananya.verma',
      diagnosis_title: 'Migraine Episode',
      notes: 'Rest in a dark quiet room. Stay hydrated.',
      status: 'Recovered',
      days_ago: 3,
      symptoms: [
        { name: 'Headache', severity: 'Severe' },
        { name: 'Dizziness', severity: 'Mild' },
        { name: 'Nausea', severity: 'Mild' },
      ],
      products: [
        { name: 'Ibuprofen 400mg', quantity: 6, dosage_notes: '1 tablet after food when needed' },
      ],
    },
    {
      patient_code: '98717',
      diagnosed_by_username: 'ananya.verma',
      diagnosis_title: 'Bacterial Tonsillitis',
      notes: 'Monitor fever. Soft diet advised for 3 days.',
      status: 'Active',
      days_ago: 1,
      symptoms: [
        { name: 'Sore Throat', severity: 'Severe' },
        { name: 'Fever', severity: 'Moderate' },
        { name: 'Fatigue', severity: 'Moderate' },
      ],
      products: [
        { name: 'Azithromycin 500mg', quantity: 3, dosage_notes: '1 tablet once daily for 3 days' },
        { name: 'Paracetamol 500mg', quantity: 8, dosage_notes: '1 tablet if fever > 100°F' },
      ],
    },
    {
      patient_code: '98718',
      diagnosed_by_username: 'rohit.kulkarni',
      diagnosis_title: 'Acute Gastroenteritis',
      notes: 'Maintain oral hydration. Return immediately if vomiting worsens.',
      status: 'Under Observation',
      days_ago: 1,
      symptoms: [
        { name: 'Diarrhea', severity: 'Moderate' },
        { name: 'Nausea', severity: 'Moderate' },
        { name: 'Fatigue', severity: 'Mild' },
      ],
      products: [
        { name: 'ORS Powder 21g', quantity: 5, dosage_notes: 'Sip frequently throughout the day' },
        { name: 'Pantoprazole 40mg', quantity: 5, dosage_notes: '1 tablet daily before breakfast' },
      ],
    },
    {
      patient_code: '98719',
      diagnosed_by_username: 'rohit.kulkarni',
      diagnosis_title: 'Muscle Strain & Fatigue',
      notes: 'Light stretching and warm compress advised.',
      status: 'Recovered',
      days_ago: 4,
      symptoms: [
        { name: 'Body Ache', severity: 'Moderate' },
        { name: 'Fatigue', severity: 'Mild' },
      ],
      products: [
        { name: 'Ibuprofen 400mg', quantity: 10, dosage_notes: '1 tablet twice daily after food' },
      ],
    },
    {
      patient_code: '98720',
      diagnosed_by_username: 'ananya.verma',
      diagnosis_title: 'Viral Fever',
      notes: 'Mild viral infection. Adequate hydration and rest.',
      status: 'Recovered',
      days_ago: 5,
      symptoms: [
        { name: 'Fever', severity: 'Mild' },
        { name: 'Fatigue', severity: 'Moderate' },
      ],
      products: [
        { name: 'Paracetamol 500mg', quantity: 10, dosage_notes: '1 tablet every 8 hours as needed' },
      ],
    },
    {
      patient_code: '98721',
      diagnosed_by_username: 'rohit.kulkarni',
      diagnosis_title: 'Mild Bronchitis',
      notes: 'Steam inhalation twice daily. Avoid cold beverages.',
      status: 'Active',
      days_ago: 0,
      symptoms: [
        { name: 'Cough', severity: 'Severe' },
        { name: 'Shortness of Breath', severity: 'Mild' },
        { name: 'Fatigue', severity: 'Moderate' },
      ],
      products: [
        { name: 'Azithromycin 500mg', quantity: 5, dosage_notes: '1 tablet once daily for 5 days' },
        { name: 'Paracetamol 500mg', quantity: 6, dosage_notes: '1 tablet after food for discomfort' },
      ],
    },
    {
      patient_code: '98722',
      diagnosed_by_username: 'ananya.verma',
      diagnosis_title: 'Acid Reflux (GERD)',
      notes: 'Elevate head while sleeping and avoid late dinners.',
      status: 'Active',
      days_ago: 2,
      symptoms: [
        { name: 'Acidity', severity: 'Moderate' },
        { name: 'Cough', severity: 'Mild' },
      ],
      products: [
        { name: 'Pantoprazole 40mg', quantity: 14, dosage_notes: '1 tablet daily before breakfast' },
      ],
    },
    {
      patient_code: '98723',
      diagnosed_by_username: 'rohit.kulkarni',
      diagnosis_title: 'Dehydration & Dizziness',
      notes: 'Increase fluid intake. Recheck blood pressure in 2 days.',
      status: 'Under Observation',
      days_ago: 0,
      symptoms: [
        { name: 'Dizziness', severity: 'Moderate' },
        { name: 'Fatigue', severity: 'Moderate' },
        { name: 'Headache', severity: 'Mild' },
      ],
      products: [
        { name: 'ORS Powder 21g', quantity: 4, dosage_notes: '2 sachets per day dissolved in water' },
      ],
    },
  ];

  let diagnosesInserted = 0;
  for (const d of sampleDiagnoses) {
    const patientId = patientIdByCode[d.patient_code];
    if (!patientId) continue;

    const existingDiag = await pool.query(
      'SELECT diagnosis_id FROM diagnoses WHERE patient_id = $1 AND diagnosis_title = $2 LIMIT 1',
      [patientId, d.diagnosis_title]
    );
    if (existingDiag.rowCount > 0) continue;

    const diagnosedBy = staffIdByUsername[d.diagnosed_by_username] ?? adminUserId;

    const diagRes = await pool.query(
      `INSERT INTO diagnoses (patient_id, diagnosed_by, diagnosis_title, notes, status, diagnosed_at)
       VALUES ($1, $2, $3, $4, $5, NOW() - ($6::INT * INTERVAL '1 day'))
       RETURNING diagnosis_id`,
      [patientId, diagnosedBy, d.diagnosis_title, d.notes, d.status, d.days_ago]
    );
    const diagnosisId = diagRes.rows[0].diagnosis_id;

    for (const s of d.symptoms) {
      const symptomId = symptomIdByName[s.name];
      if (!symptomId) continue;
      await pool.query(
        `INSERT INTO diagnosis_symptoms (diagnosis_id, symptom_id, severity)
         VALUES ($1, $2, $3)
         ON CONFLICT (diagnosis_id, symptom_id) DO NOTHING`,
        [diagnosisId, symptomId, s.severity]
      );
    }

    for (const p of d.products) {
      const productId = productIdByName[p.name];
      if (!productId) continue;
      await pool.query(
        `INSERT INTO diagnosis_products (diagnosis_id, product_id, quantity, dosage_notes)
         VALUES ($1, $2, $3, $4)`,
        [diagnosisId, productId, p.quantity, p.dosage_notes]
      );
    }

    diagnosesInserted += 1;
  }

  console.log(`Sample diagnoses inserted: ${diagnosesInserted}`);
  console.log('Database seeding completed successfully.');
}

seedDatabase()
  .catch((error) => {
    console.error('Failed to seed database:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
