import { useEffect, useMemo, useState } from 'react';
import * as api from '../data/api';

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
    <div className="card">
      <div className="card-head"><h2>{title}</h2></div>
      {!rows.length ? <p className="muted small">{empty}</p> : (
        <div className="table-wrap"><table className="table">
          <thead><tr>{head.map((h, i) => <th key={h} style={i === head.length - 1 ? { textAlign: 'right' } : undefined}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r.slice(0, -1).join('|')}>{r.map((c, i) => <td key={i} style={i === r.length - 1 ? { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } : undefined}>{c}</td>)}</tr>)}</tbody>
        </table></div>
      )}
    </div>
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
    <div className="stack" data-testid="admin-traffic">
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <h2 style={{ margin: 0 }}>Trafic site (fără cookies)</h2>
            <p className="muted small" style={{ margin: '4px 0 0' }}>Afișări de pagini numărate anonim pe cargobursa.ro: fără cookie-uri, fără IP, fără identificatori. Se numără toți vizitatorii, inclusiv cei care nu acceptă Google Analytics. Roboții cunoscuți sunt excluși.</p>
          </div>
          <div className="seg" role="radiogroup" aria-label="Perioada">
            {[7, 30, 90].map((d) => <button key={d} type="button" role="radio" aria-checked={days === d} className={days === d ? 'on' : ''} onClick={() => setDays(d)}>{d} zile</button>)}
          </div>
        </div>
        {err && <div className="alert error-alert">{err}</div>}
        {rows && <p style={{ margin: '10px 0 0' }}><b>{v.total}</b> afișări în ultimele {days} zile.</p>}
        {!rows && !err && <p className="muted small">Se încarcă…</p>}
      </div>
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
