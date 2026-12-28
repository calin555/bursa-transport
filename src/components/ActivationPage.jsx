import { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, Clock, FileUp, Landmark, Lock, Mail, RefreshCw, ScanText, ShieldAlert, Smartphone, Wand2 } from 'lucide-react';
import * as api from '../data/api';
import { ocrImage, extractFields, OCR_ERR } from '../data/ocr';
import { isExpired, expiredMessage } from '../data/mrz';
import { EmptyState, fmtDateTime } from './ui';
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, PageHeader, Select, cn } from './kit';

// Etapa 2 (activare comercială) + Etapa 3 (activare financiară). Starea fiecărui pas vine de pe server (my_onboarding);
// interfața nu marchează nimic „verificat” singură.
const ICON = { verified: CheckCircle2, in_review: Clock, rejected: ShieldAlert, expired: ShieldAlert, unavailable: RefreshCw, missing: FileUp, neconfigurat: Lock };
const TONE = { verified: 'ok', in_review: 'warn', rejected: 'no', expired: 'no', unavailable: 'warn', missing: 'na', neconfigurat: 'na' };
const BADGE_TONE = { ok: 'ok', warn: 'warn', no: 'bad', na: 'neutral' };
const DOT = { ok: 'bg-ok text-white border-ok', warn: 'bg-warn-soft text-warn border-warn/40', no: 'bg-bad-soft text-bad border-bad/40', na: 'bg-surface-2 text-muted border-line-2' };
const FORMS = {
  representative: { title: 'Identitatea ta (reprezentant)', help: 'Fotografiază cartea de identitate sau pașaportul. Păstrăm doar numele, tipul actului și data expirării; poza e văzută doar de echipa de verificare.',
    fields: [['full_name', 'Nume complet (ca în act)'], ['document_type', 'Tip act', ['Carte de identitate', 'Pașaport', 'Permis de conducere']], ['valid_until', 'Valabil până la', 'date']] },
  representation: { title: 'Dreptul de a reprezenta firma', help: 'Ești administrator? Încarcă certificatul constatator (ONRC) sau, dacă ești angajat, împuternicirea semnată de administrator. Pentru PFA/II/IF se confirmă automat din datele ANAF după verificarea identității.',
    fields: [['role', 'Calitatea ta', ['Administrator', 'Asociat', 'Împuternicit']], ['document_date', 'Data documentului', 'date']] },
  licence: { title: 'Licența de transport / expediție', help: 'Licența comunitară sau licența de transport/intermediere ARR (obligatorie în România pentru transportatori și case de expediții).',
    fields: [['number', 'Număr licență'], ['valid_until', 'Valabilă până la', 'date']] },
  cmr: { title: 'Asigurarea CMR', help: 'Polița de răspundere a transportatorului (CMR). Urmărim automat data expirării și îți reamintim din timp.',
    fields: [['insurer', 'Asigurător'], ['policy', 'Număr poliță'], ['limit_eur', 'Limită (EUR)', 'number'], ['valid_until', 'Valabilă până la', 'date']] },
};

export default function ActivationPage({ session, go, say }) {
  const ob = session.onboarding;
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState('');
  const [notes, setNotes] = useState([]);
  useEffect(() => { api.refreshOnboarding().catch(() => {}); api.listNotifications().then(setNotes).catch(() => {}); }, []);
  useEffect(() => {
    // nu deschidem automat formularul cu actul de identitate: utilizatorul vede întâi ce i se cere și de ce;
    // îl redeschidem doar dacă a început deja un pas (ciornă salvată) sau dacă un document a fost respins / a expirat
    const first = (ob?.steps || []).find((s) => s.required && FORMS[s.key] && ['rejected', 'expired'].includes(s.status));
    if (!open && ob?.draft?.step && FORMS[ob.draft.step]) setOpen(ob.draft.step);
    else if (!open && first) setOpen(first.key);
  }, [ob]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!session.loggedIn) return <Card className="mx-auto max-w-lg"><EmptyState icon={Lock} title="Intră în cont ca să-ți activezi firma." action={<Button variant="primary" className="btn primary" onClick={() => go('account')}>Intră în cont</Button>} /></Card>;
  if (session.needsCompany || !ob?.company) return <Card className="mx-auto max-w-lg"><EmptyState icon={Lock} title="Creează mai întâi contul firmei (durează un minut)." action={<Button variant="primary" className="btn primary" onClick={() => go('account')}>Creează cont</Button>} /></Card>;

  const steps = (ob.steps || []).filter((s) => s.required || s.key === 'phone');
  const req = steps.filter((s) => s.required);
  const done = req.filter((s) => s.status === 'verified').length;
  const pct = req.length ? Math.round((done / req.length) * 100) : 0;
  const status = ob.company.commercial_status;
  const act = async (key, fn, okMsg) => { setBusy(key); try { await fn(); if (okMsg) say(okMsg, 'ok'); } catch (e) { say(e.message, 'err'); } finally { setBusy(''); } };
  // pasul curent = primul pas obligatoriu neverificat
  const currentKey = req.find((s) => s.status !== 'verified')?.key;

  return (
    <section className="activation mx-auto grid w-full max-w-3xl gap-4 animate-fade-up max-lg:pb-24" data-testid="activation-page">
      <PageHeader className="mb-0" title="Activare cont" sub={`${ob.company.name} · CUI ${ob.company.cui}`} />

      <Card className="" as="div">
        <CardBody className="grid gap-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <div className="font-mono text-[11px] font-medium uppercase tracking-[.14em] text-muted">Etapa 2 · Activare comercială</div>
              <b className="font-display text-[19px] font-semibold tracking-[-0.01em]" data-testid="commercial-status">{{ none: 'Neactivat', pending: 'În verificare', approved: 'Activat comercial', rejected: 'Respins', suspended: 'Suspendat' }[status] || status}</b>
            </div>
            <span className="font-mono text-[13px] text-muted tnum">{done} din {req.length} verificări</span>
          </div>
          <div className="su-progress h-2 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i className="block h-full rounded-full bg-brand transition-[width] duration-500" style={{ width: pct + '%' }} /></div>
          {status === 'approved'
            ? <p className="text-[13.5px] font-medium text-ok">Contul este activ: poți publica, licita, rezerva și contacta firme.</p>
            : <p className="text-[13.5px] text-fg-2">Verificarea e necesară doar ca să publici, să licitezi sau să contactezi firme; până atunci poți vedea liber cursele. Completează pașii de mai jos; progresul se salvează automat și poți continua oricând. {ob.company.commercial_note ? <span className="text-muted">({ob.company.commercial_note})</span> : null}</p>}
          {status !== 'approved' && <Button size="sm" className="justify-self-start" onClick={() => go('loads')}>Înapoi la curse</Button>}
        </CardBody>
      </Card>

      <ol className="act-steps grid gap-0">
        {steps.map((s, idx) => {
          const I = ICON[s.status] || FileUp;
          const tone = TONE[s.status] || 'na';
          const isCur = s.key === currentKey;
          return (
            <li key={s.key} className={cn('act-step relative grid grid-cols-[2.25rem_1fr] gap-x-3 pb-4', tone)} data-step={s.key} data-status={s.status} aria-current={isCur ? 'step' : undefined}>
              {idx < steps.length - 1 && <span aria-hidden className={cn('absolute bottom-0 left-[17px] top-9 w-px', s.status === 'verified' ? 'bg-ok/50' : 'bg-line-2')} />}
              <span className={cn('relative z-10 grid size-9 place-items-center rounded-full border', DOT[tone], isCur && 'ring-4 ring-brand/20 border-brand')}><I className="size-[18px]" aria-hidden /></span>
              <div className={cn('min-w-0 rounded-2xl border bg-surface p-4', isCur ? 'border-brand/50' : 'border-line')}>
                <div className="act-step-head flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 font-display text-[15px] font-semibold">{api.STEP_LABEL[s.key] || s.key}{!s.required && <span className="text-[12.5px] font-normal text-muted"> · opțional</span>}</span>
                  <Badge tone={BADGE_TONE[tone]}>{api.STEP_STATUS[s.status] || s.status}</Badge>
                </div>
                {s.key === 'email' && s.status !== 'verified' && <EmailStep session={session} say={say} />}
                {s.key === 'phone' && <PhoneStep ob={ob} say={say} status={s.status} />}
                {s.key === 'registry' && s.status !== 'verified' && (
                  <div className="act-body mt-3 grid gap-3">
                    <p className="text-[13px] text-fg-2">Verificăm automat firma în {ob.company.country === 'RO' ? 'registrul ANAF' : 'VIES (Comisia Europeană)'} – nu e nevoie de documente.</p>
                    <Button size="sm" className="justify-self-start" disabled={busy === 'reg'} onClick={() => act('reg', async () => { await api.verifyCompany(ob.company.country === 'RO' ? 'cui_anaf' : 'vies'); await api.refreshOnboarding(); }, 'Verificarea a fost rulată')}><RefreshCw aria-hidden /> Verifică acum</Button>
                  </div>
                )}
                {FORMS[s.key] && s.status !== 'verified' && s.status !== 'in_review' && (
                  open === s.key
                    ? <DocStep step={s.key} ob={ob} say={say} onDone={() => setOpen(null)} />
                    : <div className="act-body mt-3"><Button size="sm" variant="primary" className="btn primary" onClick={() => setOpen(s.key)}><Camera aria-hidden /> {s.status === 'missing' ? 'Completează' : 'Trimite din nou'}</Button></div>
                )}
                {s.status === 'in_review' && <p className="act-body mt-2 text-[13px] text-muted">Documentul e la verificare manuală. Te anunțăm când e gata.</p>}
              </div>
            </li>
          );
        })}
      </ol>

      {status !== 'approved' && (
        <Card as="div" className="max-lg:sticky max-lg:bottom-[84px] max-lg:z-20 max-lg:shadow-pop">
          <CardBody className="grid gap-2">
            <Button variant="primary" size="lg" className="btn primary w-full" disabled={busy === 'req'} data-testid="request-activation" onClick={() => act('req', async () => { const r = await api.requestActivation(); say(r === 'approved' ? 'Contul firmei a fost activat: poți publica, licita și trimite mesaje.' : done === req.length ? 'Verificările sunt complete.' : 'Cererea a fost trimisă. Finalizează pașii rămași.', 'ok'); }, null)}>Trimite spre aprobare</Button>
            <p className="text-[12.5px] text-muted">Aprobarea e automată când toate verificările sunt confirmate și nu există semnale de risc; altfel o face un administrator.</p>
          </CardBody>
        </Card>
      )}

      <IbanCard ob={ob} say={say} />

      {notes.length > 0 && (
        <Card as="div">
          <CardHeader title="Notificări" action={<Button size="sm" variant="ghost" onClick={() => api.markNotificationsRead().then(() => api.listNotifications().then(setNotes))}>Marchează citite</Button>} />
          <ul className="divide-y divide-line">{notes.slice(0, 8).map((n) => <li key={n.id} className={cn('px-5 py-3 text-[13.5px]', n.read_at && 'text-muted')}><b>{n.title}</b> <span className="text-[12px] text-muted">· {fmtDateTime(n.created_at)}</span><div className="text-[13px]">{n.body}</div>{n.link && <Button variant="link" size="sm" className="text-[13px]" onClick={() => { const m = String(n.link).match(/^#\/incarcare\/([^/?#]+)/); if (m) go('load', m[1]); else window.location.hash = n.link; }}>Deschide</Button>}</li>)}</ul>
        </Card>
      )}
    </section>
  );
}

function EmailStep({ session, say }) {
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (fn) => { setBusy(true); try { await fn(); } catch (e) { say(e.message, 'err'); } finally { setBusy(false); } };
  return (
    <div className="act-body mt-3 grid gap-3">
      <p className="text-[13px] text-fg-2">Îți trimitem un link securizat pe <b>{session.email}</b>. Deschide-l pe acest dispozitiv.</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="primary" className="btn primary" disabled={busy} data-testid="send-email-link" onClick={() => go(async () => { await api.sendEmailVerification(); setSent(true); say('Email trimis. Verifică inboxul (și Spam).', 'ok'); })}><Mail aria-hidden /> {sent ? 'Retrimite linkul' : 'Trimite linkul'}</Button>
        {sent && <>
          <Input className="code-input h-8 w-44 font-mono tnum" inputMode="numeric" maxLength={8} placeholder="sau codul din email" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-label="Cod din email" />
          <Button size="sm" disabled={busy || code.length < 6} onClick={() => go(async () => { await api.verifyEmailCode(code); say('Email confirmat', 'ok'); })}>Confirmă codul</Button>
        </>}
      </div>
    </div>
  );
}

function PhoneStep({ ob, say, status }) {
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const phone = ob.profile?.phone || '';
  if (status === 'neconfigurat') return <p className="act-body mt-2 text-[13px] text-muted">Confirmarea prin SMS nu este încă activată pe platformă. Nu e necesară acum.</p>;
  if (status === 'verified') return null;
  return (
    <div className="act-body mt-3 flex flex-wrap items-center gap-2">
      <Button size="sm" onClick={async () => { try { await api.sendPhoneCode(phone); setSent(true); } catch (e) { say(e.message, 'err'); } }}><Smartphone aria-hidden /> Trimite cod SMS la {phone}</Button>
      {sent && <><Input className="code-input h-8 w-28 font-mono tnum" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-label="Cod SMS" />
        <Button size="sm" variant="primary" className="btn primary" onClick={async () => { try { await api.verifyPhoneCode(phone, code); say('Telefon confirmat', 'ok'); } catch (e) { say(e.message, 'err'); } }}>Confirmă</Button></>}
    </div>
  );
}

function DocStep({ step, ob, say, onDone }) {
  const cfg = FORMS[step];
  const initial = ob.draft?.step === step ? ob.draft.data || {} : {};
  const [f, setF] = useState(() => ({ full_name: step === 'representative' ? `${ob.profile?.last_name || ''} ${ob.profile?.first_name || ''}`.trim() : '', ...initial }));
  const [auto, setAuto] = useState({});
  const [file, setFile] = useState(null);
  const [ocr, setOcr] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(null);
  const t = useRef(null);
  const set = (k, v) => { setF((x) => ({ ...x, [k]: v })); setAuto((a) => ({ ...a, [k]: false })); };
  // salvare automată pe server (ciornă), la 800 ms după ultima modificare
  useEffect(() => {
    clearTimeout(t.current);
    t.current = setTimeout(() => { api.saveDraft(step, f).then((at) => setSaved(at)).catch(() => {}); }, 800);
    return () => clearTimeout(t.current);
  }, [f, step]);
  const run = useRef(0);
  const pick = async (fl) => {
    const my = ++run.current;
    setFile(fl); setOcr('');
    if (!fl || !/^image\//.test(fl.type)) return;
    setOcr('Citesc documentul…');
    try {
      const text = await ocrImage(fl, (m) => { if (run.current === my) setOcr(m); });
      if (run.current !== my) return;
      const ex = extractFields(step, text);
      const keys = Object.keys(ex).filter((k) => cfg.fields.some(([fk]) => fk === k) || k === 'document_series');
      if (!keys.length) { setOcr('Nu am putut extrage date clare. Completează manual.'); return; }
      setF((x) => ({ ...x, ...Object.fromEntries(keys.map((k) => [k, ex[k]])) }));
      setAuto(Object.fromEntries(keys.map((k) => [k, true])));
      setOcr(`${ex.mrz === 'ok' ? 'Am citit codul din act (cifrele de control se potrivesc). ' : ''}Am extras automat ${keys.length} câmp(uri). Verifică-le înainte de trimitere.`);
    } catch (e) { if (run.current === my) setOcr(e.message || OCR_ERR.read); }
  };
  // act de identitate expirat: avertisment clar + trimiterea e blocată (serverul verifică și el)
  const expired = step === 'representative' && isExpired(f.valid_until);
  const submit = async (e) => {
    e.preventDefault();
    if (!file) { say('Atașează o fotografie sau un PDF al documentului.', 'err'); return; }
    if (expired) { say(expiredMessage(f.valid_until), 'err'); return; }
    setBusy(true);
    try {
      const fields = { ...f, ocr_prefilled: Object.keys(auto).filter((k) => auto[k]).join(',') || 'nu' };
      if (step === 'cmr' && f.limit_eur) fields.limit_eur = String(f.limit_eur).replace(/\D/g, '');
      await api.submitStepDocument(step, fields, file);
      await api.saveDraft('', {}).catch(() => {});
      say('Document trimis la verificare', 'ok'); onDone();
    } catch (x) { say(x.message, 'err'); } finally { setBusy(false); }
  };
  return (
    <form className="act-body act-form mt-3 grid gap-4 border-t border-line pt-4" onSubmit={submit} data-testid={`doc-form-${step}`}>
      <div>
        <b className="font-display text-[15px]">{cfg.title}</b>
        <p className="mt-1 text-[13px] text-muted">{cfg.help}</p>
      </div>
      <label className="act-upload relative flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-line-2 bg-surface-2 p-4 text-center text-[13.5px] text-fg-2 transition-colors focus-within:border-brand hover:border-brand hover:bg-brand-soft">
        <Camera className="size-6 text-brand" aria-hidden /> <span className="font-medium">{file ? file.name : 'Fotografiază documentul sau alege un fișier'}</span>
        <input className="absolute inset-0 cursor-pointer opacity-0" type="file" accept="image/*,application/pdf" capture="environment" onChange={(e) => pick(e.target.files?.[0] || null)} data-testid={`doc-file-${step}`} />
      </label>
      {ocr && <div className="ocr-note flex items-start gap-2 rounded-[10px] bg-info-soft px-3 py-2.5 text-[13px] text-fg-2" data-testid="ocr-note"><ScanText className="mt-0.5 size-4 shrink-0 text-info" aria-hidden /> {ocr}</div>}
      {expired && <div className="expired-warn flex items-start gap-2 rounded-[10px] border border-bad/30 bg-bad-soft px-3 py-2.5 text-[13px] font-medium text-bad" role="alert" data-testid="expired-warn"><ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {expiredMessage(f.valid_until)}</div>}
      <div className="grid gap-4 sm:grid-cols-2">
        {cfg.fields.map(([k, label, kind]) => (
          <label key={k} className="block min-w-0">
            <span className="mb-1.5 flex flex-wrap items-center gap-2 text-[12.5px] font-medium text-fg-2">{label}{auto[k] && <em className="auto-tag inline-flex items-center gap-1 rounded-md bg-brand-soft px-1.5 py-0.5 text-[11px] not-italic text-brand-fg" data-testid={`auto-${k}`}><Wand2 className="size-3" aria-hidden /> extras automat – verifică</em>}</span>
            {Array.isArray(kind)
              ? <Select className="h-11" value={f[k] || ''} onChange={(e) => set(k, e.target.value)} required><option value="">Alege…</option>{kind.map((o) => <option key={o}>{o}</option>)}</Select>
              : <Input className={cn('h-11', auto[k] && 'auto border-brand/60 bg-brand-soft')} name={k} type={kind === 'date' ? 'date' : 'text'} inputMode={kind === 'number' ? 'numeric' : undefined} value={f[k] || ''} onChange={(e) => set(k, e.target.value)} required />}
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" className="btn primary max-sm:w-full" disabled={busy || expired} data-testid="doc-submit">{busy ? 'Se trimite…' : 'Confirm datele și trimit'}</Button>
        <Button variant="ghost" onClick={onDone}>Mai târziu</Button>
        {saved && <span className="text-[12px] text-muted">Salvat automat</span>}
      </div>
    </form>
  );
}

function IbanCard({ ob, say }) {
  const bank = ob.bank;
  const [edit, setEdit] = useState(!bank);
  const [iban, setIban] = useState('');
  const [holder, setHolder] = useState(ob.company?.name || '');
  const [busy, setBusy] = useState(false);
  const [reauth, setReauth] = useState(false);
  const valid = api.ibanValid(iban);
  useEffect(() => {
    const h = () => setReauth(true);
    window.addEventListener('bursa:reauth-required', h);
    return () => window.removeEventListener('bursa:reauth-required', h);
  }, []);
  const save = async (e) => {
    e?.preventDefault();
    setBusy(true);
    try { await api.setIban(iban, holder); setEdit(false); setIban(''); say('IBAN salvat. Titularul rămâne neverificat până la conectarea unui serviciu autorizat.', 'ok'); }
    catch (x) { if (!/autentific|recent/i.test(x.message)) say(x.message, 'err'); } finally { setBusy(false); }
  };
  return (
    <Card as="div" data-testid="iban-card">
      <CardHeader icon={Landmark} title="Etapa 3 · Cont bancar (IBAN)"
        action={bank && <Badge tone={bank.status === 'verificat' ? 'ok' : 'warn'} data-testid="iban-status">{bank.status === 'verificat' ? 'Titular verificat' : 'Titular neverificat'}</Badge>} />
      <CardBody className="grid gap-4">
        <p className="text-[13px] text-muted">Necesar doar înainte de prima încasare. Plățile către un IBAN neverificat sunt blocate. Orice schimbare cere reconfirmarea identității și reia verificarea.</p>
        {bank && !edit && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 px-4 py-3">
            <span className="text-[14px]"><b className="num font-mono tnum">{bank.iban_masked}</b> · {bank.holder}</span>
            <Button size="sm" onClick={() => setEdit(true)}>Schimbă IBAN-ul</Button>
          </div>
        )}
        {edit && (
          <form className="act-form grid gap-4" onSubmit={save}>
            <label className="block">
              <span className="mb-1.5 block text-[12.5px] font-medium text-fg-2">IBAN</span>
              <span className={cn('su-input flex h-12 items-center gap-2.5 rounded-xl border bg-surface px-3.5 transition-[border-color,box-shadow] focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/15', valid ? 'ok border-ok/60' : 'border-line-2')}>
                <input className="h-full min-w-0 flex-1 bg-transparent font-mono text-[15px] tnum text-fg outline-none placeholder:font-sans placeholder:text-faint" name="iban" value={api.formatIban(iban)} onChange={(e) => setIban(e.target.value)} placeholder="RO49 AAAA 1B31 0075 9384 0000" autoComplete="off" />
                {valid && <CheckCircle2 className="size-5 shrink-0 text-ok" aria-label="IBAN valid" />}
              </span>
            </label>
            {iban.length > 8 && !valid && <span className="-mt-2 text-[12.5px] text-bad">IBAN invalid (lungime sau cifre de control).</span>}
            <Field label="Titularul contului" htmlFor="iban-holder"><Input id="iban-holder" className="h-11" name="holder" value={holder} onChange={(e) => setHolder(e.target.value)} /></Field>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="primary" className="btn primary max-sm:w-full" disabled={busy || !valid}>Salvează IBAN</Button>
              {bank && <Button variant="ghost" onClick={() => setEdit(false)}>Renunță</Button>}
            </div>
            <p className="text-[12.5px] text-muted">Verificarea titularului (nume ↔ IBAN) necesită un serviciu bancar autorizat, încă neconectat. Până atunci statusul rămâne „neverificat”.</p>
          </form>
        )}
      </CardBody>
      {reauth && <ReauthModal session={api.getSession()} onClose={() => setReauth(false)} onDone={() => { setReauth(false); save(); }} say={say} />}
    </Card>
  );
}

export function ReauthModal({ session, onClose, onDone, say }) {
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-midnight/60 p-4 backdrop-blur-sm max-sm:items-end max-sm:p-0" role="dialog" aria-modal="true" aria-labelledby="reauth-t">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-pop animate-fade-up max-sm:rounded-b-none max-sm:pb-8" data-testid="reauth-modal">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-fg"><Lock className="size-5" aria-hidden /></span>
          <div>
            <h2 id="reauth-t" className="font-display text-[18px] font-semibold tracking-[-0.01em]">Confirmă că ești tu</h2>
            <p className="mt-1 text-[13.5px] text-muted">Pentru modificări sensibile (IBAN, datele firmei) îți cerem să te autentifici din nou.</p>
          </div>
        </div>
        {session.hasPassword !== false && (
          <form className="act-form mt-5 grid gap-3" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await api.reauthWithPassword(pw); onDone(); } catch (x) { say(x.message, 'err'); } finally { setBusy(false); } }}>
            <input type="email" autoComplete="username" value={session.email || ''} readOnly hidden />
            <Field label="Parola" htmlFor="reauth-pw"><Input id="reauth-pw" className="h-11" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></Field>
            <Button type="submit" variant="primary" size="lg" className="btn primary w-full" disabled={busy}>Confirmă</Button>
          </form>
        )}
        <Button className="mt-3 w-full" size="lg" disabled={busy || sent} onClick={async () => { setBusy(true); try { await api.sendReauthLink(); setSent(true); } catch (x) { say(x.message, 'err'); } finally { setBusy(false); } }}>
          <Mail aria-hidden /> {sent ? 'Link trimis – deschide-l, apoi reia operația' : 'Trimite-mi un link pe email'}
        </Button>
        <Button variant="link" size="sm" className="mt-3 text-[13px]" onClick={onClose}>Renunță</Button>
      </div>
    </div>
  );
}
