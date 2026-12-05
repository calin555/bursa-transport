// Smoke test pe site-ul publicat, cu înregistrare PUBLICĂ reală (fără conturi create prin SQL):
// vizitator + feed Facebook → cont nou expeditor + firmă → publică încărcare din formular → cont nou transportator
// + firmă → ofertă din UI → expeditorul vede oferta live. Conturile au emailuri bt-smoke-*@example.com
// (se șterg apoi cu tests/live/cleanup-smoke.sql). Folosire: E2E_URL=https://.../ node tests/e2e/public-smoke.mjs
import crypto from 'node:crypto';
import { chromium } from 'playwright-core';

const BASE = process.env.E2E_URL || 'https://calin555.github.io/bursa-transport/';
const tag = Date.now().toString(36);
const pw = 'Smk-' + crypto.randomBytes(9).toString('base64url');
let failures = 0, passes = 0;
const check = (c, m, x) => { if (c) passes++; else failures++; console.log(`${c ? 'ok  ' : 'FAIL'} ${m}${x !== undefined ? ' → ' + JSON.stringify(x) : ''}`); };
const step = async (m, fn) => { try { await fn(); check(true, m); } catch (e) { check(false, m, String(e.message).split('\n')[0]); throw e; } };

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const page = async () => { const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); return p; };
async function signUp(p, who, type, company) {
  await p.goto(BASE + '#/cont', { waitUntil: 'networkidle' });
  await p.getByRole('tab', { name: 'Cont nou' }).click();
  await p.fill('input[name=email]', `bt-smoke-${who}-${tag}@example.com`);
  await p.fill('input[name=password]', pw);
  await p.getByRole('button', { name: 'Creează cont' }).click();
  await p.getByRole('heading', { name: 'Înregistrează firma' }).waitFor({ timeout: 20000 });
  await p.locator(`input[name=type][value=${type}]`).check();
  await p.fill('input[name=company]', company);
  await p.fill('input[name=city]', 'Cluj-Napoca');
  await p.fill('input[name=phone]', '+40 700 123 ' + (type === 'shipper' ? '401' : '402'));
  await p.fill('input[name=contact]', 'Smoke ' + who);
  await p.locator('form button.btn.primary', { hasText: 'Înregistrează firma' }).click();
  await p.getByText(/Firma a fost înregistrată/).waitFor({ timeout: 20000 });
}
let loadUrl = null;
try {
  const guest = await page();
  await step('vizitator: lista de încărcături se încarcă', async () => {
    await guest.goto(BASE + '#/incarcaturi', { waitUntil: 'networkidle' });
    await guest.locator('table.dt tbody tr').nth(3).waitFor({ timeout: 15000 });
  });
  check(await guest.getByText(/Facebook/i).count() > 0, 'feed-ul Facebook apare în listă');

  const S = await page();
  await step('înregistrare publică: cont nou expeditor (fără confirmare email) + firmă', () => signUp(S, 'exp', 'shipper', `Smoke Exp ${tag} SRL`));
  await step('expeditor: publică o încărcare (licitație) din formular', async () => {
    await S.goto(BASE + '#/adauga-incarcare', { waitUntil: 'networkidle' });
    const f = (legend) => S.locator('fieldset', { has: S.locator('legend', { hasText: legend }) });
    await f('Încărcare').getByLabel(/Oraș/).fill('Arad');
    await f('Încărcare').locator('input[type=date]').fill(new Date(Date.now() + 2 * 86400e3).toISOString().slice(0, 10));
    await f('Descărcare').getByLabel(/Oraș/).fill('Linz');
    await f('Descărcare').locator('select').first().selectOption('AT');
    await S.getByLabel(/Greutate/).fill('12');
    await S.getByLabel(/Tip vehicul/).selectOption('prelata');
    await S.getByLabel(/Persoană de contact/).fill('Smoke Exp');
    await S.getByLabel(/^Telefon/).fill('+40 700 123 401');
    await S.getByRole('button', { name: 'Publică anunțul' }).click();
    await S.waitForURL(/#\/incarcare\/[0-9a-f-]{36}/, { timeout: 20000 });
    loadUrl = S.url();
  });
  await S.locator('.rt-live').waitFor({ timeout: 15000 }).catch(() => {});
  check(await S.locator('.rt-live').count() > 0, 'expeditor: Realtime abonat („● live”)');

  const C = await page();
  await step('înregistrare publică: cont nou transportator + firmă', () => signUp(C, 'car', 'carrier', `Smoke Trans ${tag} SRL`));
  const t0 = Date.now();
  await step('transportator: trimite oferta 1100 € din UI', async () => {
    await C.goto(loadUrl.replace(/^.*#/, BASE + '#'), { waitUntil: 'networkidle' });
    await C.fill('.bid-form input[inputmode=numeric]', '1100');
    await C.getByRole('button', { name: /Trimite oferta/ }).click();
    await C.getByText(/Oferta a fost trimisă/).waitFor({ timeout: 15000 });
  });
  await step('expeditor: vede oferta fără reîncărcare (live)', async () => {
    await S.locator('.bid-price', { hasText: '1.100' }).first().waitFor({ timeout: 15000 });
  });
  console.log(`     (ofertă → afișată la expeditor în ${Date.now() - t0} ms)`);
  await step('logout + login cu parola contului nou', async () => {
    await C.goto(BASE + '#/cont', { waitUntil: 'networkidle' });
    await C.getByRole('button', { name: 'Ieși din cont' }).click();
    await C.getByText(/Ai ieșit din cont/).waitFor({ timeout: 10000 });
    await C.goto(BASE + '#/cont', { waitUntil: 'networkidle' });
    await C.getByRole('heading', { name: 'Intră în cont' }).waitFor({ timeout: 10000 });
    await C.fill('input[name=email]', `bt-smoke-car-${tag}@example.com`);
    await C.fill('input[name=password]', pw);
    await C.getByRole('button', { name: 'Intră în cont' }).last().click();
    await C.getByText('Contul meu').first().waitFor({ timeout: 15000 });
  });
  check(errors.length === 0, 'fără erori JavaScript', errors.slice(0, 3));
} catch { /* raportat deja */ } finally { await browser.close(); }
console.log(`\n${passes} OK, ${failures} eșuate · emailuri: bt-smoke-*-${tag}@example.com`);
process.exit(failures ? 1 : 0);
