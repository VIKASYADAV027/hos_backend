import { sql, withTransaction } from '../../config/db.js';
import { AppError } from '../../utils/apiError.js';
import { sendSuccess } from '../../utils/response.js';

export async function getRelativeByPhone(req, res) {
  const { phone } = req.validated.params;

  const relRows = await sql`
    SELECT relative_id, full_name, phone, address, created_at
    FROM relatives
    WHERE phone = ${phone}
    LIMIT 1
  `;

  if (relRows.length === 0) {
    return sendSuccess(res, {
      data: {
        exists: false,
        relative: null,
        patients: [],
      },
    });
  }

  const relative = relRows[0];
  const patients = await sql`
    SELECT
      p.patient_id,
      p.patient_code,
      p.full_name,
      p.gender,
      p.phone,
      pr.relationship,
      pr.is_emergency
    FROM patient_relatives pr
    INNER JOIN patients p ON p.patient_id = pr.patient_id
    WHERE pr.relative_id = ${relative.relative_id}
    ORDER BY p.full_name ASC
  `;

  return sendSuccess(res, {
    data: {
      exists: true,
      relative,
      patients,
    },
  });
}

export async function getSharedRelatives(_req, res) {
  const rows = await sql`
    SELECT
      r.relative_id,
      r.full_name,
      r.phone,
      r.address,
      COUNT(pr.patient_id)::INT AS linked_patient_count,
      STRING_AGG(p.full_name, ', ' ORDER BY p.full_name) AS patient_names,
      json_agg(
        json_build_object(
          'patient_id', p.patient_id,
          'patient_code', p.patient_code,
          'full_name', p.full_name,
          'relationship', pr.relationship,
          'is_emergency', pr.is_emergency
        )
        ORDER BY p.full_name
      ) AS patients
    FROM relatives r
    INNER JOIN patient_relatives pr ON pr.relative_id = r.relative_id
    INNER JOIN patients p ON p.patient_id = pr.patient_id
    GROUP BY r.relative_id, r.full_name, r.phone, r.address
    HAVING COUNT(pr.patient_id) > 1
    ORDER BY COUNT(pr.patient_id) DESC, r.full_name ASC
  `;

  return sendSuccess(res, {
    data: rows,
    meta: { total: rows.length },
  });
}

export async function linkRelativeToPatient(req, res) {
  const { patientId } = req.validated.params;
  const { full_name, phone, address, relationship, is_emergency } = req.validated.body;

  const result = await withTransaction(async (client) => {
    const patientCheck = await client.query(
      'SELECT patient_id FROM patients WHERE patient_id = $1 LIMIT 1',
      [patientId]
    );

    if (patientCheck.rowCount === 0) {
      throw AppError.notFound(`Patient with ID ${patientId} not found`);
    }

    const existingRel = await client.query(
      'SELECT relative_id, full_name, phone, address, created_at FROM relatives WHERE phone = $1 LIMIT 1',
      [phone]
    );

    let relative;
    let reusedExisting = false;

    if (existingRel.rowCount > 0) {
      relative = existingRel.rows[0];
      reusedExisting = true;
    } else {
      const inserted = await client.query(
        `INSERT INTO relatives (full_name, phone, address)
         VALUES ($1, $2, $3)
         ON CONFLICT (phone) DO UPDATE SET phone = EXCLUDED.phone
         RETURNING relative_id, full_name, phone, address, created_at`,
        [full_name, phone, address ?? null]
      );
      relative = inserted.rows[0];
    }

    const linkRes = await client.query(
      `INSERT INTO patient_relatives (patient_id, relative_id, relationship, is_emergency)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (patient_id, relative_id)
       DO UPDATE SET relationship = EXCLUDED.relationship, is_emergency = EXCLUDED.is_emergency
       RETURNING patient_id, relative_id, relationship, is_emergency`,
      [patientId, relative.relative_id, relationship, is_emergency]
    );

    return {
      ...relative,
      patient_id: linkRes.rows[0].patient_id,
      relationship: linkRes.rows[0].relationship,
      is_emergency: linkRes.rows[0].is_emergency,
      reused_existing: reusedExisting,
    };
  });

  return sendSuccess(res, {
    statusCode: 201,
    data: result,
    message: result.reused_existing
      ? 'Existing relative contact linked to patient'
      : 'Relative created and linked to patient',
  });
}

export async function unlinkRelativeFromPatient(req, res) {
  const { patientId, relativeId } = req.validated.params;

  const deleted = await sql`
    DELETE FROM patient_relatives
    WHERE patient_id = ${patientId} AND relative_id = ${relativeId}
    RETURNING patient_id, relative_id
  `;

  if (deleted.length === 0) {
    throw AppError.notFound('Relative link not found for this patient');
  }

  return sendSuccess(res, {
    data: deleted[0],
    message: 'Relative unlinked from patient successfully',
  });
}
