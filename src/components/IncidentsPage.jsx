import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, Download, FileText, History, MessagesSquare, Paperclip, Printer, Scale, Send, ShieldAlert, ShieldCheck } from 'lucide-react';
import * as api from '../data/api';
import { useDialog } from './Dialog';
import { EmptyState, Skeleton, fmtDateTime, money } from './ui';
import { Badge, Button, Card, CardHeader, Field, Input, PageHeader, Select, Textarea, cn } from './kit';
import {
  DOC_KINDS, DOC_MAX_BYTES, DOC_MIME, KINDS, MSG_AUDIENCE, ROLE_LABELS, SANCTION_LABELS, SANCTION_STATUS, STATUS, STATUS_ORDER,
  adminTargets, allowedActions, deadlineInfo, dossierSummary, eventLabel, filterIncidents, fmtDate, isPaymentKind, kindLabel, kindsFor, outstanding,
  overdueDays, paymentNotice, paymentStats, roleOf, safeZipName, statusLabel, zipStore,
} from '../data/incidents';

const TONE = { ok: 'ok', warn: 'warn', danger: 'bad', info: 'info', muted: 'neutral' };
export const IncidentStatus = ({ s }) => <Badge tone={TONE[STATUS[s]?.tone] || 'neutral'}>{statusLabel(s)}</Badge>;
const NOTE = { info: 'border-info/25 bg-info-soft text-info', warn: 'border-warn/30 bg-warn-soft text-warn', bad: 'border-bad/30 bg-bad-soft text-bad', neutral: 'border-line-2 bg-surface-2 text-fg-2' };
const Note = ({ tone = 'neutral', className, children, ...p }) => <div className={cn('mb-3 flex items-start gap-2 rounded-xl border px-4 py-2.5 text-[13.5px] leading-relaxed', NOTE[tone], className)} {...p}>{children}</div>;
const Hint = ({ className, children }) => <p className={cn('mt-3 text-[12.5px] leading-relaxed text-muted', className)}>{children}</p>;
const Muted = ({ className, children }) => <span className={cn('text-[12.5px] text-muted', className)}>{children}</span>;
const Panel = ({ icon, title, sub, className, children, ...p }) => (
  <Card as="div" className={className} {...p}>
    <CardHeader icon={icon} title={title} action={sub != null ? <span className="font-mono tnum text-[12px] text-muted">{sub}</span> : undefined} />
    <div className="p-5">{children}</div>
  </Card>
);
const Link = ({ className, ...p }) => <button className={cn('font-medium text-brand-fg hover:underline', className)} {...p} />;
const DROW = 'drow flex flex-wrap justify-between gap-x-4 gap-y-0.5 border-b border-line py-2 text-[13.5px] last:border-b-0';
const Drow = ({ k, children }) => <div className={DROW}><dt className="text-muted">{k}</dt><dd className="text-right">{children}</dd></div>;
const LI = 'border-b border-line py-2.5 last:border-b-0';
const Wrap = 'flex flex-wrap items-center gap-2';
const UUID = /^[0-9a-f-]{36}$/i;

export default function IncidentsPage({ session, go, say, param, companies }) {
  if (!session.loggedIn) return <Card as="div" className="mx-auto max-w-xl"><EmptyState icon={ShieldAlert} title="Autentifică-te pentru Centrul de incidente" action={<Button variant="primary" onClick={() => go('account')}>Intră în cont</Button>} /></Card>;
  if (!session.companyId && !session.isAdmin) return <Card as="div" className="mx-auto max-w-xl"><EmptyState icon={ShieldAlert} title="Înregistrează-ți firma mai întâi">Incidentele pot fi raportate doar de firmele implicate într-o comandă.</EmptyState></Card>;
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
    rows.length === 0 ? <p className="rounded-xl border border-dashed border-line-2 px-4 py-5 text-center text-[13.5px] text-muted">Niciun incident.</p> : (
      <ul className="-mx-2 divide-y divide-line">
        {rows.map((i) => (
          <li key={i.id} role="button" tabIndex={0} className="flex cursor-pointer flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-3 transition-colors hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none" onClick={() => go('incidents', i.id)} onKeyDown={(e) => e.key === 'Enter' && go('incidents', i.id)}>
            <div className="grow grid gap-0.5">
              <b className="font-display text-[14.5px]"><span className="font-mono tnum text-[13px] text-muted">{i.ref}</span> · {kindLabel(i.kind)}</b>
              <span className="text-[12.5px] text-muted">{other === 'respondent' ? 'Firma reclamată' : 'Raportat de'}: {name(other === 'respondent' ? i.respondentId : i.reporterId)} · {fmtDate(i.createdAt)}{!i.submittedAt ? ' · ciornă netrimisă' : ''}</span>
            </div>
            <div className="flex items-center gap-3"><IncidentStatus s={i.status} />{i.amount != null && <span className="font-mono tnum text-[12.5px] text-muted">{money(outstanding(i.amount, i.amountPaid))} restanți</span>}</div>
          </li>
        ))}
      </ul>
    ));
  return (
    <section className="mx-auto max-w-4xl animate-fade-up" data-testid="incidents-page">
      <PageHeader eyebrow="Conformitate" title="Centrul de incidente" sub="Incidente de plată și de transport legate de comenzile tale. Confidențiale până la confirmarea de către un administrator."
        actions={session.companyId && <Button variant="primary" onClick={() => go('incidents', 'nou')}><ShieldAlert aria-hidden /> Raportează incident</Button>} />
      {err && <Note tone="bad" role="alert">{err}</Note>}
      {active.length > 0 && (
        <Note tone="warn" role="alert"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div>{active.map((s) => <div key={s.id}><b>{SANCTION_LABELS[s.level]}</b>: {s.reason}</div>)}
            <div className="text-[12.5px] opacity-90">Restricțiile se ridică automat după rezolvarea incidentelor confirmate. Poți cere corectarea informațiilor sau contesta decizia din pagina incidentului.</div></div>
        </Note>
      )}
      {list === null ? <Card as="div" className="p-5"><Skeleton rows={5} /></Card> : (
        <div className="grid gap-4">
          {against.length > 0 && (
            <Panel icon={Scale} title="Incidente raportate împotriva firmei tale" sub={against.length}>
              <p className="mb-3 text-[12.5px] leading-relaxed text-muted">Ai drept la răspuns și la contestare, cu dovezi. Lipsa răspunsului în termen nu confirmă automat incidentul, dar dosarul ajunge la administrator doar cu dovezile celeilalte părți.</p>
              {table(against, 'reporter')}
              {stats.total > 0 && <p className="mt-3 font-mono tnum text-[12.5px] text-muted">Plăți: {stats.open} incidente deschise · {money(stats.outstanding)} declarați restanți · întârziere medie {stats.avgOverdue ?? 'nespecificat'} zile</p>}
            </Panel>
          )}
          <Panel icon={ShieldAlert} title="Incidente raportate de tine" sub={mine.length}>
            {table(mine, 'respondent')}
          </Panel>
          {session.isAdmin && <Hint className="mt-0">Toate incidentele, cu filtre și statistici: Administrare → Incidente. <Link onClick={() => go('admin', 'incidente')}>Deschide</Link></Hint>}
          <HowItWorks />
        </div>
      )}
    </section>
  );
}

function HowItWorks() {
  return (
    <details className="group rounded-2xl border border-line bg-surface">
      <summary className="cursor-pointer list-none px-5 py-3.5 text-[14px] [&::-webkit-details-marker]:hidden"><b className="font-display">Cum funcționează</b></summary>
      <ol className="list-decimal space-y-1.5 px-5 pb-4 pl-9 text-[13.5px] leading-relaxed text-fg-2">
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
    <section className="mx-auto max-w-2xl animate-fade-up">
      <Link className="mb-4 inline-flex items-center gap-1.5 text-[13px]" onClick={() => go('incidents')}><ArrowLeft className="size-3.5" aria-hidden /> Centrul de incidente</Link>
      <Card as="form" onSubmit={submit} data-testid="incident-form">
        <CardHeader icon={ShieldAlert} title="Raportează un incident" />
        <div className="p-5">
        <Note tone="info">Raportul rămâne ciornă privată până îl trimiți. Firma reclamată îl vede doar după trimitere și are drept de răspuns. Raportează doar fapte pe care le poți dovedi; raportările false pot duce la suspendarea contului.</Note>
        {loads === null ? <Skeleton rows={4} /> : loads.length === 0 ? <EmptyState icon={ShieldAlert} title="Nicio comandă atribuită">Poți raporta incidente doar pentru comenzile (cursele atribuite) la care firma ta este parte.</EmptyState> : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field className="sm:col-span-2" label="Comanda" required>
              <Select required value={f.loadId} onChange={(e) => setF((x) => ({ ...x, loadId: e.target.value, kind: '' }))}>
                <option value="">Alege comanda…</option>
                {loads.map((l) => <option key={l.loadId} value={l.loadId}>{l.route} · {fmtDate(l.bookedAt)} · {l.myRole === 'carrier' ? 'client' : 'transportator'}: {l.counterpartyName || 'nespecificat'} ({l.counterpartyCui || 'CUI nespecificat'})</option>)}
              </Select></Field>
            {sel && <p className="text-[12.5px] text-muted sm:col-span-2">Preț atribuit: <span className="font-mono tnum">{money(sel.price)}</span> · termen de plată din anunț: {sel.paymentTermsDays ? `${sel.paymentTermsDays} zile` : 'nespecificat'} · livrat: {fmtDate(sel.deliveredAt)}</p>}
            <Field className="sm:col-span-2" label="Tipul incidentului" required hint={sel && sel.myRole !== 'carrier' ? 'Incidentele de neplată le raportează transportatorul care nu a încasat.' : undefined}>
              <Select required value={f.kind} onChange={set('kind')} disabled={!sel}>
                <option value="">Alege…</option>
                {kinds.map((k) => <option key={k} value={k}>{KINDS[k].label}</option>)}
              </Select></Field>
            {pay && (<>
              <Field label="Număr factură" required><Input required maxLength={60} value={f.invoiceNumber} onChange={set('invoiceNumber')} /></Field>
              <Field label="Data facturii"><Input type="date" value={f.invoiceDate} onChange={set('invoiceDate')} /></Field>
              <Field label="Scadența" required><Input required type="date" value={f.dueDate} onChange={set('dueDate')} /></Field>
              <Field label="Valoare factură (€)" required><Input className="font-mono tnum" required type="number" min="0.01" step="0.01" value={f.amount} onChange={set('amount')} /></Field>
              <Field label="Încasat până acum (€)"><Input className="font-mono tnum" type="number" min="0" step="0.01" value={f.amountPaid} onChange={set('amountPaid')} /></Field>
              {f.amount && f.dueDate && <p className="text-[12.5px] text-muted sm:col-span-2">Rest de plată: {money(outstanding(f.amount, f.amountPaid))} · întârziere: {overdueDays(f.dueDate, { amount: f.amount, paid: f.amountPaid })} zile</p>}
            </>)}
            <Field className="sm:col-span-2" label="Descriere (fapte, date, ce s-a convenit)" required>
              <Textarea required minLength={20} maxLength={4000} rows={6} value={f.description} onChange={set('description')} placeholder="Descrie obiectiv ce s-a întâmplat. Nu include date personale (CNP, telefoane private) sau acuzații care nu reies din documente." /></Field>
            {err && <Note tone="bad" className="sm:col-span-2" role="alert">{err}</Note>}
            <div className="sm:col-span-2"><Button variant="primary" type="submit" disabled={busy || !f.kind}>Creează ciorna</Button></div>
          </div>
        )}
        </div>
      </Card>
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
  if (missing) return <Card as="div" className="mx-auto max-w-xl"><EmptyState icon={ShieldAlert} title="Incidentul nu există sau nu ai acces la el" action={<Button onClick={() => go('incidents')}>Înapoi</Button>} /></Card>;
  if (!d) return <Card as="div" className="p-5"><Skeleton rows={8} /></Card>;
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
    <section className="mx-auto max-w-5xl animate-fade-up" data-testid="incident-detail">
      <Link className="mb-4 inline-flex items-center gap-1.5 text-[13px]" onClick={() => go('incidents')}><ArrowLeft className="size-3.5" aria-hidden /> Centrul de incidente</Link>
      <Card as="div">
        <CardHeader icon={ShieldAlert} title={<><span className="font-mono tnum">{inc.ref}</span> · {kindLabel(inc.kind)}</>} action={<IncidentStatus s={inc.status} />} />
        <div className="p-5">
        {!inc.submittedAt && <Note tone="warn">Ciornă: firma reclamată nu vede încă incidentul. Atașează dovezile{pay ? ' (obligatoriu factura)' : ''} și apasă „Trimite”.</Note>}
        {dl && <Note tone={dl.expired ? 'warn' : 'info'}>Termen de răspuns pentru firma reclamată: {fmtDateTime(inc.responseDueAt)} ({dl.label}).</Note>}
        {inc.decision && inc.decisionNote && <Note><span><b>Decizia administratorului ({inc.decision}):</b> {inc.decisionNote}{inc.appealUntil && !inc.appealedAt ? ` · se poate contesta până la ${fmtDateTime(inc.appealUntil)}` : ''}</span></Note>}
        <dl className="grid gap-x-8 md:grid-cols-2">
          <Drow k="Raportor"><Link onClick={() => go('company', inc.reporterId)}>{reporter.name || 'nespecificat'}</Link> · <span className="font-mono tnum">CUI {inc.reporterCui || 'nespecificat'}</span></Drow>
          <Drow k="Firma reclamată"><Link onClick={() => go('company', inc.respondentId)}>{respondent.name || 'nespecificat'}</Link> · <span className="font-mono tnum">CUI {inc.respondentCui || 'nespecificat'}</span></Drow>
          <Drow k="Comanda"><Link onClick={() => go('load', inc.loadId)}>vezi cursa</Link></Drow>
          <Drow k="Raportat"><span className="font-mono tnum text-[12.5px]">{fmtDateTime(inc.createdAt)}{inc.submittedAt ? ` · trimis ${fmtDateTime(inc.submittedAt)}` : ''}</span></Drow>
          {pay && <>
            <Drow k="Factura">{inc.invoiceNumber || 'nespecificat'} din {fmtDate(inc.invoiceDate)}</Drow>
            <Drow k="Scadența"><span className="font-mono tnum">{fmtDate(inc.dueDate)}</span></Drow>
            <Drow k="Valoare / încasat"><span className="font-mono tnum">{money(inc.amount)} / {money(inc.amountPaid)}</span></Drow>
            <Drow k="Rest de plată"><b className="font-mono tnum">{money(outstanding(inc.amount, inc.amountPaid))}</b> · {late} zile de întârziere (calcul automat)</Drow>
          </>}
        </dl>
        <p className="mt-4 whitespace-pre-wrap rounded-xl bg-surface-2 p-4 text-[14.5px] leading-relaxed">{inc.description}</p>
        {inc.resolution && <Hint>Rezoluție: {inc.resolution}</Hint>}
        <div className={cn(Wrap, 'mt-4')}>
          {can.has('submit') && <Button variant="primary" disabled={busy} onClick={async () => { if (await dialog.confirm({ title: 'Trimiți incidentul?', message: 'Firma reclamată și administratorii vor fi notificați, iar termenul de răspuns începe acum. Datele trimise rămân în istoric.', confirmLabel: 'Trimite' })) act(() => api.submitIncident(inc.id), 'Incident trimis'); }}><Send aria-hidden /> Trimite</Button>}
          {can.has('respond') && <>
            <Button variant="primary" disabled={busy} onClick={() => respond('contest')}>Contestă</Button>
            <Button disabled={busy} onClick={() => respond('recunoaste')}>Recunosc / propun soluție</Button>
            {pay && <Button disabled={busy} onClick={() => respond('platit')}>Am plătit</Button>}
          </>}
          {can.has('close_resolved') && inc.submittedAt && <Button variant="success" disabled={busy} onClick={async () => { const n = await dialog.prompt({ title: 'Marchezi incidentul rezolvat?', label: 'Notă (opțional)', multiline: true }); if (n !== null) act(() => api.closeIncident(inc.id, 'rezolvat', n), 'Incident rezolvat'); }}>Marchează rezolvat</Button>}
          {can.has('withdraw') && <Button variant="danger" disabled={busy} onClick={async () => { const n = await dialog.prompt({ title: 'Retragi incidentul?', label: 'Motiv (opțional)', multiline: true, tone: 'danger' }); if (n !== null) act(() => api.closeIncident(inc.id, 'retras', n), 'Incident retras'); }}>Retrage</Button>}
          {can.has('appeal') && <Button disabled={busy} onClick={async () => { const r = await ask({ title: 'Contestă decizia administratorului', label: 'Motivul contestației (se poate face o singură dată)' }); if (r) act(() => api.appealIncident(inc.id, r), 'Contestație trimisă'); }}><Scale aria-hidden /> Contestă decizia</Button>}
          {can.has('correction') && <Button variant="ghost" disabled={busy} onClick={async () => { const t = await ask({ title: 'Cerere de corectare', label: 'Ce informație este greșită și care este varianta corectă?' }); if (t) act(() => api.requestIncidentCorrection(inc.id, t), 'Cererea a fost trimisă administratorului'); }}>Cere corectarea informațiilor</Button>}
          {can.has('notice') && inc.submittedAt && <Button onClick={() => { setNotice(true); api.logIncidentAction(inc.id, 'notificare_plata_pdf').catch(() => {}); }}><Printer aria-hidden /> Notificare de plată (PDF)</Button>}
          {can.has('export') && <Button disabled={busy} onClick={exportDossier}><Download aria-hidden /> Exportă dosarul (ZIP)</Button>}
        </div>
        </div>
      </Card>

      {session.isAdmin && <AdminIncidentPanel inc={inc} analysis={analysis} act={act} ask={ask} busy={busy} />}

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        <Documents d={d} inc={inc} role={role} can={can} session={session} who={who} act={act} say={say} busy={busy} />
        <Messages d={d} inc={inc} role={role} can={can} session={session} who={who} act={act} busy={busy} />
      </div>

      <Panel className="mt-4" icon={History} title="Istoric complet" sub="imuabil">
        <ol className="relative ml-1.5 border-l border-line-2">
          {d.events.map((e) => (
            <li key={e.id} className="relative pb-4 pl-5 last:pb-0"><span className="absolute -left-[5px] top-1.5 size-2.5 rounded-full border-2 border-surface bg-brand" aria-hidden />
              <b className="text-[14px]">{eventLabel(e.event)}</b>{e.toStatus && e.toStatus !== e.fromStatus ? ` → ${statusLabel(e.toStatus)}` : ''}{e.internal ? ' · intern' : ''}<br />
              <Muted>{fmtDateTime(e.at)} · {ROLE_LABELS[e.role] || e.role}{e.details?.nota ? ` · „${e.details.nota}”` : ''}{e.details?.fisier ? ` · ${e.details.fisier}` : ''}</Muted></li>
          ))}
        </ol>
      </Panel>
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
    <Panel icon={Paperclip} title="Dovezi" sub={d.documents.length}>
      {d.documents.length === 0 ? <Muted>Niciun document.</Muted> : (
        <ul>
          {d.documents.map((x) => (
            <li key={x.id} className={LI}><Link className="inline-flex items-center gap-1.5" onClick={() => open(x.path)}><FileText className="size-3.5" aria-hidden /> {x.name}</Link><br />
              <span className="text-[12.5px] text-muted">{DOC_KINDS[x.kind]} · {who(x.companyId, !x.companyId)} · {fmtDateTime(x.createdAt)} · {Math.ceil(x.size / 1024)} KB</span></li>
          ))}
        </ul>
      )}
      {can.has('upload') && (
        <div className={cn(Wrap, 'mt-3')}>
          <Select className="h-8 w-auto text-[13px]" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Tip document">
            {Object.entries(DOC_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <label className="btn inline-flex h-8 cursor-pointer items-center gap-2 rounded-[10px] border border-line-2 bg-surface px-3 text-[13px] font-semibold hover:bg-surface-2"><Paperclip className="size-4" aria-hidden /> Atașează (PDF/imagine, max. 10 MB)
            <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" hidden disabled={busy} onChange={upload} /></label>
        </div>
      )}
      <p className="mt-3 text-[12.5px] leading-relaxed text-muted">Documentele sunt private: le văd doar cele două firme și administratorii. Ascunde datele personale inutile (de ex. CNP, adrese private) înainte de încărcare.{session.isAdmin && !role ? ' Ca administrator, documentele tale apar ca „Administrator”.' : ''}</p>
    </Panel>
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
    <Panel icon={MessagesSquare} title="Mesaje private" sub="părți + administrator">
      {d.messages.length === 0 ? <Muted>Niciun mesaj.</Muted> : (
        <ul>
          {d.messages.map((m) => (
            <li key={m.id} className={LI}><b className="text-[13.5px]">{who(m.companyId, m.fromAdmin)}</b>{m.audience !== 'toti' && <Badge size="sm" className="ml-1.5">{MSG_AUDIENCE[m.audience]}</Badge>}<br />
              <span className="whitespace-pre-wrap text-[14px]">{m.body}</span><br /><Muted>{fmtDateTime(m.createdAt)}</Muted></li>
          ))}
        </ul>
      )}
      {can.has('message') && (
        <form onSubmit={send} className="mt-3 grid gap-2">
          <Textarea name="msg" rows={3} maxLength={4000} aria-label="Mesaj" placeholder="Scrie un mesaj…" />
          <div className={Wrap}>
            <Select className="h-8 w-auto text-[13px]" value={aud} onChange={(e) => setAud(e.target.value)} aria-label="Destinatari">
              {auds.map((a) => <option key={a} value={a}>{MSG_AUDIENCE[a]}</option>)}
            </Select>
            <Button size="sm" variant="primary" type="submit" disabled={busy}><Send aria-hidden /> Trimite</Button>
          </div>
        </form>
      )}
      {!session.isAdmin && <Hint>Mesajele „Doar administratorul” nu sunt văzute de cealaltă parte.</Hint>}
    </Panel>
  );
}

function AdminIncidentPanel({ inc, analysis, act, ask, busy }) {
  const [target, setTarget] = useState('');
  const targets = adminTargets(inc);
  const NIV = { problema: 'bad', atentie: 'warn', info: 'info' };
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
    <Panel className="mt-4" icon={ShieldCheck} title="Administrare incident" data-testid="incident-admin">
      {inc.submittedAt && (
        <div className={Wrap}>
          <Select className="h-8 w-auto text-[13px]" value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Stare nouă">
            <option value="">Stare nouă…</option>
            {targets.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
          </Select>
          <Button size="sm" variant="primary" disabled={busy || !target} onClick={change}>Aplică</Button>
          <Button size="sm" disabled={busy} onClick={deadline}>Termen de răspuns ({inc.responseHours} h)</Button>
        </div>
      )}
      <p className="mt-3 text-[12.5px] leading-relaxed text-muted">Confirmarea aplică automat un avertisment; restricțiile și suspendarea sunt doar propuse și se aprobă separat (Administrare → Incidente → Sancțiuni). Nu confirma un incident fără dovezi și fără a analiza răspunsul firmei reclamate.</p>
      {analysis && (
        <div className="mt-4 border-t border-line pt-4">
          <h3 className="font-display text-[14px] font-semibold">Analiză automată (asistent)</h3>
          <p className="mt-1 text-[13px] leading-relaxed text-fg-2">Întârziere: <b>{analysis.zile_intarziere} zile</b> · rest: <b>{analysis.suma_restanta == null ? 'nespecificat' : money(analysis.suma_restanta)}</b> · preț comandă: {money(analysis.pret_comanda)} · scadență contractuală: {fmtDate(analysis.scadenta_contractuala)} · documente: {analysis.documente} (reclamat: {analysis.documente_reclamat}) · incidente confirmate anterior la firma reclamată: {analysis.incidente_confirmate_anterior}</p>
          {(analysis.constatari || []).length > 0 && <ul className="mt-2 space-y-1 text-[13px]">{analysis.constatari.map((c, n) => <li key={n}><Badge size="sm" tone={NIV[c.nivel] || 'neutral'}>{c.nivel}</Badge> {c.text}</li>)}</ul>}
          {(analysis.duplicate || []).length > 0 && <p className="mt-2 text-[13px]">Posibile duplicate: {analysis.duplicate.map((x) => `${x.ref} (${x.motiv})`).join(', ')}</p>}
          <ul className="mt-2 list-disc pl-5 text-[13px]">{(analysis.propuneri || []).map((p, n) => <li key={n}>{p}</li>)}</ul>
          <Hint>{analysis.avertisment}</Hint>
        </div>
      )}
    </Panel>
  );
}

// ---------------- notificare de plată (tipărire / „Salvează ca PDF”) ----------------
function PaymentNoticeView({ inc, reporter, respondent, onBack }) {
  const n = paymentNotice(inc, { creditor: { name: reporter.name, cui: inc.reporterCui }, debtor: { name: respondent.name, cui: inc.respondentCui } });
  const print = () => { document.body.classList.add('printing-notice'); window.print(); setTimeout(() => document.body.classList.remove('printing-notice'), 500); };
  return (
    <section className="mx-auto max-w-3xl animate-fade-up">
      <div className={cn(Wrap, 'no-print mb-3')}>
        <Button onClick={onBack}><ArrowLeft aria-hidden /> Înapoi la incident</Button>
        <Button variant="primary" onClick={print}><Printer aria-hidden /> Tipărește / Salvează ca PDF</Button>
      </div>
      <Note tone="warn" className="no-print">Model orientativ. Verifică datele și, înainte de folosire, cere avizul unui avocat; adaugă adresa sediului și semnătura. Alege „Salvează ca PDF” în fereastra de tipărire.</Note>
      <article className="notice-print rounded-2xl border border-line bg-surface p-6 text-[14px] leading-relaxed sm:p-10">
        <p className="text-right text-[12.5px] text-muted">Data: {n.date} · Ref. {n.ref}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><b>Expeditor notificare (creditor)</b>{n.from.map((x) => <div key={x}>{x}</div>)}</div>
          <div><b>Destinatar (debitor)</b>{n.to.map((x) => <div key={x}>{x}</div>)}</div>
        </div>
        <h2 className="my-5 text-center font-display text-[20px] font-semibold">{n.title}</h2>
        <table className="notice-table mb-4 w-full text-[13.5px] [&_td]:border [&_td]:border-line [&_td]:px-3 [&_td]:py-1.5 [&_th]:border [&_th]:border-line [&_th]:bg-surface-2 [&_th]:px-3 [&_th]:py-1.5 [&_th]:text-left"><tbody>{n.rows.map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}</tbody></table>
        {n.paragraphs.map((p) => <p key={p} className="mb-2">{p}</p>)}
        <p className="mt-8">Cu stimă,<br />{reporter.name || 'nespecificat'}<br /><Muted>(semnătură și ștampilă)</Muted></p>
        <p className="mt-6 text-[12.5px] text-muted">{n.footer}</p>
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
  if (!list) return <Card as="div" className="p-5"><Skeleton rows={6} /></Card>;
  const kpis = stats ? [
    [Object.values(stats.pe_stare || {}).reduce((a, b) => a + b, 0), 'incidente trimise'],
    [money(stats.restant_total), 'restanțe declarate (deschise)'],
    [money(stats.restant_confirmat), 'restanțe confirmate'],
    [stats.intarziere_medie_zile ?? '—', 'zile întârziere medie'],
    [stats.termen_depasit, 'cu termen de răspuns depășit'],
    [stats.sanctiuni_propuse, 'sancțiuni de aprobat'],
  ] : [];
  const tabCls = (on) => cn('-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-[13px] font-medium transition-colors', on ? 'border-brand text-fg' : 'border-transparent text-muted hover:text-fg');
  return (
    <div className="grid gap-4" data-testid="admin-incidents">
      {stats && (
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-3 lg:grid-cols-6">
          {kpis.map(([v, t]) => <div key={t} className="bg-surface p-3.5"><b className="block font-mono tnum text-[20px] font-semibold">{v}</b><span className="text-[11.5px] text-muted">{t}</span></div>)}
        </div>
      )}
      <div className="scroll-thin flex gap-1 overflow-x-auto border-b border-line" role="tablist">
        {[['list', `Incidente (${list.length})`], ['sanctions', `Sancțiuni (${pending.length} de aprobat)`], ['stats', 'Statistici plăți']].map(([k, t]) => <button key={k} role="tab" aria-selected={sub === k} className={tabCls(sub === k)} onClick={() => setSub(k)}>{t}</button>)}
        <button className={tabCls(false)} onClick={settings}>Setări termene</button>
      </div>
      {sub === 'list' && (
        <Card as="div" className="p-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="CUI"><Input value={f.cui} onChange={set('cui')} placeholder="RO…" /></Field>
            <Field label="Valoare min. (€)"><Input className="font-mono tnum" type="number" value={f.minValue} onChange={set('minValue')} /></Field>
            <Field label="Valoare max. (€)"><Input className="font-mono tnum" type="number" value={f.maxValue} onChange={set('maxValue')} /></Field>
            <Field label="Vechime min. (zile)"><Input className="font-mono tnum" type="number" value={f.minAgeDays} onChange={set('minAgeDays')} /></Field>
            <Field label="Tip"><Select value={f.kind} onChange={set('kind')}><option value="">Toate</option>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
            <Field label="Stare"><Select value={f.status} onChange={set('status')}><option value="">Toate</option>{STATUS_ORDER.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}</Select></Field>
          </div>
          <ul className="-mx-2 mt-4 divide-y divide-line">
            {shown.map((i) => (
              <li key={i.id} role="button" tabIndex={0} className="flex cursor-pointer flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-3 transition-colors hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none" onClick={() => go('incidents', i.id)} onKeyDown={(e) => e.key === 'Enter' && go('incidents', i.id)}>
                <div className="grow grid gap-0.5">
                  <b className="font-display text-[14.5px]"><span className="font-mono tnum text-[13px] text-muted">{i.ref}</span> · {kindLabel(i.kind)}{!i.submittedAt ? ' · ciornă' : ''}</b>
                  <span className="text-[12.5px] text-muted">{name(i.reporterId)} ({i.reporterCui || '—'}) → {name(i.respondentId)} ({i.respondentCui || '—'}) · {fmtDate(i.submittedAt || i.createdAt)}{i.status === 'asteapta_raspuns' && deadlineInfo(i.responseDueAt)?.expired ? ' · termen depășit' : ''}</span>
                </div>
                <div className="flex items-center gap-3"><IncidentStatus s={i.status} />{i.amount != null && <span className="font-mono tnum text-[12.5px] text-muted">{money(i.amount)}</span>}</div>
              </li>
            ))}
            {shown.length === 0 && <li className="py-4 text-center text-[13px] text-muted">Niciun incident pentru filtrele alese.</li>}
          </ul>
        </Card>
      )}
      {sub === 'sanctions' && (
        <Card as="div" className="p-5">
          <p className="text-[12.5px] leading-relaxed text-muted">Avertismentele se aplică automat la confirmare. Restricțiile și suspendarea propuse de sistem se aplică DOAR după aprobarea ta, cu motivare. Restricțiile se ridică automat după rezolvarea incidentelor confirmate; suspendarea se ridică manual.</p>
          <ul className="mt-3">
            {sanctions.map((s) => (
              <li key={s.id} className={LI}><b>{SANCTION_LABELS[s.level]}</b> · {name(s.companyId)} · <Badge size="sm">{SANCTION_STATUS[s.status]}</Badge><br />
                <span className="text-[13px]">{s.reason}</span><br /><Muted>{fmtDateTime(s.createdAt)} · propusă de {s.proposedBy}{s.liftReason ? ` · ${s.liftReason}` : ''}</Muted>
                <div className={cn(Wrap, 'mt-2')}>
                  {s.status === 'propusa' && <>
                    <Button size="sm" variant="success" onClick={async () => { const n = await dialog.prompt({ title: `Aprobi: ${SANCTION_LABELS[s.level]}?`, label: 'Motivare (comunicată firmei)', required: true, multiline: true, tone: 'danger' }); if (n) act(() => api.adminDecideSanction(s.id, true, n), 'Sancțiune aplicată'); }}>Aprobă</Button>
                    <Button size="sm" onClick={async () => { const n = await dialog.prompt({ title: 'Respingi propunerea?', label: 'Motiv', required: true, multiline: true }); if (n) act(() => api.adminDecideSanction(s.id, false, n), 'Propunere respinsă'); }}>Respinge</Button>
                  </>}
                  {s.status === 'activa' && s.level !== 'avertisment' && <Button size="sm" onClick={async () => { const n = await dialog.prompt({ title: 'Ridici sancțiunea?', label: 'Motiv', required: true, multiline: true }); if (n) act(() => api.adminLiftSanction(s.id, n), 'Sancțiune ridicată'); }}>Ridică</Button>}
                  {s.incidentId && <Button size="sm" variant="ghost" onClick={() => go('incidents', s.incidentId)}>Incident</Button>}
                </div>
              </li>
            ))}
            {sanctions.length === 0 && <li className="py-4 text-center text-[13px] text-muted">Nicio sancțiune.</li>}
          </ul>
        </Card>
      )}
      {sub === 'stats' && stats && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Panel title="Firme cu cele mai multe incidente">
            <ul>{(stats.top_firme || []).map((t) => <li key={t.id} className={LI}><b>{t.name}</b> · <span className="font-mono tnum text-[12.5px]">CUI {t.cui || '—'}</span><br /><Muted>{t.total} incidente · {t.confirmate} confirmate · {money(t.restant)} restanți confirmați</Muted></li>)}</ul>
          </Panel>
          <Panel title="Pe tip și pe lună">
            <div className="divide-y divide-line">{Object.entries(stats.pe_tip || {}).map(([k, v]) => <div key={k} className="flex justify-between py-1.5 text-[13.5px]"><span>{kindLabel(k)}</span><b className="font-mono tnum">{v}</b></div>)}</div>
            <div className="mt-3 divide-y divide-line">{(stats.lunar || []).map((m) => <div key={m.luna} className="flex justify-between py-1.5 text-[13.5px]"><span>{m.luna}</span><b className="font-mono tnum">{m.n} ({m.confirmate} confirmate)</b></div>)}</div>
          </Panel>
        </div>
      )}
    </div>
  );
}
