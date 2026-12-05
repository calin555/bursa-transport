// E2E mesagerie privată + schimbare parolă, cu 3 conturi publice reale în contexte de browser separate:
// expeditor (S), transportator (C) și o firmă străină (O). Conturile bt-smoke-*@example.com se șterg cu tests/live/cleanup-smoke.sql.
// Folosire: E2E_URL=https://.../ SHOTS=/workspace/bursa-screens node tests/e2e/messaging.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
import { chromium } from 'playwright-core';

const BASE = process.env.E2E_URL || 'https://calin555.github.io/bursa-transport/dev/';
const SHOTS = process.env.SHOTS || '';
const tag = 'm' + Date.now().toString(36);
const pw = 'Smk-' + crypto.randomBytes(9).toString('base64url');
const pw2 = 'Nou-' + crypto.randomBytes(12).toString('base64url') + '!7';
let failures = 0, passes = 0;
const check = (c, m, x) => { if (c) passes++; else failures++; console.log(`${c ? 'ok  ' : 'FAIL'} ${m}${x !== undefined ? ' → ' + JSON.stringify(x) : ''}`); };
const step = async (m, fn) => { try { const r = await fn(); check(r !== false, m, r === false ? 'false' : undefined); } catch (e) { check(false, m, String(e.message).split('\n')[0]); } };
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
async function newPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', ...opts });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  return p;
}
const go = async (p, hash) => { await p.goto(BASE + hash, { waitUntil: 'networkidle' }); await p.waitForTimeout(400); };
const email = (who) => `bt-smoke-${who}-${tag}@example.com`;
async function signUp(p, who, type, company) {
  await go(p, '#/cont');
  await p.getByRole('tab', { name: 'Cont nou' }).click();
  await p.fill('input[name=email]', email(who));
  await p.fill('input[name=password]', pw);
  await p.getByRole('button', { name: 'Creează cont' }).click();
  await p.getByRole('heading', { name: 'Înregistrează firma' }).waitFor({ timeout: 20000 });
  await p.locator(`input[name=type][value=${type}]`).check();
  await p.fill('input[name=company]', company);
  await p.fill('input[name=city]', 'Oradea');
  await p.fill('input[name=phone]', '+40 700 555 ' + String(100 + Math.floor(Math.random() * 800)));
  await p.fill('input[name=contact]', 'Smoke ' + who);
  await p.locator('form button.btn.primary', { hasText: 'Înregistrează firma' }).click();
  await p.getByText(/Firma a fost înregistrată/).waitFor({ timeout: 20000 });
}
const shot = async (p, name, full = false) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: full }); };
const mobile = { viewport: { width: 390, height: 844 }, colorScheme: 'light', isMobile: true, hasTouch: true, deviceScaleFactor: 2 };

let loadId = null, convId = null;
try {
  const S = await newPage();
  await step('cont nou expeditor + firmă', () => signUp(S, 'pmexp', 'shipper', `Smoke PM Exp ${tag} SRL`));
  await step('expeditor: publică o licitație Oradea → Graz', async () => {
    await go(S, '#/adauga-incarcare');
    const f = (legend) => S.locator('fieldset', { has: S.locator('legend', { hasText: legend }) });
    await f('Încărcare').getByLabel(/Oraș/).fill('Oradea');
    await f('Încărcare').locator('input[type=date]').fill(new Date(Date.now() + 2 * 86400e3).toISOString().slice(0, 10));
    await f('Descărcare').getByLabel(/Oraș/).fill('Graz');
    await f('Descărcare').locator('select').first().selectOption('AT');
    await S.getByLabel(/Greutate/).fill('10');
    await S.getByLabel(/Tip vehicul/).selectOption('prelata');
    await S.getByLabel(/Persoană de contact/).fill('Smoke PM');
    await S.getByLabel(/^Telefon/).fill('+40 700 555 401');
    await S.getByRole('button', { name: 'Publică anunțul' }).click();
    await S.waitForURL(/#\/incarcare\/[0-9a-f-]{36}/, { timeout: 20000 });
    loadId = S.url().split('/').pop();
  });
  await go(S, '#/panou');

  const C = await newPage();
  await step('cont nou transportator + firmă', () => signUp(C, 'pmcar', 'carrier', `Smoke PM Trans ${tag} SRL`));
  await step('transportator: „Mesaj privat către expeditor” deschide conversația', async () => {
    await go(C, '#/incarcare/' + loadId);
    await C.getByRole('button', { name: 'Mesaj privat către expeditor' }).click();
    await C.waitForURL(/#\/mesaje\/[0-9a-f-]{36}/, { timeout: 15000 });
    convId = C.url().split('/').pop();
    await C.locator('.dm-thread').waitFor();
  });
  await step('avertisment: datele de contact rămân ascunse până la atribuire', async () => (await C.locator('.dm-notice').innerText()).includes('rămân ascunse până la atribuirea cursei'));
  await step('pe pagina încărcării, telefonul expeditorului nu e afișat transportatorului', async () => {
    const p = await C.context().newPage(); await p.goto(BASE + '#/incarcare/' + loadId, { waitUntil: 'networkidle' }); await p.waitForTimeout(800);
    const has = (await p.content()).includes('700 555 401'); await p.close(); return !has;
  });
  await step('transportatorul trimite un mesaj (apare în conversație)', async () => {
    await C.fill('#dm-text', 'Bună ziua, marfa e paletizată? Putem încărca joi.');
    await C.getByRole('button', { name: 'Trimite mesajul' }).click();
    await C.locator('.dm-row.mine', { hasText: 'marfa e paletizată' }).waitFor({ timeout: 15000 });
  });
  await step('expeditorul primește live insigna de necitite în meniul lateral (fără reîncărcare)', async () => {
    await S.locator('.sidebar .nav-item .count.alert-count', { hasText: '1' }).waitFor({ timeout: 20000 });
  });
  await step('expeditorul vede conversația necitită în Mesaje și o deschide', async () => {
    await S.locator('.sidebar').getByRole('button', { name: /Mesaje/ }).click();
    const item = S.locator(`.conv-item[data-conv="${convId}"]`);
    await item.waitFor({ timeout: 15000 });
    const unread = await item.locator('.unread-pill').count();
    await item.click();
    await S.locator('.dm-row:not(.mine)', { hasText: 'marfa e paletizată' }).waitFor({ timeout: 15000 });
    return unread === 1;
  });
  await step('după deschidere insigna dispare', async () => { await S.locator('.sidebar .nav-item .count.alert-count').waitFor({ state: 'detached', timeout: 15000 }); });
  await step('expeditorul răspunde; transportatorul primește live în conversația deschisă', async () => {
    await S.fill('#dm-text', 'Da, 18 paleți europeni. Joi e perfect.');
    await S.keyboard.press('Enter');
    await S.locator('.dm-row.mine', { hasText: '18 paleți' }).waitFor({ timeout: 15000 });
    await C.locator('.dm-row:not(.mine)', { hasText: '18 paleți' }).waitFor({ timeout: 20000 });
  });
  await step('XSS în mesaj: respins de server, nu apare în conversație', async () => {
    await C.fill('#dm-text', '<script>alert(1)</script>');
    await C.getByRole('button', { name: 'Trimite mesajul' }).click();
    await C.locator('.dm-compose .alert.error-alert').waitFor({ timeout: 15000 });
    return (await C.locator('.dm-row', { hasText: 'alert(1)' }).count()) === 0;
  });

  const O = await newPage();
  await step('cont nou firmă străină', () => signUp(O, 'pmout', 'carrier', `Smoke PM Strain ${tag} SRL`));
  await step('firma străină nu poate deschide conversația (link direct)', async () => {
    await go(O, '#/mesaje/' + convId);
    await O.getByText('Conversație indisponibilă').waitFor({ timeout: 15000 });
    return (await O.locator('.dm-row').count()) === 0;
  });

  // mobil: insigna din bara de jos + capturi
  const SM = await (async () => { const ctx = await browser.newContext({ ...mobile, storageState: await S.context().storageState() }); const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); return p; })();
  await go(SM, '#/panou');
  await step('mobil: insigna de necitite apare live în bara de jos', async () => {
    await C.fill('#dm-text', 'Perfect, vă trimit oferta în licitație.');
    await C.getByRole('button', { name: 'Trimite mesajul' }).click();
    await SM.locator('.bottom-nav .bn-badge').waitFor({ timeout: 20000 });
  });
  await step('mobil: listă și fir pe rând, compunerea deasupra barei de jos, insigna dispare după citire', async () => {
    await SM.locator('.bottom-nav').getByRole('button', { name: /Mesaje/ }).click();
    await SM.locator(`.conv-item[data-conv="${convId}"]`).waitFor({ timeout: 15000 });
    await SM.waitForTimeout(600);
    await shot(SM, 'messages-mobile-list-light');
    await SM.locator(`.conv-item[data-conv="${convId}"]`).click();
    await SM.locator('.dm-row', { hasText: 'oferta în licitație' }).waitFor({ timeout: 15000 });
    await SM.locator('.bottom-nav .bn-badge').waitFor({ state: 'detached', timeout: 15000 });
    const composer = await SM.locator('.dm-compose button.btn.primary').boundingBox();
    const nav = await SM.locator('.bottom-nav').boundingBox();
    const composerVisible = composer && nav && composer.y + composer.height <= nav.y + 1;
    const listHidden = !(await SM.locator('.dm-list').isVisible());
    const overflow = await SM.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    await SM.waitForTimeout(500);
    await shot(SM, 'messages-mobile-light');
    return listHidden && !overflow && composerVisible ? true : (console.log({ listHidden, overflow, composer, nav }), false);
  });
  if (SHOTS) {
    await S.reload({ waitUntil: 'networkidle' }); await S.waitForTimeout(1500);
    await shot(S, 'messages-desktop-light');
    const D = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark', storageState: await S.context().storageState() });
    const dp = await D.newPage(); await dp.goto(BASE + '#/mesaje/' + convId, { waitUntil: 'networkidle' }); await dp.waitForTimeout(1500);
    await shot(dp, 'messages-desktop-dark'); await D.close();
  }

  // schimbare parolă (cont transportator de test; NU contul administratorului)
  await step('Cont: parola actuală greșită → refuz', async () => {
    await go(C, '#/cont');
    await C.getByRole('button', { name: 'Schimbă parola' }).click();
    await C.fill('input[name=current-password]', 'gresit-' + pw);
    await C.fill('input[name=new-password]', pw2);
    await C.fill('input[name=confirm-password]', pw2);
    await C.locator('[data-testid=password-card] form button.btn.primary').click();
    await C.getByText('Parola actuală nu este corectă.').waitFor({ timeout: 15000 });
  });
  await step('Cont: indicator de putere + parolă sub 10 caractere refuzată', async () => {
    await C.fill('input[name=current-password]', pw);
    await C.fill('input[name=new-password]', 'scurta1');
    const weak = (await C.locator('.pw-strength').innerText()).includes('Prea scurtă');
    await C.fill('input[name=new-password]', pw2);
    const strong = (await C.locator('.pw-strength').innerText()).includes('Puternică');
    return weak && strong;
  });
  await step('Cont: confirmarea diferită e semnalată', async () => {
    await C.fill('input[name=confirm-password]', pw2 + 'x');
    return (await C.getByText('Parolele nu coincid.').count()) === 1;
  });
  await step('Cont: parola schimbată cu succes', async () => {
    await C.fill('input[name=confirm-password]', pw2);
    if (SHOTS) await C.locator('[data-testid=password-card]').screenshot({ path: `${SHOTS}/account-password-light.png` });
    await C.locator('[data-testid=password-card] form button.btn.primary').click();
    await C.getByText('Parola a fost schimbată').waitFor({ timeout: 15000 });
  });
  await step('după ieșire: parola veche nu mai merge, cea nouă da', async () => {
    const dbg = async (e, n) => { await C.screenshot({ path: `/tmp/pm-debug-${n}.png` }); throw e; };
    await C.locator('button.btn.danger', { hasText: 'Ieși din cont' }).click();
    await C.locator('.kpi').first().waitFor({ timeout: 15000 }).catch((e) => dbg(e, 1));
    await go(C, '#/cont');
    await C.locator('input[name=email]').waitFor({ timeout: 15000 }).catch((e) => dbg(e, 2));
    await C.fill('input[name=email]', email('pmcar')); await C.fill('input[name=password]', pw);
    await C.locator('form button.btn.primary', { hasText: 'Intră în cont' }).click();
    await C.getByText('Email sau parolă greșită.').waitFor({ timeout: 15000 }).catch((e) => dbg(e, 3));
    await C.fill('input[name=password]', pw2);
    await C.locator('form button.btn.primary', { hasText: 'Intră în cont' }).click();
    await C.getByRole('heading', { name: 'Contul meu' }).waitFor({ timeout: 15000 }).catch((e) => dbg(e, 4));
  });
  await step('„Ai uitat parola?” deschide formularul de resetare', async () => {
    const G = await newPage(); await go(G, '#/cont');
    await G.getByRole('button', { name: 'Ai uitat parola?' }).click();
    const ok = await G.getByRole('button', { name: 'Trimite-mi linkul de resetare' }).isVisible() && (await G.locator('input[name=password]').count()) === 0;
    if (SHOTS) await shot(G, 'account-forgot-light');
    await G.context().close(); return ok;
  });
  check(errors.length === 0, 'fără erori JavaScript', errors.slice(0, 3));
} catch (e) { check(false, 'eroare neprevăzută', e.message); } finally { await browser.close(); }
console.log(`\n${passes} OK, ${failures} eșuate · emailuri: bt-smoke-*-${tag}@example.com · încărcare ${loadId} · conversație ${convId}`);
process.exit(failures ? 1 : 0);
