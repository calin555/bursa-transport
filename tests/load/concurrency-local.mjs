// Test de concurență: ≥100 transportatori licitează SIMULTAN (conexiuni Postgres paralele, fiecare cu rolul `authenticated`
// și propriul auth.uid()), apoi curse de atribuire (book_now / accept_bid). Rulează pe baza locală pornită de run-local.sh
// (aceleași migrații ca în producție). Folosire: npm run test:load
import pg from 'pg';
const N = Number(process.env.BIDDERS || 120);
const cfg = { host: process.env.PGHOST, port: Number(process.env.PGPORT), user: 'postgres', database: 'postgres' };
const admin = new pg.Client(cfg); await admin.connect();
const pool = new pg.Pool({ ...cfg, max: N + 5 });
let failures = 0;
const check = (cond, msg) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`); if (!cond) failures++; };
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

// --- utilizatori: 1 expeditor + N transportatori ---
const uid = (i) => `b${String(i).padStart(7, '0')}-0000-4000-8000-000000000000`;
await admin.query(`insert into auth.users(id, email) select ('b' || lpad(g::text, 7, '0') || '-0000-4000-8000-000000000000')::uuid, 'load' || g || '@test.ro'
                   from generate_series(0, $1) g on conflict do nothing`, [N]);
await admin.query(`with c as (insert into companies(name, type, city, phone)
                     select 'Load Co ' || g, case when g = 0 then 'shipper' else 'carrier' end::company_type, 'Cluj', '+40 711 ' || lpad(g::text, 6, '0')
                     from generate_series(0, $1) g returning id, name)
                   update profiles p set company_id = c.id from c
                    where p.id = ('b' || lpad(substr(c.name, 9), 7, '0') || '-0000-4000-8000-000000000000')::uuid`, [N]);
// firmele de test sunt activate comercial (altfel serverul refuză publicarea și licitarea – P0403)
await admin.query(`update companies set commercial_status = 'approved' where name like 'Load Co %'`);

async function as(i, sql, params) {
  const cl = await pool.connect();
  try {
    await cl.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid(i)]);
    await cl.query('set role authenticated');
    const t0 = performance.now();
    try { const r = await cl.query(sql, params); return { ok: true, rows: r.rows, ms: performance.now() - t0 }; }
    catch (e) { return { ok: false, code: e.code, msg: e.message, ms: performance.now() - t0 }; }
  } finally { await cl.query('reset role').catch(() => {}); cl.release(); }
}
async function newLoad(extra) {
  const cols = { from_city: 'Cluj-Napoca', to_city: 'Milano', vehicle_type: 'prelata', budget_eur: 5000, bid_mode: 'licitatie',
    bid_deadline: new Date(Date.now() + 15 * 60e3).toISOString(), auction_visibility: 'public', min_decrement_eur: 10, ...extra };
  const k = Object.keys(cols);
  const r = await as(0, `insert into loads(shipper_company_id, created_by, ${k.join(',')}) values (private.my_company_id(), auth.uid(), ${k.map((_, i) => '$' + (i + 1)).join(',')}) returning id`, Object.values(cols));
  if (!r.ok) throw new Error(r.msg);
  return r.rows[0].id;
}
// pornire simultană: toate conexiunile sunt deja deschise, apoi Promise.all
await Promise.all(Array.from({ length: N + 1 }, (_, i) => as(i, 'select 1')));

// ---------- A. licitație publică: N oferte simultane, 2 runde ----------
{
  const load = await newLoad({});
  const t0 = performance.now();
  const round = async () => Promise.all(Array.from({ length: N }, (_, k) => as(k + 1, 'select price_eur from place_bid($1, $2)', [load, 1000 + 10 * Math.floor(Math.random() * 390)])));
  const r1 = await round(); const r2 = await round();
  const all = [...r1, ...r2]; const dt = performance.now() - t0;
  const ok = all.filter((r) => r.ok).length;
  const bad = all.filter((r) => !r.ok && !/Oferta trebuie|sub cea mai bună|nu poți|mai mică|pas/i.test(r.msg));
  console.log(`A: ${all.length} oferte simultane de la ${N} transportatori în ${dt.toFixed(0)} ms — acceptate ${ok}, refuzate după reguli ${all.length - ok - bad.length}, alte erori ${bad.length}; latență p50 ${pct(all.map((r) => r.ms), .5).toFixed(0)} ms, p95 ${pct(all.map((r) => r.ms), .95).toFixed(0)} ms`);
  if (bad.length) console.log('   exemple erori:', [...new Set(bad.map((b) => b.code + ' ' + b.msg))].slice(0, 3));
  check(bad.length === 0, 'A: nicio eroare neașteptată (deadlock / serializare / constrângere)');
  const { rows: [s] } = await admin.query(`select l.bid_count, l.best_bid_eur,
      (select count(*) from bids where load_id = l.id and status = 'activa')::int as active,
      (select min(price_eur) from bids where load_id = l.id and status = 'activa') as min_active,
      (select count(*) from (select carrier_company_id from bids where load_id = l.id and status in ('activa','contraoferta') group by 1 having count(*) > 1) d)::int as dup,
      (select count(*) from bid_events where load_id = l.id)::int as events,
      (select bool_and(gap >= 10) from (select price_eur - lag(price_eur) over (order by price_eur) as gap from bids where load_id = l.id and status = 'activa') g where gap is not null) as gaps_ok
    from loads l where id = $1`, [load]);
  check(s.bid_count === s.active && Number(s.best_bid_eur) === Number(s.min_active), `A: statistici denormalizate corecte (bid_count=${s.bid_count}, best=${s.best_bid_eur})`);
  check(s.dup === 0, 'A: maximum o ofertă activă per transportator');
  check(s.gaps_ok !== false, 'A: regula licitației inverse respectată sub concurență (diferență ≥ pasul minim între oferte active)');
  check(s.events >= ok, `A: istoric imuabil complet (${s.events} evenimente ≥ ${ok} oferte acceptate)`);
}
// ---------- B. proxy-bidding: N licitații automate simultane ----------
{
  const load = await newLoad({});
  const mins = Array.from({ length: N }, () => 1000 + 10 * Math.floor(Math.random() * 300));
  const t0 = performance.now();
  const res = await Promise.all(mins.map((m, k) => as(k + 1, 'select set_proxy_bid($1, $2)', [load, m])));
  const dt = performance.now() - t0;
  const bad = res.filter((r) => !r.ok);
  console.log(`B: ${N} proxy-bid simultane în ${dt.toFixed(0)} ms, erori ${bad.length}`, bad.length ? [...new Set(bad.map((b) => b.msg))].slice(0, 3) : '');
  const { rows: [s] } = await admin.query(`select l.best_bid_eur, (select carrier_company_id from bids where load_id = l.id and status = 'activa' order by price_eur, created_at limit 1) as leader,
      (select count(*) from bids b where load_id = l.id and status = 'activa' and price_eur < (select min_price_eur from proxy_bids p where p.load_id = b.load_id and p.carrier_company_id = b.carrier_company_id))::int as below_min
    from loads l where id = $1`, [load]);
  const lowest = Math.min(...mins);
  const { rows: [lp] } = await admin.query(`select min_price_eur from proxy_bids where load_id = $1 and carrier_company_id = $2`, [load, s.leader]);
  check(bad.length === 0, 'B: niciun proxy-bid eșuat');
  check(s.below_min === 0, 'B: nicio ofertă automată sub minimul transportatorului');
  check(Number(lp.min_price_eur) === lowest, `B: câștigă transportatorul cu minimul cel mai mic (${lowest} €), oferta curentă ${s.best_bid_eur} €`);
}
// ---------- C. book_now: N rezervări simultane ----------
{
  const load = await newLoad({ bid_mode: 'licitatie_fix', book_now_eur: 3000 });
  const res = await Promise.all(Array.from({ length: N }, (_, k) => as(k + 1, 'select book_now($1)', [load])));
  const wins = res.filter((r) => r.ok).length;
  const { rows: [s] } = await admin.query(`select status, (select count(*) from bookings where load_id = $1)::int as bk, (select count(*) from bids where load_id = $1 and status = 'acceptata')::int as acc from loads where id = $1`, [load]);
  check(wins === 1 && s.bk === 1 && s.acc === 1 && s.status === 'atribuit', `C: ${N} „Rezervă acum” simultane → exact 1 câștigător (${wins}), 1 booking, încărcare atribuită`);
}
// ---------- D. accept_bid: expeditorul acceptă 2 oferte diferite în paralel (×25 încercări) ----------
{
  const load = await newLoad({});
  for (let k = 1; k <= 30; k++) await as(k, 'select place_bid($1, $2)', [load, 4000 - k * 20]);
  const { rows: bids } = await admin.query(`select id from bids where load_id = $1 and status = 'activa'`, [load]);
  const res = await Promise.all(Array.from({ length: 50 }, (_, k) => as(0, 'select accept_bid($1)', [bids[k % bids.length].id])));
  const wins = res.filter((r) => r.ok).length;
  const { rows: [s] } = await admin.query(`select (select count(*) from bookings where load_id = $1)::int as bk, (select count(*) from bids where load_id = $1 and status = 'acceptata')::int as acc`, [load]);
  check(wins === 1 && s.bk === 1 && s.acc === 1, `D: 50 acceptări paralele pe ${bids.length} oferte → 1 atribuire (${wins} succes, ${s.bk} booking)`);
}
// ---------- E. anti-sniping sub concurență ----------
{
  const load = await newLoad({ bid_deadline: new Date(Date.now() + 5 * 60e3).toISOString() });
  await admin.query(`update loads set bid_deadline = clock_timestamp() + interval '30 seconds' where id = $1`, [load]);
  await Promise.all(Array.from({ length: N }, (_, k) => as(k + 1, 'select place_bid($1, $2)', [load, 1000 + 10 * k])));
  const { rows: [s] } = await admin.query(`select extensions, extract(epoch from bid_deadline - clock_timestamp())::int as left_s from loads where id = $1`, [load]);
  check(s.extensions >= 1 && s.extensions <= 3 && s.left_s > 60, `E: ${N} oferte în ultimul minut → prelungire +60 s (extensii=${s.extensions}, rămas ${s.left_s}s), fără prelungiri în cascadă`);
}
await pool.end(); await admin.end();
console.log(failures ? `\n${failures} verificări EȘUATE` : '\nToate verificările de concurență au trecut');
process.exit(failures ? 1 : 0);
