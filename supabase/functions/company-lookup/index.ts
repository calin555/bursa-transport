// Căutare publică după CUI / cod TVA pentru completarea automată la înregistrare (etapa 1).
//   • RO: ANAF PlatitorTvaRest v9 (gratuit, public)   • UE: VIES REST (Comisia Europeană)
// Nu cere cont (utilizatorul încă nu are unul), NU salvează datele căutate. Limită: hash IP (HMAC) + oră în lookup_events.
// Rezultatul servește doar la precompletare; verificarea oficială se face separat (verify-company) după crearea contului.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { corsHeaders, jsonResponse, clientIp } from '../_shared/http.ts';

const EU = ['AT','BE','BG','CY','CZ','DE','DK','EE','EL','ES','FI','FR','HR','HU','IE','IT','LT','LU','LV','MT','NL','PL','PT','RO','SE','SI','SK','XI'];

function roCuiValid(d: string) {
  if (!/^\d{2,10}$/.test(d)) return false;
  const key = '753217532', body = d.slice(0, -1).padStart(9, '0');
  let s = 0; for (let i = 0; i < 9; i++) s += Number(body[i]) * Number(key[i]);
  let c = (s * 10) % 11; if (c === 10) c = 0;
  return c === Number(d[d.length - 1]);
}
async function fetchT(url: string, init: RequestInit, ms = 10000) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(url, { ...init, signal: ctrl.signal }); } finally { clearTimeout(t); }
}
async function hmac(key: string, msg: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
const clean = (s: unknown, n = 300) => String(s ?? '').replace(/[<>]/g, '').trim().slice(0, n);

async function anaf(digits: string) {
  const res = await fetchT('https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify([{ cui: Number(digits), data: new Date().toISOString().slice(0, 10) }]),
  });
  if (!res.ok) return { ok: false, status: 'unavailable', reason: `ANAF a răspuns ${res.status}` };
  const raw = await res.json();
  const f = raw?.found?.[0];
  if (!f) return { ok: false, status: 'not_found', reason: 'CUI negăsit în baza ANAF' };
  const g = f.date_generale || {}, a = f.adresa_sediu_social || {};
  return {
    ok: true, status: 'found', source: 'ANAF – PlatitorTvaRest v9',
    company: {
      name: clean(g.denumire, 200), address: clean(g.adresa), reg_com: clean(g.nrRegCom, 40), caen: clean(g.cod_CAEN, 10),
      legal_form: clean(g.forma_juridica || g.forma_organizare, 120), organization: clean(g.forma_organizare, 120),
      registration: clean(g.stare_inregistrare, 120), registered_on: clean(g.data_inregistrare, 20),
      city: clean(a.sdenumire_Localitate, 100), county: clean(a.sdenumire_Judet, 100), postal_code: clean(a.scod_Postal, 12),
      vat_payer: !!f.inregistrare_scop_Tva?.scpTVA, e_invoice: !!g.statusRO_e_Factura,
      inactive: !!f.stare_inactiv?.statusInactivi, struck_off: !!f.stare_inactiv?.dataRadiere,
    },
  };
}
async function vies(cc: string, num: string) {
  const res = await fetchT('https://ec.europa.eu/taxation_customs/vies/rest-api/check-vat-number', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ countryCode: cc, vatNumber: num }),
  });
  const raw = await res.json().catch(() => null);
  if (!res.ok || !raw || raw.errorWrappers || raw.actionSucceed === false) return { ok: false, status: 'unavailable', reason: 'VIES indisponibil sau eroare la statul membru' };
  if (raw.valid !== true) return { ok: false, status: 'not_found', reason: `Cod TVA ${cc}${num} invalid în VIES` };
  const name = raw.name && raw.name !== '---' ? clean(raw.name, 200) : '';
  const address = raw.address && raw.address !== '---' ? clean(String(raw.address).replace(/\n/g, ', ')) : '';
  return { ok: true, status: 'found', source: 'VIES – Comisia Europeană', company: { name, address, vat_valid: true, vat: `${cc}${num}` } };
}

Deno.serve(async (req) => {
  const json = (body: unknown, status = 200) => jsonResponse(req, body, status);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  if (req.method !== 'POST') return json({ error: 'Metodă nepermisă' }, 405);
  let body: { country?: string; cui?: string };
  try { body = await req.json(); } catch { return json({ error: 'JSON invalid' }, 400); }
  let cc = String(body.country || 'RO').toUpperCase(); if (cc === 'GR') cc = 'EL';
  if (!EU.includes(cc)) return json({ ok: false, status: 'unsupported', reason: 'Căutarea automată e disponibilă pentru firme din UE; completează manual.' });
  const input = String(body.cui || '').toUpperCase().replace(/\s|-|\./g, '');
  const num = input.replace(/^[A-Z]{2}/, '').replace(/[^0-9A-Z]/g, '');
  if (!num || num.length > 14) return json({ ok: false, status: 'invalid', reason: 'Cod fiscal invalid' }, 400);
  if (cc === 'RO' && !roCuiValid(num)) return json({ ok: false, status: 'invalid', reason: 'CUI invalid (cifra de control nu se potrivește)' });

  const url = Deno.env.get('SUPABASE_URL')!, service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const ipHash = await hmac(service, 'lookup:' + clientIp(req));
  const since = new Date(Date.now() - 10 * 60e3).toISOString();
  const { count } = await admin.from('lookup_events').select('id', { count: 'exact', head: true }).eq('ip_hash', ipHash).gte('at', since);
  if ((count || 0) >= 20) return json({ ok: false, status: 'rate_limited', reason: 'Prea multe căutări. Încearcă din nou în câteva minute sau completează manual.' }, 429);
  // plafon global (protejează serviciile publice ANAF/VIES și dacă cineva folosește multe IP-uri)
  const { count: total } = await admin.from('lookup_events').select('id', { count: 'exact', head: true }).gte('at', since);
  if ((total || 0) >= Number(Deno.env.get('LOOKUP_GLOBAL_LIMIT_10MIN') || 600)) {
    return json({ ok: false, status: 'rate_limited', reason: 'Căutarea automată e foarte solicitată acum. Completează manual – verificăm după înregistrare.' }, 429);
  }
  await admin.from('lookup_events').insert({ ip_hash: ipHash });
  if (Math.random() < 0.05) await admin.from('lookup_events').delete().lt('at', new Date(Date.now() - 86400e3).toISOString());

  try {
    const r = cc === 'RO' ? await anaf(num) : await vies(cc, num);
    return json({ ...r, country: cc, cui: cc === 'RO' ? num : `${cc}${num}`, checked_at: new Date().toISOString() });
  } catch (_e) {
    return json({ ok: false, status: 'unavailable', reason: 'Sursa oficială nu a răspuns. Completează manual – verificăm după înregistrare.' });
  }
});
