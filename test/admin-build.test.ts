import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

test('Pages admin build embeds only public API config with repository-relative assets', async () => {
  const output = await mkdtemp(join(tmpdir(), 'admin-pages-build-'));
  try {
    const result = spawnSync(process.execPath, ['scripts/build-admin.mjs', '--production', '--out-dir', output], {
      env: { ...process.env, dominio: 'https://api.example.com' }, encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    const html = await readFile(join(output, 'index.html'), 'utf8');
    assert.match(html, /src="\.\/config\.js"/);
    assert.match(html, /href="\.\/style\.css"/);
    assert.match(html, /rel="icon"[^>]*href="\.\/logo\.svg"/);
    assert.match(html, /<img[^>]*src="\.\/logo\.svg"[^>]*class="brand-logo"/);
    const logo = await readFile(join(output, "logo.svg"), "utf8");
    assert.match(logo, /<svg[^>]*viewBox="0 0 64 64"/);
    assert.doesNotMatch(logo, /<script|(?:href|src)="https?:/);
    assert.match(html, /connect-src https:\/\/api\.example\.com/);
    assert.doesNotMatch(html, /\/admin\/(?:admin\.js|style\.css)/);
    const config = await readFile(join(output, 'config.js'), 'utf8');
    assert.match(config, /https:\/\/api\.example\.com/);
    assert.doesNotMatch(config, /ADMIN_PASSWORD|DATABASE_URL|token|localhost/);
    await readFile(join(output, '.nojekyll'));
  } finally { await rm(output, { recursive: true, force: true }); }
});

test('production admin build rejects unset, HTTP and non-origin domains before output', () => {
  for (const dominio of ['', 'http://api.example.com', 'https://localhost:3000', 'https://api.example.com/path',
    'https://api.example.com/', 'https://user:password@api.example.com', 'https://api.example.com?x=1']) {
    const result = spawnSync(process.execPath, ['scripts/build-admin.mjs', '--production'], {
      env: { ...process.env, dominio }, encoding: 'utf8',
    });
    assert.notEqual(result.status, 0, dominio);
    assert.match(result.stderr, /dominio|HTTPS|origin/);
  }
});
