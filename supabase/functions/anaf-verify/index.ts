// Verificarea firmelor la ANAF (serviciul web oficial PlatitorTvaRest v9), DOAR pe server.
//   mode "lookup"   – din formularul Agregate, utilizator autentificat: validare CUI, limită, cache 1 oră, o interogare ANAF.
//   mode "reverify" – din cron (la 30 de minute): CUI-urile scadente (la 7 zile), în loturi de max. 100, o cerere pe secundă.
// Rezultatele se scriu prin public.anaf_record (executabilă doar cu service role): clientul nu poate falsifica statutul.
// Timeout 10 s, o reîncercare controlată la erori de rețea / 429 / 5xx; dacă ANAF nu răspunde: „unavailable”, niciodată „verificat”.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { corsHeaders, jsonResponse } from '../_shared/http.ts';

const ANAF_URL = 'https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva';
type Result = { cui: string; http?: number; ms?: number; error?: string; item?: unknown; not_found?: boolean };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10); // data curentă în România (aprox. UTC+2)

// deno-lint-ignore no-explicit-any
async function callOnce(cuis: string[]): Promise<any> {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 10000); const t0 = Date.now();
  try {
    const res = await fetch(ANAF_URL, {
      method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(cuis.map((c) => ({ cui: Number(c), data: today() }))),
    });
    const ms = Date.now() - t0;
    // ANAF răspunde 404 când TOATE CUI-urile sunt negăsite, dar trimite corpul normal {found: [], notFound: [...]}
    const body = await res.json().catch(() => null);
    const valid = body && Array.isArray(body.found);
    if (!res.ok && !(res.status === 404 && valid)) return { ok: false, retry: res.status === 429 || res.status >= 500, http: res.status, ms, error: `ANAF a răspuns ${res.status}` };
    if (!valid) return { ok: false, retry: true, http: res.status, ms, error: 'Răspuns ANAF neașteptat' };
    return { ok: true, http: res.status, ms, body };
  } catch (e) {
    return { ok: false, retry: true, http: 0, ms: Date.now() - t0, error: e instanceof DOMException && e.name === 'AbortError' ? 'ANAF nu a răspuns în 10 secunde' : 'Eroare de rețea către ANAF' };
  } finally { clearTimeout(t); }
}

// o cerere ANAF pentru max. 100 de CUI, cu o reîncercare după 1,5 s
async function queryAnaf(cuis: string[]): Promise<Result[]> {
  let r = await callOnce(cuis);
  if (!r.ok && r.retry) { await sleep(1500); r = await callOnce(cuis); }
  if (!r.ok) return cuis.map((cui) => ({ cui, http: r.http, ms: r.ms, error: r.error }));
  const found = new Map<string, unknown>();
  for (const f of r.body.found) found.set(String(f?.date_generale?.cui ?? ''), f);
  const notFound = new Set((r.body.notFound || []).map((x: unknown) => String(typeof x === 'object' && x ? (x as { cui?: unknown }).cui ?? '' : x)));
  return cuis.map((cui) => found.has(cui) ? { cui, http: r.http, ms: r.ms, item: found.get(cui) }
    : notFound.has(cui) ? { cui, http: r.http, ms: r.ms, not_found: true }
    : { cui, http: r.http, ms: r.ms, error: 'CUI absent din răspunsul ANAF' });
}

Deno.serve(async (req) => {
  const json = (body: unknown, status = 200) => jsonResponse(req, body, status);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  if (req.method !== 'POST') return json({ error: 'Metodă nepermisă' }, 405);
  let body: { mode?: string; cui?: string };
  try { body = await req.json(); } catch { return json({ error: 'JSON invalid' }, 400); }
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  if (body.mode === 'reverify') {
    // fără secret: lotul conține doar CUI-uri scadente și e limitat de anaf_due la unul pe 50 de secunde
    const { data: due, error } = await admin.rpc('anaf_due', { p_limit: 300 });
    if (error) return json({ error: 'Nu am putut citi lotul de reverificare' }, 500);
    const list: string[] = due || []; let done = 0;
    for (let i = 0; i < list.length; i += 100) {
      if (i) await sleep(1100); // ANAF: cel mult o cerere pe secundă
      const results = await queryAnaf(list.slice(i, i + 100));
      await admin.rpc('anaf_record', { p: { source: 'reverify', results } });
      done += results.length;
    }
    return json({ ok: true, checked: done });
  }

  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: u } = await admin.auth.getUser(token);
  if (!u?.user) return json({ ok: false, status: 'auth', reason: 'Intră în cont ca să verifici firma.' }, 401);
  const { data: begin, error: be } = await admin.rpc('anaf_begin', { p_user: u.user.id, p_cui: String(body.cui || '') });
  if (be || !begin) return json({ ok: false, status: 'error', reason: 'Verificarea nu a putut porni. Încearcă din nou.' }, 500);
  if (!begin.ok) return json(begin, begin.status === 'rate_limited' ? 429 : 200);
  if (begin.cached) return json({ ok: true, cached: true, ...begin.result });
  const results = await queryAnaf([begin.cui]);
  const { data: rec, error: re } = await admin.rpc('anaf_record', { p: { source: 'lookup', user: u.user.id, results } });
  if (re || !rec?.[begin.cui]) return json({ ok: false, status: 'error', reason: 'Nu am putut salva rezultatul ANAF.' }, 500);
  const r = rec[begin.cui];
  if (r.status === 'unavailable' || !r.available) {
    return json({ ok: false, status: 'unavailable', reason: 'Serviciul ANAF nu răspunde momentan. Poți salva datele ca ciornă; verificăm automat mai târziu, iar contul se activează după confirmare.' });
  }
  return json({ ok: true, cached: false, ...r });
});
