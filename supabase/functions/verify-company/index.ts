// Verificare automată a firmei din surse oficiale GRATUITE:
//   • cui_anaf – ANAF, serviciul web public „PlatitorTvaRest” v9 (webservicesp.anaf.ro)
//   • vies     – Comisia Europeană, VIES REST API (ec.europa.eu/taxation_customs/vies)
// Rezultatul (inclusiv răspunsul brut, sursa și ora) se scrie în company_verifications cu cheia service role;
// insigna „verificat” apare DOAR dacă sursa oficială a confirmat. Erorile de rețea → „unavailable”, niciodată „verified”.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const norm = (s: string) => String(s || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/\b(S\.?R\.?L\.?|S\.?A\.?|SRL|SA|PFA|II|IF|SNC|SCS|GMBH|SP\. Z O\.O\.|KFT|LTD)\b/g, '').replace(/[^A-Z0-9]/g, '');
const nameMatches = (declared: string, official: string) => {
  const a = norm(declared), b = norm(official);
  // potrivire strictă (ignorăm doar diacritice, punctuație și forma juridică): un nume „asemănător” merge la revizuire manuală
  return !!a && !!b && a === b;
};

async function fetchWithTimeout(url: string, init: RequestInit, ms = 12000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(url, { ...init, signal: ctrl.signal }); } finally { clearTimeout(t); }
}

async function checkAnaf(cuiRaw: string, declaredName: string) {
  const digits = String(cuiRaw || '').replace(/\D/g, '');
  if (!digits || digits.length < 2 || digits.length > 10) return { status: 'failed', summary: { reason: 'CUI invalid (format)' }, raw: null };
  const today = new Date().toISOString().slice(0, 10);
  const res = await fetchWithTimeout('https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ cui: Number(digits), data: today }]),
  });
  if (!res.ok) return { status: 'unavailable', summary: { reason: `ANAF a răspuns ${res.status}` }, raw: { http: res.status, body: (await res.text()).slice(0, 2000) } };
  const raw = await res.json();
  const f = raw?.found?.[0];
  if (!f) return { status: 'failed', summary: { reason: 'CUI negăsit în baza ANAF' }, raw };
  const g = f.date_generale || {};
  const inactive = !!f.stare_inactiv?.statusInactivi;
  const struck = !!f.stare_inactiv?.dataRadiere;
  const official = g.denumire || '';
  const match = nameMatches(declaredName, official);
  const summary = {
    official_name: official, address: g.adresa, reg_com: g.nrRegCom, caen: g.cod_CAEN, registration: g.stare_inregistrare,
    vat_payer: !!f.inregistrare_scop_Tva?.scpTVA, inactive, struck_off: struck, name_matches: match,
  };
  if (inactive || struck) return { status: 'failed', summary: { ...summary, reason: struck ? 'Firmă radiată' : 'Contribuabil inactiv la ANAF' }, raw };
  if (!match) return { status: 'manual_review', summary: { ...summary, reason: 'CUI valid, dar denumirea declarată diferă de cea de la ANAF' }, raw };
  return { status: 'verified', summary, raw };
}

async function checkVies(country: string, cuiRaw: string, declaredName: string) {
  let cc = String(country || 'RO').toUpperCase();
  if (cc === 'GR') cc = 'EL';
  const num = String(cuiRaw || '').toUpperCase().replace(/^[A-Z]{2}/, '').replace(/[^0-9A-Z]/g, '');
  if (!num) return { status: 'failed', summary: { reason: 'Cod TVA lipsă' }, raw: null };
  const res = await fetchWithTimeout('https://ec.europa.eu/taxation_customs/vies/rest-api/check-vat-number', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ countryCode: cc, vatNumber: num }),
  });
  const raw = await res.json().catch(() => null);
  if (!res.ok || !raw || raw.errorWrappers || raw.actionSucceed === false) {
    return { status: 'unavailable', summary: { reason: 'VIES indisponibil sau eroare la statul membru', http: res.status }, raw };
  }
  if (raw.valid !== true) return { status: 'failed', summary: { reason: `Cod TVA ${cc}${num} invalid în VIES (nu e înregistrat pentru operațiuni intracomunitare)` }, raw };
  const official = raw.name && raw.name !== '---' ? raw.name : '';
  const match = official ? nameMatches(declaredName, official) : null;
  const summary = { vat: `${cc}${num}`, official_name: official, address: raw.address, name_matches: match };
  if (match === false) return { status: 'manual_review', summary: { ...summary, reason: 'Cod TVA valid, dar denumirea diferă' }, raw };
  return { status: 'verified', summary, raw };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Metodă nepermisă' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!;
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const admin = createClient(url, service, { auth: { persistSession: false } });

  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: u, error: ue } = await admin.auth.getUser(token);
  if (ue || !u?.user) return json({ error: 'Neautentificat' }, 401);

  let body: { kind?: string; company_id?: string };
  try { body = await req.json(); } catch { return json({ error: 'JSON invalid' }, 400); }
  const kind = body.kind;
  if (kind !== 'cui_anaf' && kind !== 'vies') return json({ error: 'kind trebuie să fie cui_anaf sau vies' }, 400);

  const { data: prof } = await admin.from('profiles').select('company_id, is_admin').eq('id', u.user.id).maybeSingle();
  const companyId = body.company_id && prof?.is_admin ? body.company_id : prof?.company_id;
  if (!companyId) return json({ error: 'Contul nu are o firmă înregistrată' }, 400);
  const { data: c } = await admin.from('companies').select('id, name, cui, vat_country, blocked').eq('id', companyId).maybeSingle();
  if (!c) return json({ error: 'Firma nu există' }, 404);

  // limită: max. 5 interogări / tip / firmă / oră (protejăm și serviciile publice ANAF/VIES)
  const since = new Date(Date.now() - 3600e3).toISOString();
  const { count } = await admin.from('company_verifications').select('id', { count: 'exact', head: true })
    .eq('company_id', companyId).eq('kind', kind).gte('created_at', since);
  if ((count || 0) >= 5) return json({ error: 'Prea multe verificări în ultima oră. Încearcă mai târziu.' }, 429);

  let r: { status: string; summary: Record<string, unknown>; raw: unknown };
  const source = kind === 'cui_anaf' ? 'ANAF webservicesp.anaf.ro PlatitorTvaRest v9' : 'VIES REST API – Comisia Europeană';
  try {
    if (kind === 'cui_anaf') {
      if ((c.vat_country || 'RO') !== 'RO') return json({ error: 'Verificarea ANAF se aplică doar firmelor din România; folosește VIES.' }, 400);
      r = await checkAnaf(c.cui, c.name);
    } else {
      r = await checkVies(c.vat_country || 'RO', c.cui, c.name);
    }
  } catch (e) {
    r = { status: 'unavailable', summary: { reason: 'Sursa oficială nu a răspuns (timeout/rețea)', error: String(e).slice(0, 300) }, raw: null };
  }

  const { data: v, error: ve } = await admin.from('company_verifications').insert({
    company_id: companyId, kind, status: r.status, method: 'automatic', source, checked_at: new Date().toISOString(),
    raw: r.raw, summary: r.summary, submitted: { cui: c.cui, name: c.name, country: c.vat_country }, requested_by: u.user.id,
  }).select('id, kind, status, source, checked_at, summary').single();
  if (ve) return json({ error: 'Nu am putut salva rezultatul: ' + ve.message }, 500);
  // denumirea oficială se salvează pe firmă doar când potrivirea e confirmată (altfel ar „împrumuta” numele altei firme)
  if (r.status === 'verified' && r.summary?.official_name) await admin.from('companies').update({ official_name: String(r.summary.official_name).slice(0, 200) }).eq('id', companyId);
  return json({ verification: v });
});
