import { FileText } from 'lucide-react';
import { useDialog } from './Dialog';
import { useEffect, useState } from 'react';
import * as api from '../data/api';
import { fmtDateTime, TestBadge } from './ui';
import TrafficPanel from './TrafficPanel';
import { AdminIncidents } from './IncidentsPage';

// Administrare: coada de verificări manuale, blocare firme, scor de risc, conturi duplicate, jurnal de audit.
export default function AdminPage({ go, say, companies, onChanged, param }) {
  const dialog = useDialog();
  const [tab, setTab] = useState(param === 'incidente' ? 'incidents' : 'activation');
  const [ob, setOb] = useState({ pending: [], claims: [], signals: [], gdpr: [] });
  const [queue, setQueue] = useState([]);
  const [dups, setDups] = useState([]);
  const [audit, setAudit] = useState([]);
  const [errs, setErrs] = useState([]);
  const [risk, setRisk] = useState({});
  const [err, setErr] = useState('');
  const load = async () => {
    setErr('');
    try {
      const [q, d, a, o, e, rk] = await Promise.all([api.adminReviewQueue(), api.adminDuplicates(), api.adminAudit(150), api.adminOnboardingQueue(), api.adminClientErrors(100).catch(() => []), api.adminCompanyRisk().catch(() => ({}))]);
      setErrs(e || []); setRisk(rk || {});
      setQueue(q); setDups(d || []); setAudit(a || []); setOb(o || { pending: [], claims: [], signals: [], gdpr: [] });
    } catch (e) { setErr(e.message); }
  };
  useEffect(() => { load(); }, []);
  const ask = (o) => dialog.prompt({ multiline: true, ...o });
  const act = async (fn, msg) => { try { await fn(); say(msg, 'ok'); await load(); onChanged && onChanged(); } catch (e) { say(e.message, 'err'); } };
  const openDoc = async (path) => { try { window.open(await api.documentUrl(path), '_blank', 'noopener'); } catch (e) { say(e.message, 'err'); } };
  const list = Object.values(companies).filter((c) => !c.demo).map((c) => ({ ...c, riskScore: risk[c.id] ?? c.riskScore })).sort((a, b) => (b.riskScore || 0) - (a.riskScore || 0));

  return (
    <section className="fade-in">
      <div className="page-head"><div><h1>Administrare</h1><p className="muted small">Verificări manuale, risc, duplicate și jurnal de audit</p></div></div>
      <div className="tabs" role="tablist">
        {[['activation', `Activări (${ob.pending.length})`], ['incidents', 'Incidente'], ['queue', `Documente (${queue.length})`], ['claims', `Revendicări (${ob.claims.length})`], ['signals', `Semnale risc (${ob.signals.length})`], ['gdpr', `GDPR (${ob.gdpr.length})`], ['companies', 'Firme și risc'], ['dups', `Duplicate (${dups.length})`], ['audit', 'Audit'], ['errors', `Erori site (${errs.length})`], ['traffic', 'Trafic site']].map(([k, t]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t}</button>
        ))}
      </div>
      {err && <div className="alert error-alert">{err}</div>}
      {tab === 'traffic' && <TrafficPanel />}
      {tab === 'incidents' && <AdminIncidents go={go} say={say} companies={companies} />}
      {tab === 'errors' && (
        <div className="card" data-testid="admin-errors">
          <p className="muted small">Erori JavaScript raportate automat de browserele vizitatorilor (ultimele 100, păstrate 30 de zile, fără IP).</p>
          {!errs.length ? <p className="muted">Nicio eroare raportată.</p> : (
            <ul className="audit-list">
              {errs.map((x) => (
                <li key={x.id}><b>{x.message}</b><br /><span className="muted small">{fmtDateTime(x.at)} · {x.url || '—'}{x.release ? ` · versiunea ${x.release}` : ''}{x.user_id ? ' · utilizator autentificat' : ''}</span>
                  {x.stack && <details><summary className="small">Detalii tehnice</summary><pre className="small" style={{ whiteSpace: 'pre-wrap' }}>{x.stack}</pre></details>}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {tab === 'activation' && (
        <div className="stack" data-testid="admin-activation">
          {ob.outbox_pending > 0 && <div className="alert warn-alert">{ob.outbox_pending} email(uri) de notificare așteaptă un furnizor de email (neconfigurat). Notificările în aplicație funcționează.</div>}
          {ob.pending.length === 0 && <p className="muted">Nicio firmă în așteptarea activării.</p>}
          {ob.pending.map((c) => (
            <div key={c.id} className="card" data-company={c.name}>
              <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                <span><b>{c.name}</b> {(c.isTest || c.is_test) && <TestBadge />} <small className="muted">{c.cui} · {c.country} · {c.type}</small></span>
                <span className="small">Stare: <b>{{ none: 'necerută', pending: 'în așteptare', suspended: 'suspendată' }[c.status] || c.status}</b> · risc <b className={c.risk >= 70 ? 'risk-high' : ''}>{c.risk}</b>{c.open_signals ? ` · ${c.open_signals} semnale` : ''}</span>
              </div>
              <div className="vbadges" style={{ margin: '8px 0' }}>{Object.entries(c.steps || {}).map(([k, st]) => <span key={k} className={`vbadge ${st === 'verified' ? 'ok' : st === 'in_review' ? 'warn' : st === 'rejected' || st === 'expired' ? 'no' : 'na'}`}>{api.STEP_LABEL[k] || k}: {api.STEP_STATUS[st] || st}</span>)}</div>
              {c.note && <p className="hint">{c.note}</p>}
              <div className="head-btns">
                <button className="btn small primary" data-testid="admin-approve" onClick={async () => { const n = await ask({ title: 'Aprobi activarea comercială?', label: 'Notă (ce ai verificat)', confirmLabel: 'Aprobă', tone: 'success', defaultValue: 'Verificat manual de administrator' }); if (n !== null) act(() => api.adminSetCommercial(c.id, 'approved', n), 'Firmă activată comercial'); }}>Aprobă</button>
                <button className="btn small danger" onClick={async () => { const n = await ask({ title: 'Respingi cererea?', label: 'Motivul respingerii', confirmLabel: 'Respinge', tone: 'danger', required: true }); if (n) act(() => api.adminSetCommercial(c.id, 'rejected', n), 'Activare respinsă'); }}>Respinge</button>
                {c.status !== 'suspended' && <button className="btn small" onClick={async () => { const n = await ask({ title: 'Suspenzi firma?', label: 'Motivul suspendării', confirmLabel: 'Suspendă', tone: 'danger', required: true }); if (n) act(() => api.adminSetCommercial(c.id, 'suspended', n), 'Firmă suspendată; ofertele active au fost retrase'); }}>Suspendă</button>}
              </div>
            </div>
          ))}
          <p className="hint">Firmele activate pot fi suspendate din tabul „Firme și risc” (blocare) sau din semnalele de risc.</p>
        </div>
      )}
      {tab === 'claims' && (
        <div className="stack">
          {ob.claims.length === 0 && <p className="muted">Nicio revendicare.</p>}
          {ob.claims.map((c) => (
            <div key={c.id} className="card">
              <div><b>{c.email}</b> pretinde că reprezintă <b>{c.company}</b> · <small className="muted">{fmtDateTime(c.created_at)}</small></div>
              <dl className="details">{Object.entries(c.submitted || {}).map(([k, val]) => <div key={k} className="drow"><dt>{k}</dt><dd>{String(val)}</dd></div>)}</dl>
              <div className="head-btns">
                <button className="btn small primary" onClick={async () => { const n = await ask({ title: 'Aprobi revendicarea?', label: 'Notă (cum ai confirmat)', confirmLabel: 'Aprobă', tone: 'success', required: true }); if (n) act(() => api.adminResolveClaim(c.id, true, n), 'Revendicare aprobată: utilizatorul a fost adăugat la firmă'); }}>Aprobă</button>
                <button className="btn small danger" onClick={async () => { const n = await ask({ title: 'Respingi cererea?', label: 'Motivul respingerii', confirmLabel: 'Respinge', tone: 'danger', required: true }); if (n) act(() => api.adminResolveClaim(c.id, false, n), 'Revendicare respinsă'); }}>Respinge</button>
              </div>
            </div>
          ))}
        </div>
      )}
      {tab === 'signals' && (
        <table className="verif-table">
          <thead><tr><th>Când</th><th>Firmă</th><th>Semnal</th><th>Grav.</th><th></th></tr></thead>
          <tbody>{ob.signals.map((f) => (
            <tr key={f.id}><td><small>{fmtDateTime(f.created_at)}</small></td><td>{f.company || '—'}</td><td>{f.kind}<br /><small className="muted">{JSON.stringify(f.details || {}).slice(0, 120)}</small></td><td>{f.severity}</td>
              <td><button className="btn small" onClick={() => act(() => api.adminResolveSignal(f.id, 'dismissed', 'fals pozitiv'), 'Semnal închis')}>Închide</button> <button className="btn small" onClick={() => act(() => api.adminResolveSignal(f.id, 'confirmed', 'confirmat'), 'Semnal confirmat')}>Confirmă</button></td></tr>
          ))}</tbody>
        </table>
      )}
      {tab === 'gdpr' && (
        <div className="stack">
          {ob.gdpr.length === 0 && <p className="muted">Nicio cerere GDPR deschisă.</p>}
          {ob.gdpr.map((g) => (
            <div key={g.id} className="card"><b>{g.kind === 'delete' ? 'Ștergere cont' : g.kind}</b> · {g.email} · <small className="muted">{fmtDateTime(g.created_at)}</small>{g.note && <p className="small">{g.note}</p>}
              <div className="head-btns"><button className="btn small" onClick={async () => { const n = await ask({ title: 'Închizi cererea GDPR?', label: 'Ce ai făcut', confirmLabel: 'Marchează rezolvată', tone: 'primary', required: true }); if (n) act(() => api.adminResolveGdpr(g.id, 'done', n), 'Cerere închisă'); }}>Marchează rezolvată</button></div></div>
          ))}
        </div>
      )}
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
                  <button className="btn small primary" onClick={async () => { const note = await ask({ title: 'Aprobi documentul?', label: 'Notă (ce ai verificat)', confirmLabel: 'Aprobă', tone: 'success', defaultValue: 'Document verificat' }); if (note !== null) act(() => api.adminReview(v.id, true, note, v.validUntil, v.limitEur), 'Aprobat'); }}>Aprobă</button>
                  <button className="btn small danger" onClick={async () => { const note = await ask({ title: 'Respingi cererea?', label: 'Motivul respingerii', confirmLabel: 'Respinge', tone: 'danger', required: true }); if (note) act(() => api.adminReview(v.id, false, note), 'Respins'); }}>Respinge</button>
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
                <td><button className="link" onClick={() => go('company', c.id)}>{c.name}</button> {c.isTest && <TestBadge />} <small className="muted">{c.cui}</small></td>
                <td><b className={c.riskScore >= 70 ? 'risk-high' : c.riskScore >= 40 ? 'risk-mid' : ''}>{c.riskScore ?? '—'}</b></td>
                <td><small>{[c.cuiVerified && 'ANAF', c.viesVerified && 'VIES', c.licenseVerified && 'licență', c.cmrVerified && 'CMR', c.ibanVerified && 'IBAN', c.representativeVerified && 'reprezentant'].filter(Boolean).join(', ') || 'niciuna'}</small></td>
                <td>{c.blocked
                  ? <button className="btn small" onClick={() => act(() => api.adminBlock(c.id, false, null), 'Firmă deblocată')}>Deblochează</button>
                  : <button className="btn small danger" onClick={async () => { const r = await ask({ title: 'Blochezi firma?', label: 'Motivul blocării', confirmLabel: 'Blochează', tone: 'danger', required: true }); if (r) act(() => api.adminBlock(c.id, true, r), 'Firmă blocată; ofertele active au fost retrase'); }}>Blochează</button>}</td>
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
