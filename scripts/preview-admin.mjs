import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const root = new URL('../dist-admin/', import.meta.url);
const files = { '/': ['index.html', 'text/html; charset=utf-8'], '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/admin.js': ['admin.js', 'text/javascript; charset=utf-8'], '/config.js': ['config.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'], '/logo.svg': ['logo.svg', 'image/svg+xml'] };
createServer(async (request, response) => {
  const file = files[new URL(request.url, 'http://localhost').pathname];
  if (request.method !== 'GET' || !file) { response.writeHead(404).end(); return; }
  try {
    const body = await readFile(new URL(file[0], root));
    response.writeHead(200, { 'Content-Type': file[1], 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).end(body);
  } catch { response.writeHead(404).end('Run npm run build:admin first'); }
}).listen(5174, '127.0.0.1', () => console.log('Static admin preview: http://localhost:5174'));
