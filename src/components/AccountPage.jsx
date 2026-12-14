import { useEffect, useState } from 'react';
import { useDialog } from './Dialog';
import { BadgeCheck, Bell, Building2, ClipboardList, Download, FileDown, Fingerprint, HelpCircle, KeyRound, LogOut, Monitor, Moon, ShieldCheck, Sun, Trash2, Truck } from 'lucide-react';
import * as api from '../data/api';
import { getThemePref } from '../data/prefs';
import { Logo } from './ui';
import SignupWizard from './SignupWizard';

export default function AccountPage({ session, go, say, onTheme, initialTab, extraOn }) {
  const [pref, setPref] = useState(getThemePref);
  const [tab, setTab] = useState(initialTab || 'login');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [f, setF] = useState({ email: '', password: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const run = async (fn) => {
    setBusy(true); setErr(''); setInfo('');
    try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  if (!session.loggedIn && tab === 'signup') {
    return (
      <div className="auth-wrap">
        <SignupWizard say={say} go={go} onLogin={() => { setTab('login'); setErr(''); setInfo(''); }} onPersonal={extraOn ? () => { setTab('personal'); setErr(''); setInfo(''); } : undefined} />
      </div>
    );
  }
  if (!session.loggedIn) {
    return (
      <section className="card narrow account">
        <Logo variant="wordmark" height={52} className="auth-logo" /><h1 style={{ margin: '0 0 8px' }}>Intră în cont</h1>
        <p className="muted"><b>12 luni gratuit pentru primii înscriși</b>, fără card bancar. Orice firmă publică încărcări și camioane libere; transportatorii și casele de expediții licitează.</p>
        {tab === 'personal' && <p className="small" style={{ margin: '0 0 8px' }}><b>Cont fără firmă</b> pentru CargoExtra – colete pe traseu: trimiți colete sau, ca șofer, transporți colete pe drumul pe care îl faci oricum. Pentru bursa de transport (licitații) ai nevoie de firmă; o poți adăuga oricând.</p>}
        {tab === 'forgot' && <p className="small" style={{ margin: '0 0 8px' }}><b>Resetare parolă.</b> Introdu emailul contului; primești un link cu care îți alegi o parolă nouă.</p>}
        <div className="tabs" role="tablist">
          {[['login', 'Am cont'], ['signup', extraOn ? 'Cont firmă' : 'Cont nou'], ...(extraOn ? [['personal', 'Fără firmă']] : []), ['magic', 'Link pe email']].map(([k, t]) => (
            <button key={k} role="tab" className={tab === k || (k === 'login' && tab === 'forgot') ? 'on' : ''} onClick={() => { setTab(k); setErr(''); setInfo(''); }}>{t}</button>
          ))}
        </div>
        <form className="form-grid" onSubmit={(e) => {
          e.preventDefault();
          if (tab === 'login') run(async () => { await api.signInPassword(f.email, f.password); say('Bine ai revenit', 'ok'); });
          if (tab === 'signup') run(async () => { const r = await api.signUpPassword(f.email, f.password); if (r.confirmed) say('Cont creat', 'ok'); else setInfo('Ți-am trimis un email de confirmare. Deschide linkul din email, apoi revino aici.'); });
          if (tab === 'personal') run(async () => { const r = await api.signUpPassword(f.email, f.password); if (r.confirmed) { say('Cont creat', 'ok'); go('extra'); } else setInfo('Ți-am trimis un email de confirmare. Deschide linkul din email, apoi intră la Colete pe traseu.'); });
          if (tab === 'magic') run(async () => { await api.sendMagicLink(f.email); setInfo('Ți-am trimis un link de autentificare. Deschide-l pe acest dispozitiv.'); });
          if (tab === 'forgot') run(async () => { await api.requestPasswordReset(f.email); setInfo('Dacă există un cont cu această adresă, ți-am trimis un link de resetare. Deschide-l în acest browser, apoi alege parola nouă.'); });
        }}>
          <label>Email<input type="email" required autoComplete="email" value={f.email} onChange={set('email')} name="email" /></label>
          {tab !== 'magic' && tab !== 'forgot' && <label>Parolă<input type="password" required minLength={tab === 'personal' ? 8 : 1} autoComplete={tab === 'personal' ? 'new-password' : 'current-password'} value={f.password} onChange={set('password')} name="password" /></label>}
          {err && <div className="alert error-alert">{err}</div>}
          {info && <div className="alert">{info}</div>}
          <button className="btn primary" disabled={busy}>{busy ? 'Se trimite…' : tab === 'login' ? 'Intră în cont' : tab === 'personal' ? 'Creează cont fără firmă' : tab === 'forgot' ? 'Trimite-mi linkul de resetare' : 'Trimite-mi linkul'}</button>
          {tab === 'login' && <button type="button" className="link small" style={{ justifySelf: 'start' }} onClick={() => { setTab('forgot'); setErr(''); setInfo(''); }}>Ai uitat parola?</button>}
          {tab === 'forgot' && <button type="button" className="link small" style={{ justifySelf: 'start' }} onClick={() => { setTab('login'); setErr(''); setInfo(''); }}>Înapoi la autentificare</button>}
        </form>
        {tab !== 'forgot' && (
          <button type="button" className="btn wide" style={{ marginTop: 10 }} disabled={busy} data-testid="passkey-login"
            onClick={() => run(async () => { await api.signInWithPasskey(); say('Bine ai revenit', 'ok'); })}>
            <Fingerprint className="ico-sm" aria-hidden /> Intră cu passkey (amprentă / Face ID)
          </button>
        )}
        <p className="hint">Fără cont poți vedea toate anunțurile și licitațiile. Contul nou se face în 60 de secunde, fără documente: <button type="button" className="link small" onClick={() => setTab('signup')}>Creează cont gratuit</button>.</p>
      </section>
    );
  }

  if (session.needsCompany) {
    if (session.claim && session.claim.status === 'review') {
      return (
        <section className="card narrow account" data-testid="claim-review">
          <h1>Cerere în verificare</h1>
          <p>Firma <b>{session.claim.company_name}</b> are deja un cont pe platformă. Verificăm dacă o reprezinți; te anunțăm când e gata.</p>
          <button className="link" onClick={() => run(api.signOut)}>Ieși din cont</button>
        </section>
      );
    }
    return (
      <div className="auth-wrap">
        {session.recovery && <PasswordCard session={session} say={say} />}
        {extraOn && (
          <section className="card narrow" data-testid="no-company-extra">
            <b>Folosești doar CargoExtra – colete pe traseu?</b>
            <p className="small muted" style={{ margin: '4px 0 10px' }}>Nu ai nevoie de firmă ca să trimiți colete sau să le transporți pe traseul tău. Firma e necesară doar pentru bursa de transport (licitații, camioane libere).</p>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button className="btn primary" onClick={() => go('extra')}>Mergi la Colete pe traseu</button>
              <button className="btn" onClick={() => run(api.signOut)}>Ieși din cont</button>
            </div>
          </section>
        )}
        <SignupWizard say={say} go={go} loggedInEmail={session.email} onLogin={() => run(api.signOut)} />
      </div>
    );
  }

  return (
    <section className="account fade-in" style={{ maxWidth: 760 }}>
      <div className="page-head"><div><h1>Contul meu</h1><p className="muted small">Autentificat ca {session.email}</p></div></div>
      {session.recovery && <PasswordCard session={session} say={say} />}
      <div className="card">
        <div className="profile-head">
          <div className="avatar" aria-hidden>{(session.company?.name || '?').replace(/^(SC|S\.C\.)\s+/i, '').split(' ').slice(0, 2).map((w) => w[0]).join('')}</div>
          <div className="grow"><b>{session.company?.name}</b><div className="muted small">{{ shipper: 'Expeditor', carrier: 'Transportator', both: 'Expeditor și transportator', forwarder: 'Casă de expediții' }[session.company?.type]}{session.isAdmin ? ' · administrator' : ''}</div></div>
          <button className="btn" onClick={() => go('company', session.companyId)}><Building2 className="ico-sm" aria-hidden /> Profil și verificări</button>
        </div>
        {session.blocked && <div className="alert error-alert">Firma este blocată temporar de administrator: nu poți publica sau licita.</div>}
      </div>
      <div className="card">
        <div className="card-head"><h2>Navigare rapidă</h2></div>
        <div className="head-btns">
          <button className="btn" onClick={() => go('mine')}><ClipboardList className="ico-sm" aria-hidden /> Cursele mele</button>
          <button className="btn" onClick={() => go('trucks')}><Truck className="ico-sm" aria-hidden /> Camioane libere</button>
          {session.isAdmin && <button className="btn" onClick={() => go('import')}><Download className="ico-sm" aria-hidden /> Import Facebook</button>}
          <button className="btn" onClick={() => go('help')}><HelpCircle className="ico-sm" aria-hidden /> Ajutor</button>
          {session.isAdmin && <button className="btn" onClick={() => go('admin')}><ShieldCheck className="ico-sm" aria-hidden /> Administrare</button>}
        </div>
      </div>
      <ActivationCard session={session} go={go} />
      {!session.recovery && <PasswordCard session={session} say={say} />}
      <PasskeyCard say={say} />
      <EmailNotifCard session={session} say={say} />
      <PrivacyCard say={say} />
      <div className="card">
        <div className="card-head"><h2>Aspect</h2></div>
        <div className="tabs" role="radiogroup" aria-label="Temă" style={{ marginBottom: 0 }}>
          {[['light', 'Luminoasă', Sun], ['dark', 'Întunecată', Moon], ['system', 'Ca sistemul', Monitor]].map(([k, t, I]) => (
            <button key={k} role="radio" aria-checked={pref === k} className={pref === k ? 'on' : ''} onClick={() => { setPref(k); onTheme?.(k); }}><I className="ico-sm" aria-hidden style={{ verticalAlign: -2 }} /> {t}</button>
          ))}
        </div>
      </div>
      <div className="card">
        <button className="btn danger" onClick={() => run(async () => { await api.signOut(); say('Ai ieșit din cont'); go('dashboard'); })}><LogOut className="ico-sm" aria-hidden /> Ieși din cont</button>
      </div>
    </section>
  );
}

// Schimbare parolă (sesiunea curentă) sau setare parolă nouă după linkul de resetare (session.recovery)
function PasswordCard({ session, say }) {
  const recovery = !!session.recovery || session.hasPassword === false;   // fără parolă (cont creat cu link) → setează direct
  const [open, setOpen] = useState(recovery);
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const st = api.passwordStrength(pw);
  const mismatch = pw2 && pw !== pw2;
  const submit = async (e) => {
    e.preventDefault(); setErr('');
    if (pw.length < 10) { setErr('Parola nouă trebuie să aibă cel puțin 10 caractere.'); return; }
    if (pw !== pw2) { setErr('Cele două parole nu coincid.'); return; }
    setBusy(true);
    try {
      if (session.hasPassword === false && !session.recovery) await api.setPasswordFirstTime(pw); else await api.changePassword(recovery ? null : cur, pw);
      setCur(''); setPw(''); setPw2(''); setOpen(false);
      say(recovery ? 'Parola nouă a fost setată' : 'Parola a fost schimbată', 'ok');
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="card" id="parola" data-testid="password-card">
      <div className="card-head"><h2><KeyRound className="ico-sm" aria-hidden style={{ verticalAlign: -2 }} /> {recovery ? 'Setează parola nouă' : 'Parolă și securitate'}</h2>
        {!open && <button className="btn small" onClick={() => setOpen(true)}>Schimbă parola</button>}</div>
      {session.recovery && <p className="small" style={{ marginTop: 0 }}>Ai deschis linkul de resetare. Alege acum o parolă nouă pentru {session.email}.</p>}
      {!session.recovery && session.hasPassword === false && <p className="small" style={{ marginTop: 0 }}>Intri acum cu link pe email (fără parolă). Poți seta opțional o parolă.</p>}
      {!open ? <p className="muted small" style={{ margin: 0 }}>Folosește o parolă de cel puțin 10 caractere, pe care nu o mai folosești în alte locuri.</p> : (
        <form className="form-grid" onSubmit={submit} style={{ maxWidth: 420, gridTemplateColumns: '1fr' }}>
          <input type="email" autoComplete="username" value={session.email || ''} readOnly hidden />
          {!recovery && <label>Parola actuală<input type="password" required autoComplete="current-password" name="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></label>}
          <label>Parola nouă<input type="password" required minLength={10} autoComplete="new-password" name="new-password" value={pw} onChange={(e) => setPw(e.target.value)} aria-describedby="pw-strength" /></label>
          {pw && (
            <div id="pw-strength" className="pw-strength" data-level={st.level} aria-live="polite">
              <span className="bars" aria-hidden><i /><i /><i /></span><span className="small">{st.label}</span>
            </div>
          )}
          <label>Confirmă parola nouă<input type="password" required minLength={10} autoComplete="new-password" name="confirm-password" value={pw2} onChange={(e) => setPw2(e.target.value)} aria-invalid={mismatch || undefined} /></label>
          {mismatch && <div className="small" style={{ color: 'var(--red-strong)' }}>Parolele nu coincid.</div>}
          {err && <div className="alert error-alert">{err}</div>}
          <div className="row" style={{ gap: 8 }}>
            <button className="btn primary" disabled={busy}>{busy ? 'Se salvează…' : recovery ? 'Setează parola' : 'Schimbă parola'}</button>
            {!recovery && <button type="button" className="btn" onClick={() => { setOpen(false); setErr(''); setCur(''); setPw(''); setPw2(''); }}>Renunță</button>}
          </div>
          <p className="hint" style={{ margin: 0 }}>Celelalte sesiuni deschise rămân active până expiră; dacă bănuiești acces neautorizat, schimbă parola și ieși din cont pe celelalte dispozitive.</p>
        </form>
      )}
    </div>
  );
}

const COMMERCIAL = {
  none: ['Neactivat', 'warn', 'Poți vedea anunțurile. Ca să publici, să licitezi sau să contactezi firme, finalizează activarea.'],
  pending: ['În verificare', 'warn', 'Am primit datele. Le verificăm; te anunțăm în aplicație când contul e aprobat.'],
  approved: ['Activat comercial', 'ok', 'Poți publica, licita, rezerva și contacta firme.'],
  rejected: ['Respins', 'no', 'Activarea a fost respinsă. Vezi detaliile și trimite din nou documentele.'],
  suspended: ['Suspendat', 'no', 'Contul este suspendat temporar. Contactează suportul.'],
};
function ActivationCard({ session, go }) {
  const st = COMMERCIAL[session.commercial] || COMMERCIAL.none;
  const steps = (session.onboarding?.steps || []).filter((s) => s.required);
  const done = steps.filter((s) => s.status === 'verified').length;
  return (
    <div className="card" data-testid="activation-card">
      <div className="card-head"><h2><BadgeCheck className="ico-sm" aria-hidden style={{ verticalAlign: -2 }} /> Activare cont</h2>
        <span className={`vbadge ${st[1]}`}>{st[0]}</span></div>
      <p className="small" style={{ marginTop: 0 }}>{st[2]}</p>
      {steps.length > 0 && <div className="su-progress" aria-label={`${done} din ${steps.length} verificări`}><i style={{ width: `${Math.round((done / steps.length) * 100)}%` }} /></div>}
      <button className="btn primary" onClick={() => go('activation')}>{session.commercial === 'approved' ? 'Vezi verificările și IBAN' : 'Continuă activarea'}</button>
    </div>
  );
}
function PasskeyCard({ say }) {
  const [caps, setCaps] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.authCapabilities().then(setCaps); }, []);
  return (
    <div className="card" data-testid="passkey-card">
      <div className="card-head"><h2><Fingerprint className="ico-sm" aria-hidden style={{ verticalAlign: -2 }} /> Passkey (fără parolă)</h2>
        {caps && !caps.passkeys && <span className="vbadge na">Neconfigurat</span>}</div>
      <p className="small muted" style={{ marginTop: 0 }}>Intri cu amprenta, Face ID sau PIN-ul dispozitivului. {caps && !caps.passkeys ? 'Funcția va fi disponibilă după activarea ei de către administratorul platformei.' : ''}</p>
      <button className="btn" disabled={busy || !caps?.passkeys} onClick={async () => { setBusy(true); try { await api.registerPasskey(); say('Passkey adăugat', 'ok'); } catch (e) { say(e.message, 'err'); } finally { setBusy(false); } }}>Adaugă passkey</button>
    </div>
  );
}

function EmailNotifCard({ session, say }) {
  const on = session.onboarding?.profile?.email_notifications !== false;
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    setBusy(true);
    try {
      await api.setEmailNotifications(!on);
      say(!on ? 'Vei primi și emailuri de notificare, după ce configurăm furnizorul.' : 'Emailurile de notificare sunt oprite. Rămân anunțurile din aplicație.', 'ok');
    } catch (e) { say(e.message, 'err'); } finally { setBusy(false); }
  };
  return (
    <div className="card" data-testid="email-notif-card">
      <div className="card-head"><h2><Bell className="ico-sm" aria-hidden style={{ verticalAlign: -2 }} /> Notificări pe email</h2></div>
      <p className="small" style={{ marginTop: 0 }}>Anunțuri când ești depășit la o licitație, când o licitație se încheie sau când oferta ta e aleasă. Mesajele apar oricum în clopoțelul din aplicație. Emailul se trimite doar după ce configurăm un furnizor (Resend sau Brevo); până atunci rămâne în așteptare.</p>
      <label className="row" style={{ gap: 8, alignItems: 'center' }}>
        <input type="checkbox" checked={on} disabled={busy} onChange={toggle} />
        <span>Vreau să primesc aceste anunțuri și pe email</span>
      </label>
    </div>
  );
}

function PrivacyCard({ say }) {
  const dialog = useDialog();
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      const data = await api.exportMyData();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a'); a.href = url; a.download = 'bursa-transport-datele-mele.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e) { say(e.message, 'err'); } finally { setBusy(false); }
  };
  const del = async () => {
    if (!(await dialog.confirm({ title: 'Ștergi contul și datele personale?', message: 'Trimitem cererea de ștergere către echipa CargoBursa. Datele pe care legea ne obligă să le păstrăm (ex. facturi) rămân arhivate. Răspundem în cel mult 30 de zile.', confirmLabel: 'Trimite cererea', tone: 'danger' }))) return;
    setBusy(true);
    try { await api.requestGdpr('delete', null); say('Cererea de ștergere a fost înregistrată. Te contactăm în cel mult 30 de zile.', 'ok'); } catch (e) { say(e.message, 'err'); } finally { setBusy(false); }
  };
  return (
    <div className="card" data-testid="privacy-card">
      <div className="card-head"><h2>Datele mele (GDPR)</h2><a className="small" href="#/confidentialitate">Politica de confidențialitate</a></div>
      <div className="head-btns">
        <button className="btn" disabled={busy} onClick={download}><FileDown className="ico-sm" aria-hidden /> Descarcă datele mele</button>
        <button className="btn danger" disabled={busy} onClick={del}><Trash2 className="ico-sm" aria-hidden /> Cere ștergerea contului</button>
      </div>
    </div>
  );
}
