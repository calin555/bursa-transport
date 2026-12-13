import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, Download, FileText, History, MessagesSquare, Paperclip, Printer, Scale, Send, ShieldAlert, ShieldCheck } from 'lucide-react';
import * as api from '../data/api';
import { useDialog } from './Dialog';
import { EmptyState, Skeleton, fmtDateTime, money } from './ui';
import {
  DOC_KINDS, DOC_MAX_BYTES, DOC_MIME, KINDS, MSG_AUDIENCE, ROLE_LABELS, SANCTION_LABELS, SANCTION_STATUS, STATUS, STATUS_ORDER,
  adminTargets, allowedActions, deadlineInfo, dossierSummary, eventLabel, filterIncidents, fmtDate, isPaymentKind, kindLabel, kindsFor, outstanding,
  overdueDays, paymentNotice, paymentStats, roleOf, safeZipName, statusLabel, zipStore,
} from '../data/incidents';

const TONE = { ok: 'good', warn: 'mid', danger: 'bad', info: '', muted: '' };
export const IncidentStatus = ({ s }) => <span className={`chip ${TONE[STATUS[s]?.tone] || ''}`}>{statusLabel(s)}</span>;
const UUID = /^[0-9a-f-]{36}$/i;

export default function IncidentsPage({ session, go, say, param, companies }) {
  if (!session.loggedIn) return <div className="card narrow"><EmptyState icon={ShieldAlert} title="Autentifică-te pentru Centrul de incidente" action={<button className="btn primary" onClick={() => go('account')}>Intră în cont</button>} /></div>;
  if (!session.companyId && !session.isAdmin) return <div className="card narrow"><EmptyState icon={ShieldAlert} title="Înregistrează-ți firma mai întâi">Incidentele pot fi raportate doar de firmele implicate într-o comandă.</EmptyState></div>;
  const p = String(param || '');
  if (p === 'nou' || p.startsWith('nou-')) return <ReportForm loadId={p.slice(4) || null} go={go} say={say} />;
  if (UUID.test(p)) return <IncidentDetail key={p} id={p} session={session} go={go} say={say} companies={companies} />;
  return <IncidentList session={session} go={go} companies={companies} />;
}

// ---------------- listă ----------------
function IncidentList({ session, go, companies }) {
  const [list, setList] = useState(null);
  const [sanctions, setSanctions] = useState([]);
  const [err, setErr] = useState('');
  useEffect(() => {
    Promise.all([api.listIncidents(), api.mySanctions().catch(() => [])]).then(([l, s]) => { setList(l); setSanctions(s); }).catch((e) => setErr(e.message));
  }, []);
  const mine = (list || []).filter((i) => i.reporterId === session.companyId);
  const against = (list || []).filter((i) => i.respondentId === session.companyId);
  const stats = useMemo(() => paymentStats(against), [against]);
  const active = sanctions.filter((s) => s.status === 'activa' && s.level !== 'avertisment');
  const name = (id) => companies[id]?.name || 'nespecificat';
  const table = (rows, other) => (
    rows.length === 0 ? <p className="muted small">Niciun incident.</p> : (
      <ul className="mini-list">
        {rows.map((i) => (
          <li key={i.id} role="button" tabIndex={0} onClick={() => go('incidents', i.id)} onKeyDown={(e) => e.key === 'Enter' && go('incidents', i.id)}>
            <div className="grow" style={{ display: 'grid', gap: 2 }}>
              <b>{i.ref} · {kindLabel(i.kind)}</b>
              <span className="muted small">{other === 'respondent' ? 'Firma reclamată' : 'Raportat de'}: {name(other === 'respondent' ? i.respondentId : i.reporterId)} · {fmtDate(i.createdAt)}{!i.submittedAt ? ' · ciornă netrimisă' : ''}</span>
            </div>
            <div className="meta-r"><IncidentStatus s={i.status} />{i.amount != null && <span className="muted small">{money(outstanding(i.amount, i.amountPaid))} restanți</span>}</div>
          </li>
        ))}
      </ul>
    ));
  return (
    <section className="fade-in" data-testid="incidents-page">
      <div className="page-head">
        <div><h1>Centrul de incidente</h1><p className="muted small">Incidente de plată și de transport legate de comenzile tale. Confidențiale până la confirmarea de către un administrator.</p></div>
        {session.companyId && <button className="btn primary" onClick={() => go('incidents', 'nou')}><ShieldAlert className="ico-sm" aria-hidden /> Raportează incident</button>}
      </div>
      {err && <div className="alert error-alert">{err}</div>}
      {active.length > 0 && (
        <div className="alert warn-alert" role="alert"><AlertTriangle className="ico-sm" aria-hidden />
          <div>{active.map((s) => <div key={s.id}><b>{SANCTION_LABELS[s.level]}</b>: {s.reason}</div>)}
            <div className="small">Restricțiile se ridică automat după rezolvarea incidentelor confirmate. Poți cere corectarea informațiilor sau contesta decizia din pagina incidentului.</div></div>
        </div>
      )}
      {list === null ? <div className="card"><Skeleton rows={5} /></div> : (
        <div className="stack">
          {against.length > 0 && (
            <div className="card">
              <div className="card-head"><Scale className="ico" aria-hidden /><h2>Incidente raportate împotriva firmei tale</h2><span className="sub">{against.length}</span></div>
              <p className="hint">Ai drept la răspuns și la contestare, cu dovezi. Lipsa răspunsului în termen nu confirmă automat incidentul, dar dosarul ajunge la administrator doar cu dovezile celeilalte părți.</p>
              {table(against, 'reporter')}
              {stats.total > 0 && <p className="muted small" style={{ marginTop: 8 }}>Plăți: {stats.open} incidente deschise · {money(stats.outstanding)} declarați restanți · întârziere medie {stats.avgOverdue ?? 'nespecificat'} zile</p>}
            </div>
          )}
          <div className="card">
            <div className="card-head"><ShieldAlert className="ico" aria-hidden /><h2>Incidente raportate de tine</h2><span className="sub">{mine.length}</span></div>
            {table(mine, 'respondent')}
          </div>
          {session.isAdmin && <p className="hint">Toate incidentele, cu filtre și statistici: Administrare → Incidente. <button className="link" onClick={() => go('admin', 'incidente')}>Deschide</button></p>}
          <HowItWorks />
        </div>
      )}
    </section>
  );
}

function HowItWorks() {
  return (
    <details className="card small">
      <summary><b>Cum funcționează</b></summary>
      <ol className="small" style={{ paddingLeft: 18 }}>
        <li>Doar firmele implicate într-o comandă atribuită pot raporta, cu dovezi (factură, CMR, comandă, fotografii etc.). Neplata o raportează transportatorul.</li>
        <li>După trimitere, firma reclamată este notificată și are un termen de răspuns (implicit 72 de ore) în care poate contesta, recunoaște sau dovedi plata.</li>
        <li>Un administrator analizează dosarul. Asistentul automat doar semnalează neconcordanțe și posibile duplicate; nu stabilește vinovăția.</li>
        <li>Decizia este motivată și poate fi contestată o dată, în termenul afișat. Oricând se poate cere corectarea informațiilor.</li>
        <li>Doar incidentele confirmate influențează scorul public de încredere, fără sume, documente sau numele partenerilor.</li>
      </ol>
    </details>
  );
}

// ---------------- raportare ----------------
function ReportForm({ loadId, go, say }) {
  const [loads, setLoads] = useState(null);
  const [f, setF] = useState({ loadId: loadId || '', kind: '', description: '', invoiceNumber: '', invoiceDate: '', dueDate: '', amount: '', amountPaid: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { api.incidentReportableLoads().then(setLoads).catch((e) => { setErr(e.message); setLoads([]); }); }, []);
  const sel = (loads || []).find((l) => l.loadId === f.loadId);
  const kinds = sel ? kindsFor(sel.myRole) : [];
  const pay = isPaymentKind(f.kind);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  // scadența sugerată din termenul de plată al anunțului (doar sugestie; firma o poate modifica)
  useEffect(() => {
    if (pay && sel?.paymentTermsDays && f.invoiceDate && !f.dueDate) {
      const d = new Date(`${f.invoiceDate}T00:00:00`); d.setDate(d.getDate() + Number(sel.paymentTermsDays));
      setF((x) => ({ ...x, dueDate: d.toISOString().slice(0, 10) }));
    }
  }, [pay, sel, f.invoiceDate, f.dueDate]);
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const inc = await api.reportIncident(f);
      say('Ciorna incidentului a fost creată. Atașează dovezile și trimite-l.', 'ok');
      go('incidents', inc.id);
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <section className="fade-in">
      <button className="link back" onClick={() => go('incidents')}><ArrowLeft className="ico-sm" aria-hidden /> Centrul de incidente</button>
      <form className="card narrow" onSubmit={submit} data-testid="incident-form">
        <div className="card-head"><ShieldAlert className="ico" aria-hidden /><h2>Raportează un incident</h2></div>
        <div className="alert info-alert small">Raportul rămâne ciornă privată până îl trimiți. Firma reclamată îl vede doar după trimitere și are drept de răspuns. Raportează doar fapte pe care le poți dovedi; raportările false pot duce la suspendarea contului.</div>
        {loads === null ? <Skeleton rows={4} /> : loads.length === 0 ? <EmptyState icon={ShieldAlert} title="Nicio comandă atribuită">Poți raporta incidente doar pentru comenzile (cursele atribuite) la care firma ta este parte.</EmptyState> : (
          <div className="form-grid">
            <label className="field wide"><span className="field-label">Comanda <span className="req">*</span></span>
              <select required value={f.loadId} onChange={(e) => setF((x) => ({ ...x, loadId: e.target.value, kind: '' }))}>
                <option value="">Alege comanda…</option>
                {loads.map((l) => <option key={l.loadId} value={l.loadId}>{l.route} · {fmtDate(l.bookedAt)} · {l.myRole === 'carrier' ? 'client' : 'transportator'}: {l.counterpartyName || 'nespecificat'} ({l.counterpartyCui || 'CUI nespecificat'})</option>)}
              </select></label>
            {sel && <p className="hint">Preț atribuit: {money(sel.price)} · termen de plată din anunț: {sel.paymentTermsDays ? `${sel.paymentTermsDays} zile` : 'nespecificat'} · livrat: {fmtDate(sel.deliveredAt)}</p>}
            <label className="field wide"><span className="field-label">Tipul incidentului <span className="req">*</span></span>
              <select required value={f.kind} onChange={set('kind')} disabled={!sel}>
                <option value="">Alege…</option>
                {kinds.map((k) => <option key={k} value={k}>{KINDS[k].label}</option>)}
              </select>
              {sel && sel.myRole !== 'carrier' && <span className="hint">Incidentele de neplată le raportează transportatorul care nu a încasat.</span>}</label>
            {pay && (<>
              <label className="field"><span className="field-label">Număr factură <span className="req">*</span></span><input required maxLength={60} value={f.invoiceNumber} onChange={set('invoiceNumber')} /></label>
              <label className="field"><span className="field-label">Data facturii</span><input type="date" value={f.invoiceDate} onChange={set('invoiceDate')} /></label>
              <label className="field"><span className="field-label">Scadența <span className="req">*</span></span><input required type="date" value={f.dueDate} onChange={set('dueDate')} /></label>
              <label className="field"><span className="field-label">Valoare factură (€) <span className="req">*</span></span><input required type="number" min="0.01" step="0.01" value={f.amount} onChange={set('amount')} /></label>
              <label className="field"><span className="field-label">Încasat până acum (€)</span><input type="number" min="0" step="0.01" value={f.amountPaid} onChange={set('amountPaid')} /></label>
              {f.amount && f.dueDate && <p className="hint">Rest de plată: {money(outstanding(f.amount, f.amountPaid))} · întârziere: {overdueDays(f.dueDate, { amount: f.amount, paid: f.amountPaid })} zile</p>}
            </>)}
            <label className="field wide"><span className="field-label">Descriere (fapte, date, ce s-a convenit) <span className="req">*</span></span>
              <textarea required minLength={20} maxLength={4000} rows={6} value={f.description} onChange={set('description')} placeholder="Descrie obiectiv ce s-a întâmplat. Nu include date personale (CNP, telefoane private) sau acuzații care nu reies din documente." /></label>
            {err && <div className="alert error-alert">{err}</div>}
            <button className="btn primary" disabled={busy || !f.kind}>Creează ciorna</button>
          </div>
        )}
      </form>
    </section>
  );
}

// ---------------- detaliu ----------------
function IncidentDetail({ id, session, go, say, companies }) {
  const dialog = useDialog();
  const [d, setD] = useState(null);
  const [missing, setMissing] = useState(false);
  const [analysis, setAnalysis] = useState(null);
  const [notice, setNotice] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const x = await api.getIncident(id);
    if (!x) { setMissing(true); return; }
    setD(x);
    if (session.isAdmin) api.adminIncidentAnalysis(id).then(setAnalysis).catch(() => {});
  }, [id, session.isAdmin]);
  useEffect(() => { load().catch(() => setMissing(true)); }, [load]);
  if (missing) return <div className="card narrow"><EmptyState icon={ShieldAlert} title="Incidentul nu există sau nu ai acces la el" action={<button className="btn" onClick={() => go('incidents')}>Înapoi</button>} /></div>;
  if (!d) return <div className="card"><Skeleton rows={8} /></div>;
  const inc = d.incident;
  const role = roleOf(inc, session.companyId);
  const can = allowedActions(inc, role, { isAdmin: session.isAdmin });
  const reporter = companies[inc.reporterId] || {}; const respondent = companies[inc.respondentId] || {};
  const pay = isPaymentKind(inc.kind);
  const late = overdueDays(inc.dueDate, { resolvedAt: inc.resolvedAt, amount: inc.amount, paid: inc.amountPaid });
  const dl = inc.status === 'asteapta_raspuns' ? deadlineInfo(inc.responseDueAt) : null;
  const who = (companyId, fromAdmin) => (fromAdmin ? 'Administrator' : companyId === inc.reporterId ? `${reporter.name || 'Raportor'} (raportor)` : companyId === inc.respondentId ? `${respondent.name || 'Firma reclamată'} (reclamat)` : 'Administrator');

  const act = async (fn, msg) => { setBusy(true); try { await fn(); if (msg) say(msg, 'ok'); await load(); } catch (e) { say(e.message, 'err'); } finally { setBusy(false); } };
  const ask = (o) => dialog.prompt({ multiline: true, required: true, ...o });

  const respond = async (action) => {
    const titles = { contest: 'Contestă incidentul', recunoaste: 'Recunoaște situația', platit: 'Am plătit' };
    const body = await ask({ title: titles[action], label: action === 'contest' ? 'Argumentele tale (atașează și documentele doveditoare)' : action === 'platit' ? 'Detalii plată (dată, sumă, referință ordin de plată)' : 'Propunere (de ex. plan de plată)' });
    if (body) act(() => api.respondIncident(inc.id, action, body), 'Răspuns trimis');
  };
  const exportDossier = async () => {
    setBusy(true);
    try {
      const used = new Set(['dosar.txt', 'incident.json']);
      const files = [];
      for (const doc of d.documents) {
        const bytes = await api.incidentDocumentBytes(doc.path);
        files.push({ name: `documente/${safeZipName(`${DOC_KINDS[doc.kind] || doc.kind}-${doc.name}`, used)}`, data: bytes });
      }
      const docsMeta = d.documents.map((x) => ({ ...x, byRole: x.companyId === inc.reporterId ? 'raportor' : x.companyId === inc.respondentId ? 'reclamat' : 'administrator' }));
      const msgs = d.messages.map((m) => ({ ...m, author: who(m.companyId, m.fromAdmin) }));
      const text = dossierSummary({ inc, reporter, respondent, load: {}, docs: docsMeta, events: d.events.filter((e) => !e.internal), messages: msgs });
      const json = JSON.stringify({ incident: inc, documente: docsMeta.map(({ path, ...r }) => r), istoric: d.events.filter((e) => !e.internal), mesaje: msgs }, null, 2);
      const zip = zipStore([{ name: 'dosar.txt', data: text }, { name: 'incident.json', data: json }, ...files]);
      const url = URL.createObjectURL(new Blob([zip], { type: 'application/zip' }));
      const a = document.createElement('a'); a.href = url; a.download = `dosar-${inc.ref}.zip`; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      await api.logIncidentAction(inc.id, 'export_dosar').catch(() => {});
      say('Dosarul a fost descărcat.', 'ok');
    } catch (e) { say(e.message, 'err'); } finally { setBusy(false); }
  };

  if (notice) return <PaymentNoticeView inc={inc} reporter={reporter} respondent={respondent} onBack={() => setNotice(false)} />;

  return (
    <section className="fade-in" data-testid="incident-detail">
      <button className="link back" onClick={() => go('incidents')}><ArrowLeft className="ico-sm" aria-hidden /> Centrul de incidente</button>
      <div className="card">
        <div className="card-head"><ShieldAlert className="ico" aria-hidden /><h2>{inc.ref} · {kindLabel(inc.kind)}</h2><div className="right"><IncidentStatus s={inc.status} /></div></div>
        {!inc.submittedAt && <div className="alert warn-alert small">Ciornă: firma reclamată nu vede încă incidentul. Atașează dovezile{pay ? ' (obligatoriu factura)' : ''} și apasă „Trimite”.</div>}
        {dl && <div className={`alert ${dl.expired ? 'warn-alert' : 'info-alert'} small`}>Termen de răspuns pentru firma reclamată: {fmtDateTime(inc.responseDueAt)} ({dl.label}).</div>}
        {inc.decision && inc.decisionNote && <div className="alert small"><b>Decizia administratorului ({inc.decision}):</b> {inc.decisionNote}{inc.appealUntil && !inc.appealedAt ? ` · se poate contesta până la ${fmtDateTime(inc.appealUntil)}` : ''}</div>}
        <dl className="details">
          <div className="drow"><dt>Raportor</dt><dd><button className="link" onClick={() => go('company', inc.reporterId)}>{reporter.name || 'nespecificat'}</button> · CUI {inc.reporterCui || 'nespecificat'}</dd></div>
          <div className="drow"><dt>Firma reclamată</dt><dd><button className="link" onClick={() => go('company', inc.respondentId)}>{respondent.name || 'nespecificat'}</button> · CUI {inc.respondentCui || 'nespecificat'}</dd></div>
          <div className="drow"><dt>Comanda</dt><dd><button className="link" onClick={() => go('load', inc.loadId)}>vezi cursa</button></dd></div>
          <div className="drow"><dt>Raportat</dt><dd>{fmtDateTime(inc.createdAt)}{inc.submittedAt ? ` · trimis ${fmtDateTime(inc.submittedAt)}` : ''}</dd></div>
          {pay && <>
            <div className="drow"><dt>Factura</dt><dd>{inc.invoiceNumber || 'nespecificat'} din {fmtDate(inc.invoiceDate)}</dd></div>
            <div className="drow"><dt>Scadența</dt><dd>{fmtDate(inc.dueDate)}</dd></div>
            <div className="drow"><dt>Valoare / încasat</dt><dd>{money(inc.amount)} / {money(inc.amountPaid)}</dd></div>
            <div className="drow"><dt>Rest de plată</dt><dd><b>{money(outstanding(inc.amount, inc.amountPaid))}</b> · {late} zile de întârziere (calcul automat)</dd></div>
          </>}
        </dl>
        <p style={{ whiteSpace: 'pre-wrap' }}>{inc.description}</p>
        {inc.resolution && <p className="hint">Rezoluție: {inc.resolution}</p>}
        <div className="row wrap" style={{ gap: 8, marginTop: 8 }}>
          {can.has('submit') && <button className="btn primary" disabled={busy} onClick={async () => { if (await dialog.confirm({ title: 'Trimiți incidentul?', message: 'Firma reclamată și administratorii vor fi notificați, iar termenul de răspuns începe acum. Datele trimise rămân în istoric.', confirmLabel: 'Trimite' })) act(() => api.submitIncident(inc.id), 'Incident trimis'); }}><Send className="ico-sm" aria-hidden /> Trimite</button>}
          {can.has('respond') && <>
            <button className="btn primary" disabled={busy} onClick={() => respond('contest')}>Contestă</button>
            <button className="btn" disabled={busy} onClick={() => respond('recunoaste')}>Recunosc / propun soluție</button>
            {pay && <button className="btn" disabled={busy} onClick={() => respond('platit')}>Am plătit</button>}
          </>}
          {can.has('close_resolved') && inc.submittedAt && <button className="btn success" disabled={busy} onClick={async () => { const n = await dialog.prompt({ title: 'Marchezi incidentul rezolvat?', label: 'Notă (opțional)', multiline: true }); if (n !== null) act(() => api.closeIncident(inc.id, 'rezolvat', n), 'Incident rezolvat'); }}>Marchează rezolvat</button>}
          {can.has('withdraw') && <button className="btn danger" disabled={busy} onClick={async () => { const n = await dialog.prompt({ title: 'Retragi incidentul?', label: 'Motiv (opțional)', multiline: true, tone: 'danger' }); if (n !== null) act(() => api.closeIncident(inc.id, 'retras', n), 'Incident retras'); }}>Retrage</button>}
          {can.has('appeal') && <button className="btn" disabled={busy} onClick={async () => { const r = await ask({ title: 'Contestă decizia administratorului', label: 'Motivul contestației (se poate face o singură dată)' }); if (r) act(() => api.appealIncident(inc.id, r), 'Contestație trimisă'); }}><Scale className="ico-sm" aria-hidden /> Contestă decizia</button>}
          {can.has('correction') && <button className="btn ghost" disabled={busy} onClick={async () => { const t = await ask({ title: 'Cerere de corectare', label: 'Ce informație este greșită și care este varianta corectă?' }); if (t) act(() => api.requestIncidentCorrection(inc.id, t), 'Cererea a fost trimisă administratorului'); }}>Cere corectarea informațiilor</button>}
          {can.has('notice') && inc.submittedAt && <button className="btn" onClick={() => { setNotice(true); api.logIncidentAction(inc.id, 'notificare_plata_pdf').catch(() => {}); }}><Printer className="ico-sm" aria-hidden /> Notificare de plată (PDF)</button>}
          {can.has('export') && <button className="btn" disabled={busy} onClick={exportDossier}><Download className="ico-sm" aria-hidden /> Exportă dosarul (ZIP)</button>}
        </div>
      </div>

      {session.isAdmin && <AdminIncidentPanel inc={inc} analysis={analysis} act={act} ask={ask} busy={busy} />}

      <div className="two-col" style={{ marginTop: 12 }}>
        <Documents d={d} inc={inc} role={role} can={can} session={session} who={who} act={act} say={say} busy={busy} />
        <Messages d={d} inc={inc} role={role} can={can} session={session} who={who} act={act} busy={busy} />
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <div className="card-head"><History className="ico" aria-hidden /><h2>Istoric complet</h2><span className="sub">imuabil</span></div>
        <ul className="audit-list">
          {d.events.map((e) => (
            <li key={e.id}><b>{eventLabel(e.event)}</b>{e.toStatus && e.toStatus !== e.fromStatus ? ` → ${statusLabel(e.toStatus)}` : ''}{e.internal ? ' · intern' : ''}<br />
              <span className="muted small">{fmtDateTime(e.at)} · {ROLE_LABELS[e.role] || e.role}{e.details?.nota ? ` · „${e.details.nota}”` : ''}{e.details?.fisier ? ` · ${e.details.fisier}` : ''}</span></li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Documents({ d, inc, role, can, session, who, act, say, busy }) {
  const [kind, setKind] = useState(isPaymentKind(inc.kind) && role === 'raportor' ? 'factura' : role === 'reclamat' && isPaymentKind(inc.kind) ? 'dovada_plata' : 'cmr');
  const open = async (path) => { try { window.open(await api.incidentDocumentUrl(path), '_blank', 'noopener'); } catch (e) { say(e.message, 'err'); } };
  const upload = (e) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    if (!DOC_MIME.test(file.type)) return say('Sunt acceptate doar PDF, JPG, PNG sau WebP.', 'err');
    if (file.size > DOC_MAX_BYTES) return say('Fișierul depășește 10 MB.', 'err');
    act(() => api.uploadIncidentDocument(inc.id, kind, file, !!role), 'Document atașat');
  };
  return (
    <div className="card">
      <div className="card-head"><Paperclip className="ico" aria-hidden /><h2>Dovezi</h2><span className="sub">{d.documents.length}</span></div>
      {d.documents.length === 0 ? <p className="muted small">Niciun document.</p> : (
        <ul className="audit-list">
          {d.documents.map((x) => (
            <li key={x.id}><button className="link" onClick={() => open(x.path)}><FileText className="ico-sm" aria-hidden /> {x.name}</button><br />
              <span className="muted small">{DOC_KINDS[x.kind]} · {who(x.companyId, !x.companyId)} · {fmtDateTime(x.createdAt)} · {Math.ceil(x.size / 1024)} KB</span></li>
          ))}
        </ul>
      )}
      {can.has('upload') && (
        <div className="row wrap" style={{ gap: 8, marginTop: 8 }}>
          <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Tip document" style={{ width: 'auto' }}>
            {Object.entries(DOC_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <label className="btn"><Paperclip className="ico-sm" aria-hidden /> Atașează (PDF/imagine, max. 10 MB)
            <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" hidden disabled={busy} onChange={upload} /></label>
        </div>
      )}
      <p className="hint">Documentele sunt private: le văd doar cele două firme și administratorii. Ascunde datele personale inutile (de ex. CNP, adrese private) înainte de încărcare.{session.isAdmin && !role ? ' Ca administrator, documentele tale apar ca „Administrator”.' : ''}</p>
    </div>
  );
}

function Messages({ d, inc, role, can, session, who, act, busy }) {
  const [aud, setAud] = useState('toti');
  const auds = role ? ['toti', 'admin'] : ['toti', 'raportor', 'reclamat'];
  const send = (e) => {
    e.preventDefault();
    const body = e.target.elements.msg.value.trim();
    if (!body) return;
    act(() => api.postIncidentMessage(inc.id, body, aud), null).then(() => { e.target.reset(); });
  };
  return (
    <div className="card">
      <div className="card-head"><MessagesSquare className="ico" aria-hidden /><h2>Mesaje private</h2><span className="sub">părți + administrator</span></div>
      {d.messages.length === 0 ? <p className="muted small">Niciun mesaj.</p> : (
        <ul className="audit-list">
          {d.messages.map((m) => (
            <li key={m.id}><b>{who(m.companyId, m.fromAdmin)}</b>{m.audience !== 'toti' && <span className="badge" style={{ marginLeft: 6 }}>{MSG_AUDIENCE[m.audience]}</span>}<br />
              <span style={{ whiteSpace: 'pre-wrap' }}>{m.body}</span><br /><span className="muted small">{fmtDateTime(m.createdAt)}</span></li>
          ))}
        </ul>
      )}
      {can.has('message') && (
        <form onSubmit={send} className="stack" style={{ marginTop: 8, gap: 6 }}>
          <textarea name="msg" rows={3} maxLength={4000} aria-label="Mesaj" placeholder="Scrie un mesaj…" />
          <div className="row wrap" style={{ gap: 8 }}>
            <select value={aud} onChange={(e) => setAud(e.target.value)} aria-label="Destinatari" style={{ width: 'auto' }}>
              {auds.map((a) => <option key={a} value={a}>{MSG_AUDIENCE[a]}</option>)}
            </select>
            <button className="btn primary" disabled={busy}><Send className="ico-sm" aria-hidden /> Trimite</button>
          </div>
        </form>
      )}
      {!session.isAdmin && <p className="hint">Mesajele „Doar administratorul” nu sunt văzute de cealaltă parte.</p>}
    </div>
  );
}

function AdminIncidentPanel({ inc, analysis, act, ask, busy }) {
  const [target, setTarget] = useState('');
  const targets = adminTargets(inc);
  const NIV = { problema: 'bad', atentie: 'mid', info: '' };
  const change = async () => {
    if (!target) return;
    const needs = ['confirmat', 'respins'].includes(target);
    const note = await ask({ title: `Schimbă starea în „${statusLabel(target)}”`, label: needs ? 'Motivarea deciziei (comunicată ambelor părți)' : 'Notă pentru părți (opțional)', required: needs });
    if (note === null) return;
    act(() => api.adminIncidentSetStatus(inc.id, target, note), 'Stare actualizată');
  };
  const deadline = async () => {
    const h = await ask({ title: 'Termen de răspuns', label: 'Ore (24–720)', defaultValue: String(inc.responseHours || 72), multiline: false, inputMode: 'numeric' });
    if (h) act(() => api.adminSetIncidentDeadline(inc.id, h), 'Termen actualizat');
  };
  return (
    <div className="card" style={{ marginTop: 12 }} data-testid="incident-admin">
      <div className="card-head"><ShieldCheck className="ico" aria-hidden /><h2>Administrare incident</h2></div>
      {inc.submittedAt && (
        <div className="row wrap" style={{ gap: 8 }}>
          <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Stare nouă" style={{ width: 'auto' }}>
            <option value="">Stare nouă…</option>
            {targets.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
          </select>
          <button className="btn primary" disabled={busy || !target} onClick={change}>Aplică</button>
          <button className="btn" disabled={busy} onClick={deadline}>Termen de răspuns ({inc.responseHours} h)</button>
        </div>
      )}
      <p className="hint">Confirmarea aplică automat un avertisment; restricțiile și suspendarea sunt doar propuse și se aprobă separat (Administrare → Incidente → Sancțiuni). Nu confirma un incident fără dovezi și fără a analiza răspunsul firmei reclamate.</p>
      {analysis && (
        <div style={{ marginTop: 8 }}>
          <h3 className="small">Analiză automată (asistent)</h3>
          <p className="small">Întârziere: <b>{analysis.zile_intarziere} zile</b> · rest: <b>{analysis.suma_restanta == null ? 'nespecificat' : money(analysis.suma_restanta)}</b> · preț comandă: {money(analysis.pret_comanda)} · scadență contractuală: {fmtDate(analysis.scadenta_contractuala)} · documente: {analysis.documente} (reclamat: {analysis.documente_reclamat}) · incidente confirmate anterior la firma reclamată: {analysis.incidente_confirmate_anterior}</p>
          {(analysis.constatari || []).length > 0 && <ul className="small">{analysis.constatari.map((c, n) => <li key={n}><span className={`chip ${NIV[c.nivel] || ''}`}>{c.nivel}</span> {c.text}</li>)}</ul>}
          {(analysis.duplicate || []).length > 0 && <p className="small">Posibile duplicate: {analysis.duplicate.map((x) => `${x.ref} (${x.motiv})`).join(', ')}</p>}
          <ul className="small">{(analysis.propuneri || []).map((p, n) => <li key={n}>{p}</li>)}</ul>
          <p className="hint">{analysis.avertisment}</p>
        </div>
      )}
    </div>
  );
}

// ---------------- notificare de plată (tipărire / „Salvează ca PDF”) ----------------
function PaymentNoticeView({ inc, reporter, respondent, onBack }) {
  const n = paymentNotice(inc, { creditor: { name: reporter.name, cui: inc.reporterCui }, debtor: { name: respondent.name, cui: inc.respondentCui } });
  const print = () => { document.body.classList.add('printing-notice'); window.print(); setTimeout(() => document.body.classList.remove('printing-notice'), 500); };
  return (
    <section className="fade-in">
      <div className="row wrap no-print" style={{ gap: 8, marginBottom: 12 }}>
        <button className="btn" onClick={onBack}><ArrowLeft className="ico-sm" aria-hidden /> Înapoi la incident</button>
        <button className="btn primary" onClick={print}><Printer className="ico-sm" aria-hidden /> Tipărește / Salvează ca PDF</button>
      </div>
      <div className="alert warn-alert small no-print">Model orientativ. Verifică datele și, înainte de folosire, cere avizul unui avocat; adaugă adresa sediului și semnătura. Alege „Salvează ca PDF” în fereastra de tipărire.</div>
      <article className="card notice-print">
        <p className="small" style={{ textAlign: 'right' }}>Data: {n.date} · Ref. {n.ref}</p>
        <div className="two-col">
          <div><b>Expeditor notificare (creditor)</b>{n.from.map((x) => <div key={x}>{x}</div>)}</div>
          <div><b>Destinatar (debitor)</b>{n.to.map((x) => <div key={x}>{x}</div>)}</div>
        </div>
        <h2 style={{ textAlign: 'center', margin: '20px 0' }}>{n.title}</h2>
        <table className="notice-table"><tbody>{n.rows.map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}</tbody></table>
        {n.paragraphs.map((p) => <p key={p}>{p}</p>)}
        <p style={{ marginTop: 32 }}>Cu stimă,<br />{reporter.name || 'nespecificat'}<br /><span className="muted small">(semnătură și ștampilă)</span></p>
        <p className="muted small" style={{ marginTop: 24 }}>{n.footer}</p>
      </article>
    </section>
  );
}

// ---------------- panou administrator (tab în Administrare) ----------------
export function AdminIncidents({ go, say, companies }) {
  const dialog = useDialog();
  const [list, setList] = useState(null);
  const [stats, setStats] = useState(null);
  const [sanctions, setSanctions] = useState([]);
  const [f, setF] = useState({ cui: '', minValue: '', maxValue: '', minAgeDays: '', kind: '', status: '', category: '' });
  const [sub, setSub] = useState('list');
  const load = useCallback(async () => {
    const [l, s, sa] = await Promise.all([api.listIncidents(), api.adminIncidentStats(), api.adminListSanctions()]);
    setList(l); setStats(s); setSanctions(sa);
  }, []);
  useEffect(() => { load().catch((e) => say(e.message, 'err')); }, [load, say]);
  const act = async (fn, msg) => { try { await fn(); say(msg, 'ok'); await load(); } catch (e) { say(e.message, 'err'); } };
  const shown = useMemo(() => filterIncidents(list || [], f), [list, f]);
  const name = (id) => companies[id]?.name || 'nespecificat';
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const pending = sanctions.filter((s) => s.status === 'propusa');
  const settings = async () => {
    const h = await dialog.prompt({ title: 'Termen implicit de răspuns', label: 'Ore (24–720)', defaultValue: String(stats?.setari?.response_hours ?? 72), required: true, inputMode: 'numeric' });
    if (h === null) return;
    const dd = await dialog.prompt({ title: 'Termen de contestare a deciziei', label: 'Zile (3–60)', defaultValue: String(stats?.setari?.appeal_days ?? 7), required: true, inputMode: 'numeric' });
    if (dd === null) return;
    act(() => api.adminIncidentSettings(h, dd), 'Setări salvate');
  };
  if (!list) return <div className="card"><Skeleton rows={6} /></div>;
  return (
    <div className="stack" data-testid="admin-incidents">
      {stats && (
        <div className="profile-stats">
          <div><b>{Object.values(stats.pe_stare || {}).reduce((a, b) => a + b, 0)}</b><span>incidente trimise</span></div>
          <div><b>{money(stats.restant_total)}</b><span>restanțe declarate (deschise)</span></div>
          <div><b>{money(stats.restant_confirmat)}</b><span>restanțe confirmate</span></div>
          <div><b>{stats.intarziere_medie_zile ?? '—'}</b><span>zile întârziere medie</span></div>
          <div><b>{stats.termen_depasit}</b><span>cu termen de răspuns depășit</span></div>
          <div><b>{stats.sanctiuni_propuse}</b><span>sancțiuni de aprobat</span></div>
        </div>
      )}
      <div className="tabs" role="tablist">
        {[['list', `Incidente (${list.length})`], ['sanctions', `Sancțiuni (${pending.length} de aprobat)`], ['stats', 'Statistici plăți']].map(([k, t]) => <button key={k} className={sub === k ? 'on' : ''} onClick={() => setSub(k)}>{t}</button>)}
        <button onClick={settings}>Setări termene</button>
      </div>
      {sub === 'list' && (
        <div className="card">
          <div className="form-grid three">
            <label className="field"><span className="field-label">CUI</span><input value={f.cui} onChange={set('cui')} placeholder="RO…" /></label>
            <label className="field"><span className="field-label">Valoare min. (€)</span><input type="number" value={f.minValue} onChange={set('minValue')} /></label>
            <label className="field"><span className="field-label">Valoare max. (€)</span><input type="number" value={f.maxValue} onChange={set('maxValue')} /></label>
            <label className="field"><span className="field-label">Vechime min. (zile)</span><input type="number" value={f.minAgeDays} onChange={set('minAgeDays')} /></label>
            <label className="field"><span className="field-label">Tip</span><select value={f.kind} onChange={set('kind')}><option value="">Toate</option>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
            <label className="field"><span className="field-label">Stare</span><select value={f.status} onChange={set('status')}><option value="">Toate</option>{STATUS_ORDER.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}</select></label>
          </div>
          <ul className="mini-list" style={{ marginTop: 12 }}>
            {shown.map((i) => (
              <li key={i.id} role="button" tabIndex={0} onClick={() => go('incidents', i.id)} onKeyDown={(e) => e.key === 'Enter' && go('incidents', i.id)}>
                <div className="grow" style={{ display: 'grid', gap: 2 }}>
                  <b>{i.ref} · {kindLabel(i.kind)}{!i.submittedAt ? ' · ciornă' : ''}</b>
                  <span className="muted small">{name(i.reporterId)} ({i.reporterCui || '—'}) → {name(i.respondentId)} ({i.respondentCui || '—'}) · {fmtDate(i.submittedAt || i.createdAt)}{i.status === 'asteapta_raspuns' && deadlineInfo(i.responseDueAt)?.expired ? ' · termen depășit' : ''}</span>
                </div>
                <div className="meta-r"><IncidentStatus s={i.status} />{i.amount != null && <span className="muted small">{money(i.amount)}</span>}</div>
              </li>
            ))}
            {shown.length === 0 && <li className="muted small">Niciun incident pentru filtrele alese.</li>}
          </ul>
        </div>
      )}
      {sub === 'sanctions' && (
        <div className="card">
          <p className="hint">Avertismentele se aplică automat la confirmare. Restricțiile și suspendarea propuse de sistem se aplică DOAR după aprobarea ta, cu motivare. Restricțiile se ridică automat după rezolvarea incidentelor confirmate; suspendarea se ridică manual.</p>
          <ul className="audit-list">
            {sanctions.map((s) => (
              <li key={s.id}><b>{SANCTION_LABELS[s.level]}</b> · {name(s.companyId)} · <span className="badge">{SANCTION_STATUS[s.status]}</span><br />
                <span className="small">{s.reason}</span><br /><span className="muted small">{fmtDateTime(s.createdAt)} · propusă de {s.proposedBy}{s.liftReason ? ` · ${s.liftReason}` : ''}</span>
                <div className="row wrap" style={{ gap: 6, marginTop: 4 }}>
                  {s.status === 'propusa' && <>
                    <button className="btn small success" onClick={async () => { const n = await dialog.prompt({ title: `Aprobi: ${SANCTION_LABELS[s.level]}?`, label: 'Motivare (comunicată firmei)', required: true, multiline: true, tone: 'danger' }); if (n) act(() => api.adminDecideSanction(s.id, true, n), 'Sancțiune aplicată'); }}>Aprobă</button>
                    <button className="btn small" onClick={async () => { const n = await dialog.prompt({ title: 'Respingi propunerea?', label: 'Motiv', required: true, multiline: true }); if (n) act(() => api.adminDecideSanction(s.id, false, n), 'Propunere respinsă'); }}>Respinge</button>
                  </>}
                  {s.status === 'activa' && s.level !== 'avertisment' && <button className="btn small" onClick={async () => { const n = await dialog.prompt({ title: 'Ridici sancțiunea?', label: 'Motiv', required: true, multiline: true }); if (n) act(() => api.adminLiftSanction(s.id, n), 'Sancțiune ridicată'); }}>Ridică</button>}
                  {s.incidentId && <button className="btn small ghost" onClick={() => go('incidents', s.incidentId)}>Incident</button>}
                </div>
              </li>
            ))}
            {sanctions.length === 0 && <li className="muted small">Nicio sancțiune.</li>}
          </ul>
        </div>
      )}
      {sub === 'stats' && stats && (
        <div className="two-col">
          <div className="card">
            <div className="card-head"><h2>Firme cu cele mai multe incidente</h2></div>
            <ul className="audit-list">{(stats.top_firme || []).map((t) => <li key={t.id}><b>{t.name}</b> · CUI {t.cui || '—'}<br /><span className="muted small">{t.total} incidente · {t.confirmate} confirmate · {money(t.restant)} restanți confirmați</span></li>)}</ul>
          </div>
          <div className="card">
            <div className="card-head"><h2>Pe tip și pe lună</h2></div>
            <div className="stat-rows">{Object.entries(stats.pe_tip || {}).map(([k, v]) => <div key={k}><span>{kindLabel(k)}</span><b>{v}</b></div>)}</div>
            <div className="stat-rows" style={{ marginTop: 8 }}>{(stats.lunar || []).map((m) => <div key={m.luna}><span>{m.luna}</span><b>{m.n} ({m.confirmate} confirmate)</b></div>)}</div>
          </div>
        </div>
      )}
    </div>
  );
}
