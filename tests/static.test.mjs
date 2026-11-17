// Static checks on the shipped extension: every import resolves, the manifest only asks
// for what the spec allows, nothing remote is referenced, and untrusted strings can't
// reach innerHTML.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { validateMessage } from '../extension/src/lib/messages.js';
import { parseExtendReply } from '../extension/src/content/keepalive.js';

const ext = join(dirname(fileURLToPath(import.meta.url)), '..', 'extension');
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const rel = (p) => relative(ext, p).split(sep).join('/');
const files = walk(ext);
const own = files.filter((p) => /\.(js|mjs|html|css)$/.test(p) && !rel(p).startsWith('vendor/'));
const manifest = JSON.parse(readFileSync(join(ext, 'manifest.json'), 'utf8'));

test('manifest: MV3, exact permissions, strict CSP, no externally_connectable', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual([...manifest.permissions].sort(), ['alarms', 'notifications', 'sidePanel', 'storage']);
  assert.deepEqual([...manifest.host_permissions].sort(), ['https://purdue.brightspace.com/*', 'https://www.gradescope.com/*']);
  assert.equal(manifest.content_security_policy.extension_pages, "script-src 'self'; object-src 'self'");
  assert.equal(manifest.externally_connectable, undefined);
  assert.equal(manifest.optional_permissions, undefined); assert.equal(manifest.optional_host_permissions, undefined);
  assert.equal(manifest.key, undefined);
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.doesNotMatch(manifest.name, /purdue/i); // no Purdue name or branding in the extension name
  for (const war of manifest.web_accessible_resources) assert.deepEqual([...war.matches].sort(), ['https://purdue.brightspace.com/*', 'https://www.gradescope.com/*']);
  for (const cs of manifest.content_scripts) for (const m of cs.matches) assert.match(m, /^https:\/\/(purdue\.brightspace\.com|www\.gradescope\.com)\/\*$/);
});

test('every shipped script parses (a syntax error would silently disable the extension)', () => {
  for (const p of files.filter((f) => /\.m?js$/.test(f))) {
    const r = spawnSync(process.execPath, ['--check', p], { encoding: 'utf8' });
    assert.equal(r.status, 0, `${rel(p)}: ${String(r.stderr).split('\n').slice(0, 4).join(' ')}`);
  }
});

test('manifest: every referenced file exists', () => {
  const refs = [manifest.background.service_worker, manifest.side_panel.default_path, manifest.options_ui.page, ...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon),
    ...manifest.content_scripts.flatMap((c) => [...(c.js || []), ...(c.css || [])])];
  for (const r of refs) assert.ok(existsSync(join(ext, r)), `missing ${r}`);
  for (const size of [16, 32, 48, 128]) {
    const png = readFileSync(join(ext, 'icons', `icon${size}.png`));
    assert.equal(png.readUInt32BE(16), size); assert.equal(png.readUInt32BE(20), size);
  }
});

test('every import, stylesheet, script and font reference resolves to a bundled file', () => {
  for (const p of own) {
    const text = readFileSync(p, 'utf8'); const refs = [];
    if (/\.m?js$/.test(p)) {
      for (const m of text.matchAll(/(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]/g)) refs.push(m[1] || m[2]);
      for (const m of text.matchAll(/getURL\(\s*['"]([^'"]+)['"]\s*\)/g)) assert.ok(existsSync(join(ext, m[1])), `${rel(p)}: getURL(${m[1]}) missing`);
      for (const m of text.matchAll(/new URL\(\s*['"](\.[^'"]+)['"]\s*,\s*import\.meta\.url\s*\)/g)) refs.push(m[1]);
    } else if (/\.html$/.test(p)) {
      for (const m of text.matchAll(/(?:src|href)\s*=\s*["']([^"']+)["']/g)) refs.push(m[1]);
    } else if (rel(p) !== 'fonts/fonts-content.css') {
      for (const m of text.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) refs.push(m[1]);
    }
    for (const r of refs) {
      assert.ok(r.startsWith('.'), `${rel(p)}: non-relative reference "${r}" (nothing may load from outside the package)`);
      assert.ok(existsSync(join(dirname(p), r)), `${rel(p)}: "${r}" does not exist`);
    }
  }
});

test('no remote code, no eval, no network calls outside src/data and keep-alive', () => {
  for (const p of own) {
    const text = readFileSync(p, 'utf8'); const name = rel(p);
    assert.doesNotMatch(text, /\beval\s*\(|new Function\s*\(/, `${name}: eval`);
    assert.doesNotMatch(text, /fonts\.googleapis|fonts\.gstatic|cdn\.jsdelivr|unpkg\.com|cdnjs\./, `${name}: remote asset`);
    assert.doesNotMatch(text, /google-analytics|googletagmanager|sentry|mixpanel|segment\.(io|com)|amplitude/i, `${name}: tracking`);
    if (/\.m?js$/.test(p) && !['src/data/http.js', 'src/content/keepalive.js'].includes(name)) {
      assert.doesNotMatch(text, /\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource/, `${name}: network call outside the data layer`);
    }
  }
  // the two files that do talk to the network are pinned to our two hosts
  assert.match(readFileSync(join(ext, 'src/data/http.js'), 'utf8'), /ALLOWED_HOSTS = new Set\(\['purdue\.brightspace\.com', 'www\.gradescope\.com'\]\)/);
  assert.match(readFileSync(join(ext, 'src/content/keepalive.js'), 'utf8'), /fetch\(BRIGHTSPACE_ORIGIN \+ KEEPALIVE\.PATH/);
});

test('innerHTML is only ever assigned bundled constants or DOMPurify output', () => {
  const allowed = { 'src/ui/dom.js': 1, 'src/lib/sanitize.js': 1 }; // icon constants; sanitized text into a <textarea>
  for (const p of own.filter((f) => /\.m?js$/.test(f))) {
    const n = (readFileSync(p, 'utf8').match(/\.(innerHTML|outerHTML)\s*=|insertAdjacentHTML|document\.write/g) || []).length;
    assert.equal(n, allowed[rel(p)] || 0, `${rel(p)}: unexpected raw HTML sink`);
  }
});

test('messages: only well-formed messages from this extension are accepted', () => {
  const me = 'abcdefghijklmnopabcdefghijklmnop';
  assert.equal(validateMessage({ type: 'refresh', manual: true }, { id: me }, me), true);
  assert.equal(validateMessage({ type: 'refresh', manual: true }, { id: 'someoneelse' }, me), false);
  assert.equal(validateMessage({ type: 'refresh', manual: true }, undefined, me), false);
  assert.equal(validateMessage({ type: 'refresh', manual: 'yes' }, { id: me }, me), false);
  assert.equal(validateMessage({ type: 'constructor' }, { id: me }, me), false);
  assert.equal(validateMessage({ type: 'run-code', code: 'x' }, { id: me }, me), false);
  assert.equal(validateMessage('refresh', { id: me }, me), false);
  assert.equal(validateMessage({ type: 'open-url', url: 'x'.repeat(3000) }, { id: me }, me), false);
  assert.equal(validateMessage({ type: 'open-panel' }, { id: me }, me), true);
});

test('keep-alive: parses Brightspace\'s session reply', () => {
  assert.deepEqual(parseExtendReply('while(1);{"Data":{"session":{"HasExpired":false,"KeepAlive":true}}}'), { expired: false, keepAlive: true });
  assert.deepEqual(parseExtendReply('while(1);{"Data":{"session":{"HasExpired":true,"KeepAlive":false}}}'), { expired: true, keepAlive: false });
  assert.equal(parseExtendReply('<html>login</html>').unreadable, true);
});

test('tour: every step has a title and text, and points at a known place', async () => {
  const { STEPS, GRADE_STEPS } = await import('../extension/src/ui/tour.js');
  assert.ok(STEPS.length >= 8 && GRADE_STEPS.length >= 8);
  for (const s of [...STEPS, ...GRADE_STEPS]) {
    if (s.before) assert.equal(typeof s.before, 'function');
    assert.ok(s.title && s.text.length);
    if (s.at) assert.ok(['home', 'side', 'nav'].includes(s.at[0]) && typeof s.at[1] === 'string');
  }
});
