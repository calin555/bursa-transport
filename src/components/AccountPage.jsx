import { useState } from 'react';
import { Building2, ClipboardList, Download, HelpCircle, KeyRound, LogOut, Monitor, Moon, ShieldCheck, Sun, Truck } from 'lucide-react';
import * as api from '../data/api';
import { getThemePref } from '../data/prefs';
import { Logo } from './ui';

const TYPES = [
  ['shipper', 'Expeditor', 'Public încărcături și aleg transportatorul din oferte.'],
  ['carrier', 'Transportator', 'Licitez la încărcări, rezerv la preț fix și public camioane libere.'],
  ['both', 'Ambele', 'Firmă de transport care are și marfă proprie (poți comuta rolul).'],
];

export default function AccountPage({ session, go, say, onTheme }) {
  const [pref, setPref] = useState(getThemePref);
  const [tab, setTab] = useState('login');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [f, setF] = useState({ email: '', password: '' });
  const [co, setCo] = useState({ name: '', type: 'carrier', cui: '', city: '', phone: '', contactName: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setC = (k) => (e) => setCo({ ...co, [k]: e.target.value });

  const run = async (fn) => {
    setBusy(true); setErr(''); setInfo('');
    try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  if (!session.loggedIn) {
    return (
      <section className="card narrow account">
        <div className="row" style={{ marginBottom: 8 }}><Logo size={32} /><h1 style={{ margin: 0 }}>Intră în cont</h1></div>
        <p className="muted">Contul e gratuit. Expeditorii publică încărcături, transportatorii licitează.</p>
        {tab === 'forgot' && <p className="small" style={{ margin: '0 0 8px' }}><b>Resetare parolă.</b> Introdu emailul contului; primești un link cu care îți alegi o parolă nouă.</p>}
        <div className="tabs" role="tablist">
          {[['login', 'Am cont'], ['signup', 'Cont nou'], ['magic', 'Link pe email']].map(([k, t]) => (
            <button key={k} role="tab" className={tab === k || (k === 'login' && tab === 'forgot') ? 'on' : ''} onClick={() => { setTab(k); setErr(''); setInfo(''); }}>{t}</button>
          ))}
        </div>
        <form className="form-grid" onSubmit={(e) => {
          e.preventDefault();
          if (tab === 'login') run(async () => { await api.signInPassword(f.email, f.password); say('Bine ai revenit', 'ok'); });
          if (tab === 'signup') run(async () => { const r = await api.signUpPassword(f.email, f.password); if (r.confirmed) say('Cont creat', 'ok'); else setInfo('Ți-am trimis un email de confirmare. Deschide linkul din email, apoi revino aici.'); });
          if (tab === 'magic') run(async () => { await api.sendMagicLink(f.email); setInfo('Ți-am trimis un link de autentificare. Deschide-l pe acest dispozitiv.'); });
          if (tab === 'forgot') run(async () => { await api.requestPasswordReset(f.email); setInfo('Dacă există un cont cu această adresă, ți-am trimis un link de resetare. Deschide-l în acest browser, apoi alege parola nouă.'); });
        }}>
          <label>Email<input type="email" required autoComplete="email" value={f.email} onChange={set('email')} name="email" /></label>
          {tab !== 'magic' && tab !== 'forgot' && <label>Parolă<input type="password" required minLength={tab === 'signup' ? 8 : 1} autoComplete={tab === 'signup' ? 'new-password' : 'current-password'} value={f.password} onChange={set('password')} name="password" /></label>}
          {err && <div className="alert error-alert">{err}</div>}
          {info && <div className="alert">{info}</div>}
          <button className="btn primary" disabled={busy}>{busy ? 'Se trimite…' : tab === 'login' ? 'Intră în cont' : tab === 'signup' ? 'Creează cont' : tab === 'forgot' ? 'Trimite-mi linkul de resetare' : 'Trimite-mi linkul'}</button>
          {tab === 'login' && <button type="button" className="link small" style={{ justifySelf: 'start' }} onClick={() => { setTab('forgot'); setErr(''); setInfo(''); }}>Ai uitat parola?</button>}
          {tab === 'forgot' && <button type="button" className="link small" style={{ justifySelf: 'start' }} onClick={() => { setTab('login'); setErr(''); setInfo(''); }}>Înapoi la autentificare</button>}
        </form>
        <p className="hint">Fără cont poți vedea toate anunțurile și licitațiile; pentru a publica sau a licita îți trebuie cont și firmă.</p>
      </section>
    );
  }

  if (session.needsCompany) {
    return (
      <section className="card narrow account">
        <h1>Înregistrează firma</h1>
        <p className="muted">Autentificat ca {session.email}. Un cont aparține unei singure firme.</p>
        {session.recovery && <PasswordCard session={session} say={say} />}
        <form className="form-grid" onSubmit={(e) => { e.preventDefault(); run(async () => { await api.registerCompany(co); say('Firma a fost înregistrată', 'ok'); go('dashboard'); }); }}>
          <fieldset className="type-pick">
            <legend>Tipul firmei</legend>
            {TYPES.map(([k, t, d]) => (
              <label key={k} className={co.type === k ? 'on' : ''}>
                <input type="radio" name="type" value={k} checked={co.type === k} onChange={setC('type')} />
                <b>{t}</b><small>{d}</small>
              </label>
            ))}
          </fieldset>
          <label>Denumire firmă *<input required value={co.name} onChange={setC('name')} name="company" placeholder="ex. Trans Exemplu SRL" /></label>
          <label>CUI<input value={co.cui} onChange={setC('cui')} name="cui" placeholder="ex. RO12345678" /></label>
          <label>Oraș<input value={co.city} onChange={setC('city')} name="city" /></label>
          <label>Telefon *<input required value={co.phone} onChange={setC('phone')} name="phone" placeholder="+40 7xx xxx xxx" /></label>
          <label>Persoană de contact<input value={co.contactName} onChange={setC('contactName')} name="contact" /></label>
          <p className="hint">Telefonul firmei e vizibil doar partenerilor cu care ai o cursă atribuită. Datele firmei apar ca „declarate, neverificate” până la o verificare reală: CUI la ANAF și cod TVA în VIES (automat), licență, asigurare CMR, IBAN și reprezentant (document + revizuire admin), din profilul firmei.</p>
          {err && <div className="alert error-alert">{err}</div>}
          <button className="btn primary" disabled={busy}>{busy ? 'Se salvează…' : 'Înregistrează firma'}</button>
        </form>
        <button className="link" onClick={() => run(api.signOut)}>Ieși din cont</button>
      </section>
    );
  }

  return (
    <section className="account fade-in" style={{ maxWidth: 760 }}>
      <div className="page-head"><div><h1>Contul meu</h1><p className="muted small">Autentificat ca {session.email}</p></div></div>
      {session.recovery && <PasswordCard session={session} say={say} />}
      <div className="card">
        <div className="profile-head">
          <div className="avatar" aria-hidden>{(session.company?.name || '?').replace(/^(SC|S\.C\.)\s+/i, '').split(' ').slice(0, 2).map((w) => w[0]).join('')}</div>
          <div className="grow"><b>{session.company?.name}</b><div className="muted small">{{ shipper: 'Expeditor', carrier: 'Transportator', both: 'Expeditor și transportator' }[session.company?.type]}{session.isAdmin ? ' · administrator' : ''}</div></div>
          <button className="btn" onClick={() => go('company', session.companyId)}><Building2 className="ico-sm" aria-hidden /> Profil și verificări</button>
        </div>
        {session.blocked && <div className="alert error-alert">Firma este blocată temporar de administrator: nu poți publica sau licita.</div>}
      </div>
      <div className="card">
        <div className="card-head"><h2>Navigare rapidă</h2></div>
        <div className="head-btns">
          <button className="btn" onClick={() => go('mine')}><ClipboardList className="ico-sm" aria-hidden /> Cursele mele</button>
          <button className="btn" onClick={() => go('trucks')}><Truck className="ico-sm" aria-hidden /> Camioane libere</button>
          <button className="btn" onClick={() => go('import')}><Download className="ico-sm" aria-hidden /> Import Facebook</button>
          <button className="btn" onClick={() => go('help')}><HelpCircle className="ico-sm" aria-hidden /> Ajutor</button>
          {session.isAdmin && <button className="btn" onClick={() => go('admin')}><ShieldCheck className="ico-sm" aria-hidden /> Administrare</button>}
        </div>
      </div>
      {!session.recovery && <PasswordCard session={session} say={say} />}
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
  const recovery = !!session.recovery;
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
      await api.changePassword(recovery ? null : cur, pw);
      setCur(''); setPw(''); setPw2(''); setOpen(false);
      say(recovery ? 'Parola nouă a fost setată' : 'Parola a fost schimbată', 'ok');
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="card" id="parola" data-testid="password-card">
      <div className="card-head"><h2><KeyRound className="ico-sm" aria-hidden style={{ verticalAlign: -2 }} /> {recovery ? 'Setează parola nouă' : 'Parolă și securitate'}</h2>
        {!open && <button className="btn small" onClick={() => setOpen(true)}>Schimbă parola</button>}</div>
      {recovery && <p className="small" style={{ marginTop: 0 }}>Ai deschis linkul de resetare. Alege acum o parolă nouă pentru {session.email}.</p>}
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
