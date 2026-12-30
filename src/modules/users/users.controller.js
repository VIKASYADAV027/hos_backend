import bcrypt from 'bcryptjs';
import { sql, withTransaction } from '../../config/db.js';
import { AppError } from '../../utils/apiError.js';
import { buildPaginationMeta, getPagination } from '../../utils/pagination.js';
import { sendSuccess } from '../../utils/response.js';

export async function createUser(req, res) {
  const { role_name, full_name, username, email, phone, password, is_active } = req.validated.body;
  const normalizedEmail = email.toLowerCase();

  const roleRows = await sql`
    SELECT role_id FROM roles WHERE role_name = ${role_name} LIMIT 1
  `;

  if (roleRows.length === 0) {
    throw AppError.badRequest(`Invalid role: ${role_name}`);
  }

  const roleId = roleRows[0].role_id;

  const created = await withTransaction(async (client) => {
    if (role_name === 'Admin') {
      // Admin accounts use bcrypt hash in the separate `admins` table
      const passwordHash = await bcrypt.hash(password, 12);

      // Mirror in `staff` so patients/diagnoses foreign keys stay valid
      const staffRes = await client.query(
        `INSERT INTO staff (role_id, full_name, username, email, phone, password, password_hash, is_active)
         VALUES ($1, $2, $3, $4, $5, NULL, $6, $7)
         RETURNING user_id, role_id, full_name, username, email, phone, is_active, created_at`,
        [roleId, full_name, username, normalizedEmail, phone ?? null, passwordHash, is_active]
      );
      const staffUser = staffRes.rows[0];

      const adminRes = await client.query(
        `INSERT INTO admins (user_id, full_name, username, email, phone, password_hash, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING admin_id`,
        [staffUser.user_id, full_name, username, normalizedEmail, phone ?? null, passwordHash, is_active]
      );

      return {
        ...staffUser,
        admin_id: adminRes.rows[0].admin_id,
        role_name,
        visible_password: null,
      };
    }

    // Staff accounts store unhashed password directly on `staff` so Admin can view it
    const staffRes = await client.query(
      `INSERT INTO staff (role_id, full_name, username, email, phone, password, password_hash, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, NULL, $7)
       RETURNING user_id, role_id, full_name, username, email, phone, password, is_active, created_at`,
      [roleId, full_name, username, normalizedEmail, phone ?? null, password, is_active]
    );

    const { password: staffPassword, ...rest } = staffRes.rows[0];
    return {
      ...rest,
      role_name,
      visible_password: staffPassword,
    };
  });

  return sendSuccess(res, {
    statusCode: 201,
    data: created,
    message: 'User created successfully',
  });
}

export async function listUsers(req, res) {
  const query = req.validated.query;
  const { page, limit, offset } = getPagination(query);

  const conditions = [];
  const params = [];

  if (query.role) {
    params.push(query.role);
    conditions.push(`r.role_name = $${params.length}`);
  }

  if (typeof query.is_active === 'boolean') {
    params.push(query.is_active);
    conditions.push(`u.is_active = $${params.length}`);
  }

  if (query.search) {
    params.push(`%${query.search}%`);
    const idx = params.length;
    conditions.push(
      `(u.full_name ILIKE $${idx} OR u.username ILIKE $${idx} OR u.email ILIKE $${idx})`
    );
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const countRows = await sql.query(
    `SELECT COUNT(*)::INT AS total
     FROM staff u
     INNER JOIN roles r ON r.role_id = u.role_id
     ${whereClause}`,
    params
  );

  const total = countRows[0]?.total ?? 0;

  const dataParams = [...params, limit, offset];
  const rows = await sql.query(
    `SELECT
       u.user_id,
       u.role_id,
       r.role_name,
       u.full_name,
       u.username,
       u.email,
       u.phone,
       u.password,
       u.is_active,
       u.created_at
     FROM staff u
     INNER JOIN roles r ON r.role_id = u.role_id
     ${whereClause}
     ORDER BY u.created_at DESC
     LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
    dataParams
  );

  // Admin-only endpoint: expose Staff unhashed password (never expose Admin passwords)
  const sanitizedRows = rows.map(({ password, ...rest }) => ({
    ...rest,
    visible_password: rest.role_name === 'Staff' ? password ?? null : null,
  }));

  return sendSuccess(res, {
    data: sanitizedRows,
    meta: buildPaginationMeta({ page, limit, total }),
  });
}
