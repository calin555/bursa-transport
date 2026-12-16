import { useEffect, useMemo, useState } from 'react';
import * as api from '../data/api';
import { Card, CardHeader } from './kit';

// Administrare → Trafic site (fără cookies): vizite numărate anonim, agregate pe zi / pagină / sursă.
// Nu conține IP, cookie-uri sau identificatori; un vizitator care deschide 3 pagini apare ca 3 afișări.
const sumBy = (rows, key) => {
  const m = new Map();
  for (const r of rows) { const k = key(r); m.set(k, (m.get(k) || 0) + Number(r.visits || 0)); }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};
const fmtDay = (d) => String(d).split('-').reverse().join('.');

function Table({ title, head, rows, empty = 'Nicio vizită în perioada aleasă.' }) {
  return (
    <Card>
      <CardHeader title={title} />
      {!rows.length ? <p className="px-5 py-4 text-[13px] text-muted">{empty}</p> : (
        <div className="table-wrap scroll-thin overflow-x-auto"><table className="table w-full border-collapse text-[13px]">
          <thead><tr className="border-b border-line">{head.map((h, i) => <th key={h} className={`px-5 py-2.5 text-[11.5px] font-medium uppercase tracking-[.06em] text-muted ${i === head.length - 1 ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r.slice(0, -1).join('|')} className="border-b border-line last:border-0 hover:bg-surface-2">{r.map((c, i) => <td key={i} className={`px-5 py-2.5 ${i === r.length - 1 ? 'text-right font-mono tnum' : 'break-all'}`}>{c}</td>)}</tr>)}</tbody>
        </table></div>
      )}
    </Card>
  );
}

export default function TrafficPanel() {
  const [days, setDays] = useState(30);
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let on = true; setRows(null); setErr('');
    api.adminSiteTraffic(days).then((r) => on && setRows(r || [])).catch((e) => on && setErr(e.message));
    return () => { on = false; };
  }, [days]);
  const v = useMemo(() => {
    const r = rows || [];
    const landings = r.filter((x) => x.referrer_host || x.utm_source);
    return {
      total: r.reduce((s, x) => s + Number(x.visits || 0), 0),
      byDay: sumBy(r, (x) => x.day).sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([d, n]) => [fmtDay(d), n]),
      byPath: sumBy(r, (x) => x.path).slice(0, 15),
      byUtm: sumBy(r.filter((x) => x.utm_source || x.utm_campaign), (x) => `${x.utm_source || '—'}\u0000${x.utm_campaign || '—'}`).map(([k, n]) => [...k.split('\u0000'), n]),
      byRef: sumBy(landings.filter((x) => x.referrer_host), (x) => x.referrer_host).slice(0, 15),
      detail: r.filter((x) => x.utm_source || x.utm_campaign).slice(0, 60).map((x) => [fmtDay(x.day), x.path, x.utm_source || '—', x.utm_campaign || '—', x.visits]),
    };
  }, [rows]);

  return (
    <div className="stack grid gap-4" data-testid="admin-traffic">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4 p-5">
          <div className="min-w-0 max-w-2xl">
            <h2 className="font-display text-[17px] font-semibold tracking-[-0.01em]">Trafic site (fără cookies)</h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-muted">Afișări de pagini numărate anonim pe cargobursa.ro: fără cookie-uri, fără IP, fără identificatori. Se numără toți vizitatorii, inclusiv cei care nu acceptă Google Analytics. Roboții cunoscuți sunt excluși.</p>
          </div>
          <div className="seg inline-flex rounded-xl border border-line bg-surface-2 p-1" role="radiogroup" aria-label="Perioada">
            {[7, 30, 90].map((d) => <button key={d} type="button" role="radio" aria-checked={days === d} className={`h-8 rounded-[9px] px-3.5 text-[13px] font-semibold transition-colors ${days === d ? 'on bg-surface text-fg shadow-[0_1px_3px_rgb(2_6_23/.18)] dark:bg-surface-3' : 'text-muted hover:text-fg'}`} onClick={() => setDays(d)}>{d} zile</button>)}
          </div>
        </div>
        {err && <div className="alert error-alert mx-5 mb-4 rounded-xl border border-bad/30 bg-bad-soft px-4 py-3 text-[13px] text-bad" role="alert">{err}</div>}
        {rows && <p className="border-t border-line px-5 py-4 text-[13.5px] text-muted"><b className="mr-1 font-mono text-[22px] font-semibold text-fg tnum">{v.total}</b> afișări în ultimele {days} zile.</p>}
        {!rows && !err && <p className="px-5 pb-4 text-[13px] text-muted">Se încarcă…</p>}
      </Card>
      {rows && <>
        <Table title="Pe zile" head={['Zi', 'Afișări']} rows={v.byDay} />
        <Table title="Din emailuri și campanii (UTM)" head={['utm_source', 'utm_campaign', 'Afișări']} rows={v.byUtm}
          empty="Nicio vizită cu parametri UTM încă. Pune în linkurile din emailuri ?utm_source=email&utm_campaign=numele-campaniei." />
        <Table title="Pagini" head={['Pagină', 'Afișări']} rows={v.byPath} />
        <Table title="De unde vin (site-ul care a trimis vizitatorul)" head={['Domeniu', 'Vizite']} rows={v.byRef} empty="Nicio vizită venită de pe alt site în perioada aleasă." />
        {v.detail.length > 0 && <Table title="Detaliu campanii pe zi și pagină" head={['Zi', 'Pagină', 'utm_source', 'utm_campaign', 'Afișări']} rows={v.detail} />}
      </>}
    </div>
  );
}
