import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scryptSync } from 'node:crypto';
import { buildApp } from '../src/app.js';
import type { AppRecord, AppRepository } from '../src/repository.js';

class MemoryRepository implements AppRepository {
  rows = new Map<string, AppRecord>();
  async list() { return [...this.rows.values()]; }
  async get(slug: string) { return this.rows.get(slug) ?? null; }
  async create(slug: string, name: string) {
    if (this.rows.has(slug)) return null;
    const row = { slug, name, version: null, url: null };
    this.rows.set(slug, row); return row;
  }
  async update(slug: string, version: string, url: string) {
    const row = this.rows.get(slug);
    if (!row) return null;
    const next = { ...row, version, url };
    this.rows.set(slug, next); return next;
  }
}
const origin = 'http://localhost:3000';
const salt = 'test-salt-for-api-tests';
const password = 'correct-test-password';
const passwordHash = `scrypt$${salt}$${scryptSync(password, salt, 64).toString('hex')}`;
async function setup(production = false) {
  const repository = new MemoryRepository();
  const app = await buildApp({ repository, config: {
    publicOrigin: origin, adminUsername: 'admin', adminPasswordHash: passwordHash,
    production, allowedOrigins: ['https://website.example'],
  } });
  return { app, repository };
}
async function login(app: Awaited<ReturnType<typeof buildApp>>) {
  const response = await app.inject({ method: 'POST', url: '/admin/api/login',
    headers: { origin }, payload: { username: 'admin', password } });
  assert.equal(response.statusCode, 200, response.body);
  return { cookie: response.headers['set-cookie']!.toString().split(';')[0],
    'x-csrf-token': response.json().csrfToken, origin };
}

test('public contracts hide metadata and replace the current pair without history', async t => {
  const { app, repository } = await setup(); t.after(() => app.close());
  assert.equal((await app.inject('/api/v1/apps/missing/version')).statusCode, 404);
  await repository.create('galleryseek', 'GallerySeek');
  assert.equal((await app.inject('/api/v1/apps/galleryseek/version')).statusCode, 404);
  const headers = await login(app);
  for (const version of ['1.0.0', '1.1.0']) {
    const r = await app.inject({ method: 'PUT', url: '/admin/api/apps/galleryseek/version', headers,
      payload: { version, url: `https://files.example/${version}.apk` } });
    assert.equal(r.statusCode, 200, r.body);
  }
  const version = await app.inject('/api/v1/apps/galleryseek/version');
  assert.deepEqual(version.json(), { version: '1.1.0' });
  assert.equal(version.headers['cache-control'], 'no-store');
  const download = await app.inject('/api/v1/apps/galleryseek/download');
  assert.deepEqual(download.json(), { version: '1.1.0', url: 'https://files.example/1.1.0.apk' });
  assert.equal(repository.rows.size, 1);
  assert.equal((await app.inject('/api/v1/apps/galleryseek/download?version=1.0.0')).statusCode, 409);
});

test('administrator registration requires session, CSRF and matching origin', async t => {
  const { app } = await setup(); t.after(() => app.close());
  const request = { method: 'POST' as const, url: '/admin/api/apps', payload: { name: 'Demo', slug: 'demo' } };
  assert.equal((await app.inject(request)).statusCode, 401);
  const headers = await login(app);
  assert.equal((await app.inject({ ...request, headers: { cookie: headers.cookie, origin } })).statusCode, 403);
  assert.equal((await app.inject({ ...request, headers: { ...headers, origin: 'https://attacker.example' } })).statusCode, 403);
  assert.equal((await app.inject({ ...request, headers })).statusCode, 201);
  assert.equal((await app.inject({ ...request, headers })).statusCode, 409);
  const list = await app.inject({ url: '/admin/api/apps', headers });
  assert.equal(list.json().apps.length, 1);
  const session = await app.inject({ url: '/admin/api/session', headers });
  assert.equal(session.json().csrfToken, headers['x-csrf-token']);
  assert.equal((await app.inject({ method: 'POST', url: '/admin/api/logout', headers })).statusCode, 204);
  assert.equal((await app.inject({ url: '/admin/api/apps', headers })).statusCode, 401);
});

test('reject invalid credentials, foreign login origins and unsafe update values', async t => {
  const { app, repository } = await setup(); t.after(() => app.close());
  const payload = { username: 'admin', password: 'incorrect-password' };
  assert.equal((await app.inject({ method: 'POST', url: '/admin/api/login', headers: { origin }, payload })).statusCode, 401);
  assert.equal((await app.inject({ method: 'POST', url: '/admin/api/login', headers: { origin: 'https://evil.example' }, payload })).statusCode, 403);
  const headers = await login(app);
  await repository.create('demo', 'Demo');
  for (const url of ['javascript:alert(1)', 'file:///tmp/a.apk', 'https://user:pass@example.com/a.apk']) {
    const result = await app.inject({ method: 'PUT', url: '/admin/api/apps/demo/version', headers, payload: { version: '1', url } });
    assert.equal(result.statusCode, 400, url);
  }
  assert.equal((await app.inject({ method: 'PUT', url: '/admin/api/apps/demo/version', headers,
    payload: { version: ' ', url: 'https://files.example/a.apk' } })).statusCode, 400);
  assert.equal((await app.inject({ method: 'PUT', url: '/admin/api/apps/unknown/version', headers,
    payload: { version: '1', url: 'https://files.example/a.apk' } })).statusCode, 404);
  assert.equal((await app.inject({ method: 'POST', url: '/admin/api/apps', headers,
    payload: { name: 'Invalid', slug: '../invalid' } })).statusCode, 400);
});

test('public CORS permits configured websites without administrator credentials', async t => {
  const { app } = await setup(); t.after(() => app.close());
  const allowed = await app.inject({ url: '/api/v1/apps/demo/version', headers: { origin: 'https://website.example' } });
  assert.equal(allowed.headers['access-control-allow-origin'], 'https://website.example');
  assert.equal(allowed.headers['access-control-allow-credentials'], undefined);
  const denied = await app.inject({ url: '/api/v1/apps/demo/version', headers: { origin: 'https://evil.example' } });
  assert.equal(denied.headers['access-control-allow-origin'], undefined);
  const admin = await app.inject({ url: '/admin/api/session', headers: { origin: 'https://website.example' } });
  assert.equal(admin.headers['access-control-allow-origin'], undefined);
});

test('administrator shell and assets load with restrictive browser headers', async t => {
  const { app } = await setup(); t.after(() => app.close());
  const shell = await app.inject('/admin/');
  assert.equal(shell.statusCode, 200);
  assert.match(shell.body, /Apps Console/);
  assert.match(shell.headers['content-security-policy']!, /default-src 'self'/);
  assert.equal((await app.inject('/admin/admin.js')).statusCode, 200);
});


test('production cookies are secure and HTTP download links are rejected', async t => {
  const { app, repository } = await setup(true); t.after(() => app.close());
  const response = await app.inject({ method: 'POST', url: '/admin/api/login', headers: { origin },
    payload: { username: 'admin', password } });
  assert.match(response.headers['set-cookie']!.toString(), /HttpOnly/);
  assert.match(response.headers['set-cookie']!.toString(), /Secure/);
  assert.match(response.headers['set-cookie']!.toString(), /SameSite=Strict/);
  const headers = await login(app);
  await repository.create('demo', 'Demo');
  assert.equal((await app.inject({ method: 'PUT', url: '/admin/api/apps/demo/version', headers,
    payload: { version: '1', url: 'http://files.example/a.apk' } })).statusCode, 400);
});

test('malformed input and excessive login attempts are rejected', async t => {
  const { app } = await setup(); t.after(() => app.close());
  assert.equal((await app.inject({ method: 'POST', url: '/admin/api/login', headers: { origin },
    payload: { username: 'admin', password: {} } })).statusCode, 400);
  let status = 0;
  for (let i = 0; i < 11; i++) status = (await app.inject({ method: 'POST', url: '/admin/api/login',
    headers: { origin }, payload: { username: 'admin', password: 'wrong' } })).statusCode;
  assert.equal(status, 429);
});
