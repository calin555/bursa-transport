import { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, Clock, FileUp, Landmark, Lock, Mail, RefreshCw, ScanText, ShieldAlert, Smartphone, Wand2 } from 'lucide-react';
import * as api from '../data/api';
import { ocrImage, extractFields, OCR_ERR } from '../data/ocr';
import { isExpired, expiredMessage } from '../data/mrz';
import { EmptyState, fmtDateTime } from './ui';

// Etapa 2 (activare comercială) + Etapa 3 (activare financiară). Starea fiecărui pas vine de pe server (my_onboarding);
// interfața nu marchează nimic „verificat” singură.
const ICON = { verified: CheckCircle2, in_review: Clock, rejected: ShieldAlert, expired: ShieldAlert, unavailable: RefreshCw, missing: FileUp, neconfigurat: Lock };
const TONE = { verified: 'ok', in_review: 'warn', rejected: 'no', expired: 'no', unavailable: 'warn', missing: 'na', neconfigurat: 'na' };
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

  if (!session.loggedIn) return <div className="card narrow"><EmptyState icon={Lock} title="Intră în cont ca să-ți activezi firma." action={<button className="btn primary" onClick={() => go('account')}>Intră în cont</button>} /></div>;
  if (session.needsCompany || !ob?.company) return <div className="card narrow"><EmptyState icon={Lock} title="Creează mai întâi contul firmei (durează un minut)." action={<button className="btn primary" onClick={() => go('account')}>Creează cont</button>} /></div>;

  const steps = (ob.steps || []).filter((s) => s.required || s.key === 'phone');
  const req = steps.filter((s) => s.required);
  const done = req.filter((s) => s.status === 'verified').length;
  const pct = req.length ? Math.round((done / req.length) * 100) : 0;
  const status = ob.company.commercial_status;
  const act = async (key, fn, okMsg) => { setBusy(key); try { await fn(); if (okMsg) say(okMsg, 'ok'); } catch (e) { say(e.message, 'err'); } finally { setBusy(''); } };

  return (
    <section className="activation fade-in" data-testid="activation-page">
      <div className="page-head"><div><h1>Activare cont</h1><p className="muted small">{ob.company.name} · CUI {ob.company.cui}</p></div></div>

      <div className="card act-summary">
        <div className="row" style={{ justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <div>
            <div className="small muted">Etapa 2 · Activare comercială</div>
            <b data-testid="commercial-status">{{ none: 'Neactivat', pending: 'În verificare', approved: 'Activat comercial', rejected: 'Respins', suspended: 'Suspendat' }[status] || status}</b>
          </div>
          <span className="small muted">{done} din {req.length} verificări</span>
        </div>
        <div className="su-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{ width: pct + '%' }} /></div>
        {status === 'approved'
          ? <p className="small ok-text" style={{ margin: 0 }}>Contul este activ: poți publica, licita, rezerva și contacta firme.</p>
          : <p className="small" style={{ margin: 0 }}>Verificarea e necesară doar ca să publici, să licitezi sau să contactezi firme; până atunci poți vedea liber cursele. Completează pașii de mai jos; progresul se salvează automat și poți continua oricând. {ob.company.commercial_note ? <span className="muted">({ob.company.commercial_note})</span> : null}</p>}
        {status !== 'approved' && <button className="btn small" style={{ justifySelf: 'start' }} onClick={() => go('loads')}>Înapoi la curse</button>}
      </div>

      <ol className="act-steps">
        {steps.map((s) => {
          const I = ICON[s.status] || FileUp;
          return (
            <li key={s.key} className={`act-step ${TONE[s.status] || ''}`} data-step={s.key} data-status={s.status}>
              <div className="act-step-head">
                <I className="ico-sm" aria-hidden />
                <span className="grow">{api.STEP_LABEL[s.key] || s.key}{!s.required && <span className="small muted"> · opțional</span>}</span>
                <span className={`vbadge ${TONE[s.status] || 'na'}`}>{api.STEP_STATUS[s.status] || s.status}</span>
              </div>
              {s.key === 'email' && s.status !== 'verified' && <EmailStep session={session} say={say} />}
              {s.key === 'phone' && <PhoneStep ob={ob} say={say} status={s.status} />}
              {s.key === 'registry' && s.status !== 'verified' && (
                <div className="act-body">
                  <p className="small" style={{ margin: 0 }}>Verificăm automat firma în {ob.company.country === 'RO' ? 'registrul ANAF' : 'VIES (Comisia Europeană)'} – nu e nevoie de documente.</p>
                  <button className="btn small" disabled={busy === 'reg'} onClick={() => act('reg', async () => { await api.verifyCompany(ob.company.country === 'RO' ? 'cui_anaf' : 'vies'); await api.refreshOnboarding(); }, 'Verificarea a fost rulată')}><RefreshCw className="ico-sm" aria-hidden /> Verifică acum</button>
                </div>
              )}
              {FORMS[s.key] && s.status !== 'verified' && s.status !== 'in_review' && (
                open === s.key
                  ? <DocStep step={s.key} ob={ob} say={say} onDone={() => setOpen(null)} />
                  : <div className="act-body"><button className="btn small primary" onClick={() => setOpen(s.key)}><Camera className="ico-sm" aria-hidden /> {s.status === 'missing' ? 'Completează' : 'Trimite din nou'}</button></div>
              )}
              {s.status === 'in_review' && <p className="small muted act-body" style={{ margin: 0 }}>Documentul e la verificare manuală. Te anunțăm când e gata.</p>}
            </li>
          );
        })}
      </ol>

      {status !== 'approved' && (
        <div className="card">
          <button className="btn primary wide" disabled={busy === 'req'} data-testid="request-activation" onClick={() => act('req', api.requestActivation, null).then(() => say(done === req.length ? 'Verificările sunt complete.' : 'Cererea a fost trimisă. Finalizează pașii rămași.', 'ok'))}>Trimite spre aprobare</button>
          <p className="hint" style={{ marginBottom: 0 }}>Aprobarea e automată când toate verificările sunt confirmate și nu există semnale de risc; altfel o face un administrator.</p>
        </div>
      )}

      <IbanCard ob={ob} say={say} />

      {notes.length > 0 && (
        <div className="card">
          <div className="card-head"><h2>Notificări</h2><button className="btn small ghost" onClick={() => api.markNotificationsRead().then(() => api.listNotifications().then(setNotes))}>Marchează citite</button></div>
          <ul className="mini-list">{notes.slice(0, 8).map((n) => <li key={n.id} className={n.read_at ? 'muted' : ''}><b>{n.title}</b> <span className="small muted">· {fmtDateTime(n.created_at)}</span><div className="small">{n.body}</div>{n.link && <button className="link small" onClick={() => { const m = String(n.link).match(/^#\/incarcare\/([^/?#]+)/); if (m) go('load', m[1]); else window.location.hash = n.link; }}>Deschide</button>}</li>)}</ul>
        </div>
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
    <div className="act-body">
      <p className="small" style={{ margin: 0 }}>Îți trimitem un link securizat pe <b>{session.email}</b>. Deschide-l pe acest dispozitiv.</p>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button className="btn small primary" disabled={busy} data-testid="send-email-link" onClick={() => go(async () => { await api.sendEmailVerification(); setSent(true); say('Email trimis. Verifică inboxul (și Spam).', 'ok'); })}><Mail className="ico-sm" aria-hidden /> {sent ? 'Retrimite linkul' : 'Trimite linkul'}</button>
        {sent && <>
          <input className="code-input" inputMode="numeric" maxLength={8} placeholder="sau codul din email" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-label="Cod din email" />
          <button className="btn small" disabled={busy || code.length < 6} onClick={() => go(async () => { await api.verifyEmailCode(code); say('Email confirmat', 'ok'); })}>Confirmă codul</button>
        </>}
      </div>
    </div>
  );
}

function PhoneStep({ ob, say, status }) {
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const phone = ob.profile?.phone || '';
  if (status === 'neconfigurat') return <p className="small muted act-body" style={{ margin: 0 }}>Confirmarea prin SMS nu este încă activată pe platformă. Nu e necesară acum.</p>;
  if (status === 'verified') return null;
  return (
    <div className="act-body row" style={{ gap: 8, flexWrap: 'wrap' }}>
      <button className="btn small" onClick={async () => { try { await api.sendPhoneCode(phone); setSent(true); } catch (e) { say(e.message, 'err'); } }}><Smartphone className="ico-sm" aria-hidden /> Trimite cod SMS la {phone}</button>
      {sent && <><input className="code-input" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-label="Cod SMS" />
        <button className="btn small primary" onClick={async () => { try { await api.verifyPhoneCode(phone, code); say('Telefon confirmat', 'ok'); } catch (e) { say(e.message, 'err'); } }}>Confirmă</button></>}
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
    <form className="act-body act-form" onSubmit={submit} data-testid={`doc-form-${step}`}>
      <b>{cfg.title}</b>
      <p className="small muted" style={{ margin: 0 }}>{cfg.help}</p>
      <label className="act-upload">
        <Camera className="ico-sm" aria-hidden /> <span>{file ? file.name : 'Fotografiază documentul sau alege un fișier'}</span>
        <input type="file" accept="image/*,application/pdf" capture="environment" onChange={(e) => pick(e.target.files?.[0] || null)} data-testid={`doc-file-${step}`} />
      </label>
      {ocr && <div className="small ocr-note" data-testid="ocr-note"><ScanText className="ico-sm" aria-hidden /> {ocr}</div>}
      {expired && <div className="expired-warn" role="alert" data-testid="expired-warn"><ShieldAlert className="ico-sm" aria-hidden /> {expiredMessage(f.valid_until)}</div>}
      {cfg.fields.map(([k, label, kind]) => (
        <label key={k} className="su-field">
          <span>{label}{auto[k] && <em className="auto-tag" data-testid={`auto-${k}`}><Wand2 className="ico-sm" aria-hidden /> extras automat – verifică</em>}</span>
          {Array.isArray(kind)
            ? <select value={f[k] || ''} onChange={(e) => set(k, e.target.value)} required><option value="">Alege…</option>{kind.map((o) => <option key={o}>{o}</option>)}</select>
            : <input name={k} type={kind === 'date' ? 'date' : kind === 'number' ? 'text' : 'text'} inputMode={kind === 'number' ? 'numeric' : undefined} value={f[k] || ''} onChange={(e) => set(k, e.target.value)} required className={auto[k] ? 'auto' : ''} />}
        </label>
      ))}
      <div className="row" style={{ gap: 8, alignItems: 'center' }}>
        <button className="btn primary" disabled={busy || expired} data-testid="doc-submit">{busy ? 'Se trimite…' : 'Confirm datele și trimit'}</button>
        <button type="button" className="btn ghost" onClick={onDone}>Mai târziu</button>
        {saved && <span className="tiny muted">Salvat automat</span>}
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
    <div className="card" data-testid="iban-card">
      <div className="card-head"><h2><Landmark className="ico-sm" aria-hidden style={{ verticalAlign: -2 }} /> Etapa 3 · Cont bancar (IBAN)</h2>
        {bank && <span className={`vbadge ${bank.status === 'verificat' ? 'ok' : 'warn'}`} data-testid="iban-status">{bank.status === 'verificat' ? 'Titular verificat' : 'Titular neverificat'}</span>}</div>
      <p className="small muted" style={{ marginTop: 0 }}>Necesar doar înainte de prima încasare. Plățile către un IBAN neverificat sunt blocate. Orice schimbare cere reconfirmarea identității și reia verificarea.</p>
      {bank && !edit && (
        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <span><b className="num">{bank.iban_masked}</b> · {bank.holder}</span>
          <button className="btn small" onClick={() => setEdit(true)}>Schimbă IBAN-ul</button>
        </div>
      )}
      {edit && (
        <form className="act-form" onSubmit={save}>
          <label className="su-field"><span>IBAN</span>
            <span className={`su-input${valid ? ' ok' : ''}`}><input name="iban" value={api.formatIban(iban)} onChange={(e) => setIban(e.target.value)} placeholder="RO49 AAAA 1B31 0075 9384 0000" autoComplete="off" />{valid && <CheckCircle2 className="ico-sm su-ok" aria-label="IBAN valid" />}</span>
          </label>
          {iban.length > 8 && !valid && <span className="small" style={{ color: 'var(--red)' }}>IBAN invalid (lungime sau cifre de control).</span>}
          <label className="su-field"><span>Titularul contului</span><input name="holder" value={holder} onChange={(e) => setHolder(e.target.value)} /></label>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn primary" disabled={busy || !valid}>Salvează IBAN</button>
            {bank && <button type="button" className="btn ghost" onClick={() => setEdit(false)}>Renunță</button>}
          </div>
          <p className="hint" style={{ margin: 0 }}>Verificarea titularului (nume ↔ IBAN) necesită un serviciu bancar autorizat, încă neconectat. Până atunci statusul rămâne „neverificat”.</p>
        </form>
      )}
      {reauth && <ReauthModal session={api.getSession()} onClose={() => setReauth(false)} onDone={() => { setReauth(false); save(); }} say={say} />}
    </div>
  );
}

export function ReauthModal({ session, onClose, onDone, say }) {
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="reauth-t" style={{ display: 'grid', placeItems: 'center', zIndex: 60 }}>
      <div className="card" style={{ width: 'min(420px, 92vw)' }} data-testid="reauth-modal">
        <h2 id="reauth-t"><Lock className="ico-sm" aria-hidden /> Confirmă că ești tu</h2>
        <p className="small">Pentru modificări sensibile (IBAN, datele firmei) îți cerem să te autentifici din nou.</p>
        {session.hasPassword !== false && (
          <form className="act-form" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await api.reauthWithPassword(pw); onDone(); } catch (x) { say(x.message, 'err'); } finally { setBusy(false); } }}>
            <input type="email" autoComplete="username" value={session.email || ''} readOnly hidden />
            <label className="su-field"><span>Parola</span><input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></label>
            <button className="btn primary" disabled={busy}>Confirmă</button>
          </form>
        )}
        <button className="btn wide" style={{ marginTop: 8 }} disabled={busy || sent} onClick={async () => { setBusy(true); try { await api.sendReauthLink(); setSent(true); } catch (x) { say(x.message, 'err'); } finally { setBusy(false); } }}>
          <Mail className="ico-sm" aria-hidden /> {sent ? 'Link trimis – deschide-l, apoi reia operația' : 'Trimite-mi un link pe email'}
        </button>
        <button className="link small" style={{ marginTop: 8 }} onClick={onClose}>Renunță</button>
      </div>
    </div>
  );
}
