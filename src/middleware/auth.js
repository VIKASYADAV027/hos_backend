import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { sql } from '../config/db.js';
import { AppError } from '../utils/apiError.js';

export async function authenticate(req, _res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw AppError.unauthorized('Missing or malformed Authorization header');
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw AppError.unauthorized('Access token is required');
  }

  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET);
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw AppError.unauthorized('Access token has expired');
    }
    throw AppError.unauthorized('Invalid access token');
  }

  let user;
  if (payload.role === 'Admin') {
    const adminRows = await sql`
      SELECT
        a.admin_id,
        a.user_id,
        r.role_id,
        r.role_name,
        a.full_name,
        a.username,
        a.email,
        a.phone,
        a.is_active,
        a.created_at
      FROM admins a
      INNER JOIN roles r ON r.role_name = 'Admin'
      WHERE a.user_id = ${payload.sub}
      LIMIT 1
    `;
    if (adminRows.length > 0) {
      user = adminRows[0];
    }
  }

  if (!user) {
    const rows = await sql`
      SELECT
        u.user_id,
        u.role_id,
        r.role_name,
        u.full_name,
        u.username,
        u.email,
        u.phone,
        u.is_active,
        u.created_at
      FROM staff u
      INNER JOIN roles r ON r.role_id = u.role_id
      WHERE u.user_id = ${payload.sub}
      LIMIT 1
    `;

    if (rows.length === 0) {
      throw AppError.unauthorized('User account no longer exists');
    }

    user = rows[0];
  }

  if (!user.is_active) {
    throw AppError.forbidden('User account is deactivated');
  }

  req.user = user;
  next();
}

export function authorize(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      throw AppError.unauthorized('Authentication required');
    }

    if (!allowedRoles.includes(req.user.role_name)) {
      throw AppError.forbidden(
        `Access denied. Required role: ${allowedRoles.join(' or ')}`
      );
    }

    next();
  };
}
