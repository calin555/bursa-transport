import { FileText } from 'lucide-react';
import { useEffect, useState } from 'react';
import * as api from '../data/api';
import { fmtDateTime } from './ui';

// Administrare: coada de verificări manuale, blocare firme, scor de risc, conturi duplicate, jurnal de audit.
export default function AdminPage({ go, say, companies, onChanged }) {
  const [tab, setTab] = useState('queue');
  const [queue, setQueue] = useState([]);
  const [dups, setDups] = useState([]);
  const [audit, setAudit] = useState([]);
  const [err, setErr] = useState('');
  const load = async () => {
    setErr('');
    try {
      const [q, d, a] = await Promise.all([api.adminReviewQueue(), api.adminDuplicates(), api.adminAudit(150)]);
      setQueue(q); setDups(d || []); setAudit(a || []);
    } catch (e) { setErr(e.message); }
  };
  useEffect(() => { load(); }, []);
  const act = async (fn, msg) => { try { await fn(); say(msg, 'ok'); await load(); onChanged && onChanged(); } catch (e) { say(e.message, 'err'); } };
  const openDoc = async (path) => { try { window.open(await api.documentUrl(path), '_blank', 'noopener'); } catch (e) { say(e.message, 'err'); } };
  const list = Object.values(companies).filter((c) => !c.demo).sort((a, b) => (b.riskScore || 0) - (a.riskScore || 0));

  return (
    <section className="fade-in">
      <div className="page-head"><div><h1>Administrare</h1><p className="muted small">Verificări manuale, risc, duplicate și jurnal de audit</p></div></div>
      <div className="tabs" role="tablist">
        {[['queue', `Verificări (${queue.length})`], ['companies', 'Firme și risc'], ['dups', `Duplicate (${dups.length})`], ['audit', 'Audit']].map(([k, t]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t}</button>
        ))}
      </div>
      {err && <div className="alert error-alert">{err}</div>}
      {tab === 'queue' && (
        <div className="stack">
          {queue.length === 0 && <p className="muted">Nicio cerere în așteptare.</p>}
          {queue.map((v) => (
            <div key={v.id} className="card">
              <div><b>{companies[v.companyId]?.name || v.companyId}</b> · {api.VERIFICATION_LABEL[v.kind]} · <small className="muted">{fmtDateTime(v.createdAt)}</small></div>
              <dl className="details">{Object.entries(v.submitted || {}).map(([k, val]) => <div key={k} className="drow"><dt>{k}</dt><dd>{String(val)}</dd></div>)}</dl>
              {v.summary?.reason && <p className="hint">Motiv revizuire: {v.summary.reason}{v.summary.official_name ? ` (denumire oficială: ${v.summary.official_name})` : ''}</p>}
              <div className="head-btns">{v.docs.map((d) => <button key={d.path} className="btn small" onClick={() => openDoc(d.path)}><FileText className="ico-sm" aria-hidden /> {d.name}</button>)}</div>
              {v.method === 'manual' ? (
                <div className="head-btns">
                  <button className="btn small primary" onClick={() => { const note = window.prompt('Notă (ce ai verificat):', 'Document verificat'); if (note !== null) act(() => api.adminReview(v.id, true, note, v.validUntil, v.limitEur), 'Aprobat'); }}>Aprobă</button>
                  <button className="btn small danger" onClick={() => { const note = window.prompt('Motivul respingerii:'); if (note) act(() => api.adminReview(v.id, false, note), 'Respins'); }}>Respinge</button>
                </div>
              ) : <p className="hint">Verificare automată cu denumire diferită: firma trebuie să ceară corectarea denumirii sau să trimită dovada.</p>}
            </div>
          ))}
        </div>
      )}
      {tab === 'companies' && (
        <table className="verif-table">
          <thead><tr><th>Firmă</th><th>Risc</th><th>Verificări</th><th></th></tr></thead>
          <tbody>
            {list.map((c) => (
              <tr key={c.id}>
                <td><button className="link" onClick={() => go('company', c.id)}>{c.name}</button> <small className="muted">{c.cui}</small></td>
                <td><b className={c.riskScore >= 70 ? 'risk-high' : c.riskScore >= 40 ? 'risk-mid' : ''}>{c.riskScore ?? '—'}</b></td>
                <td><small>{[c.cuiVerified && 'ANAF', c.viesVerified && 'VIES', c.licenseVerified && 'licență', c.cmrVerified && 'CMR', c.ibanVerified && 'IBAN', c.representativeVerified && 'reprezentant'].filter(Boolean).join(', ') || 'niciuna'}</small></td>
                <td>{c.blocked
                  ? <button className="btn small" onClick={() => act(() => api.adminBlock(c.id, false, null), 'Firmă deblocată')}>Deblochează</button>
                  : <button className="btn small danger" onClick={() => { const r = window.prompt('Motivul blocării:'); if (r) act(() => api.adminBlock(c.id, true, r), 'Firmă blocată; ofertele active au fost retrase'); }}>Blochează</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {tab === 'dups' && (
        <div className="stack">
          {dups.length === 0 && <p className="muted">Nu există firme cu CUI sau telefon identic.</p>}
          {dups.map((d, i) => <div key={i} className="card"><b>{d.match_type}: {d.match_value}</b><p>{(d.names || []).join(' · ')}</p></div>)}
        </div>
      )}
      {tab === 'audit' && (
        <table className="verif-table">
          <thead><tr><th>Când</th><th>Tabel</th><th>Operație</th><th>Rând</th><th>Actor</th></tr></thead>
          <tbody>{audit.map((a) => <tr key={a.id}><td><small>{fmtDateTime(a.at)}</small></td><td>{a.tbl}</td><td>{a.op}</td><td><small>{String(a.row_id || '').slice(0, 8)}</small></td><td><small>{a.actor ? a.actor.slice(0, 8) : 'sistem'}</small></td></tr>)}</tbody>
        </table>
      )}
    </section>
  );
}
