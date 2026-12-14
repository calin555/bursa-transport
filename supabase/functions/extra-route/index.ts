// CargoExtra – traseul real pe drum pentru un traseu de șofer (OpenRouteService Directions).
// Cheia ORS stă DOAR aici, în secretul ORS_API_KEY (Supabase → Edge Functions → Secrets); browserul nu o vede.
// Cere utilizator autentificat (JWT verificat de gateway + getUser). Limită simplă per utilizator, în memoria instanței;
// cota zilnică a contului ORS (plan gratuit ~2000 cereri/zi) e plasa finală. Fără cheie → 503 și clientul folosește estimarea.
// Intrare: { waypoints: [{ lat, lon }] (2–12), vehicle?: 'autoturism'|'duba'|'camion_mic'|'camion'|'tir' }
// Ieșire:  { path: [[lat, lon], ...], km, minutes, source: 'ors' }
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { corsHeaders, jsonResponse } from '../_shared/http.ts';

const HGV = new Set(['camion', 'tir']);
const hits = new Map<string, number[]>();
const LIMIT = 30, WINDOW_MS = 3600_000; // 30 de trasee pe oră per utilizator (per instanță)

function allow(uid: string) {
  const now = Date.now();
  const arr = (hits.get(uid) || []).filter((t) => now - t < WINDOW_MS);
  if (arr.length >= LIMIT) { hits.set(uid, arr); return false; }
  arr.push(now); hits.set(uid, arr);
  if (hits.size > 5000) hits.clear();
  return true;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  if (req.method !== 'POST') return jsonResponse(req, { error: 'Metodă nepermisă' }, 405);

  const key = Deno.env.get('ORS_API_KEY');
  if (!key) return jsonResponse(req, { error: 'Rutarea nu este configurată' }, 503);

  const auth = req.headers.get('Authorization') || '';
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return jsonResponse(req, { error: 'Autentificare necesară' }, 401);
  if (!allow(u.user.id)) return jsonResponse(req, { error: 'Prea multe cereri de traseu. Încearcă peste o oră.' }, 429);

  const body = await req.json().catch(() => null);
  const wps = Array.isArray(body?.waypoints) ? body.waypoints : [];
  const coords = wps.map((w: { lat?: unknown; lon?: unknown }) => [Number(w?.lon), Number(w?.lat)])
    .filter(([lo, la]: number[]) => Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180);
  if (coords.length < 2 || coords.length !== wps.length || coords.length > 12) return jsonResponse(req, { error: 'Între 2 și 12 puncte valide' }, 400);
  const profile = HGV.has(String(body?.vehicle)) ? 'driving-hgv' : 'driving-car';

  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch(`https://api.openrouteservice.org/v2/directions/${profile}/geojson`, {
      method: 'POST', signal: ctrl.signal,
      headers: { Authorization: key, 'Content-Type': 'application/json', Accept: 'application/geo+json, application/json' },
      // radiuses: centrul localității poate fi departe de un drum rutabil → acceptăm până la 5 km
      body: JSON.stringify({ coordinates: coords, radiuses: coords.map(() => 5000), instructions: false, preference: 'recommended' }),
    });
    if (!r.ok) {
      // jurnal pentru diagnostic: doar codul și mesajul ORS (fără cheie, fără coordonatele utilizatorului)
      const detail = (await r.text().catch(() => '')).slice(0, 300);
      console.error('ORS', r.status, profile, coords.length, detail);
      const status = r.status === 429 ? 429 : 502;
      return jsonResponse(req, { error: status === 429 ? 'Cota serviciului de rutare a fost atinsă' : `Serviciul de rutare a răspuns ${r.status}`, ors_status: r.status }, status);
    }
    const j = await r.json();
    const f = j?.features?.[0];
    const line: number[][] = f?.geometry?.coordinates || [];
    if (line.length < 2) return jsonResponse(req, { error: 'Nu am găsit un traseu pe drum' }, 422);
    // eșantionare la max. ~2000 de puncte (clientul simplifică apoi la 600)
    const step = Math.max(1, Math.ceil(line.length / 2000));
    const path = line.filter((_, i) => i % step === 0 || i === line.length - 1).map(([lo, la]) => [Math.round(la * 1e5) / 1e5, Math.round(lo * 1e5) / 1e5]);
    const s = f?.properties?.summary || {};
    return jsonResponse(req, { path, km: Math.round((Number(s.distance) || 0) / 100) / 10, minutes: Math.round((Number(s.duration) || 0) / 60), source: 'ors' });
  } catch {
    return jsonResponse(req, { error: 'Serviciul de rutare nu a răspuns' }, 504);
  } finally { clearTimeout(t); }
});
