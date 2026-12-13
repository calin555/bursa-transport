#!/usr/bin/env node
/**
 * Importă postări Facebook (JSON brut produs de un colector) în public/data/facebook-posts.json.
 *
 * Comanda colectorului (recomandată):
 *   npm run import:fb
 *     — preia toate fișierele *.json din /workspace/bursa-transport-fb/raw/
 *       (sau $BURSA_FB_RAW), filtrează, parsează, deduplică după postUrl,
 *       elimină anunțurile mai vechi de 7 zile și, dacă s-a schimbat feed-ul,
 *       face commit + push (GitHub Pages se republică singur).
 *
 *   npm run import:fb -- /cale/spre/fisier.json
 *   npm run import:fb -- --dry-run
 *
 * Alternativ: node scripts/import-facebook.mjs [fișiere|directoare]
 *
 * Intrare: array (sau { "posts": [...] }) de obiecte
 *   { postUrl, author, postedAt, text, groupName, groupUrl? }
 *
 * Opțiuni:
 *   --out <fișier>         implicit public/data/facebook-posts.json
 *   --raw-dir <dir>        implicit $BURSA_FB_RAW sau /workspace/bursa-transport-fb/raw
 *   --max-age-days <n>     implicit 7; 0 = fără limită
 *   --no-commit            nu face commit, chiar dacă s-a schimbat fișierul
 *   --no-push              commit, dar fără push
 *   --commit --push        forțează commit+push (folosite de `npm run import:fb`)
 *   --dry-run              doar rezumat, nu scrie / nu face commit
 *   --keep-demo            păstrează intrările fictive (demo) din feed
 *   --rebuild              ignoră feed-ul existent și îl reface din fișierele brute (cu parserul și filtrul curent)
 *
 * Filtru de calitate (src/parser/quality.js): intră doar anunțuri cu rută clară (plecare + destinație pentru
 * încărcături, locație pentru camioane). Ex. „Încărcare ? → Arad” e eliminat.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseFacebookPost } from '../src/parser/facebookParser.js';
import { classifyPost } from '../src/parser/relevance.js';
import { publicFeedEntry } from '../src/parser/privacy.js';
import { feedQuality } from '../src/parser/quality.js';
import { dedupeFeed, postedMs } from '../src/parser/dedupe.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_RAW = process.env.BURSA_FB_RAW || '/workspace/bursa-transport-fb/raw';

const flagOf = (args, n) => args.includes(n);
const optOf = (args, n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const takesValue = new Set(['--out', '--raw-dir', '--max-age-days']);

function listJsonFiles(target) {
  const st = fs.statSync(target);
  if (st.isDirectory()) {
    return fs.readdirSync(target)
      .filter((n) => n.endsWith('.json') && !n.startsWith('.'))
      .sort()
      .map((n) => path.join(target, n));
  }
  return [target];
}

function readPosts(file) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const arr = Array.isArray(raw) ? raw : raw.posts || [];
  if (!Array.isArray(arr)) throw new Error(`Format necunoscut în ${file}`);
  return arr;
}

/** Interpretează data colectorului (fără fus) ca oră din Europe/Bucharest și o scrie ISO. */
export function normalizePostedAt(s) {
  if (!s) return '';
  const t = Date.parse(s);
  if (Number.isNaN(t)) return String(s);
  const d = new Date(t);
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Bucharest',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
  const isoLocal = `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
  const asUtc = Date.parse(isoLocal + 'Z');
  const offsetMin = Math.round((asUtc - t) / 60000);
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const off = `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
  return isoLocal + off;
}

// „Saturday, December 12, 2026 at 6:29 PM” (ora României) → ISO fără fus, ca normalizePostedAt să o interpreteze corect
const MONTHS = { january: '01', february: '02', march: '03', april: '04', may: '05', june: '06', july: '07', august: '08', september: '09', october: '10', november: '11', december: '12' };
export function englishDateToIso(s) {
  const m = String(s || '').match(/^[A-Za-z]+,\s+([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})(?:,?\s+at\s+(\d{1,2}):(\d{2})\s*(AM|PM))?/i);
  if (!m || !MONTHS[m[1].toLowerCase()]) return s;
  let h = Number(m[4] || 0);
  if (m[6]) { const pm = m[6].toUpperCase() === 'PM'; if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0; }
  return m[3] + '-' + MONTHS[m[1].toLowerCase()] + '-' + String(m[2]).padStart(2, '0') + 'T' + String(h).padStart(2, '0') + ':' + (m[5] || '00') + ':00';
}

const normUrl = (u) => {
  if (!u) return '';
  try {
    const x = new URL(u);
    for (const k of [...x.searchParams.keys()]) {
      if (/^(fbclid|__cft__|__tn__|comment_id|ref|notif_id|notif_t)/.test(k) || k.startsWith('utm_')) x.searchParams.delete(k);
    }
    return (x.host.replace(/^(www|m|mbasic)\./, '') + x.pathname.replace(/\/+$/, '') + x.search).toLowerCase();
  } catch { return String(u).trim().toLowerCase(); }
};
const textHash = (t) => crypto.createHash('sha1').update(String(t).toLowerCase().replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 12);

export function runImport(argv = process.argv.slice(2)) {
  const args = argv;
  const flag = (n) => flagOf(args, n);
  const opt = (n, d) => optOf(args, n, d);
  const positional = args.filter((a, i) => !a.startsWith('--') && !takesValue.has(args[i - 1]));

  if (flag('--help')) {
    console.log(`Utilizare:
  npm run import:fb
  npm run import:fb -- [fișier.json|director]...
  node scripts/import-facebook.mjs [fișier|director] [--raw-dir dir] [--max-age-days 7] [--dry-run] [--commit] [--push]`);
    return 0;
  }

  const outFile = path.resolve(root, opt('--out', 'public/data/facebook-posts.json'));
  const rawDir = path.resolve(opt('--raw-dir', DEFAULT_RAW));
  const maxAgeDays = Number(opt('--max-age-days', 7));
  const doCommit = flag('--commit') && !flag('--no-commit') && !flag('--dry-run');
  const doPush = doCommit && flag('--push') && !flag('--no-push');
  const keepDemo = flag('--keep-demo');

  const sources = positional.length ? positional : [rawDir];
  const files = [];
  for (const s of sources) {
    const pth = path.resolve(s);
    if (!fs.existsSync(pth)) {
      console.error(`Nu există: ${pth}`);
      return 1;
    }
    files.push(...listJsonFiles(pth));
  }
  const uniqueFiles = [...new Set(files)];
  if (!uniqueFiles.length) {
    console.error(`Niciun fișier JSON de importat (director: ${positional.length ? positional.join(', ') : rawDir}).`);
    return 1;
  }

  const existingAll = !flag('--rebuild') && fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : [];
  if (!Array.isArray(existingAll)) throw new Error('Feed-ul existent nu e un array.');
  const strippedDemo = keepDemo ? 0 : existingAll.filter((e) => e && e.demo).length;
  const existing = keepDemo ? existingAll : existingAll.filter((e) => e && !e.demo);

  const seen = { id: new Set(), url: new Set() };
  const remember = (e) => {
    seen.id.add(e.id);
    if (e.postUrl) seen.url.add(normUrl(e.postUrl));
  };
  existing.forEach(remember);

  const stats = { files: uniqueFiles.length, incoming: 0, added: 0, duplicates: 0, dropped: 0, tooOld: 0, noText: 0 };
  const droppedBy = {};
  const added = [];
  const bumpDrop = (reason) => { stats.dropped++; droppedBy[reason] = (droppedBy[reason] || 0) + 1; };

  for (const file of uniqueFiles) {
    let posts;
    try { posts = readPosts(file); }
    catch (err) { console.warn(`  sărit ${path.basename(file)}: ${err.message}`); continue; }
    console.log(`→ ${path.relative(process.cwd(), file)} (${posts.length} postări)`);
    stats.incoming += posts.length;

    for (const p of posts) {
      const text = String(p?.text || '').trim();
      if (!p || text.length < 12) { stats.noText++; bumpDrop('fără text'); continue; }

      const url = normUrl(p.postUrl);
      const id = 'fb-' + (url ? crypto.createHash('sha1').update(url).digest('hex') : textHash(text)).slice(0, 12);
      if (seen.id.has(id) || (url && seen.url.has(url))) { stats.duplicates++; continue; }

      const postedAt = normalizePostedAt(englishDateToIso(p.postedAt));
      const postedMs = Date.parse(postedAt);
      if (maxAgeDays > 0 && !Number.isNaN(postedMs) && Date.now() - postedMs > maxAgeDays * 864e5) {
        stats.tooOld++;
        continue;
      }

      const cls = classifyPost(text);
      if (!cls.relevant) { bumpDrop(cls.label); continue; }

      const r = parseFacebookPost(text, { postedAt: postedAt || p.postedAt, author: p.author, kind: cls.kind });
      const f = r.fields;
      const entry = {
        id,
        groupName: p.groupName || '',
        groupUrl: p.groupUrl || '',
        postUrl: p.postUrl || '',
        author: p.author || '',
        postedAt,
        text,
        type: cls.kind || r.kind,
        ...f,
        confidence: r.confidence,
        missing: r.missing,
      };
      const q = feedQuality(entry);
      if (!q.ok) { bumpDrop(q.reason); continue; }
      remember(entry);
      added.push(entry);
      stats.added++;
    }
  }

  let pruned = 0;
  let lowQuality = 0;
  const kept = existing.filter((e) => {
    if (!feedQuality(e).ok) { lowQuality++; return false; }
    if (maxAgeDays <= 0) return true;
    const t = postedMs(e.postedAt);
    const old = !Number.isNaN(t) && Date.now() - t > maxAgeDays * 864e5;
    if (old) { pruned++; return false; }
    return true;
  });

  // duplicate între grupuri (aceeași persoană, aceeași cursă) – înainte de eliminarea autorului/telefonului
  const dedup = dedupeFeed([...added, ...kept].map((e) => ({ ...e, postedAt: normalizePostedAt(englishDateToIso(e.postedAt)) })));
  stats.crossGroupDuplicates = dedup.removed.length;
  for (const d of dedup.removed) console.log('  duplicat scos: ' + d.removed.id + ' (' + (d.removed.groupName || '') + ') = ' + d.kept.id + ' (' + (d.kept.groupName || '') + ')');

  // fără date personale (telefon, nume, autor) – fișierul e public; vezi src/parser/privacy.js
  const result = dedup.kept.map(publicFeedEntry).sort((a, b) => {
    const da = Date.parse(a.postedAt) || 0;
    const db = Date.parse(b.postedAt) || 0;
    return db - da || String(a.id).localeCompare(String(b.id));
  });

  const nextJson = JSON.stringify(result, null, 2) + '\n';
  const prevJson = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : '';
  const changed = nextJson !== prevJson;

  console.log(`Duplicate între grupuri scoase: ${stats.crossGroupDuplicates || 0}`);
  console.log(`Fișiere: ${stats.files} | primite: ${stats.incoming} | adăugate: ${stats.added} | duplicate: ${stats.duplicates} | eliminate (ne-relevante/fără text): ${stats.dropped} | prea vechi la import: ${stats.tooOld} | demo scoase: ${strippedDemo} | expirate scoase din feed: ${pruned} | incomplete scoase din feed: ${lowQuality}`);
  if (Object.keys(droppedBy).length) {
    console.log('  eliminate după motiv: ' + Object.entries(droppedBy).map(([k, n]) => `${k} ${n}`).join(', '));
  }
  console.log(`Total în feed: ${result.length}` + (changed ? '' : ' (nicio schimbare)'));

  if (flag('--dry-run')) {
    console.log('(dry-run: nu s-a scris nimic)');
    return 0;
  }
  if (!changed) {
    console.log('Feed-ul e deja la zi — fără commit.');
    return 0;
  }

  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, nextJson);
  console.log('Scris: ' + path.relative(root, outFile));

  if (!doCommit) return 0;

  // feed-ul public se publică doar de pe main (site-ul live); pe alte branch-uri (ex. dev) doar scriem fișierul
  const branch = spawnSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim();
  if (branch !== 'main' && !process.env.FB_IMPORT_ANY_BRANCH) {
    console.log(`Branch curent „${branch}” ≠ main: fișierul a fost actualizat local, fără commit/push (setează FB_IMPORT_ANY_BRANCH=1 ca să forțezi).`);
    return 0;
  }

  const rel = path.relative(root, outFile);
  const msg = `Actualizare feed Facebook (${result.length} anunțuri)`;
  const add = spawnSync('git', ['add', '--', rel], { cwd: root, encoding: 'utf8' });
  if (add.status !== 0) { console.error(add.stderr); return 1; }
  const commit = spawnSync('git', ['commit', '-m', msg], { cwd: root, encoding: 'utf8' });
  if (commit.status !== 0) { console.error(commit.stdout + commit.stderr); return 1; }
  console.log(commit.stdout.trim() || 'commit ok');
  if (!doPush) return 0;
  const push = spawnSync('git', ['push'], { cwd: root, encoding: 'utf8' });
  if (push.status !== 0) { console.error(push.stdout + push.stderr); return 1; }
  console.log(push.stderr.trim() || push.stdout.trim() || 'push ok');
  return 0;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) process.exit(runImport() ?? 0);
