#!/usr/bin/env node
// BoilerBoard secret check. Runs before every commit (see .githooks/pre-commit).
//   node scripts/check-secrets.mjs        -> scans staged files
//   node scripts/check-secrets.mjs --all  -> scans every tracked file
// Fails (exit 1) on: forbidden file types (.pem, .env, .crx, ...), anything that
// looks like a credential, and anything that looks like a real account data dump.
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { basename } from 'node:path';

const all = process.argv.includes('--all');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

let files;
try {
  files = (all ? git('ls-files', '-z') : git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'))
    .split('\0').filter(Boolean);
} catch (e) {
  console.error('check-secrets: could not list files from git:', e.message);
  process.exit(1);
}

const FORBIDDEN_NAMES = [
  [/\.pem$/i, 'private key / Chrome extension signing key'],
  [/\.crx$/i, 'packed extension'],
  [/(^|\/)\.env(\..*)?$/i, 'environment file'],
  [/\.(key|p12|pfx|jks|keystore)$/i, 'key material'],
  [/\.har$/i, 'network capture (contains real session data)'],
  [/(^|\/)(data-dumps|dumps|screenshots-real)\//i, 'real data dump folder'],
  [/(^|\/)real-.*\.json$|\.real\.json$/i, 'real data dump'],
  [/(^|\/)id_(rsa|dsa|ecdsa|ed25519)$/i, 'SSH private key'],
];

// [pattern, label]. Kept specific on purpose so ordinary code does not trip it.
const CONTENT_RULES = [
  [/-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/, 'private key block'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'AWS access key id'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}\b/, 'GitHub token'],
  [/\bgithub_pat_[A-Za-z0-9_]{40,}\b/, 'GitHub fine-grained token'],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, 'Google API key'],
  [/\b[0-9]{6,}-[a-z0-9]{20,}\.apps\.googleusercontent\.com\b/, 'Google OAuth client id'],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}\b/, 'Slack token'],
  [/\bsk-(?:ant-|live_|proj-)?[A-Za-z0-9_-]{24,}\b/, 'API secret key'],
  [/\beyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}/, 'JSON Web Token'],
  [/\b(?:d2lSessionVal|d2lSecureSessionVal|_gradescope_session|remember_me)\s*[=:]\s*["']?[A-Za-z0-9%+/_-]{12,}/i, 'session cookie value'],
  [/\b(?:api[_-]?key|client[_-]?secret|access[_-]?token|auth[_-]?token|password|passwd)\b\s*[:=]\s*["'][^"'\s]{12,}["']/i, 'hard-coded credential'],
  [/"key"\s*:\s*"MII[A-Za-z0-9+/=]{60,}"/, 'manifest "key" field (extension signing key)'],
];

const SKIP_CONTENT = [/^package-lock\.json$/, /^scripts\/check-secrets\.mjs$/, /^tests\/check-secrets\.test\.mjs$/];
const BINARY = /\.(png|jpe?g|gif|webp|ico|woff2?|ttf|otf|zip|pdf)$/i;

const problems = [];
for (const f of files) {
  for (const [re, why] of FORBIDDEN_NAMES) if (re.test(f)) problems.push(`${f}: forbidden file (${why})`);
  if (BINARY.test(f) || SKIP_CONTENT.some((re) => re.test(f))) continue;
  let text;
  try {
    // Staged content is what will actually be committed; fall back to disk for --all.
    text = all ? (existsSync(f) && statSync(f).isFile() ? readFileSync(f, 'utf8') : '') : git('show', `:${f}`);
  } catch { continue; }
  if (text.length > 5 * 1024 * 1024) { problems.push(`${f}: unexpectedly large text file (${text.length} bytes) — data dump?`); continue; }
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    if (line.includes('check-secrets:allow')) return;
    for (const [re, why] of CONTENT_RULES) if (re.test(line)) problems.push(`${f}:${i + 1}: possible ${why}`);
  });
  // Raw Brightspace API responses saved as JSON carry these keys; fixtures must be hand-written fakes.
  if (/\.json$/i.test(f) && /"(?:PagingInfo|OrgUnit|GradeObjectIdentifier)"\s*:/.test(text) && !/^tests\/fixtures\//.test(f)) {
    problems.push(`${f}: looks like a raw Brightspace API response (${basename(f)}) — never commit real data`);
  }
}

if (problems.length) {
  console.error('\n✖ check-secrets blocked this commit:\n');
  for (const p of problems) console.error('  ' + p);
  console.error('\nBoilerBoard needs no secrets and must never contain real account data.');
  console.error('If a line is a false positive, append the comment  check-secrets:allow  to it.\n');
  process.exit(1);
}
console.log(`✔ check-secrets: ${files.length} file(s) clean`);
