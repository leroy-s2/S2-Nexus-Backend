import Fastify, { type FastifyError } from 'fastify';
import cookie from '@fastify/cookie';
import staticFiles from '@fastify/static';
import rateLimit from '@fastify/rate-limit';
import { fileURLToPath } from 'node:url';
import { AdminAuth } from './auth.js';
import type { AppConfig } from './config.js';
import type { AppRepository } from './repository.js';

const slugSchema = { type: 'object', required: ['slug'], properties: {
  slug: { type: 'string', minLength: 1, maxLength: 80, pattern: '^[a-z0-9]+(-[a-z0-9]+)*$' },
}, additionalProperties: false };
const string = (maxLength: number) => ({ type: 'string', minLength: 1, maxLength, pattern: '\\S' });
const body = (properties: Record<string, unknown>) => ({ type: 'object', properties,
  required: Object.keys(properties), additionalProperties: false });

export async function buildApp({ repository, config, logger = false }: {
  repository: AppRepository; config: AppConfig; logger?: boolean;
}) {
  const app = Fastify({ logger: logger ? { redact: ['req.headers.cookie', 'req.headers.authorization'] } : false,
    bodyLimit: 16 * 1024, trustProxy: false });
  const auth = new AdminAuth(config.adminUsername, config.adminPasswordHash);
  const cookieOptions = { path: '/admin', httpOnly: true, sameSite: 'strict' as const,
    secure: config.production, maxAge: 8 * 60 * 60 };
  await app.register(cookie);
  await app.register(rateLimit, { global: false, max: 10, timeWindow: '1 minute' });
  app.addHook('onRequest', async (request, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff').header('Referrer-Policy', 'no-referrer')
      .header('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    if (request.url.startsWith('/api/') || request.url.startsWith('/admin/api/')) reply.header('Cache-Control', 'no-store');
    if (request.url.startsWith('/api/') && typeof request.headers.origin === 'string'
      && config.allowedOrigins.includes(request.headers.origin)) {
      reply.header('Access-Control-Allow-Origin', request.headers.origin).header('Vary', 'Origin');
    }
    if (request.url.startsWith('/admin/api/') && request.url !== '/admin/api/login') {
      const session = auth.get(request.cookies.session);
      if (!session) return reply.code(401).send({ error: 'Authentication required' });
      if (request.method !== 'GET' && (request.headers.origin !== config.publicOrigin
        || request.headers['x-csrf-token'] !== session.csrfToken)) {
        return reply.code(403).send({ error: 'Request not allowed' });
      }
    }
  });
  app.setErrorHandler<FastifyError>((error, request, reply) => {
    if (error.validation || error.statusCode === 400) return reply.code(400).send({ error: 'Invalid request' });
    if (error.statusCode === 429) return reply.code(429).send({ error: 'Too many requests; try again later' });
    request.log.error({ err: error }, 'Request failed');
    return reply.code(500).send({ error: 'Service unavailable' });
  });
  app.get('/health', async () => ({ status: 'ok' }));
  app.get<{ Params: { slug: string } }>('/api/v1/apps/:slug/version', { schema: { params: slugSchema } }, async (request, reply) => {
    const record = await repository.get(request.params.slug);
    if (!record?.version) return reply.code(404).send({ error: 'No published version' });
    return { version: record.version };
  });
  app.get<{ Params: { slug: string }; Querystring: { version?: string } }>('/api/v1/apps/:slug/download', {
    schema: { params: slugSchema, querystring: { type: 'object', properties: { version: string(80) }, additionalProperties: false } },
  }, async (request, reply) => {
    const record = await repository.get(request.params.slug);
    if (!record?.version || !record.url) return reply.code(404).send({ error: 'No published version' });
    if (request.query.version && request.query.version !== record.version) return reply.code(409).send({ error: 'Version changed; check again' });
    return { version: record.version, url: record.url };
  });
  app.post<{ Body: { username: string; password: string } }>('/admin/api/login', {
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    schema: { body: body({ username: string(120), password: { type: 'string', minLength: 1, maxLength: 1024 } }) },
  }, async (request, reply) => {
    if (request.headers.origin !== config.publicOrigin) return reply.code(403).send({ error: 'Request not allowed' });
    if (!await auth.verify(request.body.username, request.body.password)) return reply.code(401).send({ error: 'Invalid credentials' });
    auth.delete(request.cookies.session);
    const session = auth.create();
    reply.setCookie('session', session.id, cookieOptions);
    return { csrfToken: session.csrfToken };
  });
  app.get('/admin/api/session', async request => ({ csrfToken: auth.get(request.cookies.session)!.csrfToken }));
  app.post('/admin/api/logout', async (request, reply) => {
    auth.delete(request.cookies.session); reply.clearCookie('session', cookieOptions); return reply.code(204).send();
  });
  app.get('/admin/api/apps', async () => ({ apps: await repository.list() }));
  app.post<{ Body: { slug: string; name: string } }>('/admin/api/apps', {
    schema: { body: body({ slug: slugSchema.properties.slug, name: string(120) }) },
  }, async (request, reply) => {
    const record = await repository.create(request.body.slug, request.body.name.trim());
    if (!record) return reply.code(409).send({ error: 'Application identifier already exists' });
    return reply.code(201).send(record);
  });
  app.put<{ Params: { slug: string }; Body: { version: string; url: string } }>('/admin/api/apps/:slug/version', {
    schema: { params: slugSchema, body: body({ version: string(80), url: string(4096) }) },
  }, async (request, reply) => {
    const version = request.body.version.trim();
    const rawUrl = request.body.url.trim();
    let url: URL;
    try { url = new URL(rawUrl); } catch { return reply.code(400).send({ error: 'Enter a valid download URL' }); }
    if (!['https:', ...(config.production ? [] : ['http:'])].includes(url.protocol) || url.username || url.password) {
      return reply.code(400).send({ error: 'Use a direct HTTPS download URL without credentials' });
    }
    const record = await repository.update(request.params.slug, version, rawUrl);
    if (!record) return reply.code(404).send({ error: 'Application not found' });
    return { version: record.version, url: record.url };
  });
  app.get('/', async (_, reply) => reply.redirect('/admin/'));
  app.get('/admin', async (_, reply) => reply.redirect('/admin/'));
  await app.register(staticFiles, { root: fileURLToPath(new URL('../public', import.meta.url)), prefix: '/admin/', index: 'index.html' });
  return app;
}
