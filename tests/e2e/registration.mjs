// E2E: înregistrare în 3 etape pe site-ul real (Supabase real).
//  • ecranul „Creează cont gratuit” pe mobil 375 px, cronometrat (țintă ≤ 60 s, cu tastare realistă)
//  • autocompletare CUI LIVE din ANAF cu un CUI public (14399840) – fără a crea cont pentru firma reală
//  • acțiuni comerciale blocate înainte de aprobare (UI + direct pe API: P0403), permise după aprobarea adminului
//  • contact ascuns înainte de activare, vizibil după
//  • OCR pe o imagine-exemplu (poliță CMR de test) → câmpuri marcate „extras automat – verifică”
//  • IBAN: validare + status „neverificat”
// Conturi: bt-smoke-*@example.com (+ adminul de test din E2E_ADMIN_*), șterse cu tests/live/cleanup-smoke.sql.
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { adminApprove, fakeCui, wizardSignUp } from './lib/onboard.mjs';

const BASE = process.env.E2E_URL || 'https://calin555.github.io/bursa-transport/dev/';
const SHOTS = process.env.SHOTS || '';
const SB_URL = 'https://svvjzzumhnapeizgszdh.supabase.co';
const tag = 'r' + Date.now().toString(36);
const email = (who) => `bt-smoke-${who}-${tag}@example.com`;
let failures = 0, passes = 0;
const metrics = {};
const check = (c, m, x) => { if (c) passes++; else failures++; console.log(`${c ? 'ok  ' : 'FAIL'} ${m}${x !== undefined ? ' → ' + JSON.stringify(x) : ''}`); };
const step = async (m, fn) => { try { const r = await fn(); check(r !== false, m, r === false ? 'false' : (typeof r === 'string' || typeof r === 'number') ? r : undefined); } catch (e) { check(false, m, String(e.message).split('\n')[0]); } };
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const shot = async (p, name, full = false) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: full }); };

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const mobile = { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
async function newPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, colorScheme: 'light', ...opts });
  await ctx.addInitScript(() => { try { localStorage.setItem('bt:storage-notice', '1'); } catch { /* */ } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  return p;
}
const go = async (p, hash) => { await p.goto(BASE + hash, { waitUntil: 'networkidle' }); await p.waitForTimeout(500); };
// apel direct pe API cu sesiunea utilizatorului din browser (ocolește interfața) → verifică blocarea pe server
async function rawRpc(p, fn, args) {
  return p.evaluate(async ({ url, fn, args }) => {
    const k = Object.keys(localStorage).find((x) => /^sb-.*-auth-token$/.test(x));
    const tok = JSON.parse(localStorage.getItem(k)).access_token;
    const key = document.querySelector('meta[name=sb-key]')?.content;
    const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok, apikey: key || 'sb_publishable_SjMLrvcBFnZRyS9ixbvhFA_QGX2Eh-c' }, body: JSON.stringify(args) });
    return { status: r.status, body: await r.json().catch(() => null) };
  }, { url: SB_URL, fn, args });
}

let loadId = null, contactLoadId = null;
try {
  // ---------- etapa 1: ecranul nou, pe mobil ----------
  const G = await newPage({ ...mobile, colorScheme: 'light' });
  await step('ecran „Creează cont gratuit”: CUI e primul câmp, tipul de cont e segmentat', async () => {
    await go(G, '#/inregistrare');
    await G.getByRole('heading', { name: 'Creează cont gratuit' }).waitFor();
    const sub = await G.getByText('Intră pe piața transporturilor în 60 de secunde').count();
    const firstInput = await G.locator('.su-form input').first().getAttribute('name');
    const radios = await G.getByRole('radio').allInnerTexts();
    await shot(G, 'signup-mobile-light');
    return sub === 1 && firstInput === 'cui' && radios.join('|') === 'Transportator|Expeditor|Casă de expediții';
  });
  await step('CUI cu cifră de control greșită: fără bifă și fără căutare', async () => {
    await G.fill('input[name=cui]', '14399841'); await G.waitForTimeout(900);
    return (await G.locator('.su-input.ok').count()) === 0 && (await G.locator('[data-testid=autofill-card]').count()) === 0;
  });
  await step('autocompletare LIVE din ANAF (CUI public 14399840): denumire, localitate, statut fiscal', async () => {
    await G.fill('input[name=cui]', 'RO14399840');
    const sk = await G.locator('[data-testid=autofill-loading]').waitFor({ timeout: 3000 }).then(() => true, () => false);
    await G.locator('[data-testid=autofill-card]').waitFor({ timeout: 25000 });
    const name = await G.getByTestId('autofill-name').innerText();
    const st = await G.getByTestId('autofill-status').innerText();
    const card = await G.locator('[data-testid=autofill-card]').innerText();
    await shot(G, 'signup-autofill-anaf-mobile');
    metrics.autofill = { name, status: st, skeleton: sk };
    return name.includes('DANTE INTERNATIONAL') && /TVA/.test(st) && /ANAF/.test(card) && (await G.locator('.su-input.ok').count()) === 1;
  });
  await step('prefix TVA străin → țara dedusă automat (DE), căutare VIES', async () => {
    await G.fill('input[name=cui]', 'DE811569869');
    await G.getByText('Germania').first().waitFor({ timeout: 5000 });
    await G.locator('[data-testid=autofill-card], [data-testid=autofill-manual]').first().waitFor({ timeout: 25000 });
    return (await G.locator('.su-country').innerText()).includes('din prefixul TVA');
  });
  await step('CUI inexistent → mesaj clar + completare manuală a denumirii', async () => {
    await G.fill('input[name=cui]', fakeCui());
    await G.locator('[data-testid=autofill-manual]').waitFor({ timeout: 25000 });
    await shot(G, 'signup-manual-fallback-mobile');
    return (await G.locator('input[name=company]').count()) === 1;
  });
  await G.context().close();   // nu se creează niciun cont pentru firma reală

  const Gd = await newPage({ ...mobile, colorScheme: 'dark' });
  await go(Gd, '#/inregistrare'); await Gd.fill('input[name=cui]', '14399840');
  await Gd.locator('[data-testid=autofill-card]').waitFor({ timeout: 25000 }).catch(() => {});
  await shot(Gd, 'signup-mobile-dark'); await Gd.context().close();

  // ---------- cont nou transportator, cronometrat, 375 px ----------
  const C = await newPage({ ...mobile });
  const carrierCo = `Smoke Reg Trans ${tag} SRL`;
  await step('înregistrare transportator pe mobil 375 px, cu tastare realistă (≤ 60 s)', async () => {
    const ms = await wizardSignUp(C, BASE, { email: email('rcar'), type: 'carrier', company: carrierCo, person: 'Smoke Rcar', typeDelay: 35 });
    metrics.signupMs = ms;
    await C.waitForURL(/#\/panou/, { timeout: 10000 });
    return ms <= 60000 ? `${(ms / 1000).toFixed(1)} s` : false;
  });
  await step('după înregistrare: în panou, vede anunțurile; buton „Activează contul”', async () => {
    await C.getByTestId('activate-chip').waitFor({ timeout: 15000 });
    await shot(C, 'dashboard-after-signup-mobile');
    return true;
  });
  await step('bara de sus pe 375 px: fără depășire orizontală (buton „Activează” încape)', async () => {
    const r = await C.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: innerWidth, right: Math.round(document.querySelector('.top-actions')?.getBoundingClientRect().right || 0) }));
    return r.sw <= r.w && r.right <= r.w ? r : (console.log('   overflow', JSON.stringify(r)), false);
  });
  await step('verificarea oficială pornește automat (CUI inexistent → registru neconfirmat, NU „verificat”)', async () => {
    await go(C, '#/activare'); await C.getByTestId('activation-page').waitFor();
    await C.waitForTimeout(2500); await go(C, '#/activare');
    const st = await C.locator('.act-step[data-step=registry]').getAttribute('data-status');
    await shot(C, 'activation-mobile', true);
    return st !== 'verified' ? st : false;
  });
  await step('pași obligatorii pentru transportator RO: email, registru, identitate, reprezentare, licență, CMR; telefon „neconfigurat”', async () => {
    const steps = await C.locator('.act-step').evaluateAll((els) => els.map((e) => `${e.dataset.step}:${e.dataset.status}`));
    const keys = steps.map((s) => s.split(':')[0]);
    return ['email', 'registry', 'representative', 'representation', 'licence', 'cmr'].every((k) => keys.includes(k)) && steps.includes('phone:neconfigurat');
  });

  // ---------- expeditor activat publică ----------
  const S = await newPage();
  const shipperCo = `Smoke Reg Exp ${tag} SRL`;
  await step('expeditor: înregistrare (desktop) + aprobare admin', async () => {
    await wizardSignUp(S, BASE, { email: email('rexp'), type: 'shipper', company: shipperCo, person: 'Smoke Rexp' });
    await adminApprove(shipperCo); await S.reload({ waitUntil: 'networkidle' }); await S.waitForTimeout(500);
    return (await S.getByTestId('activate-chip').count()) === 0;
  });
  const publish = async (mode, phone) => {
    await go(S, '#/adauga-incarcare');
    const f = (legend) => S.locator('fieldset', { has: S.locator('legend', { hasText: legend }) });
    await f('Încărcare').getByLabel(/Oraș/).fill('Oradea');
    await f('Încărcare').locator('input[type=date]').fill(new Date(Date.now() + 2 * 86400e3).toISOString().slice(0, 10));
    await f('Descărcare').getByLabel(/Oraș/).fill('Graz');
    await f('Descărcare').locator('select').first().selectOption('AT');
    await S.getByLabel(/Greutate/).fill('10');
    await S.getByLabel(/Tip vehicul/).selectOption('prelata');
    await S.getByLabel(/Persoană de contact/).fill('Smoke Rexp');
    await S.getByLabel(/^Telefon/).fill(phone);
    if (mode) await f('Atribuire').locator('select').first().selectOption(mode);
    await S.getByRole('button', { name: 'Publică anunțul' }).click();
    await S.waitForURL(/#\/incarcare\/[0-9a-f-]{36}/, { timeout: 20000 });
    return S.url().split('/').pop();
  };
  await step('expeditor activat: publică o licitație', async () => { loadId = await publish(null, '+40 700 555 611'); return !!loadId; });
  await step('expeditor activat: publică un anunț „doar contact”', async () => { contactLoadId = await publish('contact', '+40 700 555 622'); return !!contactLoadId; });

  // ---------- blocare înainte de aprobare ----------
  await step('neactivat: telefonul anunțului „doar contact” e ascuns (mesaj + buton de activare)', async () => {
    await go(C, '#/incarcare/' + contactLoadId);
    await C.getByTestId('contact-locked').waitFor({ timeout: 15000 });
    await shot(C, 'contact-locked-mobile');
    return !(await C.content()).includes('700 555 622');
  });
  await step('neactivat: încercarea de a licita duce la „Activare cont”', async () => {
    await go(C, '#/incarcare/' + loadId);
    const form = C.locator('#bid-form');
    await form.waitFor({ timeout: 20000 });
    await form.locator('input[inputmode=numeric]').fill('900');
    const btn = form.locator('button.btn.primary');
    await btn.scrollIntoViewIfNeeded();
    await shot(C, 'bid-attempt-mobile');
    const sw = await C.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (sw > 0) throw new Error('depășire orizontală ' + sw + 'px');
    try { await btn.click({ timeout: 8000 }); } catch (e) {
      const who = await btn.evaluate((b) => { const r = b.getBoundingClientRect(); const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return `${b.disabled} ${Math.round(r.y)}/${innerHeight} sw=${document.documentElement.scrollWidth} ${el?.className || el?.tagName}`; });
      console.log(String(e.message).slice(0, 1500));
      throw new Error('click blocked: ' + who);
    }
    await C.waitForURL(/#\/activare/, { timeout: 15000 });
    return true;
  });
  await step('neactivat: API direct place_bid → refuzat de server (P0403)', async () => {
    const r = await rawRpc(C, 'place_bid', { p_load_id: loadId, p_price: 900, p_note: null });
    return r.status >= 400 && r.body?.code === 'P0403' ? r.body.code : false;
  });
  await step('neactivat: API direct start_conversation (mesaj privat) → refuzat (P0403)', async () => {
    const shipperId = await C.evaluate(async ({ url, id }) => {
      const r = await fetch(`${url}/rest/v1/loads?id=eq.${id}&select=shipper_company_id`, { headers: { apikey: 'sb_publishable_SjMLrvcBFnZRyS9ixbvhFA_QGX2Eh-c' } });
      return (await r.json())[0]?.shipper_company_id;
    }, { url: SB_URL, id: loadId });
    const r = await rawRpc(C, 'start_conversation', { p_load_id: loadId, p_counterpart: shipperId, p_body: 'salut' });
    if (r.body?.code !== 'P0403') console.log('   start_conversation →', JSON.stringify(r.body));
    return r.status >= 400 && r.body?.code === 'P0403';
  });
  await step('neactivat: API direct load_contact → fără date de contact', async () => {
    const r = await rawRpc(C, 'load_contact', { p_load_id: contactLoadId });
    return r.status === 200 && Array.isArray(r.body) && r.body.length === 0;
  });

  // ---------- etapa 2: OCR + document ----------
  await step('OCR pe imaginea-exemplu (poliță CMR de test): câmpuri precompletate, marcate „extras automat”', async () => {
    await go(C, '#/activare');
    const cmr = C.locator('.act-step[data-step=cmr]');
    if (!(await C.getByTestId('doc-form-cmr').count())) await cmr.getByRole('button').first().click();
    await C.getByTestId('doc-file-cmr').setInputFiles(new URL('./fixtures/cmr-sample.png', import.meta.url).pathname);
    await C.getByTestId('ocr-note').filter({ hasText: /Am extras automat/ }).waitFor({ timeout: 90000 });
    const policy = await C.locator('[data-testid=doc-form-cmr] input[name=policy]').inputValue();
    const limit = await C.locator('[data-testid=doc-form-cmr] input[name=limit_eur]').inputValue();
    const until = await C.locator('[data-testid=doc-form-cmr] input[name=valid_until]').inputValue();
    const tags = await C.locator('[data-testid=doc-form-cmr] .auto-tag').count();
    metrics.ocr = { policy, limit, until, tags };
    await shot(C, 'activation-ocr-mobile', true);
    return policy.includes('7781') && limit === '100000' && until === '2027-12-31' && tags >= 3;
  });
  await step('utilizatorul confirmă și trimite → pas „În verificare” (nu „verificat”)', async () => {
    await C.locator('[data-testid=doc-form-cmr] input[name=insurer]').fill('Asigurator Test');
    await C.getByRole('button', { name: 'Confirm datele și trimit' }).click();
    await C.getByText('Document trimis la verificare').waitFor({ timeout: 20000 });
    await C.waitForTimeout(800);
    return (await C.locator('.act-step[data-step=cmr]').getAttribute('data-status')) === 'in_review';
  });

  // ---------- etapa 3: IBAN ----------
  await step('IBAN invalid: semnalat local, butonul rămâne inactiv', async () => {
    await C.locator('input[name=iban]').fill('RO49AAAA1B31007593840001');
    return (await C.getByRole('button', { name: 'Salvează IBAN' }).isDisabled()) && (await C.getByText('IBAN invalid').count()) > 0;
  });
  await step('IBAN valid salvat (sesiune recentă) → „Titular neverificat”', async () => {
    await C.locator('input[name=iban]').fill('RO49AAAA1B31007593840000');
    await C.getByRole('button', { name: 'Salvează IBAN' }).click();
    await C.getByTestId('iban-status').waitFor({ timeout: 20000 });
    await shot(C, 'activation-iban-mobile');
    return (await C.getByTestId('iban-status').innerText()).includes('neverificat');
  });

  // ---------- aprobare admin → acțiuni permise ----------
  await step('adminul aprobă firma transportatorului', async () => { await adminApprove(carrierCo); return true; });
  await step('după aprobare: contactul anunțului „doar contact” e vizibil', async () => {
    await go(C, '#/incarcare/' + contactLoadId);
    await C.getByText('700 555 622').first().waitFor({ timeout: 15000 });
    return (await C.getByTestId('contact-locked').count()) === 0;
  });
  await step('după aprobare: oferta pe licitație e acceptată de server', async () => {
    const r = await rawRpc(C, 'place_bid', { p_load_id: loadId, p_price: 880, p_note: null });
    return r.status === 200 && Number(r.body?.price_eur) === 880;
  });
  await step('după aprobare: statusul „Activat comercial” în pagina de activare + notificare', async () => {
    await go(C, '#/activare');
    await C.getByTestId('commercial-status').filter({ hasText: 'Activat comercial' }).waitFor({ timeout: 15000 }).catch(() => {});
    const st = await C.getByTestId('commercial-status').innerText();
    await shot(C, 'activation-approved-mobile', true);
    return st.includes('Activat comercial');
  });
  await step('nicio eroare JavaScript în pagini', async () => { if (errors.length) console.log(errors.slice(0, 5)); return errors.length === 0; });
} finally {
  await browser.close();
}
console.log(`\n${passes} OK, ${failures} eșuate · timp înregistrare: ${metrics.signupMs ? (metrics.signupMs / 1000).toFixed(1) + ' s' : '—'} · autofill: ${JSON.stringify(metrics.autofill || {})} · OCR: ${JSON.stringify(metrics.ocr || {})} · emailuri: bt-smoke-*-${tag}@example.com`);
process.exit(failures ? 1 : 0);
