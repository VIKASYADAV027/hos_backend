import { sql, withTransaction } from '../../config/db.js';
import { AppError } from '../../utils/apiError.js';
import { buildPaginationMeta, getPagination } from '../../utils/pagination.js';
import { sendSuccess } from '../../utils/response.js';

/**
 * Ensures the given user ID exists, is active, and has role 'Staff'.
 */
async function assertActiveStaff(queryFn, staffId) {
  const result = await queryFn(
    `SELECT u.user_id, u.full_name, u.is_active, r.role_name
     FROM staff u
     INNER JOIN roles r ON r.role_id = u.role_id
     WHERE u.user_id = $1
     LIMIT 1`,
    [staffId]
  );

  const rows = Array.isArray(result) ? result : result.rows;
  if (!rows || rows.length === 0) {
    throw AppError.notFound(`Staff user with ID ${staffId} not found`);
  }

  const user = rows[0];
  if (!user.is_active) {
    throw AppError.badRequest(`User with ID ${staffId} is inactive and cannot be assigned patients`);
  }
  if (user.role_name !== 'Staff') {
    throw AppError.badRequest(`User with ID ${staffId} must have role 'Staff' to be assigned patients`);
  }

  return user;
}

export async function createPatient(req, res) {
  const {
    patient_code,
    full_name,
    date_of_birth,
    gender,
    phone,
    address,
    blood_group,
    assigned_to,
    relatives,
  } = req.validated.body;

  if (assigned_to !== undefined && assigned_to !== null && req.user.role_name !== 'Admin') {
    throw AppError.forbidden('Only Admin (Doctor) can assign patients to staff');
  }

  const result = await withTransaction(async (client) => {
    let assignedBy = null;
    let assignedAt = null;
    let assignedStaff = null;

    if (assigned_to !== undefined && assigned_to !== null) {
      assignedStaff = await assertActiveStaff(client.query.bind(client), assigned_to);
      assignedBy = req.user.user_id;
      assignedAt = new Date().toISOString();
    }

    const insertPatientQuery = patient_code
      ? {
          text: `
            INSERT INTO patients (
              patient_code, full_name, date_of_birth, gender, phone, address, blood_group,
              registered_by, assigned_to, assigned_by, assigned_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
            RETURNING *
          `,
          values: [
            patient_code,
            full_name,
            date_of_birth ?? null,
            gender,
            phone ?? null,
            address ?? null,
            blood_group ?? null,
            req.user.user_id,
            assigned_to ?? null,
            assignedBy,
            assignedAt,
          ],
        }
      : {
          text: `
            INSERT INTO patients (
              full_name, date_of_birth, gender, phone, address, blood_group,
              registered_by, assigned_to, assigned_by, assigned_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
            RETURNING *
          `,
          values: [
            full_name,
            date_of_birth ?? null,
            gender,
            phone ?? null,
            address ?? null,
            blood_group ?? null,
            req.user.user_id,
            assigned_to ?? null,
            assignedBy,
            assignedAt,
          ],
        };

    const patientRes = await client.query(insertPatientQuery.text, insertPatientQuery.values);
    const patient = patientRes.rows[0];

    const linkedRelatives = [];
    for (const rel of relatives) {
      // Reuse existing relative_id when phone already exists
      const existingRel = await client.query(
        'SELECT relative_id, full_name, phone, address, created_at FROM relatives WHERE phone = $1 LIMIT 1',
        [rel.phone]
      );

      let relativeRow;
      if (existingRel.rowCount > 0) {
        relativeRow = existingRel.rows[0];
      } else {
        const insertedRel = await client.query(
          `INSERT INTO relatives (full_name, phone, address)
           VALUES ($1, $2, $3)
           ON CONFLICT (phone) DO UPDATE SET phone = EXCLUDED.phone
           RETURNING relative_id, full_name, phone, address, created_at`,
          [rel.full_name, rel.phone, rel.address ?? null]
        );
        relativeRow = insertedRel.rows[0];
      }

      const linkRes = await client.query(
        `INSERT INTO patient_relatives (patient_id, relative_id, relationship, is_emergency)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (patient_id, relative_id)
         DO UPDATE SET relationship = EXCLUDED.relationship, is_emergency = EXCLUDED.is_emergency
         RETURNING relationship, is_emergency`,
        [patient.patient_id, relativeRow.relative_id, rel.relationship, rel.is_emergency]
      );

      linkedRelatives.push({
        ...relativeRow,
        relationship: linkRes.rows[0].relationship,
        is_emergency: linkRes.rows[0].is_emergency,
        reused_existing: existingRel.rowCount > 0,
      });
    }

    return {
      ...patient,
      assigned_to_name: assignedStaff ? assignedStaff.full_name : null,
      assigned_by_name: assignedStaff ? req.user.full_name : null,
      relatives: linkedRelatives,
    };
  });

  return sendSuccess(res, {
    statusCode: 201,
    data: result,
    message: 'Patient created successfully',
  });
}

export async function assignPatient(req, res) {
  const { id } = req.validated.params;
  const { staff_id } = req.validated.body;

  if (staff_id === null) {
    const rows = await sql`
      UPDATE patients
      SET
        assigned_to = NULL,
        assigned_by = NULL,
        assigned_at = NULL
      WHERE patient_id = ${id}
      RETURNING *
    `;

    if (rows.length === 0) {
      throw AppError.notFound(`Patient with ID ${id} not found`);
    }

    return sendSuccess(res, {
      data: {
        ...rows[0],
        assigned_to_name: null,
        assigned_by_name: null,
      },
      message: 'Patient unassigned successfully',
    });
  }

  const staff = await assertActiveStaff(sql.query.bind(sql), staff_id);

  const rows = await sql`
    UPDATE patients
    SET
      assigned_to = ${staff_id},
      assigned_by = ${req.user.user_id},
      assigned_at = NOW()
    WHERE patient_id = ${id}
    RETURNING *
  `;

  if (rows.length === 0) {
    throw AppError.notFound(`Patient with ID ${id} not found`);
  }

  return sendSuccess(res, {
    data: {
      ...rows[0],
      assigned_to_name: staff.full_name,
      assigned_by_name: req.user.full_name,
    },
    message: `Patient assigned to ${staff.full_name}`,
  });
}

export async function listPatients(req, res) {
  const query = req.validated.query;
  const { page, limit, offset } = getPagination(query);

  const conditions = [];
  const params = [];

  // Role-based scoping: Staff only sees patients assigned to them
  if (req.user.role_name === 'Staff') {
    params.push(req.user.user_id);
    conditions.push(`p.assigned_to = $${params.length}`);
  } else {
    if (query.unassigned === true) {
      conditions.push('p.assigned_to IS NULL');
    } else if (query.unassigned === false) {
      conditions.push('p.assigned_to IS NOT NULL');
    }

    if (query.assigned_to !== undefined) {
      params.push(query.assigned_to);
      conditions.push(`p.assigned_to = $${params.length}`);
    }
  }

  if (query.search) {
    params.push(`%${query.search}%`);
    const idx = params.length;
    conditions.push(
      `(p.full_name ILIKE $${idx} OR p.patient_code ILIKE $${idx} OR p.phone ILIKE $${idx})`
    );
  }

  if (query.gender) {
    params.push(query.gender);
    conditions.push(`p.gender = $${params.length}`);
  }

  if (query.blood_group) {
    params.push(query.blood_group);
    conditions.push(`p.blood_group = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const countRows = await sql.query(
    `SELECT COUNT(*)::INT AS total FROM patients p ${whereClause}`,
    params
  );
  const total = countRows[0]?.total ?? 0;

  const dataParams = [...params, limit, offset];
  const rows = await sql.query(
    `SELECT
       p.patient_id,
       p.patient_code,
       p.full_name,
       p.date_of_birth,
       p.gender,
       p.phone,
       p.address,
       p.blood_group,
       p.registered_by,
       u.full_name AS registered_by_name,
       p.assigned_to,
       assigned_staff.full_name AS assigned_to_name,
       p.assigned_by,
       assigning_doctor.full_name AS assigned_by_name,
       p.assigned_at,
       p.created_at,
       p.updated_at,
       (SELECT COUNT(*)::INT FROM patient_relatives pr WHERE pr.patient_id = p.patient_id) AS relatives_count,
       (SELECT COUNT(*)::INT FROM diagnoses d WHERE d.patient_id = p.patient_id) AS diagnoses_count
     FROM patients p
     LEFT JOIN staff u ON u.user_id = p.registered_by
     LEFT JOIN staff assigned_staff ON assigned_staff.user_id = p.assigned_to
     LEFT JOIN staff assigning_doctor ON assigning_doctor.user_id = p.assigned_by
     ${whereClause}
     ORDER BY p.created_at DESC
     LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
    dataParams
  );

  return sendSuccess(res, {
    data: rows,
    meta: buildPaginationMeta({ page, limit, total }),
  });
}

export async function getPatientById(req, res) {
  const { id } = req.validated.params;

  const patientRows = await sql`
    SELECT
      p.patient_id,
      p.patient_code,
      p.full_name,
      p.date_of_birth,
      p.gender,
      p.phone,
      p.address,
      p.blood_group,
      p.registered_by,
      u.full_name AS registered_by_name,
      p.assigned_to,
      assigned_staff.full_name AS assigned_to_name,
      p.assigned_by,
      assigning_doctor.full_name AS assigned_by_name,
      p.assigned_at,
      p.created_at,
      p.updated_at
    FROM patients p
    LEFT JOIN staff u ON u.user_id = p.registered_by
    LEFT JOIN staff assigned_staff ON assigned_staff.user_id = p.assigned_to
    LEFT JOIN staff assigning_doctor ON assigning_doctor.user_id = p.assigned_by
    WHERE p.patient_id = ${id}
    LIMIT 1
  `;

  if (patientRows.length === 0) {
    throw AppError.notFound(`Patient with ID ${id} not found`);
  }

  const patient = patientRows[0];

  if (req.user.role_name === 'Staff' && patient.assigned_to !== req.user.user_id) {
    throw AppError.forbidden('You can only view patients assigned to you');
  }

  const [relatives, diagnoses] = await Promise.all([
    sql`
      SELECT
        r.relative_id,
        r.full_name,
        r.phone,
        r.address,
        pr.relationship,
        pr.is_emergency,
        r.created_at
      FROM patient_relatives pr
      INNER JOIN relatives r ON r.relative_id = pr.relative_id
      WHERE pr.patient_id = ${id}
      ORDER BY pr.is_emergency DESC, r.full_name ASC
    `,
    sql`
      SELECT
        d.diagnosis_id,
        d.patient_id,
        d.diagnosed_by,
        u.full_name AS diagnosed_by_name,
        d.diagnosis_title,
        d.notes,
        d.status,
        d.diagnosed_at,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'symptom_id', s.symptom_id,
                'symptom_name', s.symptom_name,
                'severity', ds.severity
              )
              ORDER BY s.symptom_name
            )
            FROM diagnosis_symptoms ds
            INNER JOIN symptoms s ON s.symptom_id = ds.symptom_id
            WHERE ds.diagnosis_id = d.diagnosis_id
          ),
          '[]'::json
        ) AS symptoms,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', dp.id,
                'product_id', pr.product_id,
                'product_name', pr.product_name,
                'generic_name', pr.generic_name,
                'quantity', dp.quantity,
                'dosage_notes', dp.dosage_notes
              )
              ORDER BY dp.id
            )
            FROM diagnosis_products dp
            INNER JOIN products pr ON pr.product_id = dp.product_id
            WHERE dp.diagnosis_id = d.diagnosis_id
          ),
          '[]'::json
        ) AS products
      FROM diagnoses d
      LEFT JOIN staff u ON u.user_id = d.diagnosed_by
      WHERE d.patient_id = ${id}
      ORDER BY d.diagnosed_at DESC
    `,
  ]);

  return sendSuccess(res, {
    data: {
      ...patientRows[0],
      relatives,
      diagnoses,
    },
  });
}

export async function updatePatient(req, res) {
  const { id } = req.validated.params;
  const payload = req.validated.body;

  const fields = [];
  const params = [];

  for (const [key, value] of Object.entries(payload)) {
    params.push(value);
    fields.push(`${key} = $${params.length}`);
  }

  params.push(id);
  const rows = await sql.query(
    `UPDATE patients
     SET ${fields.join(', ')}
     WHERE patient_id = $${params.length}
     RETURNING *`,
    params
  );

  if (rows.length === 0) {
    throw AppError.notFound(`Patient with ID ${id} not found`);
  }

  return sendSuccess(res, {
    data: rows[0],
    message: 'Patient updated successfully',
  });
}
