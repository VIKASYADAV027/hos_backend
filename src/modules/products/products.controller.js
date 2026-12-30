import { sql } from '../../config/db.js';
import { AppError } from '../../utils/apiError.js';
import { buildPaginationMeta, getPagination } from '../../utils/pagination.js';
import { sendSuccess } from '../../utils/response.js';

export async function listProducts(req, res) {
  const query = req.validated.query;
  const { page, limit, offset } = getPagination(query);

  const conditions = [];
  const params = [];

  if (typeof query.is_common === 'boolean') {
    params.push(query.is_common);
    conditions.push(`is_common = $${params.length}`);
  }

  if (query.category) {
    params.push(`%${query.category}%`);
    conditions.push(`category ILIKE $${params.length}`);
  }

  if (query.search) {
    params.push(`%${query.search}%`);
    const idx = params.length;
    conditions.push(
      `(product_name ILIKE $${idx} OR COALESCE(generic_name, '') ILIKE $${idx} OR COALESCE(category, '') ILIKE $${idx})`
    );
  }

  if (query.low_stock === true) {
    conditions.push('stock_quantity <= reorder_level');
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const countRows = await sql.query(
    `SELECT COUNT(*)::INT AS total FROM products ${whereClause}`,
    params
  );
  const total = countRows[0]?.total ?? 0;

  const dataParams = [...params, limit, offset];
  const rows = await sql.query(
    `SELECT
       product_id,
       product_name,
       generic_name,
       category,
       unit_price::NUMERIC(10, 2) AS unit_price,
       stock_quantity,
       reorder_level,
       is_common,
       (stock_quantity <= reorder_level) AS is_low_stock,
       expiry_date,
       created_at
     FROM products
     ${whereClause}
     ORDER BY product_name ASC
     LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
    dataParams
  );

  return sendSuccess(res, {
    data: rows,
    meta: buildPaginationMeta({ page, limit, total }),
  });
}

export async function createProduct(req, res) {
  const {
    product_name,
    generic_name,
    category,
    unit_price,
    stock_quantity,
    reorder_level,
    is_common,
    expiry_date,
  } = req.validated.body;

  const rows = await sql`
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
    VALUES (
      ${product_name},
      ${generic_name ?? null},
      ${category ?? null},
      ${unit_price},
      ${stock_quantity},
      ${reorder_level},
      ${is_common},
      ${expiry_date ?? null}
    )
    RETURNING *, (stock_quantity <= reorder_level) AS is_low_stock
  `;

  return sendSuccess(res, {
    statusCode: 201,
    data: rows[0],
    message: 'Product created successfully',
  });
}

export async function updateProduct(req, res) {
  const { id } = req.validated.params;
  const { stock_adjustment, ...rest } = req.validated.body;

  const fields = [];
  const params = [];

  for (const [key, value] of Object.entries(rest)) {
    params.push(value);
    fields.push(`${key} = $${params.length}`);
  }

  let whereClause = '';
  if (stock_adjustment !== undefined) {
    params.push(stock_adjustment);
    const deltaIdx = params.length;
    fields.push(`stock_quantity = stock_quantity + $${deltaIdx}`);
    whereClause = `AND stock_quantity + $${deltaIdx} >= 0`;
  }

  params.push(id);
  const idIdx = params.length;

  const rows = await sql.query(
    `UPDATE products
     SET ${fields.join(', ')}
     WHERE product_id = $${idIdx} ${whereClause}
     RETURNING *, (stock_quantity <= reorder_level) AS is_low_stock`,
    params
  );

  if (rows.length === 0) {
    if (stock_adjustment !== undefined && stock_adjustment < 0) {
      const exists = await sql`
        SELECT product_id, product_name, stock_quantity
        FROM products
        WHERE product_id = ${id}
        LIMIT 1
      `;
      if (exists.length === 0) {
        throw AppError.notFound(`Product with ID ${id} not found`);
      }
      throw AppError.badRequest(
        `Stock adjustment (${stock_adjustment}) would result in negative stock for ${exists[0].product_name} (current stock: ${exists[0].stock_quantity})`
      );
    }
    throw AppError.notFound(`Product with ID ${id} not found`);
  }

  return sendSuccess(res, {
    data: rows[0],
    message: 'Product updated successfully',
  });
}
