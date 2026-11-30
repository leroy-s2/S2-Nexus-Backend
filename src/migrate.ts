import { readFile } from 'node:fs/promises';
import { Pool } from 'pg';

export async function migrate(pool: Pool) {
  await pool.query(await readFile(new URL('../migrations/001_apps.sql', import.meta.url), 'utf8'));
}
if (process.argv[1]?.endsWith('/migrate.ts') || process.argv[1]?.endsWith('/migrate.js')) {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try { await migrate(pool); console.log('Database ready'); } finally { await pool.end(); }
}
