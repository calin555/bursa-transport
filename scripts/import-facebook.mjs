#!/usr/bin/env node
/**
 * Importă postări Facebook (JSON brut produs de un colector) în public/data/facebook-posts.json.
 *
 * Utilizare:
 *   node scripts/import-facebook.mjs raw-posts.json
 *   cat raw.json | node scripts/import-facebook.mjs -
 *
 * Intrare: array (sau { "posts": [...] }) de obiecte
 *   { postUrl, author, postedAt (ISO), text, groupName }
 *
 * Opțiuni:
 *   --out <fișier>           implicit public/data/facebook-posts.json
 *   --max-age-days <n>       elimină postările mai vechi de n zile (implicit 21; 0 = fără limită)
 *   --keep-incomplete        păstrează și anunțurile fără rută/telefon (implicit sunt sărite)
 *   --dry-run                doar afișează rezumatul, nu scrie fișierul
 *
 * Apoi: git add public/data/facebook-posts.json && git commit && git push  (GitHub Pages se republică singur).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseFacebookPost } from '../src/parser/facebookParser.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const positional = args.filter((a, i) => !a.startsWith('--') && !['--out', '--max-age-days'].includes(args[i - 1]));

if (!positional.length || flag('--help')) {
  console.log('Utilizare: node scripts/import-facebook.mjs <raw.json|-> [--out fisier] [--max-age-days 21] [--keep-incomplete] [--dry-run]');
  process.exit(positional.length ? 0 : 1);
}

const outFile = path.resolve(root, opt('--out', 'public/data/facebook-posts.json'));
const maxAgeDays = Number(opt('--max-age-days', 21));
const keepIncomplete = flag('--keep-incomplete');

const readInput = (p) => (p === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(path.resolve(p), 'utf8'));
let raw = JSON.parse(readInput(positional[0]));
if (!Array.isArray(raw)) raw = raw.posts || [];

const existing = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : [];

const normUrl = (u) => {
  if (!u) return '';
  try {
    const x = new URL(u);
    for (const k of [...x.searchParams.keys()]) if (/^(fbclid|__cft__|__tn__|comment_id|ref|notif_id|notif_t)/.test(k) || k.startsWith('utm_')) x.searchParams.delete(k);
    return (x.host.replace(/^(www|m|mbasic)\./, '') + x.pathname.replace(/\/+$/, '') + x.search).toLowerCase();
  } catch { return String(u).trim().toLowerCase(); }
};
const textHash = (t) => crypto.createHash('sha1').update(String(t).toLowerCase().replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 12);
const phoneKey = (e) => String(e.phone || '').replace(/\D/g, '').slice(-9);

const seen = { id: new Set(), url: new Set(), text: new Set() };
const remember = (e) => {
  seen.id.add(e.id);
  if (e.postUrl) seen.url.add(normUrl(e.postUrl));
  seen.text.add(textHash(e.text) + phoneKey(e));
};
existing.forEach(remember);

const stats = { added: 0, duplicates: 0, incomplete: 0, tooOld: 0, noText: 0 };
const added = [];
for (const p of raw) {
  if (!p || !p.text || String(p.text).trim().length < 15) { stats.noText++; continue; }
  const url = normUrl(p.postUrl);
  const id = 'fb-' + (url ? crypto.createHash('sha1').update(url).digest('hex') : textHash(p.text)).slice(0, 12);
  if (seen.id.has(id) || (url && seen.url.has(url))) { stats.duplicates++; continue; }
  const posted = p.postedAt && !Number.isNaN(Date.parse(p.postedAt)) ? new Date(p.postedAt) : null;
  if (maxAgeDays > 0 && posted && Date.now() - posted.getTime() > maxAgeDays * 864e5) { stats.tooOld++; continue; }

  const r = parseFacebookPost(p.text, { postedAt: p.postedAt, author: p.author });
  const f = r.fields;
  const complete = r.kind === 'load' ? f.fromCity && (f.toCity || f.toCountry) && f.phone : f.locCity && f.phone;
  if (!complete && !keepIncomplete) { stats.incomplete++; console.warn(`  sărit (incomplet: ${r.missing.join(', ') || '?'}): ${String(p.text).slice(0, 70).replace(/\s+/g, ' ')}…`); continue; }

  const entry = {
    id,
    groupName: p.groupName || '',
    postUrl: p.postUrl || '',
    author: p.author || '',
    postedAt: p.postedAt || '',
    text: String(p.text).trim(),
    type: r.kind,
    ...f,
    confidence: r.confidence,
    missing: r.missing,
    ...(p.demo ? { demo: true } : {}),
  };
  if (seen.text.has(textHash(entry.text) + phoneKey(entry))) { stats.duplicates++; continue; }
  remember(entry);
  added.push(entry);
  stats.added++;
}

// elimină din fișier postările expirate
let kept = existing;
let pruned = 0;
if (maxAgeDays > 0) {
  kept = existing.filter((e) => {
    const t = Date.parse(e.postedAt);
    const old = !Number.isNaN(t) && Date.now() - t > maxAgeDays * 864e5;
    if (old && !e.demo) { pruned++; return false; }
    return true;
  });
}
const result = [...added, ...kept].sort((a, b) => (Date.parse(b.postedAt) || 0) - (Date.parse(a.postedAt) || 0));

console.log(`Primite: ${raw.length} | adăugate: ${stats.added} | duplicate: ${stats.duplicates} | incomplete: ${stats.incomplete} | prea vechi: ${stats.tooOld} | fără text: ${stats.noText} | expirate eliminate: ${pruned}`);
console.log(`Total în fișier: ${result.length}`);
if (flag('--dry-run')) { console.log('(dry-run: nu s-a scris nimic)'); process.exit(0); }
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(result, null, 2) + '\n');
console.log('Scris: ' + path.relative(root, outFile));
