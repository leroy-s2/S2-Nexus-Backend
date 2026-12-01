import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Pool } from 'pg';
import { PostgresRepository } from '../src/repository.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { scryptSync } from 'node:crypto';

test('PostgreSQL preserves current data across reconnects and updates atomically', {
  skip: !process.env.TEST_DATABASE_URL && 'Set TEST_DATABASE_URL to a dedicated disposable database',
}, async () => {
  const connectionString = process.env.TEST_DATABASE_URL;
  const schema = `test_${process.pid}_${Date.now()}`;
  const control = new Pool({ connectionString, max: 1 });
  let pool: Pool | undefined;
  try {
    await control.query(`CREATE SCHEMA ${schema}`);
    pool = new Pool({ connectionString, max: 2, options: `-c search_path=${schema}` });
    await migrate(pool); await migrate(pool);
    let repository = new PostgresRepository(pool);
    assert.equal(await repository.get('demo'), null);
    assert.ok(await repository.create('demo', 'Demo'));
    assert.equal(await repository.create('demo', 'Duplicate'), null);
    await repository.update('demo', '1.0', 'https://files.example/1.apk');
    await pool.end();
    pool = new Pool({ connectionString, max: 2, options: `-c search_path=${schema}` });
    repository = new PostgresRepository(pool);
    assert.deepEqual(await repository.get('demo'), { slug: 'demo', name: 'Demo', version: '1.0', url: 'https://files.example/1.apk' });
    await Promise.all([
      repository.update('demo', '2.0', 'https://files.example/2.apk'),
      repository.update('demo', '3.0', 'https://files.example/3.apk'),
    ]);
    const current = (await repository.get('demo'))!;
    assert.ok((current.version === '2.0' && current.url === 'https://files.example/2.apk') ||
      (current.version === '3.0' && current.url === 'https://files.example/3.apk'));
    assert.equal((await repository.list()).length, 1);
    assert.equal(await repository.update('absent', '1', 'https://files.example/a'), null);
    const password = 'http-smoke-test-password';
    const salt = 'http-smoke-test-salt';
    const adminOrigin = 'https://owner.github.io';
    const config = { publicOrigin: 'http://127.0.0.1', adminOrigin, adminUsername: 'admin',
      adminPasswordHash: `scrypt$${salt}$${scryptSync(password, salt, 64).toString('hex')}`,
      production: false, allowedOrigins: [] };
    const app = await buildApp({ repository, config });
    try {
      const address = await app.listen({ host: '127.0.0.1', port: 0 });
      config.publicOrigin = address;
      const login = await fetch(`${address}/admin/api/login`, { method: 'POST',
        headers: { origin: adminOrigin, 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password }) });
      assert.equal(login.status, 200);
      assert.equal(login.headers.get('set-cookie'), null);
      const token = (await login.json() as { token: string }).token;
      const headers = { origin: adminOrigin, 'content-type': 'application/json', authorization: `Bearer ${token}` };
      const preflight = await fetch(`${address}/admin/api/apps`, { method: 'OPTIONS', headers: {
        origin: adminOrigin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type,authorization',
      } });
      assert.equal(preflight.status, 204);
      assert.equal(preflight.headers.get('access-control-allow-origin'), adminOrigin);
      const created = await fetch(`${address}/admin/api/apps`, { method: 'POST', headers,
        body: JSON.stringify({ slug: 'http-demo', name: 'HTTP Demo' }) });
      assert.equal(created.status, 201);
      const updated = await fetch(`${address}/admin/api/apps/http-demo/version`, { method: 'PUT', headers,
        body: JSON.stringify({ version: '4.0', url: 'https://files.example/4.apk' }) });
      assert.equal(updated.status, 200);
      assert.deepEqual(await (await fetch(`${address}/api/v1/apps/http-demo/version`)).json(), { version: '4.0' });
      assert.deepEqual(await (await fetch(`${address}/api/v1/apps/http-demo/download`)).json(),
        { version: '4.0', url: 'https://files.example/4.apk' });
      assert.equal((await fetch(`${address}/admin/`)).status, 404);
    } finally { await app.close(); }
  } finally {
    await pool?.end(); await control.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await control.end();
  }
});
