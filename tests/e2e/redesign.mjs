// E2E pentru interfața nouă: panou, bursă (filtre / sortare / favorite), ofertă rapidă, pagina licitației,
// mobil 375 px, temă întunecată, PWA (manifest + service worker), verificări de accesibilitate de bază și capturi.
// Folosește înregistrare PUBLICĂ reală (bt-smoke-*@example.com, se șterg cu tests/live/cleanup-smoke.sql).
// Folosire: E2E_URL=https://.../ SHOTS=/workspace/bursa-screens node tests/e2e/redesign.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
import { chromium } from 'playwright-core';

const BASE = process.env.E2E_URL || 'https://calin555.github.io/bursa-transport/dev/';
const SHOTS = process.env.SHOTS || '';
const tag = 'r' + Date.now().toString(36);
const pw = 'Smk-' + crypto.randomBytes(9).toString('base64url');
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
const priceNum = (t) => { const m = String(t).replace(/\./g, '').match(/(\d+)\s*€/); return m ? Number(m[1]) : null; };
async function signUp(p, who, type, company) {
  await go(p, '#/cont');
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
// verificări a11y de bază (fără dependențe): butoane/linkuri cu nume accesibil, imagini cu alt, inputuri cu etichetă, un singur h1
async function a11y(p, label) {
  const r = await p.evaluate(() => {
    const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const name = (el) => (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '').trim();
    const btn = [...document.querySelectorAll('button, a[href], [role=button]')].filter(vis).filter((el) => !name(el) && !el.querySelector('img[alt]:not([alt=""])'));
    const img = [...document.querySelectorAll('img')].filter((i) => !i.hasAttribute('alt'));
    const inp = [...document.querySelectorAll('input:not([type=hidden]), select, textarea')].filter(vis).filter((el) => !(el.labels && el.labels.length) && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby'));
    const h1 = [...document.querySelectorAll('h1')].filter(vis).length;
    return { btn: btn.length, btnEx: btn.slice(0, 3).map((b) => b.outerHTML.slice(0, 80)), img: img.length, inp: inp.length, inpEx: inp.slice(0, 3).map((b) => b.outerHTML.slice(0, 80)), h1 };
  });
  check(r.btn === 0 && r.img === 0 && r.inp === 0 && r.h1 === 1, `a11y ${label}: butoane cu nume, imagini cu alt, câmpuri etichetate, un h1`, r.btn || r.img || r.inp || r.h1 !== 1 ? r : undefined);
}
async function contrast(p, label) {
  // contrast WCAG pentru textul principal și cel secundar (muted) pe fundalul cardului
  const r = await p.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    const hex = (v) => { v = v.trim(); if (v.startsWith('#')) { const n = v.length === 4 ? v.slice(1).split('').map((c) => c + c).join('') : v.slice(1); return [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16)); } return null; };
    const L = (rgb) => { const [r, g, b] = rgb.map((c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ratio = (a, b) => { const x = L(hex(a)), y = L(hex(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const g = (n) => cs.getPropertyValue(n);
    return { text: ratio(g('--text'), g('--surface')), muted: ratio(g('--muted'), g('--surface')), mutedBg: ratio(g('--muted'), g('--bg')), primaryBtn: ratio(g('--on-primary'), g('--primary')), link: ratio(g('--primary-text'), g('--surface')), red: ratio(g('--red'), g('--surface')), green: ratio(g('--green'), g('--surface')) };
  });
  const ok = r.text >= 7 && r.muted >= 4.5 && r.mutedBg >= 4.5 && r.primaryBtn >= 4.5 && r.link >= 4.5 && r.red >= 4.5 && r.green >= 4.5;
  check(ok, `contrast WCAG AA ${label}`, Object.fromEntries(Object.entries(r).map(([k, v]) => [k, +v.toFixed(2)])));
}
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false }); };

let loadId = null;
try {
  // ---------- vizitator, desktop ----------
  const G = await newPage();
  await step('panou: 4 KPI + secțiuni operaționale, fără hero', async () => {
    await go(G, '#/panou');
    await G.locator('.kpi').nth(3).waitFor({ timeout: 15000 });
    const kpis = await G.locator('.kpi').count();
    const hero = await G.locator('.hero, .steps').count();
    const secs = await G.getByRole('heading', { name: /Licitații care expiră curând|Încărcături recomandate|Activitate recentă|Statisticile mele/ }).count();
    return kpis === 4 && hero === 0 && secs === 4;
  });
  check(await G.locator('svg.lucide').count() > 10, 'icoane Lucide (SVG) prezente');
  check(!(await G.evaluate(() => /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(document.body.innerText))), 'fără emoji în interfață (în afara textului original al postărilor)');
  await a11y(G, 'panou');
  await contrast(G, 'temă luminoasă');

  await step('bursă: tabel desktop cu coloanele cerute', async () => {
    await go(G, '#/incarcaturi');
    await G.locator('table.dt tbody tr').nth(3).waitFor({ timeout: 15000 });
    const heads = (await G.locator('table.dt thead th').allInnerTexts()).join('|').toUpperCase();
    return ['ORIGINE', 'DESTINAȚIE', 'DISTANȚĂ', 'GREUTATE', 'VEHICUL', 'ÎNCĂRCARE', 'PREȚ CURENT', '€/KM', 'OFERTE', 'TIMP RĂMAS'].every((h) => heads.includes(h));
  });
  await a11y(G, 'bursă');
  await step('bursă: sortare după preț (header) – crescător, apoi descrescător', async () => {
    await G.locator('th button', { hasText: 'Preț curent' }).click();
    const asc = (await G.locator('table.dt tbody tr td:nth-child(8) b').allInnerTexts()).map(priceNum).filter((x) => x != null);
    await G.locator('th button', { hasText: 'Preț curent' }).click();
    const desc = (await G.locator('table.dt tbody tr td:nth-child(8) b').allInnerTexts()).map(priceNum).filter((x) => x != null);
    const sorted = (a, d) => a.every((v, i) => i === 0 || (d ? a[i - 1] >= v : a[i - 1] <= v));
    return asc.length > 2 && sorted(asc) && sorted(desc, true);
  });
  await step('bursă: sortare după distanță', async () => {
    await G.locator('th button', { hasText: 'Distanță' }).click();
    const km = (await G.locator('table.dt tbody tr td:nth-child(4)').allInnerTexts()).map((t) => parseInt(t, 10)).filter((x) => !Number.isNaN(x));
    return km.length > 2 && km.every((v, i) => i === 0 || km[i - 1] <= v);
  });
  await step('bursă: filtru tip vehicul = Prelată', async () => {
    const before = await G.locator('table.dt tbody tr').count();
    await G.getByRole('button', { name: /Filtre/ }).click();
    await G.getByLabel('Tip vehicul').selectOption('prelata');
    const veh = await G.locator('table.dt tbody tr td:nth-child(6)').allInnerTexts();
    return veh.length > 0 && veh.length < before && veh.every((v) => v.trim() === 'Prelată');
  });
  await step('bursă: filtru țară de încărcare + resetare', async () => {
    await G.getByRole('button', { name: /Resetează filtrele/ }).first().click();
    await G.getByLabel('Țara de încărcare').selectOption('RO');
    const n = await G.locator('table.dt tbody tr').count();
    const flags = await G.locator('table.dt tbody tr td:nth-child(2) img.flag').evaluateAll((a) => a.map((i) => i.alt));
    await G.getByRole('button', { name: /Resetează filtrele/ }).first().click();
    return n > 0 && flags.every((f) => f === 'România');
  });
  await step('bursă: steaguri SVG (nu emoji)', async () => (await G.locator('table.dt img.flag[src^="data:image/svg+xml"]').count()) > 3);
  await step('bursă: favorite + filtru „Favorite”', async () => {
    await G.locator('table.dt tbody tr').first().locator('.fav-btn').click();
    await G.getByRole('button', { name: /Favorite \(1\)/ }).click();
    const n = await G.locator('table.dt tbody tr').count();
    await G.getByRole('button', { name: /Favorite \(1\)/ }).click();
    return n === 1;
  });
  await step('bursă: hartă Leaflet + OSM (fără cheie) cu linii estimate', async () => {
    await G.getByRole('button', { name: 'Hartă' }).click();
    await G.locator('.leaflet-container .leaflet-tile-loaded').first().waitFor({ timeout: 15000 });
    const lines = await G.locator('.leaflet-overlay-pane path').count();
    const note = await G.getByText(/distanță estimată/).count();
    return lines > 3 && note > 0;
  });

  await step('pagina licitației: rută + hartă, countdown server, cea mai bună ofertă, calculator', async () => {
    await go(G, '#/incarcaturi');
    await G.locator('th button', { hasText: 'Oferte' }).click();
    await G.locator('th button', { hasText: 'Oferte' }).click();
    await G.locator('table.dt tbody tr').first().click();
    await G.waitForURL(/#\/incarcare\//);
    await G.locator('.timer .big').waitFor({ timeout: 15000 });
    await G.locator('.leaflet-container').waitFor({ timeout: 15000 });
    const best = await G.locator('.auction-stats .best b').innerText();
    await G.getByLabel('Taxe drum total (EUR)').fill('100');
    const margin = await G.locator('.calc .result').innerText();
    return /€/.test(best) && /Marjă estimată/.test(margin) && /Prag de rentabilitate/.test(margin);
  });
  await a11y(G, 'licitație');

  // ---------- temă întunecată ----------
  await step('temă întunecată: comutator + persistă după reîncărcare', async () => {
    await go(G, '#/panou');
    await G.locator('.theme-toggle').click();
    const t1 = await G.evaluate(() => document.documentElement.dataset.theme);
    await G.reload({ waitUntil: 'networkidle' });
    const t2 = await G.evaluate(() => document.documentElement.dataset.theme);
    const bg = await G.evaluate(() => getComputedStyle(document.body).backgroundColor);
    return t1 === 'dark' && t2 === 'dark' && bg !== 'rgb(245, 246, 248)';
  });
  await contrast(G, 'temă întunecată');
  await G.locator('.theme-toggle').click();
  const D = await newPage({ colorScheme: 'dark' });
  await step('temă: respectă prefers-color-scheme: dark fără preferință salvată', async () => { await go(D, '#/panou'); return (await D.evaluate(() => document.documentElement.dataset.theme)) === 'dark'; });

  // ---------- PWA ----------
  await step('PWA: manifest valid (nume, start_url/scope relative, iconițe 192/512/maskable)', async () => {
    const href = await G.locator('link[rel=manifest]').getAttribute('href');
    const url = new URL(href, BASE).href;
    const m = await (await fetch(url)).json();
    const sizes = m.icons.map((i) => i.sizes + ':' + (i.purpose || 'any'));
    const icon = await fetch(new URL(m.icons[0].src, url).href);
    return m.name === 'Bursa Transport' && m.start_url === './' && m.scope === './' && m.display === 'standalone' && sizes.includes('192x192:any') && sizes.includes('512x512:any') && sizes.includes('512x512:maskable') && icon.ok && url.startsWith(BASE);
  });
  await step('PWA: service worker activ, cu scope = base path', async () => {
    const scope = await G.evaluate(async () => { const r = await Promise.race([navigator.serviceWorker.ready, new Promise((res) => setTimeout(() => res(null), 10000))]); return r && r.active ? r.scope : null; });
    return scope === BASE;
  });

  // ---------- mobil 375 px ----------
  const M = await newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await step('mobil 375: bottom nav (Panou, Licitații, Curse, Mesaje, Cont), fără sidebar', async () => {
    await go(M, '#/panou');
    const labels = (await M.locator('.bottom-nav button').allInnerTexts()).map((s) => s.trim());
    const side = await M.locator('.sidebar').isVisible();
    return JSON.stringify(labels) === JSON.stringify(['Panou', 'Licitații', 'Curse', 'Mesaje', 'Cont']) && !side;
  });
  await step('mobil 375: fără scroll orizontal pe panou și bursă', async () => {
    const w1 = await M.evaluate(() => document.documentElement.scrollWidth);
    await M.locator('.bottom-nav button', { hasText: 'Licitații' }).click();
    await M.locator('.lcard').nth(2).waitFor({ timeout: 15000 });
    const w2 = await M.evaluate(() => document.documentElement.scrollWidth);
    return w1 <= 376 && w2 <= 376;
  });
  await step('mobil 375: carduri compacte în loc de tabel', async () => !(await M.locator('table.dt').isVisible()) && (await M.locator('.lcard').count()) > 3);
  await step('mobil 375: bara de licitare fixă pe pagina licitației', async () => {
    await M.locator('.lcard').first().click();
    await M.locator('.mobile-bidbar').waitFor({ timeout: 15000 });
    await M.mouse.wheel(0, 3000); await M.waitForTimeout(300);
    const box = await M.locator('.mobile-bidbar').boundingBox();
    return box && box.y + box.height <= 812 && box.y > 600;
  });
  await step('mobil 375: meniul complet din butonul de meniu', async () => {
    await M.getByRole('button', { name: 'Deschide meniul' }).click();
    const ok = await M.locator('.sidebar').getByRole('button', { name: 'Camioane libere' }).isVisible();
    await M.getByRole('button', { name: 'Închide meniul' }).click();
    return ok;
  });

  // ---------- ofertă rapidă (conturi publice noi) ----------
  const S = await newPage();
  await step('cont nou expeditor + firmă', () => signUp(S, 'exp', 'shipper', `Smoke Exp ${tag} SRL`));
  await step('expeditor: publică o licitație Arad → Linz din formular', async () => {
    await go(S, '#/adauga-incarcare');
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
    loadId = S.url().split('/').pop();
  });
  const C = await newPage();
  await step('cont nou transportator + firmă', () => signUp(C, 'car', 'carrier', `Smoke Trans ${tag} SRL`));
  await step('ofertă rapidă din bursă (popover) → confirmare', async () => {
    await go(C, '#/incarcaturi');
    await C.locator('input[type=search]').fill('Arad Linz');
    const row = C.locator(`table.dt tbody tr[data-id="${loadId}"]`);
    await row.getByRole('button', { name: 'Licitează' }).click();
    await C.getByLabel('Preț ofertă EUR').fill('1150');
    await C.locator('.qb-pop').getByRole('button', { name: 'Trimite' }).click();
    await C.getByText(/Oferta de 1\.150 € a fost trimisă/).waitFor({ timeout: 15000 });
  });
  await step('bursa se actualizează: 1 ofertă, preț 1.150 €', async () => {
    const row = C.locator(`table.dt tbody tr[data-id="${loadId}"]`);
    await row.locator('td:nth-child(8) b', { hasText: '1.150' }).waitFor({ timeout: 15000 });
    return (await row.locator('td:nth-child(10)').innerText()).trim() === '1';
  });
  await step('expeditorul vede oferta live pe pagina licitației + graficul', async () => {
    await S.locator('.bid-price', { hasText: '1.150' }).first().waitFor({ timeout: 15000 });
    await S.locator('svg.chart').waitFor({ timeout: 15000 });
  });
  await step('mesaje: pagina se încarcă pentru firmă', async () => { await go(S, '#/mesaje'); await S.getByRole('heading', { name: 'Mesaje' }).waitFor(); });
  await step('ajutor: explicațiile mutate din panou', async () => { await go(S, '#/ajutor'); return (await S.getByText('Ce este o licitație inversă?').count()) === 1; });

  // ---------- capturi (transportator autentificat) ----------
  if (SHOTS) {
    const ids = await C.evaluate(() => null);
    const pages = [['dashboard', '#/panou'], ['board', '#/incarcaturi'], ['auction', process.env.AUCTION_HASH || '#/incarcare/23deff05-283a-5d4b-a0df-2707ff6f957c'], ['company', process.env.COMPANY_HASH || '#/firma/7db9cea8-f5e4-50d2-ac20-ff8d3069cf1d']];
    for (const [variant, opts] of [['desktop-light', { viewport: { width: 1440, height: 900 }, colorScheme: 'light' }], ['desktop-dark', { viewport: { width: 1440, height: 900 }, colorScheme: 'dark' }], ['mobile-light', { viewport: { width: 390, height: 844 }, colorScheme: 'light', isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]]) {
      const ctx = await browser.newContext({ ...opts, storageState: await C.context().storageState() });
      const p = await ctx.newPage();
      p.on('pageerror', (e) => errors.push(e.message));
      for (const [name, hash] of pages) {
        await p.goto(BASE + hash, { waitUntil: 'networkidle' });
        await p.waitForTimeout(name === 'auction' || name === 'board' ? 2500 : 1500);
        await shot(p, `${name}-${variant}`);
      }
      await ctx.close();
    }
    void ids;
    // capturi suplimentare (desktop luminos, pagină întreagă) pentru celelalte pagini
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', storageState: await C.context().storageState() });
    const p = await ctx.newPage();
    for (const [name, hash] of [['auction-full', pages[2][1]], ['mine', '#/activitatea-mea'], ['add-truck', '#/adauga-camion'], ['trucks', '#/camioane'], ['import', '#/import-facebook'], ['messages', '#/mesaje'], ['help', '#/ajutor'], ['account', '#/cont']]) {
      await p.goto(BASE + hash, { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
      await p.screenshot({ path: `${SHOTS}/extra-${name}.png`, fullPage: true });
    }
    await ctx.close();
    console.log(`     capturi salvate în ${SHOTS}`);
  }
  check(errors.length === 0, 'fără erori JavaScript', errors.slice(0, 3));
} catch (e) { check(false, 'eroare neprevăzută', e.message); } finally { await browser.close(); }
console.log(`\n${passes} OK, ${failures} eșuate · emailuri: bt-smoke-*-${tag}@example.com · încărcare ${loadId}`);
process.exit(failures ? 1 : 0);
