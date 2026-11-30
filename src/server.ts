import { Pool } from 'pg';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { PostgresRepository } from './repository.js';

const config = loadConfig();
const pool = new Pool({ connectionString: config.databaseUrl, max: 3, idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000, statement_timeout: 5_000 });
pool.on('error', () => console.error('PostgreSQL connection lost'));
const app = await buildApp({ config, repository: new PostgresRepository(pool), logger: true });
app.addHook('onClose', async () => { await pool.end(); });
let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  await app.close();
}
process.on('SIGTERM', () => { void shutdown(); });
process.on('SIGINT', () => { void shutdown(); });
try {
  await pool.query('SELECT 1 FROM apps LIMIT 1');
  await app.listen({ host: config.host, port: config.port });
} catch {
  console.error('Startup failed. Check database connectivity, migration and configuration.');
  await app.close(); process.exitCode = 1;
}
