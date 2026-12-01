import Fastify, { type FastifyError } from 'fastify';
import rateLimit from '@fastify/rate-limit';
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
  await app.register(rateLimit, { global: false, max: 10, timeWindow: '1 minute' });
  const bearerToken = (header: string | undefined) => /^Bearer ([a-f0-9]{64})$/.exec(header ?? '')?.[1];
  app.addHook('onRequest', async (request, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff').header('Referrer-Policy', 'no-referrer')
      .header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    const adminRequest = request.url.startsWith('/admin/api/');
    if (request.url.startsWith('/api/') || adminRequest) {
      reply.header('Cache-Control', 'no-store').header('Vary', 'Origin');
    }
    const origin = request.headers.origin;
    if (request.url.startsWith('/api/') && typeof origin === 'string' && config.allowedOrigins.includes(origin)) {
      reply.header('Access-Control-Allow-Origin', origin);
    }
    if (!adminRequest) return;
    if (origin === config.adminOrigin) reply.header('Access-Control-Allow-Origin', origin);
    if (request.method === 'OPTIONS') {
      const method = request.headers['access-control-request-method'];
      const headers = String(request.headers['access-control-request-headers'] ?? '')
        .split(',').map(value => value.trim().toLowerCase()).filter(Boolean);
      if (origin !== config.adminOrigin || typeof method !== 'string' || !['GET', 'POST', 'PUT'].includes(method)
        || headers.some(header => !['authorization', 'content-type'].includes(header))) {
        return reply.code(403).send({ error: 'Request not allowed' });
      }
      return reply.header('Access-Control-Allow-Methods', 'GET, POST, PUT')
        .header('Access-Control-Allow-Headers', 'Authorization, Content-Type').code(204).send();
    }
    if (request.url === '/admin/api/login') {
      if (origin !== config.adminOrigin) return reply.code(403).send({ error: 'Request not allowed' });
      return;
    }
    if (!auth.get(bearerToken(request.headers.authorization))) {
      return reply.code(401).send({ error: 'Authentication required' });
    }
    if (origin !== config.adminOrigin) return reply.code(403).send({ error: 'Request not allowed' });
  });
  app.options('/admin/api/*', async (_, reply) => reply.code(204).send());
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
    if (!await auth.verify(request.body.username, request.body.password)) return reply.code(401).send({ error: 'Invalid credentials' });
    auth.delete(bearerToken(request.headers.authorization));
    return { token: auth.create().id };
  });
  app.get('/admin/api/session', async () => ({ authenticated: true }));
  app.post('/admin/api/logout', async (request, reply) => {
    auth.delete(bearerToken(request.headers.authorization)); return reply.code(204).send();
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
  return app;
}
