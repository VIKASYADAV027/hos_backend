import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../config/db.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

async function initDatabase() {
  const schemaPath = join(__dirname, 'schema.sql');
  const schemaSql = await readFile(schemaPath, 'utf8');

  console.log('Initializing database schema on Neon PostgreSQL...');
  await pool.query(schemaSql);
  console.log('Database schema initialized successfully.');
}

initDatabase()
  .catch((error) => {
    console.error('Failed to initialize database schema:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
