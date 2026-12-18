// A5: guard the privacy promise in code, so a future change can't quietly break it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ALLOWED_HOSTS = ['generativelanguage.googleapis.com', 'api.openai.com', 'api.anthropic.com', 'api.groq.com'];

function files(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (n === 'vendor') return [];
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}
const src = files(join(ROOT, 'src')).filter((f) => /\.(js|mjs|html)$/.test(f));

test('only the three AI provider hosts appear in our code', () => {
  for (const f of src) {
    const urls = readFileSync(f, 'utf8').match(/https?:\/\/[^\s'"`)<>]+/g) || [];
    for (const u of urls) {
      const host = new URL(u.replace(/\$\{.*$/, '')).host;
      assert.ok(ALLOWED_HOSTS.includes(host), `${f} references ${host}`);
    }
  }
});

test('fetch is only used in the AI module', () => {
  for (const f of src) {
    if (/[\\/]lib[\\/]ai\.js$/.test(f) || /[\\/]src[\\/]llm[\\/]/.test(f)) continue;
    assert.ok(!/\bfetch\s*\(/.test(readFileSync(f, 'utf8')), `${f} calls fetch`);
  }
});

test('contract text is never written to storage', () => {
  for (const f of src) {
    const code = readFileSync(f, 'utf8');
    for (const m of code.matchAll(/storage\.(local|sync|session)\.set\(([^)]*)\)/g)) {
      assert.ok(!/text|quote|findings|contract/i.test(m[2]), `${f} stores ${m[2]}`);
    }
  }
});

test('manifest has no broad host permissions or remote code', () => {
  const m = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));
  assert.equal(m.host_permissions, undefined);
  assert.ok(!JSON.stringify(m).includes('<all_urls>'));
  assert.deepEqual(m.optional_host_permissions.map((o) => new URL(o.replace('*', '')).host).sort(), [...ALLOWED_HOSTS].sort());
  assert.deepEqual([...m.permissions].sort(), ['activeTab', 'contextMenus', 'scripting', 'sidePanel', 'storage']);
});
