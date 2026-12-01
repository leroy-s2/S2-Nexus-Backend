import { cp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { validateApiOrigin } from './pages-config.mjs';

const production = process.argv.includes('--production');
const configured = process.env.dominio ?? process.env.API_BASE_URL;
const apiBaseUrl = production ? validateApiOrigin(configured) : configured || 'http://localhost:3000';
const parsed = new URL(apiBaseUrl);
if (!['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== apiBaseUrl || parsed.username || parsed.password) {
  throw new Error('API_BASE_URL must be an HTTP(S) origin without credentials, path or trailing slash');
}
const outputArgument = process.argv.indexOf('--out-dir');
const output = outputArgument < 0 ? fileURLToPath(new URL('../dist-admin', import.meta.url))
  : resolve(process.argv[outputArgument + 1]);
const source = new URL('../public/', import.meta.url);
await mkdir(output, { recursive: true });
const csp = `default-src 'self'; script-src 'self'; style-src 'self'; connect-src ${apiBaseUrl}; object-src 'none'; base-uri 'none'; form-action 'none'`;
const html = (await readFile(new URL('index.html', source), 'utf8')).replace('__ADMIN_CSP__', csp);
await writeFile(resolve(output, 'index.html'), html);
for (const asset of ['admin.js', 'style.css', 'logo.svg']) await cp(new URL(asset, source), resolve(output, asset));
await writeFile(resolve(output, 'config.js'), `window.APP_CONFIG = Object.freeze(${JSON.stringify({ apiBaseUrl })});\n`);
await writeFile(resolve(output, '.nojekyll'), '');
// Never include server configuration or a stale custom-domain file in the Pages artifact.
await rm(resolve(output, 'CNAME'), { force: true });
console.log(`Static administrator built for ${apiBaseUrl}`);
