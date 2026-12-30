import { sql, withTransaction } from '../../config/db.js';
import { AppError } from '../../utils/apiError.js';
import { buildPaginationMeta, getPagination } from '../../utils/pagination.js';
import { sendSuccess } from '../../utils/response.js';

export async function createDiagnosis(req, res) {
  const { patient_id, diagnosis_title, notes, status, symptoms, products } = req.validated.body;

  const created = await withTransaction(async (client) => {
    // 1. Ensure patient exists
    const patientCheck = await client.query(
      'SELECT patient_id, patient_code, full_name FROM patients WHERE patient_id = $1 LIMIT 1',
      [patient_id]
    );
    if (patientCheck.rowCount === 0) {
      throw AppError.notFound(`Patient with ID ${patient_id} not found`);
    }

    // 2. Create diagnosis record
    const diagnosisRes = await client.query(
      `INSERT INTO diagnoses (patient_id, diagnosed_by, diagnosis_title, notes, status)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING diagnosis_id, patient_id, diagnosed_by, diagnosis_title, notes, status, diagnosed_at`,
      [patient_id, req.user.user_id, diagnosis_title, notes ?? null, status]
    );
    const diagnosis = diagnosisRes.rows[0];

    // 3. Attach symptoms with severity
    const attachedSymptoms = [];
    for (const sym of symptoms) {
      const symRes = await client.query(
        `INSERT INTO diagnosis_symptoms (diagnosis_id, symptom_id, severity)
         VALUES ($1, $2, $3)
         ON CONFLICT (diagnosis_id, symptom_id)
         DO UPDATE SET severity = EXCLUDED.severity
         RETURNING symptom_id, severity`,
        [diagnosis.diagnosis_id, sym.symptom_id, sym.severity]
      );

      const symDetail = await client.query(
        'SELECT symptom_name FROM symptoms WHERE symptom_id = $1',
        [sym.symptom_id]
      );

      attachedSymptoms.push({
        symptom_id: symRes.rows[0].symptom_id,
        symptom_name: symDetail.rows[0]?.symptom_name ?? null,
        severity: symRes.rows[0].severity,
      });
    }

    // 4. Insert prescribed products and atomically decrement stock
    const prescribedProducts = [];
    for (const item of products) {
      const decremented = await client.query(
        `UPDATE products
         SET stock_quantity = stock_quantity - $1
         WHERE product_id = $2
           AND stock_quantity >= $1
         RETURNING product_id, product_name, generic_name, stock_quantity`,
        [item.quantity, item.product_id]
      );

      if (decremented.rowCount === 0) {
        const existsRes = await client.query(
          'SELECT product_id, product_name, stock_quantity FROM products WHERE product_id = $1 LIMIT 1',
          [item.product_id]
        );

        if (existsRes.rowCount === 0) {
          throw AppError.notFound(`Product with ID ${item.product_id} not found`);
        }

        const p = existsRes.rows[0];
        throw AppError.badRequest(
          `Insufficient stock for ${p.product_name}. Requested: ${item.quantity}, Available: ${p.stock_quantity}`
        );
      }

      const productRow = decremented.rows[0];

      const dpRes = await client.query(
        `INSERT INTO diagnosis_products (diagnosis_id, product_id, quantity, dosage_notes)
         VALUES ($1, $2, $3, $4)
         RETURNING id, product_id, quantity, dosage_notes`,
        [diagnosis.diagnosis_id, item.product_id, item.quantity, item.dosage_notes ?? null]
      );

      prescribedProducts.push({
        ...dpRes.rows[0],
        product_name: productRow.product_name,
        generic_name: productRow.generic_name,
        remaining_stock: productRow.stock_quantity,
      });
    }

    return {
      ...diagnosis,
      patient_code: patientCheck.rows[0].patient_code,
      patient_name: patientCheck.rows[0].full_name,
      diagnosed_by_name: req.user.full_name,
      symptoms: attachedSymptoms,
      products: prescribedProducts,
    };
  });

  return sendSuccess(res, {
    statusCode: 201,
    data: created,
    message: 'Diagnosis created successfully',
  });
}

export async function listDiagnoses(req, res) {
  const query = req.validated.query;
  const { page, limit, offset } = getPagination(query);

  const conditions = [];
  const params = [];

  if (query.patient_id) {
    params.push(query.patient_id);
    conditions.push(`d.patient_id = $${params.length}`);
  }

  if (query.status) {
    params.push(query.status);
    conditions.push(`d.status = $${params.length}`);
  }

  if (query.search) {
    params.push(`%${query.search}%`);
    const idx = params.length;
    conditions.push(
      `(d.diagnosis_title ILIKE $${idx}
        OR COALESCE(d.notes, '') ILIKE $${idx}
        OR EXISTS (
          SELECT 1 FROM patients sp
          WHERE sp.patient_id = d.patient_id
            AND (sp.full_name ILIKE $${idx} OR sp.patient_code ILIKE $${idx})
        ))`
    );
  }

  if (query.from_date) {
    params.push(query.from_date);
    conditions.push(`d.diagnosed_at >= $${params.length}::date`);
  }

  if (query.to_date) {
    params.push(query.to_date);
    conditions.push(`d.diagnosed_at < ($${params.length}::date + INTERVAL '1 day')`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const countRows = await sql.query(
    `SELECT COUNT(*)::INT AS total FROM diagnoses d ${whereClause}`,
    params
  );
  const total = countRows[0]?.total ?? 0;

  const dataParams = [...params, limit, offset];
  const rows = await sql.query(
    `SELECT
       d.diagnosis_id,
       d.patient_id,
       p.patient_code,
       p.full_name AS patient_name,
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
     INNER JOIN patients p ON p.patient_id = d.patient_id
     LEFT JOIN staff u ON u.user_id = d.diagnosed_by
     ${whereClause}
     ORDER BY d.diagnosed_at DESC
     LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
    dataParams
  );

  return sendSuccess(res, {
    data: rows,
    meta: buildPaginationMeta({ page, limit, total }),
  });
}

export async function updateDiagnosisStatus(req, res) {
  const { id } = req.validated.params;
  const { status, notes } = req.validated.body;

  const rows =
    notes !== undefined
      ? await sql`
          UPDATE diagnoses
          SET status = ${status}, notes = ${notes}
          WHERE diagnosis_id = ${id}
          RETURNING *
        `
      : await sql`
          UPDATE diagnoses
          SET status = ${status}
          WHERE diagnosis_id = ${id}
          RETURNING *
        `;

  if (rows.length === 0) {
    throw AppError.notFound(`Diagnosis with ID ${id} not found`);
  }

  return sendSuccess(res, {
    data: rows[0],
    message: 'Diagnosis status updated successfully',
  });
}
