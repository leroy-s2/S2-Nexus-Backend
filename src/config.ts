export interface AppConfig {
  publicOrigin: string;
  adminOrigin: string;
  adminUsername: string;
  adminPasswordHash: string;
  production: boolean;
  allowedOrigins: string[];
}
export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  function required(name: string) {
    const value = env[name]?.trim();
    if (!value) throw new Error(`Missing configuration: ${name}`);
    return value;
  }
  const production = env.NODE_ENV === 'production';
  const publicOrigin = required('PUBLIC_ORIGIN');
  const parsedOrigin = new URL(publicOrigin);
  if (parsedOrigin.origin !== publicOrigin || !['http:', 'https:'].includes(parsedOrigin.protocol)) {
    throw new Error('PUBLIC_ORIGIN must be an HTTP(S) origin without a trailing slash');
  }
  if (production && parsedOrigin.protocol !== 'https:') throw new Error('Production requires an HTTPS origin');
  const adminOrigin = env.ADMIN_ORIGIN?.trim() || (production ? required('ADMIN_ORIGIN') : 'http://localhost:5174');
  const parsedAdminOrigin = new URL(adminOrigin);
  if (parsedAdminOrigin.origin !== adminOrigin || !['http:', 'https:'].includes(parsedAdminOrigin.protocol)
    || (production && parsedAdminOrigin.protocol !== 'https:' && env.ALLOW_HTTP_ADMIN_ORIGIN !== 'true')) {
    throw new Error('ADMIN_ORIGIN must be an HTTP(S) origin; production HTTP requires ALLOW_HTTP_ADMIN_ORIGIN=true');
  }
  const adminPasswordHash = required('ADMIN_PASSWORD_HASH');
  if (!/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(adminPasswordHash)) throw new Error('Generate ADMIN_PASSWORD_HASH with npm run password');
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535');
  const allowedOrigins = (env.ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean);
  for (const origin of allowedOrigins) {
    if (new URL(origin).origin !== origin) throw new Error('ALLOWED_ORIGINS must contain origins without paths');
  }
  return {
    publicOrigin, adminOrigin, adminUsername: required('ADMIN_USERNAME'), adminPasswordHash, production, allowedOrigins,
    databaseUrl: required('DATABASE_URL'), host: env.HOST ?? '127.0.0.1', port,
  };
}
