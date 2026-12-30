import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { sql } from '../../config/db.js';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/apiError.js';
import { sendSuccess } from '../../utils/response.js';

export async function login(req, res) {
  const { identifier, username, email, password } = req.validated.body;
  const loginValue = (identifier || email || username).trim().replace(/^@+/, '');

  // 1. Check separate `admins` table first (bcrypt hashed password)
  const adminRows = await sql`
    SELECT
      a.admin_id,
      a.user_id,
      a.full_name,
      a.username,
      a.email,
      a.phone,
      a.password_hash,
      a.is_active,
      a.created_at,
      r.role_id
    FROM admins a
    INNER JOIN roles r ON r.role_name = 'Admin'
    WHERE LOWER(a.username) = LOWER(${loginValue})
       OR LOWER(a.email) = LOWER(${loginValue})
    LIMIT 1
  `;

  if (adminRows.length > 0) {
    const admin = adminRows[0];
    if (!admin.is_active) {
      throw AppError.forbidden('Account is deactivated. Contact an administrator.');
    }

    const isAdminPasswordValid = await bcrypt.compare(password, admin.password_hash);
    if (!isAdminPasswordValid) {
      throw AppError.unauthorized('Invalid credentials');
    }

    const token = jwt.sign(
      {
        sub: admin.user_id,
        admin_id: admin.admin_id,
        role: 'Admin',
        username: admin.username,
      },
      env.JWT_SECRET,
      { expiresIn: env.JWT_EXPIRES_IN }
    );

    return sendSuccess(res, {
      data: {
        token,
        token_type: 'Bearer',
        expires_in: env.JWT_EXPIRES_IN,
        user: {
          user_id: admin.user_id,
          admin_id: admin.admin_id,
          role_id: admin.role_id,
          role_name: 'Admin',
          full_name: admin.full_name,
          username: admin.username,
          email: admin.email,
          phone: admin.phone,
          is_active: admin.is_active,
          created_at: admin.created_at,
        },
      },
      message: 'Login successful',
    });
  }

  // 2. Check `staff` table (unhashed password for Staff; fallback to hash for legacy rows)
  const rows = await sql`
    SELECT
      u.user_id,
      u.role_id,
      r.role_name,
      u.full_name,
      u.username,
      u.email,
      u.phone,
      u.password,
      u.password_hash,
      u.is_active,
      u.created_at
    FROM staff u
    INNER JOIN roles r ON r.role_id = u.role_id
    WHERE LOWER(u.username) = LOWER(${loginValue})
       OR LOWER(u.email) = LOWER(${loginValue})
    LIMIT 1
  `;

  if (rows.length === 0) {
    throw AppError.unauthorized('Invalid credentials');
  }

  const user = rows[0];
  if (!user.is_active) {
    throw AppError.forbidden('Account is deactivated. Contact an administrator.');
  }

  let isPasswordValid = false;
  if (user.password !== null && user.password !== undefined) {
    isPasswordValid = password === user.password;
  } else if (user.password_hash) {
    isPasswordValid = await bcrypt.compare(password, user.password_hash);
  }

  if (!isPasswordValid) {
    throw AppError.unauthorized('Invalid credentials');
  }

  const token = jwt.sign(
    {
      sub: user.user_id,
      role: user.role_name,
      username: user.username,
    },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN }
  );

  const safeUser = {
    user_id: user.user_id,
    role_id: user.role_id,
    role_name: user.role_name,
    full_name: user.full_name,
    username: user.username,
    email: user.email,
    phone: user.phone,
    is_active: user.is_active,
    created_at: user.created_at,
  };

  return sendSuccess(res, {
    data: {
      token,
      token_type: 'Bearer',
      expires_in: env.JWT_EXPIRES_IN,
      user: safeUser,
    },
    message: 'Login successful',
  });
}

export async function getCurrentUser(req, res) {
  return sendSuccess(res, {
    data: req.user,
  });
}
