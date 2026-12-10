#!/usr/bin/env node
// Tracker aplikacji: data/tracker.json. Jedyny dozwolony sposób modyfikacji trackera.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = join(ROOT, 'data', 'tracker.json');
const STATUSES = ['found', 'shortlisted', 'prepared', 'approved', 'sent', 'interview',
  'offer', 'rejected', 'ghosted', 'withdrawn', 'skipped'];
const FUNNEL = ['found', 'shortlisted', 'prepared', 'approved', 'sent', 'interview', 'offer'];

const HELP = `Użycie: node scripts/tracker.mjs <komenda> [opcje]
  list [--status S] [--json]                 lista aplikacji
  get <id> [--json]                          jedna aplikacja
  add <id> --company C --title T [--url U] [--source S] [--score N]
  set <id> [--status S] [--score N] [--note "..."]
  due [--days N] [--json]                    wysłane bez odpowiedzi > N dni (domyślnie z candidate.yaml lub 10)
  stats [--json]                             lejek i statystyki
Statusy: ${STATUSES.join(', ')}`;

function load() {
  if (!existsSync(FILE)) return { applications: [] };
  return JSON.parse(readFileSync(FILE, 'utf8'));
}
function save(db) {
  mkdirSync(dirname(FILE), { recursive: true });
  writeFileSync(FILE, JSON.stringify(db, null, 2) + '\n', 'utf8');
}
function parseArgs(argv) {
  const pos = [], opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) opt[k] = true;
      else { opt[k] = next; i++; }
    } else pos.push(a);
  }
  return { pos, opt };
}
const now = () => new Date().toISOString();
const daysSince = (iso) => (Date.now() - new Date(iso).getTime()) / 86400000;
function die(msg) { console.error(msg); process.exit(1); }
function find(db, id) {
  const a = db.applications.find((x) => x.id === id);
  if (!a) die(`Nie ma aplikacji o id "${id}".`);
  return a;
}
function checkStatus(s) {
  if (!STATUSES.includes(s)) die(`Nieznany status "${s}". Dozwolone: ${STATUSES.join(', ')}`);
}
function followUpDays() {
  try {
    const y = readFileSync(join(ROOT, 'data', 'profile', 'candidate.yaml'), 'utf8');
    const m = y.match(/^\s*follow_up_after_days:\s*(\d+)/m);
    if (m) return Number(m[1]);
  } catch {}
  return 10;
}
function sentAt(a) {
  return a.history.find((h) => h.status === 'sent')?.at;
}
function table(rows) {
  if (!rows.length) return console.log('(pusto)');
  const cols = ['id', 'status', 'score', 'company', 'title', 'updated'];
  const data = rows.map((r) => cols.map((c) => String(c === 'updated' ? r.updated.slice(0, 10) : r[c] ?? '')));
  const w = cols.map((c, i) => Math.min(40, Math.max(c.length, ...data.map((d) => d[i].length))));
  const fmt = (arr) => arr.map((v, i) => v.slice(0, w[i]).padEnd(w[i])).join('  ');
  console.log(fmt(cols)); console.log(w.map((n) => '-'.repeat(n)).join('  '));
  data.forEach((d) => console.log(fmt(d)));
}

const { pos, opt } = parseArgs(process.argv.slice(2));
const [cmd, id] = pos;
const db = load();

switch (cmd) {
  case 'list': {
    let rows = db.applications;
    if (opt.status) { checkStatus(opt.status); rows = rows.filter((a) => a.status === opt.status); }
    opt.json ? console.log(JSON.stringify(rows, null, 2)) : table(rows);
    break;
  }
  case 'get': {
    if (!id) die(HELP);
    const a = find(db, id);
    console.log(opt.json ? JSON.stringify(a, null, 2) : a);
    break;
  }
  case 'add': {
    if (!id || !opt.company || !opt.title) die(HELP);
    if (!/^\d{8}-[a-z0-9-]+$/.test(id)) die('id musi mieć format YYYYMMDD-firma-stanowisko (a-z, 0-9, -).');
    if (db.applications.some((a) => a.id === id)) die(`Aplikacja "${id}" już istnieje.`);
    const dup = db.applications.find((a) =>
      a.company.toLowerCase() === String(opt.company).toLowerCase() &&
      a.title.toLowerCase() === String(opt.title).toLowerCase() && daysSince(a.created) < 60);
    if (dup) die(`Duplikat: ${dup.id} (ta sama firma i stanowisko w ostatnich 60 dniach).`);
    const a = {
      id, company: opt.company, title: opt.title, url: opt.url ?? null, source: opt.source ?? null,
      score: opt.score ? Number(opt.score) : null, status: 'found',
      created: now(), updated: now(), history: [{ status: 'found', at: now() }], notes: [],
    };
    db.applications.push(a); save(db);
    console.log(`+ ${id}`);
    break;
  }
  case 'set': {
    if (!id) die(HELP);
    const a = find(db, id);
    if (opt.status) {
      checkStatus(opt.status);
      if (opt.status === 'sent' && a.status !== 'approved')
        die(`Odmowa: "${id}" ma status "${a.status}". Wysłane może być tylko to, co jest approved.`);
      a.status = opt.status; a.history.push({ status: opt.status, at: now() });
    }
    if (opt.score !== undefined) a.score = Number(opt.score);
    if (opt.note) a.notes.push({ at: now(), text: String(opt.note) });
    a.updated = now(); save(db);
    console.log(`~ ${id} → ${a.status}${a.score != null ? ` (${a.score})` : ''}`);
    break;
  }
  case 'due': {
    const days = opt.days ? Number(opt.days) : followUpDays();
    const rows = db.applications.filter((a) => a.status === 'sent' && sentAt(a) && daysSince(a.updated) >= days);
    opt.json ? console.log(JSON.stringify(rows, null, 2)) : (console.log(`Bez ruchu ≥ ${days} dni:`), table(rows));
    break;
  }
  case 'stats': {
    const by = Object.fromEntries(STATUSES.map((s) => [s, 0]));
    db.applications.forEach((a) => by[a.status]++);
    const reached = (s) => db.applications.filter((a) => a.history.some((h) => h.status === s)).length;
    const funnel = Object.fromEntries(FUNNEL.map((s) => [s, reached(s)]));
    const sent7 = db.applications.filter((a) => sentAt(a) && daysSince(sentAt(a)) <= 7).length;
    const out = { total: db.applications.length, current: by, funnel_reached: funnel, sent_last_7_days: sent7 };
    if (opt.json) { console.log(JSON.stringify(out, null, 2)); break; }
    console.log(`Aplikacji: ${out.total}   wysłanych w 7 dni: ${sent7}`);
    console.log('Lejek (ile kiedykolwiek osiągnęło etap):');
    FUNNEL.forEach((s, i) => {
      const prev = i ? funnel[FUNNEL[i - 1]] : null;
      const conv = prev ? ` (${Math.round((funnel[s] / prev) * 100) || 0}%)` : '';
      console.log(`  ${s.padEnd(12)} ${String(funnel[s]).padStart(4)}${conv}`);
    });
    console.log('Teraz:', Object.entries(by).filter(([, n]) => n).map(([s, n]) => `${s}=${n}`).join(', ') || '—');
    break;
  }
  default:
    console.log(HELP);
    if (cmd && cmd !== '--help' && cmd !== 'help') process.exit(1);
}
