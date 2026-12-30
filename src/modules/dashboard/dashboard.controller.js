import { sql } from '../../config/db.js';
import { sendSuccess } from '../../utils/response.js';

export async function getSummary(_req, res) {
  const [patientsRow, diagnosesRow, productsRow] = await Promise.all([
    sql`
      SELECT
        COUNT(*)::INT AS total_patients,
        COUNT(*) FILTER (WHERE assigned_to IS NULL)::INT AS unassigned_patients
      FROM patients
    `,
    sql`
      SELECT
        COUNT(*)::INT AS total_diagnoses,
        COUNT(*) FILTER (WHERE diagnosed_at >= CURRENT_DATE AND diagnosed_at < CURRENT_DATE + INTERVAL '1 day')::INT AS diagnoses_today
      FROM diagnoses
    `,
    sql`
      SELECT
        COUNT(*)::INT AS total_products,
        COUNT(*) FILTER (WHERE is_common = TRUE AND stock_quantity <= reorder_level)::INT AS low_stock_count
      FROM products
    `,
  ]);

  return sendSuccess(res, {
    data: {
      total_patients: patientsRow[0]?.total_patients ?? 0,
      unassigned_patients: patientsRow[0]?.unassigned_patients ?? 0,
      total_diagnoses: diagnosesRow[0]?.total_diagnoses ?? 0,
      diagnoses_today: diagnosesRow[0]?.diagnoses_today ?? 0,
      low_stock_count: productsRow[0]?.low_stock_count ?? 0,
      total_products: productsRow[0]?.total_products ?? 0,
    },
  });
}

export async function getDiagnosisStatusChart(_req, res) {
  const rows = await sql`
    WITH counts AS (
      SELECT status, COUNT(*)::INT AS count
      FROM diagnoses
      GROUP BY status
    ),
    total AS (
      SELECT COALESCE(SUM(count), 0)::NUMERIC AS total_count FROM counts
    )
    SELECT
      c.status,
      c.count,
      CASE
        WHEN t.total_count = 0 THEN 0
        ELSE ROUND((c.count::NUMERIC / t.total_count) * 100, 2)::FLOAT
      END AS percentage
    FROM counts c
    CROSS JOIN total t
    ORDER BY c.count DESC, c.status ASC
  `;

  return sendSuccess(res, {
    data: rows,
    meta: {
      total_diagnoses: rows.reduce((sum, r) => sum + r.count, 0),
    },
  });
}

export async function getDiagnosesTodayChart(_req, res) {
  const rows = await sql`
    SELECT
      diagnosis_title,
      COUNT(*)::INT AS count
    FROM diagnoses
    WHERE diagnosed_at >= CURRENT_DATE
      AND diagnosed_at < CURRENT_DATE + INTERVAL '1 day'
    GROUP BY diagnosis_title
    ORDER BY count DESC, diagnosis_title ASC
  `;

  return sendSuccess(res, {
    data: rows,
    meta: {
      date: new Date().toISOString().slice(0, 10),
      total_today: rows.reduce((sum, r) => sum + r.count, 0),
    },
  });
}

export async function getMostUsedProductsChart(req, res) {
  const rawLimit = Number(req.query.limit);
  const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 50) : 10;

  const rows = await sql`
    SELECT
      p.product_id,
      p.product_name,
      p.category,
      COALESCE(SUM(dp.quantity), 0)::INT AS total_used,
      p.stock_quantity AS current_stock,
      p.reorder_level
    FROM products p
    LEFT JOIN diagnosis_products dp ON dp.product_id = p.product_id
    GROUP BY p.product_id, p.product_name, p.category, p.stock_quantity, p.reorder_level
    HAVING COALESCE(SUM(dp.quantity), 0) > 0
    ORDER BY total_used DESC, p.product_name ASC
    LIMIT ${limit}
  `;

  return sendSuccess(res, {
    data: rows,
    meta: { limit, count: rows.length },
  });
}

export async function getLowStockAlerts(_req, res) {
  const rows = await sql`
    SELECT
      product_id,
      product_name,
      generic_name,
      category,
      stock_quantity,
      reorder_level,
      (reorder_level - stock_quantity)::INT AS deficit,
      expiry_date,
      CASE
        WHEN stock_quantity = 0 THEN 'OUT_OF_STOCK'
        WHEN stock_quantity <= (reorder_level * 0.5) THEN 'CRITICAL'
        ELSE 'LOW'
      END AS alert_level
    FROM products
    WHERE is_common = TRUE
      AND stock_quantity <= reorder_level
    ORDER BY stock_quantity ASC, product_name ASC
  `;

  return sendSuccess(res, {
    data: rows,
    meta: { total_alerts: rows.length },
  });
}
