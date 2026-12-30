import { neon, Pool } from '@neondatabase/serverless';
import { env } from './env.js';

/**
 * HTTP-based serverless query client for fast single-shot queries.
 * Supports tagged template queries (sql`SELECT ...`) and sql.query(text, params).
 */
export const sql = neon(env.DATABASE_URL);

/**
 * WebSocket-backed connection pool for multi-step SQL transactions.
 */
export const pool = new Pool({
  connectionString: env.DATABASE_URL,
});

/**
 * Execute a callback inside a PostgreSQL transaction using Neon Pool.
 * Automatically commits on success and rolls back on any error.
 */
export async function withTransaction(callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      console.error('Transaction rollback failed:', rollbackError);
    }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Lightweight connectivity check used by GET /health.
 */
export async function pingDatabase() {
  const rows = await sql`SELECT NOW() AS current_time, 1 AS ok`;
  return rows[0];
}
