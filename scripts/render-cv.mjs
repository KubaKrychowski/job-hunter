#!/usr/bin/env node
// data/applications/<id>/cv.json → cv.html (+ cv.pdf przez Edge/Chrome headless).
// Użycie: node scripts/render-cv.mjs <id> [--no-pdf]
import { readFileSync, writeFileSync, existsSync, unlinkSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const [id, ...flags] = process.argv.slice(2);
if (!id) { console.error('Użycie: node scripts/render-cv.mjs <id> [--no-pdf]'); process.exit(1); }

const dir = join(ROOT, 'data', 'applications', id);
const jsonPath = join(dir, 'cv.json');
if (!existsSync(jsonPath)) { console.error(`Brak ${jsonPath}`); process.exit(1); }
const cv = JSON.parse(readFileSync(jsonPath, 'utf8'));

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const has = (a) => Array.isArray(a) && a.length > 0;
const L = cv.lang === 'en'
  ? { summary: 'Summary', skills: 'Skills', exp: 'Experience', proj: 'Projects', edu: 'Education', cert: 'Certificates', lang: 'Languages', int: 'Interests' }
  : { summary: 'Podsumowanie', skills: 'Umiejętności', exp: 'Doświadczenie', proj: 'Projekty', edu: 'Wykształcenie', cert: 'Certyfikaty', lang: 'Języki', int: 'Zainteresowania' };

// Bez src = bez wpisu: twarda gwarancja z zasady "zero zmyślania".
const missingSrc = [];
const bullets = (arr, where) => has(arr)
  ? `<ul>${arr.map((b, i) => {
      if (!has(b.src)) missingSrc.push(`${where}.bullets[${i}]`);
      return `<li>${esc(b.text)}</li>`;
    }).join('')}</ul>` : '';

const p = cv.personal ?? {};
const contact = [p.email && `<a href="mailto:${esc(p.email)}">${esc(p.email)}</a>`, p.phone && esc(p.phone), p.city && esc(p.city),
  ...(p.links ?? []).filter((l) => l.url).map((l) => `<a href="${esc(l.url)}">${esc(l.url.replace(/^https?:\/\/(www\.)?/, ''))}</a>`)]
  .filter(Boolean).join(' · ');

const parts = [];
parts.push(`<header><h1>${esc(p.full_name)}</h1>${p.headline ? `<div class="headline">${esc(p.headline)}</div>` : ''}<div class="contact">${contact}</div></header>`);
if (cv.summary) parts.push(`<h2>${L.summary}</h2><p>${esc(cv.summary)}</p>`);
if (has(cv.skills)) parts.push(`<h2>${L.skills}</h2><div class="skills">${cv.skills.map((g) => `<p><b>${esc(g.group)}:</b> ${g.items.map(esc).join(', ')}</p>`).join('')}</div>`);
if (has(cv.experience)) parts.push(`<h2>${L.exp}</h2>` + cv.experience.map((e, i) => `<div class="item"><div class="row"><div><span class="role">${esc(e.role)}</span> <span class="org">— ${esc(e.company)}${e.location ? `, ${esc(e.location)}` : ''}</span></div><div class="period">${esc(e.period)}</div></div>${bullets(e.bullets, `experience[${i}]`)}</div>`).join(''));
if (has(cv.projects)) parts.push(`<h2>${L.proj}</h2>` + cv.projects.map((pr, i) => `<div class="item"><div class="row"><div><span class="role">${esc(pr.name)}</span>${pr.url ? ` <span class="org">— <a href="${esc(pr.url)}">${esc(pr.url.replace(/^https?:\/\/(www\.)?/, ''))}</a></span>` : ''}</div></div>${has(pr.stack) ? `<div class="stack">${pr.stack.map(esc).join(' · ')}</div>` : ''}${bullets(pr.bullets, `projects[${i}]`)}</div>`).join(''));
if (has(cv.education)) parts.push(`<h2>${L.edu}</h2>` + cv.education.map((e) => `<div class="item"><div class="row"><div><span class="role">${esc(e.school)}</span> <span class="org">— ${esc([e.degree, e.field].filter(Boolean).join(', '))}</span></div><div class="period">${esc(e.period)}</div></div>${has(e.notes) ? `<ul>${e.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}</div>`).join(''));
if (has(cv.certificates)) parts.push(`<h2>${L.cert}</h2><ul>${cv.certificates.map((c) => `<li>${esc(c.name)}${c.issuer ? ` — ${esc(c.issuer)}` : ''}${c.date ? ` (${esc(c.date)})` : ''}</li>`).join('')}</ul>`);
if (has(cv.languages)) parts.push(`<h2>${L.lang}</h2><p>${cv.languages.map((l) => `${esc(l.name)} — ${esc(l.level)}`).join(' · ')}</p>`);
if (has(cv.interests)) parts.push(`<h2>${L.int}</h2><p>${cv.interests.map(esc).join(', ')}</p>`);
if (cv.rodo) parts.push(`<p class="rodo">${esc(cv.rodo)}</p>`);

if (missingSrc.length) {
  console.error(`Odmowa renderu: bullety bez "src" (nie da się wykazać, skąd pochodzą):\n  ${missingSrc.join('\n  ')}`);
  process.exit(2);
}

const tpl = readFileSync(join(ROOT, 'templates', 'cv.html'), 'utf8');
const html = tpl.replace('{{lang}}', esc(cv.lang || 'pl'))
  .replace('{{title}}', esc(`CV — ${p.full_name ?? ''}`))
  .replace('{{body}}', parts.join('\n'));
const htmlPath = join(dir, 'cv.html');
writeFileSync(htmlPath, html, 'utf8');
console.log(`HTML: ${htmlPath}`);

if (flags.includes('--no-pdf')) process.exit(0);

const candidates = [
  process.env.CV_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const browser = candidates.find((b) => existsSync(b));
if (!browser) { console.error('Nie znaleziono Edge/Chrome — ustaw CV_BROWSER albo wydrukuj cv.html do PDF ręcznie.'); process.exit(3); }

const pdfPath = join(dir, 'cv.pdf');
if (existsSync(pdfPath)) unlinkSync(pdfPath); // żeby nie pokazać starego PDF jako nowego
const r = spawnSync(browser, ['--headless=new', '--disable-gpu', '--no-pdf-header-footer',
  `--print-to-pdf=${pdfPath}`, pathToFileURL(htmlPath).href], { encoding: 'utf8', timeout: 60000 });
// Edge na Windows potrafi zakończyć proces, zanim PDF trafi na dysk — czekamy na stabilny plik.
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
for (let i = 0, last = -1; i < 60; i++) {
  const size = existsSync(pdfPath) ? statSync(pdfPath).size : -1;
  if (size > 0 && size === last) break;
  last = size; sleep(250);
}
if (r.status !== 0 || !existsSync(pdfPath)) {
  console.error(`Render PDF nie powiódł się (kod ${r.status}).\n${r.stderr ?? ''}`); process.exit(4);
}
console.log(`PDF:  ${pdfPath}`);
