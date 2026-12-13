// Amprente ireversibile (HMAC-SHA256, cheie secretă păstrată în afara repo-ului) pentru autor și telefon.
// Se salvează în facebook-posts.json (authorHash / phoneHash) ca să se poată deduplica același anunț postat în mai multe grupuri
// sau în română + engleză, fără să apară numele sau telefonul. Fără cheia secretă amprentele nu pot fi regenerate din nume/telefon.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { normAuthor, rawPhonesOf } from '../src/parser/dedupe.js';

export function loadSecret(rawDir) {
  if (process.env.FB_DEDUPE_SECRET) return process.env.FB_DEDUPE_SECRET;
  const file = path.join(path.dirname(path.resolve(rawDir)), '.dedupe-secret');
  try { return fs.readFileSync(file, 'utf8').trim(); } catch { /* prima rulare */ }
  const secret = crypto.randomBytes(32).toString('hex');
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, secret + '\n', { mode: 0o600 }); } catch { /* fără disc: cheie doar pentru această rulare */ }
  return secret;
}
const h = (secret, kind, v) => crypto.createHmac('sha256', secret).update(kind + ':' + v).digest('hex').slice(0, 10);

export function authorHashOf(secret, author) {
  const n = normAuthor(author);
  return n ? h(secret, 'a', n) : '';
}
export function phoneHashOf(secret, text, phone) {
  return rawPhonesOf(text, phone).slice(0, 3).map((p) => h(secret, 'p', p)).join(',');
}
