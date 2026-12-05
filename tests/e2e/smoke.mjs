// E2E pe previzualizarea publicată (implicit https://calin555.github.io/bursa-transport/dev/), cu Chrome real:
// vizitator → listă + feed Facebook; transportator → login + ofertă din UI; expeditorul vede oferta în timp real
// (fără reload); apoi deconectare rețea / reconectare → pagina se resincronizează.
// Folosire: E2E_URL=... BT_TEST_USERS=/cale/test-users.json npm run test:e2e
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { createClient } from '@supabase/supabase-js';

const BASE = process.env.E2E_URL || 'https://calin555.github.io/bursa-transport/dev/';
const cfg = JSON.parse(fs.readFileSync(process.env.BT_TEST_USERS || '/workspace/bursa-notes/test-users.json', 'utf8'));
const env = Object.fromEntries(fs.readFileSync(new URL('../../.env', import.meta.url), 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => l.split('=').map((x) => x.trim())));
let failures = 0, passes = 0;
const check = (c, m, x) => { if (c) passes++; else failures++; console.log(`${c ? 'ok  ' : 'FAIL'} ${m}${x !== undefined ? ' → ' + JSON.stringify(x) : ''}`); };

// încărcare nouă de test creată prin API (expeditor s1)
const api = async (key) => { const sb = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } }); const u = cfg.users.find((x) => x.key === key); const { data } = await sb.auth.signInWithPassword({ email: u.email, password: cfg.password }); const { data: p } = await sb.from('profiles').select('company_id').eq('id', data.user.id).single(); return { sb, uid: data.user.id, company: p.company_id }; };
const s1 = await api('s1'); const c2 = await api('c2');
const { data: load, error } = await s1.sb.from('loads').insert({ shipper_company_id: s1.company, created_by: s1.uid, from_city: 'Oradea', from_country: 'RO', to_city: 'Graz', to_country: 'AT', vehicle_type: 'prelata', weight_t: 10, distance_km: 620, budget_eur: 1300, bid_mode: 'licitatie', bid_deadline: new Date(Date.now() + 30 * 60e3).toISOString(), notes: '[TEST e2e]', contact_name: 'Test', phone: '+40 700 000 998' }).select('id').single();
if (error) throw error;

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
try {
  // 1. vizitator
  const guest = await browser.newPage();
  guest.on('pageerror', (e) => errors.push(e.message));
  await guest.goto(BASE + '#/incarcaturi', { waitUntil: 'networkidle' });
  const cards = await guest.locator('.list > *').count();
  check(cards > 5, `vizitator: lista de încărcături se încarcă din Supabase (${cards} carduri)`);
  const fbBadge = await guest.getByText(/Facebook/i).count();
  check(fbBadge > 0, 'feed-ul Facebook (facebook-posts.json) apare în listă');
  await guest.goto(BASE + '#/incarcare/' + load.id, { waitUntil: 'networkidle' });
  await guest.getByText(/Intră în cont ca să licitezi/).first().waitFor({ timeout: 15000 }).catch(() => {});
  check(await guest.getByText(/Intră în cont ca să licitezi/).count() > 0, 'vizitator: pe pagina încărcării i se cere contul pentru a licita');

  // 2. expeditorul s1 deschide pagina încărcării
  const login = async (page, key) => {
    await page.goto(BASE + '#/cont', { waitUntil: 'networkidle' });
    await page.fill('input[name=email]', cfg.users.find((x) => x.key === key).email);
    await page.fill('input[name=password]', cfg.password);
    await page.getByRole('button', { name: 'Intră în cont' }).last().click();
    await page.getByText('Contul meu').first().waitFor({ timeout: 15000 });
  };
  const ctxS = await browser.newContext(); const shipper = await ctxS.newPage(); shipper.on('pageerror', (e) => errors.push(e.message));
  await login(shipper, 's1');
  check(true, 'expeditor: autentificare email + parolă din UI');
  await shipper.goto(BASE + '#/incarcare/' + load.id, { waitUntil: 'networkidle' });
  await shipper.locator('.rt-live').waitFor({ timeout: 15000 }).catch(() => {});
  check(await shipper.locator('.rt-live').count() > 0, 'expeditor: indicatorul „● live” (Realtime abonat)');

  // 3. transportatorul c1 licitează din UI
  const ctxC = await browser.newContext(); const carrier = await ctxC.newPage(); carrier.on('pageerror', (e) => errors.push(e.message));
  await login(carrier, 'c1');
  await carrier.goto(BASE + '#/incarcare/' + load.id, { waitUntil: 'networkidle' });
  await carrier.fill('.bid-form input[inputmode=numeric]', '1250');
  const t0 = Date.now();
  await carrier.getByRole('button', { name: /Trimite oferta/ }).click();
  await carrier.getByText(/Oferta a fost trimisă/).waitFor({ timeout: 15000 });
  check(true, 'transportator: oferta 1250 € trimisă din UI');
  await shipper.locator('.bid-price', { hasText: '1.250' }).first().waitFor({ timeout: 15000 });
  check(true, `expeditor: oferta apare fără reîncărcare în ${Date.now() - t0} ms (Realtime)`);

  // 4. reconectare: expeditorul pierde rețeaua, între timp C2 licitează prin API, apoi revine online
  await ctxS.setOffline(true);
  const r = await c2.sb.rpc('place_bid', { p_load_id: load.id, p_price: 1200 });
  check(!r.error, 'C2 licitează 1200 € cât timp expeditorul e offline', r.error?.message);
  await new Promise((res) => setTimeout(res, 3000));
  await ctxS.setOffline(false);
  await shipper.evaluate(() => window.dispatchEvent(new Event('online')));
  const t1 = Date.now();
  await shipper.locator('.bid-price', { hasText: '1.200' }).first().waitFor({ timeout: 20000 });
  check(true, `după revenirea online pagina se resincronizează în ${Date.now() - t1} ms`);

  // 5. countdown după ora serverului: dispozitiv cu ceasul greșit (+2 h) vede totuși licitația deschisă
  const ctxSkew = await browser.newContext(); const skew = await ctxSkew.newPage();
  await skew.addInitScript(() => { const real = Date.now; const off = 2 * 3600e3; Date.now = () => real() + off; });
  await skew.goto(BASE + '#/incarcare/' + load.id, { waitUntil: 'networkidle' });
  await skew.waitForTimeout(1500);
  const cd = await skew.locator('.countdown').first().textContent();
  check(!/încheiată/i.test(cd || ''), `ceas dispozitiv decalat cu +2 h: cronometrul folosește ora serverului („${(cd || '').trim()}”)`);
  check(errors.length === 0, 'fără erori JavaScript în pagină', errors.slice(0, 3));
} finally {
  await browser.close();
  await s1.sb.rpc('set_load_status', { p_load_id: load.id, p_status: 'anulat' });
}
console.log(`\n${passes} verificări OK, ${failures} eșuate`);
process.exit(failures ? 1 : 0);
