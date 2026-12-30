import { sql } from '../../config/db.js';
import { AppError } from '../../utils/apiError.js';
import { sendSuccess } from '../../utils/response.js';

export async function listSymptoms(req, res) {
  const { search } = req.validated.query;

  const rows = search
    ? await sql`
        SELECT symptom_id, symptom_name, category, description, created_at
        FROM symptoms
        WHERE symptom_name ILIKE ${`%${search}%`}
           OR COALESCE(category, '') ILIKE ${`%${search}%`}
           OR COALESCE(description, '') ILIKE ${`%${search}%`}
        ORDER BY symptom_name ASC
      `
    : await sql`
        SELECT symptom_id, symptom_name, category, description, created_at
        FROM symptoms
        ORDER BY symptom_name ASC
      `;

  return sendSuccess(res, {
    data: rows,
    meta: { total: rows.length },
  });
}

export async function createSymptom(req, res) {
  const { symptom_name, category, description } = req.validated.body;

  const rows = await sql`
    INSERT INTO symptoms (symptom_name, category, description)
    VALUES (${symptom_name}, ${category || null}, ${description ?? null})
    RETURNING symptom_id, symptom_name, category, description, created_at
  `;

  return sendSuccess(res, {
    statusCode: 201,
    data: rows[0],
    message: 'Symptom created successfully',
  });
}

export async function updateSymptom(req, res) {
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
    `UPDATE symptoms
     SET ${fields.join(', ')}
     WHERE symptom_id = $${params.length}
     RETURNING symptom_id, symptom_name, category, description, created_at`,
    params
  );

  if (rows.length === 0) {
    throw AppError.notFound(`Symptom with ID ${id} not found`);
  }

  return sendSuccess(res, {
    data: rows[0],
    message: 'Symptom updated successfully',
  });
}

export async function deleteSymptom(req, res) {
  const { id } = req.validated.params;

  const deleted = await sql`
    DELETE FROM symptoms
    WHERE symptom_id = ${id}
    RETURNING symptom_id, symptom_name
  `;

  if (deleted.length === 0) {
    throw AppError.notFound(`Symptom with ID ${id} not found`);
  }

  return sendSuccess(res, {
    data: deleted[0],
    message: 'Symptom deleted successfully',
  });
}
