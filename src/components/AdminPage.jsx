import { FileText, Trash2 } from 'lucide-react';
import { useDialog } from './Dialog';
import { useEffect, useState } from 'react';
import * as api from '../data/api';
import { fmtDateTime, TestBadge } from './ui';
import TrafficPanel from './TrafficPanel';
import { AdminIncidents } from './IncidentsPage';
import { Badge, Button, Card, PageHeader, cn } from './kit';

const TABLE = 'w-full border-collapse text-[13.5px]';
const TH = 'px-3 py-2 text-left text-[11.5px] font-medium uppercase tracking-[.06em] text-muted';
const TR = 'border-b border-line hover:bg-surface-2';
const TD = 'px-3 py-2 align-top';
const MONO = 'font-mono tnum text-[12px] text-muted';
const Empty = ({ children }) => <p className="rounded-xl border border-dashed border-line-2 px-4 py-6 text-center text-[13.5px] text-muted">{children}</p>;
const Hint = ({ children }) => <p className="text-[12.5px] text-muted">{children}</p>;
const Alert = ({ tone = 'bad', children }) => <div role="alert" className={cn('mb-3 rounded-xl border px-4 py-2.5 text-[13.5px]', tone === 'warn' ? 'border-warn/30 bg-warn-soft text-warn' : 'border-bad/30 bg-bad-soft text-bad')}>{children}</div>;
const Details = ({ obj }) => <dl className="my-2 grid gap-x-6 gap-y-1 text-[13px] sm:grid-cols-2">{Object.entries(obj || {}).map(([k, val]) => <div key={k} className="flex justify-between gap-3 border-b border-line py-1"><dt className="text-muted">{k}</dt><dd className="break-all text-right font-mono text-[12px]">{String(val)}</dd></div>)}</dl>;
const Actions = ({ children }) => <div className="mt-3 flex flex-wrap gap-2">{children}</div>;
const stepTone = (st) => (st === 'verified' ? 'ok' : st === 'in_review' ? 'warn' : st === 'rejected' || st === 'expired' ? 'bad' : 'neutral');
const riskCls = (n) => (n >= 70 ? 'text-bad' : n >= 40 ? 'text-warn' : 'text-fg-2');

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
  const [showNotRequested, setShowNotRequested] = useState(false);
  // cererile reale (au apăsat „Trimite spre aprobare”) primele, cele mai noi sus; restul separat
  const actReq = ob.pending.filter((c) => c.status === 'pending').sort((a, b) => String(b.requested_at || '').localeCompare(String(a.requested_at || '')));
  const actOther = ob.pending.filter((c) => c.status !== 'pending').sort((a, b) => (a.status === 'suspended' ? -1 : 0) - (b.status === 'suspended' ? -1 : 0));
  const actCard = (c) => (
    <Card as="div" key={c.id} className="p-4" data-company={c.name}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <span><b className="font-display text-[15px]">{c.name}</b> {(c.isTest || c.is_test) && <TestBadge />} <span className={MONO}>{c.cui} · {c.country} · {c.type}</span></span>
        <span className="text-[12.5px] text-muted">Stare: <b className="text-fg">{{ none: 'necerută', pending: 'în așteptare', suspended: 'suspendată' }[c.status] || c.status}</b> · risc <b className={cn('font-mono tnum', riskCls(c.risk))}>{c.risk}</b>{c.open_signals ? ` · ${c.open_signals} semnale` : ''}</span>
      </div>
      <div className="my-2.5 flex flex-wrap gap-1.5">{Object.entries(c.steps || {}).map(([k, st]) => <Badge key={k} tone={stepTone(st)} size="sm">{api.STEP_LABEL[k] || k}: {api.STEP_STATUS[st] || st}</Badge>)}</div>
      {c.note && <Hint>{c.note}</Hint>}
      <Actions>
        <Button size="sm" variant="primary" data-testid="admin-approve" onClick={async () => { const n = await ask({ title: 'Aprobi activarea comercială?', label: 'Notă (ce ai verificat)', confirmLabel: 'Aprobă', tone: 'success', defaultValue: 'Verificat manual de administrator' }); if (n !== null) act(() => api.adminSetCommercial(c.id, 'approved', n), 'Firmă activată comercial'); }}>Aprobă</Button>
        <Button size="sm" variant="danger" onClick={async () => { const n = await ask({ title: 'Respingi cererea?', label: 'Motivul respingerii', confirmLabel: 'Respinge', tone: 'danger', required: true }); if (n) act(() => api.adminSetCommercial(c.id, 'rejected', n), 'Activare respinsă'); }}>Respinge</Button>
        {c.status !== 'suspended' && <Button size="sm" onClick={async () => { const n = await ask({ title: 'Suspenzi firma?', label: 'Motivul suspendării', confirmLabel: 'Suspendă', tone: 'danger', required: true }); if (n) act(() => api.adminSetCommercial(c.id, 'suspended', n), 'Firmă suspendată; ofertele active au fost retrase'); }}>Suspendă</Button>}
      </Actions>
    </Card>
  );
  const list = Object.values(companies).filter((c) => !c.demo).map((c) => ({ ...c, riskScore: risk[c.id] ?? c.riskScore })).sort((a, b) => (b.riskScore || 0) - (a.riskScore || 0));

  return (
    <section className="animate-fade-up">
      <PageHeader title="Administrare" sub="Verificări manuale, risc, duplicate și jurnal de audit" eyebrow="Consolă" />
      <div className="scroll-thin mb-4 flex gap-1 overflow-x-auto border-b border-line" role="tablist">
        {[['activation', `Activări (${actReq.length})`], ['incidents', 'Incidente'], ['queue', `Documente (${queue.length})`], ['claims', `Revendicări (${ob.claims.length})`], ['signals', `Semnale risc (${ob.signals.length})`], ['gdpr', `GDPR (${ob.gdpr.length})`], ['companies', 'Firme și risc'], ['dups', `Duplicate (${dups.length})`], ['audit', 'Audit'], ['errors', `Erori site (${errs.length})`], ['traffic', 'Trafic site']].map(([k, t]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={cn('-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-[13px] font-medium transition-colors', tab === k ? 'border-brand text-fg' : 'border-transparent text-muted hover:text-fg')} onClick={() => setTab(k)}>{t}</button>
        ))}
      </div>
      {err && <Alert>{err}</Alert>}
      {tab === 'traffic' && <TrafficPanel />}
      {tab === 'incidents' && <AdminIncidents go={go} say={say} companies={companies} />}
      {tab === 'errors' && (
        <Card as="div" className="p-5" data-testid="admin-errors">
          <Hint>Erori JavaScript raportate automat de browserele vizitatorilor (ultimele 100, păstrate 30 de zile, fără IP).</Hint>
          {!errs.length ? <Empty>Nicio eroare raportată.</Empty> : (
            <ul className="mt-3 divide-y divide-line">
              {errs.map((x) => (
                <li key={x.id} className="py-2.5"><b className="text-[13.5px]">{x.message}</b><br /><span className="text-[12px] text-muted">{fmtDateTime(x.at)} · {x.url || '—'}{x.release ? ` · versiunea ${x.release}` : ''}{x.user_id ? ' · utilizator autentificat' : ''}</span>
                  {x.stack && <details className="mt-1"><summary className="cursor-pointer text-[12px] text-brand-fg">Detalii tehnice</summary><pre className="mt-1 whitespace-pre-wrap rounded-lg bg-surface-2 p-2 font-mono text-[11.5px]">{x.stack}</pre></details>}</li>
              ))}
            </ul>
          )}
        </Card>
      )}
      {tab === 'activation' && (
        <div className="grid gap-3" data-testid="admin-activation">
          {ob.outbox_pending > 0 && <Alert tone="warn">{ob.outbox_pending} email(uri) de notificare așteaptă un furnizor de email (neconfigurat). Notificările în aplicație funcționează.</Alert>}
          {actReq.length === 0 && <Empty>Nicio firmă nu a cerut aprobarea.</Empty>}
          {actReq.map(actCard)}
          {actOther.length > 0 && (
            <div className="mt-2 grid gap-3">
              <button type="button" className="flex items-center justify-between rounded-xl border border-line bg-surface-2 px-4 py-3 text-left text-[14px] font-medium" aria-expanded={showNotRequested} onClick={() => setShowNotRequested((v) => !v)} data-testid="admin-not-requested">
                <span>Alte firme: n-au trimis încă spre aprobare{actOther.some((c) => c.status === 'suspended') ? ' sau suspendate' : ''} ({actOther.length})</span><span className="text-muted">{showNotRequested ? 'Ascunde' : 'Arată'}</span>
              </button>
              {showNotRequested && actOther.map(actCard)}
            </div>
          )}
          <Hint>Firmele activate pot fi suspendate din tabul „Firme și risc” (blocare) sau din semnalele de risc.</Hint>
        </div>
      )}
      {tab === 'claims' && (
        <div className="grid gap-3">
          {ob.claims.length === 0 && <Empty>Nicio revendicare.</Empty>}
          {ob.claims.map((c) => (
            <Card as="div" key={c.id} className="p-4">
              <div className="text-[14px]"><b>{c.email}</b> pretinde că reprezintă <b>{c.company}</b> · <span className={MONO}>{fmtDateTime(c.created_at)}</span></div>
              <Details obj={c.submitted} />
              <Actions>
                <Button size="sm" variant="primary" onClick={async () => { const n = await ask({ title: 'Aprobi revendicarea?', label: 'Notă (cum ai confirmat)', confirmLabel: 'Aprobă', tone: 'success', required: true }); if (n) act(() => api.adminResolveClaim(c.id, true, n), 'Revendicare aprobată: utilizatorul a fost adăugat la firmă'); }}>Aprobă</Button>
                <Button size="sm" variant="danger" onClick={async () => { const n = await ask({ title: 'Respingi cererea?', label: 'Motivul respingerii', confirmLabel: 'Respinge', tone: 'danger', required: true }); if (n) act(() => api.adminResolveClaim(c.id, false, n), 'Revendicare respinsă'); }}>Respinge</Button>
              </Actions>
            </Card>
          ))}
        </div>
      )}
      {tab === 'signals' && (
        <Card as="div" className="overflow-x-auto">
        <table className={cn('verif-table', TABLE)}>
          <thead><tr className="border-b border-line"><th className={TH}>Când</th><th className={TH}>Firmă</th><th className={TH}>Semnal</th><th className={cn(TH, 'text-right')}>Grav.</th><th className={TH}></th></tr></thead>
          <tbody>{ob.signals.map((f) => (
            <tr key={f.id} className={TR}><td className={cn(TD, MONO)}>{fmtDateTime(f.created_at)}</td><td className={TD}>{f.company || '—'}</td><td className={TD}>{f.kind}<br /><span className="text-[12px] text-muted">{JSON.stringify(f.details || {}).slice(0, 120)}</span></td><td className={cn(TD, 'text-right font-mono tnum')}>{f.severity}</td>
              <td className={cn(TD, 'whitespace-nowrap text-right')}><Button size="sm" onClick={() => act(() => api.adminResolveSignal(f.id, 'dismissed', 'fals pozitiv'), 'Semnal închis')}>Închide</Button> <Button size="sm" onClick={() => act(() => api.adminResolveSignal(f.id, 'confirmed', 'confirmat'), 'Semnal confirmat')}>Confirmă</Button></td></tr>
          ))}</tbody>
        </table>
        {!ob.signals.length && <Empty>Niciun semnal de risc.</Empty>}
        </Card>
      )}
      {tab === 'gdpr' && (
        <div className="grid gap-3">
          {ob.gdpr.length === 0 && <Empty>Nicio cerere GDPR deschisă.</Empty>}
          {ob.gdpr.map((g) => (
            <Card as="div" key={g.id} className="p-4 text-[14px]"><b>{g.kind === 'delete' ? 'Ștergere cont' : g.kind}</b> · {g.email} · <span className={MONO}>{fmtDateTime(g.created_at)}</span>{g.note && <p className="mt-1 text-[13px] text-fg-2">{g.note}</p>}
              <Actions>
                {g.kind === 'delete' && <Button size="sm" variant="danger" className="btn danger" data-testid="gdpr-erase" onClick={async () => {
                  const t = await dialog.prompt({ title: `Ștergi definitiv contul ${g.email}?`, message: 'Se șterg contul, profilul, anunțurile active, camioanele, ofertele deschise, documentele și datele de contact. Dacă firma are curse atribuite, ea rămâne anonimizată („Firmă ștearsă”) pentru evidența legală. Operația nu se poate anula.', label: 'Scrie ȘTERGE ca să confirmi', confirmLabel: 'Șterge definitiv', tone: 'danger', required: true });
                  if (t == null) return;
                  if (t.trim().toUpperCase() !== 'ȘTERGE') { say('Confirmare greșită: contul nu a fost șters.', 'err'); return; }
                  act(() => api.adminEraseAccount(g.id), 'Contul a fost șters');
                }}><Trash2 aria-hidden /> Șterge contul definitiv</Button>}
                <Button size="sm" onClick={async () => { const n = await ask({ title: 'Închizi cererea GDPR?', label: 'Ce ai făcut', confirmLabel: 'Marchează rezolvată', tone: 'primary', required: true }); if (n) act(() => api.adminResolveGdpr(g.id, 'done', n), 'Cerere închisă'); }}>{g.kind === 'delete' ? 'Închide fără ștergere' : 'Marchează rezolvată'}</Button>
              </Actions></Card>
          ))}
        </div>
      )}
      {tab === 'queue' && (
        <div className="grid gap-3">
          {queue.length === 0 && <Empty>Nicio cerere în așteptare.</Empty>}
          {queue.map((v) => (
            <Card as="div" key={v.id} className="p-4">
              <div className="text-[14px]"><b>{companies[v.companyId]?.name || v.companyId}</b> · {api.VERIFICATION_LABEL[v.kind]} · <span className={MONO}>{fmtDateTime(v.createdAt)}</span></div>
              <Details obj={v.submitted} />
              {v.summary?.reason && <Hint>Motiv revizuire: {v.summary.reason}{v.summary.official_name ? ` (denumire oficială: ${v.summary.official_name})` : ''}</Hint>}
              <Actions>{v.docs.map((d) => <Button key={d.path} size="sm" onClick={() => openDoc(d.path)}><FileText aria-hidden /> {d.name}</Button>)}</Actions>
              {v.method === 'manual' ? (
                <Actions>
                  <Button size="sm" variant="primary" onClick={async () => { const note = await ask({ title: 'Aprobi documentul?', label: 'Notă (ce ai verificat)', confirmLabel: 'Aprobă', tone: 'success', defaultValue: 'Document verificat' }); if (note !== null) act(() => api.adminReview(v.id, true, note, v.validUntil, v.limitEur), 'Aprobat'); }}>Aprobă</Button>
                  <Button size="sm" variant="danger" onClick={async () => { const note = await ask({ title: 'Respingi cererea?', label: 'Motivul respingerii', confirmLabel: 'Respinge', tone: 'danger', required: true }); if (note) act(() => api.adminReview(v.id, false, note), 'Respins'); }}>Respinge</Button>
                </Actions>
              ) : <Hint>Verificare automată cu denumire diferită: firma trebuie să ceară corectarea denumirii sau să trimită dovada.</Hint>}
            </Card>
          ))}
        </div>
      )}
      {tab === 'companies' && (
        <Card as="div" className="overflow-x-auto">
        <table className={cn('verif-table', TABLE)}>
          <thead><tr className="border-b border-line"><th className={TH}>Firmă</th><th className={cn(TH, 'text-right')}>Risc</th><th className={TH}>Verificări</th><th className={TH}></th></tr></thead>
          <tbody>
            {list.map((c) => (
              <tr key={c.id} className={TR}>
                <td className={TD}><button className="font-medium text-brand-fg hover:underline" onClick={() => go('company', c.id)}>{c.name}</button> {c.isTest && <TestBadge />} <span className={MONO}>{c.cui}</span></td>
                <td className={cn(TD, 'text-right')}><b className={cn('font-mono tnum', riskCls(c.riskScore))}>{c.riskScore ?? '—'}</b></td>
                <td className={cn(TD, 'text-[12.5px] text-muted')}><span>{[c.cuiVerified && 'ANAF', c.viesVerified && 'VIES', c.licenseVerified && 'licență', c.cmrVerified && 'CMR', c.ibanVerified && 'IBAN', c.representativeVerified && 'reprezentant'].filter(Boolean).join(', ') || 'niciuna'}</span></td>
                <td className={cn(TD, 'text-right')}>{c.blocked
                  ? <Button size="sm" onClick={() => act(() => api.adminBlock(c.id, false, null), 'Firmă deblocată')}>Deblochează</Button>
                  : <Button size="sm" variant="danger" onClick={async () => { const r = await ask({ title: 'Blochezi firma?', label: 'Motivul blocării', confirmLabel: 'Blochează', tone: 'danger', required: true }); if (r) act(() => api.adminBlock(c.id, true, r), 'Firmă blocată; ofertele active au fost retrase'); }}>Blochează</Button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </Card>
      )}
      {tab === 'dups' && (
        <div className="grid gap-3">
          {dups.length === 0 && <Empty>Nu există firme cu CUI sau telefon identic.</Empty>}
          {dups.map((d, i) => <Card as="div" key={i} className="p-4"><b className="font-mono text-[13px]">{d.match_type}: {d.match_value}</b><p className="mt-1 text-[13.5px] text-fg-2">{(d.names || []).join(' · ')}</p></Card>)}
        </div>
      )}
      {tab === 'audit' && (
        <Card as="div" className="overflow-x-auto">
        <table className={cn('verif-table', TABLE)}>
          <thead><tr className="border-b border-line"><th className={TH}>Când</th><th className={TH}>Tabel</th><th className={TH}>Operație</th><th className={TH}>Rând</th><th className={TH}>Actor</th></tr></thead>
          <tbody>{audit.map((a) => <tr key={a.id} className={TR}><td className={cn(TD, MONO)}>{fmtDateTime(a.at)}</td><td className={TD}>{a.tbl}</td><td className={TD}><Badge size="sm">{a.op}</Badge></td><td className={cn(TD, MONO)}>{String(a.row_id || '').slice(0, 8)}</td><td className={cn(TD, MONO)}>{a.actor ? a.actor.slice(0, 8) : 'sistem'}</td></tr>)}</tbody>
        </table>
        </Card>
      )}
    </section>
  );
}
