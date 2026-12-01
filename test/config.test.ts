import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import type { AppRepository } from '../src/repository.js';

const productionEnv = {
  NODE_ENV: 'production',
  PUBLIC_ORIGIN: 'https://api.example.com',
  ADMIN_ORIGIN: 'https://admin.example.com',
  ADMIN_USERNAME: 'admin',
  ADMIN_PASSWORD_HASH: `scrypt$${'a'.repeat(32)}$${'b'.repeat(128)}`,
  DATABASE_URL: 'postgresql://test@localhost/test',
};

test('HTTP production admin requires an explicit opt-in', () => {
  const env = { ...productionEnv, ADMIN_ORIGIN: 'http://lrydev.me' };
  assert.throws(() => loadConfig(env), /ADMIN_ORIGIN/);
  assert.throws(() => loadConfig({ ...env, ALLOW_HTTP_ADMIN_ORIGIN: 'false' }), /ADMIN_ORIGIN/);
  assert.equal(loadConfig({ ...env, ALLOW_HTTP_ADMIN_ORIGIN: 'true' }).adminOrigin, 'http://lrydev.me');
  assert.equal(loadConfig(productionEnv).adminOrigin, 'https://admin.example.com');
});

test('HTTP admin opt-in preserves HTTPS API and exact-origin validation', () => {
  const env = { ...productionEnv, ALLOW_HTTP_ADMIN_ORIGIN: 'true' };
  assert.throws(() => loadConfig({ ...env, PUBLIC_ORIGIN: 'http://api.example.com' }), /HTTPS/);
  for (const adminOrigin of ['http://lrydev.me/path', 'http://user:pass@lrydev.me', 'ftp://lrydev.me']) {
    assert.throws(() => loadConfig({ ...env, ADMIN_ORIGIN: adminOrigin }), /ADMIN_ORIGIN/);
  }
});

test('opted-in HTTP administrator preflight permits only its exact origin', async t => {
  const config = loadConfig({ ...productionEnv, ADMIN_ORIGIN: 'http://lrydev.me', ALLOW_HTTP_ADMIN_ORIGIN: 'true' });
  const repository: AppRepository = {
    list: async () => [], get: async () => null, create: async () => null, update: async () => null,
  };
  const app = await buildApp({ repository, config });
  t.after(() => app.close());
  for (const [origin, expected] of [['http://lrydev.me', 204], ['https://lrydev.me', 403], ['http://other.example', 403]] as const) {
    const response = await app.inject({ method: 'OPTIONS', url: '/admin/api/login', headers: {
      origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type',
    } });
    assert.equal(response.statusCode, expected);
    assert.equal(response.headers['access-control-allow-origin'], expected === 204 ? origin : undefined);
  }
});
