#!/usr/bin/env node
// `npm run package` → dist/boilerboard-<version>.zip containing only the extension/
// folder: no tests, no source maps, no fixtures, no dev files. Dependency-free zip writer.
import { deflateRawSync, crc32 } from 'node:zlib';
import { readdirSync, readFileSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'extension');
const manifest = JSON.parse(readFileSync(join(src, 'manifest.json'), 'utf8'));
const EXCLUDE = [/\.map$/i, /(^|\/)\.DS_Store$/, /(^|\/)Thumbs\.db$/i, /\.(test|spec)\.[cm]?js$/i, /(^|\/)(fixtures|__tests__|node_modules)\//, /\.(pem|crx|zip|env)$/i];

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
const files = walk(src).map((p) => ({ p, name: relative(src, p).split(sep).join('/') })).filter((f) => !EXCLUDE.some((re) => re.test(f.name))).sort((a, b) => a.name.localeCompare(b.name));

// sanity checks before packaging
if (manifest.manifest_version !== 3) throw new Error('manifest_version must be 3');
const perms = [...manifest.permissions].sort().join(',');
if (perms !== 'alarms,notifications,sidePanel,storage') throw new Error('unexpected permissions: ' + perms);
if ([...manifest.host_permissions].sort().join(',') !== 'https://purdue.brightspace.com/*,https://www.gradescope.com/*') throw new Error('unexpected host permissions');
for (const f of files) if (/\.(js|mjs|html|css)$/.test(f.name) && f.name !== 'vendor/purify.es.mjs') {
  const text = readFileSync(f.p, 'utf8');
  if (/\beval\s*\(|new Function\s*\(/.test(text)) throw new Error(`eval/new Function found in ${f.name}`);
  if (/(?:src|href)\s*=\s*["']https?:\/\/|@import\s+url\(["']?https?:|fonts\.googleapis|cdn\.|unpkg\.com|jsdelivr/i.test(text)) throw new Error(`remote resource reference found in ${f.name}`);
}

const DOS_TIME = 0; const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1; // fixed timestamp: reproducible zips
const locals = []; const central = []; let offset = 0;
for (const f of files) {
  const data = readFileSync(f.p); const name = Buffer.from(f.name, 'utf8');
  const comp = deflateRawSync(data, { level: 9 }); const crc = crc32(data) >>> 0;
  const head = Buffer.alloc(30);
  head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(8, 8);
  head.writeUInt16LE(DOS_TIME, 10); head.writeUInt16LE(DOS_DATE, 12); head.writeUInt32LE(crc, 14);
  head.writeUInt32LE(comp.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(name.length, 26);
  locals.push(head, name, comp);
  const cen = Buffer.alloc(46);
  cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8); cen.writeUInt16LE(8, 10);
  cen.writeUInt16LE(DOS_TIME, 12); cen.writeUInt16LE(DOS_DATE, 14); cen.writeUInt32LE(crc, 16);
  cen.writeUInt32LE(comp.length, 20); cen.writeUInt32LE(data.length, 24); cen.writeUInt16LE(name.length, 28); cen.writeUInt32LE(offset, 42);
  central.push(cen, name);
  offset += 30 + name.length + comp.length;
}
const cd = Buffer.concat(central);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
mkdirSync(join(root, 'dist'), { recursive: true });
const outFile = join(root, 'dist', `boilerboard-${manifest.version}.zip`);
writeFileSync(outFile, Buffer.concat([...locals, cd, end]));
console.log(`packaged ${files.length} files → dist/boilerboard-${manifest.version}.zip (${(statSync(outFile).size / 1024).toFixed(0)} KB)`);
