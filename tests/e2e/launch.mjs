// E2E pregătire lansare: 404, informare stocare, pagini legale (draft), SEO/OG, CAPTCHA oprit, contact ascuns în texte,
// favorite pe server, canal Realtime privat, jurnal de erori. Conturile bt-smoke-*@example.com se șterg cu tests/live/cleanup-smoke.sql.
// Folosire: E2E_URL=https://.../ E2E_ADMIN_EMAIL=… E2E_ADMIN_PASSWORD=… [AFTER_MIGRATION=1] node tests/e2e/launch.mjs
import crypto from 'node:crypto';
import { chromium } from 'playwright-core';
import { createClient } from '@supabase/supabase-js';
import { adminApprove, setFirstPassword, wizardSignUp } from './lib/onboard.mjs';

const BASE = process.env.E2E_URL || 'https://calin555.github.io/bursa-transport/dev/';
const IS_DEV = /\/dev\/$/.test(BASE);
const SB_URL = 'https://svvjzzumhnapeizgszdh.supabase.co', SB_KEY = 'sb_publishable_SjMLrvcBFnZRyS9ixbvhFA_QGX2Eh-c';
const tag = 'l' + Date.now().toString(36);
const pw = 'Smk-' + crypto.randomBytes(9).toString('base64url');
let failures = 0, passes = 0;
const check = (c, m, x) => { if (c) passes++; else failures++; console.log(`${c ? 'ok  ' : 'FAIL'} ${m}${x !== undefined ? ' → ' + JSON.stringify(x) : ''}`); };
const step = async (m, fn) => { try { const r = await fn(); check(r !== false, m, r === false ? 'false' : (r === true || r === undefined ? undefined : r)); } catch (e) { check(false, m, String(e.message).split('\n')[0]); } };
const client = () => createClient(SB_URL, SB_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const email = (who) => `bt-smoke-${who}-${tag}@example.com`;

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const requests = [];
async function newPage({ notice = false, ...opts } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, ...opts });
  if (!notice) await ctx.addInitScript(() => { try { localStorage.setItem('bt:storage-notice', '1'); localStorage.setItem('bt:analytics-consent', 'denied'); } catch { /* */ } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => { if (!String(e.message).includes('e2e-launch-')) errors.push(e.message); });
  p.on('request', (r) => requests.push(r.url()));
  return p;
}
const go = async (p, hash) => { await p.goto(BASE + hash, { waitUntil: 'networkidle' }); await p.waitForTimeout(400); };

try {
  // ---------- vizitator ----------
  const G = await newPage({ notice: true });
  await step('vizitator nou: stocarea necesară rămâne disponibilă fără analiză', async () => {
    await go(G, '');
    await G.getByTestId('storage-notice').waitFor({ timeout: 10000 });
    await G.getByTestId('storage-notice').getByRole('button', { name: /Am înțeles|Doar necesare/ }).click();
    await G.reload({ waitUntil: 'networkidle' });
    return (await G.getByTestId('storage-notice').count()) === 0 && !requests.some((url) => url.includes('googletagmanager.com'));
  });
  await step('rută inexistentă (#/nu-exista) → pagina 404 cu drum înapoi', async () => {
    await go(G, '#/nu-exista-' + tag);
    await G.getByTestId('not-found').waitFor({ timeout: 10000 });
    await G.getByRole('button', { name: 'Mergi la panou' }).click();
    await G.waitForURL(/#\/panou/);
    return true;
  });
  if (!IS_DEV) await step('cale inexistentă pe server (/pagina-inexistenta) → pagina 404', async () => {
    await G.goto(BASE + 'pagina-inexistenta-' + tag, { waitUntil: 'networkidle' });
    await G.getByTestId('not-found').waitFor({ timeout: 10000 });
    return true;
  });
  await step('Termeni + Confidențialitate: publicate ca versiune finală; politica explică stocarea și jurnalul de erori', async () => {
    await go(G, '#/termeni'); await G.getByTestId('terms-page').waitFor();
    await go(G, '#/confidentialitate'); await G.getByTestId('privacy-page').waitFor();
    if (await G.getByTestId('legal-draft').count()) return false;
    const t = await G.content();
    return t.includes('Stocare în browser') && t.includes('Jurnal de erori');
  });
  await step('SEO: titlu, descriere, canonical, Open Graph cu imagine absolută (accesibilă), robots corect pentru mediu', async () => {
    await go(G, '');
    const m = await G.evaluate(() => ({
      og: document.querySelector('meta[property="og:image"]')?.content, canon: document.querySelector('link[rel=canonical]')?.href,
      desc: document.querySelector('meta[name=description]')?.content, robots: document.querySelector('meta[name=robots]')?.content,
      ld: !!document.querySelector('script[type="application/ld+json"]'),
    }));
    const img = await fetch(m.og);
    const ok = /^https:\/\//.test(m.og) && img.ok && (img.headers.get('content-type') || '').includes('png') && m.canon === BASE && m.desc && m.ld
      && m.robots === (IS_DEV ? 'noindex,nofollow' : 'index,follow');
    return ok ? { robots: m.robots } : (console.log('   ', JSON.stringify(m), img.status), false);
  });
  await step('robots.txt, sitemap.xml și manifest (cu scurtături) publicate', async () => {
    const [r, s, mf] = await Promise.all(['robots.txt', 'sitemap.xml', 'manifest.webmanifest'].map((f) => fetch(BASE + f)));
    const robots = await r.text(); const sm = await s.text(); const man = await mf.json();
    return r.ok && s.ok && sm.includes(`<loc>${BASE}</loc>`) && (IS_DEV ? robots.includes('Disallow: /') : robots.includes('Sitemap: ')) && man.shortcuts?.length >= 3 && man.id === './';
  });
  await step('CAPTCHA neconfigurat → nu se încarcă niciun script extern Turnstile', async () => !requests.some((u) => u.includes('challenges.cloudflare.com')));
  await step('vizitator pe o licitație: pagina merge fără să ceară contactul (load_contact doar pentru conturi)', async () => {
    const id = (await (await fetch(`${SB_URL}/rest/v1/loads?select=id&status=eq.activ&is_demo=eq.true&limit=1`, { headers: { apikey: SB_KEY } })).json())[0].id;
    const before = requests.length;
    await go(G, '#/incarcare/' + id);
    await G.locator('h1').first().waitFor();
    return !requests.slice(before).some((u) => u.includes('/rpc/load_contact'));
  });

  // ---------- conturi ----------
  const S = await newPage(); const C = await newPage();
  const sName = `Smoke Launch Exp ${tag} SRL`, cName = `Smoke Launch Trans ${tag} SRL`;
  await step('conturi de test: expeditor + transportator (înregistrare, parolă, aprobare admin)', async () => {
    await wizardSignUp(S, BASE, { email: email('lexp'), type: 'shipper', company: sName, person: 'Smoke Lexp' });
    await setFirstPassword(S, BASE, pw); await adminApprove(sName);
    await wizardSignUp(C, BASE, { email: email('ltr'), type: 'carrier', company: cName, person: 'Smoke Ltr' });
    await setFirstPassword(C, BASE, pw); await adminApprove(cName);
    await S.reload({ waitUntil: 'networkidle' }); await C.reload({ waitUntil: 'networkidle' });
  });
  const sc = client(); const cc = client();
  await sc.auth.signInWithPassword({ email: email('lexp'), password: pw });
  await cc.auth.signInWithPassword({ email: email('ltr'), password: pw });
  const myCo = async (c) => { const { data: u } = await c.auth.getUser(); return (await c.from('profiles').select('company_id').eq('id', u.user.id).single()).data.company_id; };
  const sCo = await myCo(sc), cCo = await myCo(cc);

  let loadId = null;
  await step('observațiile anunțului: telefonul și emailul scrise în text se ascund automat', async () => {
    await go(S, '#/adauga-incarcare');
    const f = (legend) => S.locator('fieldset', { has: S.locator('legend', { hasText: legend }) });
    await f('Încărcare').getByLabel(/Oraș/).fill('Cluj-Napoca');
    await f('Încărcare').locator('input[type=date]').fill(new Date(Date.now() + 2 * 86400e3).toISOString().slice(0, 10));
    await f('Descărcare').getByLabel(/Oraș/).fill('Viena');
    await f('Descărcare').locator('select').first().selectOption('AT');
    await S.getByLabel(/Greutate/).fill('8');
    await S.getByLabel(/Tip vehicul/).selectOption('prelata');
    await S.getByLabel(/Persoană de contact/).fill('Smoke L');
    await S.getByLabel(/^Telefon/).fill('+40 700 555 701');
    await S.locator('textarea').first().fill('Marfă paletizată. Sunați la 0744 555 666 sau scrieți la smoke@example.com');
    await S.getByRole('button', { name: 'Publică anunțul' }).click();
    await S.waitForURL(/#\/incarcare\/[0-9a-f-]{36}/, { timeout: 20000 });
    loadId = S.url().split('/').pop();
    await go(C, '#/incarcare/' + loadId); await C.locator('h1').first().waitFor();
    const t = await C.content();
    return t.includes('[contact ascuns]') && !t.includes('0744 555 666') && !t.includes('smoke@example.com');
  });
  await step('întrebare publică pe cursă cu telefon → telefonul ascuns pe server', async () => {
    const { data: u } = await cc.auth.getUser();
    const { data, error } = await cc.from('messages').insert({ load_id: loadId, company_id: cCo, author_id: u.user.id, body: 'Putem încărca mâine, sunați 0733 111 222' }).select('body').single();
    if (error) throw error;
    return data.body === 'Putem încărca mâine, sunați [contact ascuns]' || data.body;
  });

  await step('favorite pe server: steaua pusă în listă se vede și pe alt dispozitiv', async () => {
    await go(C, '#/incarcaturi');
    await C.locator('.fav-btn').first().click();
    await C.waitForTimeout(1500);
    const { data } = await cc.from('favorites').select('item_id');
    if (data.length !== 1) return false;
    const C2 = await newPage();
    await go(C2, '#/cont');
    await C2.locator('input[name=email]').fill(email('ltr')); await C2.locator('input[name=password]').fill(pw);
    await C2.getByRole('button', { name: 'Intră în cont' }).last().click();
    await C2.waitForTimeout(2500);
    await go(C2, '#/incarcaturi'); await C2.waitForTimeout(1500);
    const n = await C2.locator('.fav-btn.on').count();
    await C2.context().close();
    return n >= 1 ? { item: data[0].item_id } : false;
  });

  await step('Realtime privat: firma se poate abona doar la propriul canal company:<id>', async () => {
    const sub = (c, topic) => new Promise((resolve) => {
      const ch = c.channel(topic, { config: { private: true } }).subscribe((st) => { if (st !== 'SUBSCRIBED' && st !== 'CHANNEL_ERROR' && st !== 'TIMED_OUT') return; resolve(st); c.removeChannel(ch); });
      setTimeout(() => resolve('TIMEOUT'), 12000);
    });
    const { data: s } = await cc.auth.getSession(); cc.realtime.setAuth(s.session.access_token);
    const own = await sub(cc, 'company:' + cCo);
    const other = await sub(cc, 'company:' + sCo);
    const anon = await sub(client(), 'company:' + cCo);
    return own === 'SUBSCRIBED' && other !== 'SUBSCRIBED' && anon !== 'SUBSCRIBED' ? { own, other, anon } : (console.log('   ', own, other, anon), false);
  });
  await step('Realtime privat: mesajul privat nou ajunge la destinatar (doar id-uri)', async () => {
    const { data: s } = await sc.auth.getSession(); sc.realtime.setAuth(s.session.access_token);
    const got = new Promise((resolve) => {
      const ch = sc.channel('company:' + sCo, { config: { private: true } }).on('broadcast', { event: 'change' }, (m) => resolve(m.payload))
        .subscribe(async (st) => {
          if (st !== 'SUBSCRIBED') return;
          const r = await cc.rpc('start_conversation', { p_load_id: loadId, p_counterpart: sCo, p_body: 'Bună ziua, e2e lansare' });
          if (r.error) resolve({ error: r.error.message });
        });
      setTimeout(() => { resolve('TIMEOUT'); sc.removeChannel(ch); }, 15000);
    });
    const p = await got;
    return p && p.conversation_id && !('body' in p) ? true : (console.log('   ', JSON.stringify(p)), false);
  });

  await step('jurnal de erori: o eroare JavaScript din pagină ajunge la administrator (fără servicii externe)', async () => {
    await S.evaluate((t) => setTimeout(() => { throw new Error('e2e-launch-' + t); }, 0), tag);
    await S.waitForTimeout(2500);
    const ad = client();
    await ad.auth.signInWithPassword({ email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD });
    const { data, error } = await ad.rpc('admin_client_errors', { p_limit: 50 });
    if (error) throw error;
    const hit = data.find((e) => e.message.includes('e2e-launch-' + tag));
    return hit && !('ip_hash' in hit) ? { url: hit.url } : false;
  });

  if (process.env.AFTER_MIGRATION) {
    await step('scorul de risc nu mai e vizibil public (doar admin)', async () => {
      const { error } = await cc.from('companies').select('risk_score').limit(1);
      const { error: e2 } = await client().from('companies_public').select('risk_score').limit(1);
      return !!error && !!e2;
    });
    await step('load_contact nu mai e apelabil anonim', async () => {
      const { error } = await client().rpc('load_contact', { p_load_id: loadId });
      return !!error;
    });
  }
  await step('nicio eroare JavaScript neașteptată', async () => { if (errors.length) console.log('   ', errors.slice(0, 5)); return errors.length === 0; });
} finally {
  await browser.close();
}
console.log(`\n${passes} OK, ${failures} eșuate · emailuri: bt-smoke-*-${tag}@example.com`);
process.exit(failures ? 1 : 0);
