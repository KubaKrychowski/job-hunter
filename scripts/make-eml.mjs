#!/usr/bin/env node
// data/applications/<id>/email.md (+ załączniki) → application.eml — SZKIC do wysłania przez usera.
// X-Unsent: 1 sprawia, że Outlook / Thunderbird otwiera plik jako nową wiadomość z przyciskiem "Wyślij".
// Skrypt niczego nie wysyła.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const id = process.argv[2];
if (!id) { console.error('Użycie: node scripts/make-eml.mjs <id>'); process.exit(1); }
const dir = join(ROOT, 'data', 'applications', id);
const src = join(dir, 'email.md');
if (!existsSync(src)) { console.error(`Brak ${src}`); process.exit(1); }

const raw = readFileSync(src, 'utf8').replace(/\r\n/g, '\n');
const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
if (!m) { console.error('email.md musi mieć frontmatter --- to/subject/attachments ---'); process.exit(1); }
const fm = {};
for (const line of m[1].split('\n')) {
  const kv = line.match(/^(\w+):\s*(.*?)\s*(#.*)?$/);
  if (kv) fm[kv[1]] = kv[2];
}
const body = m[2].trim();
const to = fm.to;
if (!to || to === 'TODO' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) { console.error(`Nieprawidłowy adresat: "${to}"`); process.exit(2); }
if (!fm.subject) { console.error('Brak subject'); process.exit(2); }
const attachments = (fm.attachments ?? '').replace(/^\[|\]$/g, '').split(',')
  .map((s) => s.trim().replace(/\?$/, '')).filter(Boolean)
  .filter((f) => existsSync(join(dir, f)));
if (!attachments.includes('cv.pdf')) { console.error('Brak cv.pdf w paczce — najpierw render-cv.'); process.exit(2); }

const enc = (s) => `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`;
const wrap = (b64) => b64.match(/.{1,76}/g).join('\r\n');
const boundary = `----jh${randomBytes(8).toString('hex')}`;
const mime = { pdf: 'application/pdf', md: 'text/markdown', txt: 'text/plain', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };

const lines = [
  `To: ${to}`,
  `Subject: ${enc(fm.subject)}`,
  'X-Unsent: 1',
  'MIME-Version: 1.0',
  `Content-Type: multipart/mixed; boundary="${boundary}"`,
  '',
  `--${boundary}`,
  'Content-Type: text/plain; charset=UTF-8',
  'Content-Transfer-Encoding: base64',
  '',
  wrap(Buffer.from(body, 'utf8').toString('base64')),
];
for (const f of attachments) {
  const ext = f.split('.').pop().toLowerCase();
  lines.push(`--${boundary}`,
    `Content-Type: ${mime[ext] ?? 'application/octet-stream'}; name="${basename(f)}"`,
    'Content-Transfer-Encoding: base64',
    `Content-Disposition: attachment; filename="${basename(f)}"`,
    '', wrap(readFileSync(join(dir, f)).toString('base64')));
}
lines.push(`--${boundary}--`, '');
const out = join(dir, 'application.eml');
writeFileSync(out, lines.join('\r\n'));
console.log(`Szkic: ${out}\nDo: ${to}\nTemat: ${fm.subject}\nZałączniki: ${attachments.join(', ')}\nOtwórz plik i kliknij "Wyślij" w kliencie poczty.`);
