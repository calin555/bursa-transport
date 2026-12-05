import { useState } from 'react';
import * as api from '../data/api';

const TYPES = [
  ['shipper', 'Expeditor', 'Public încărcături și aleg transportatorul din oferte.'],
  ['carrier', 'Transportator', 'Licitez la încărcări, rezerv la preț fix și public camioane libere.'],
  ['both', 'Ambele', 'Firmă de transport care are și marfă proprie (poți comuta rolul).'],
];

export default function AccountPage({ session, go, say }) {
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

  if (!api.isLive) {
    return (
      <section className="card narrow">
        <h1>Cont</h1>
        <p>Ești în <b>modul demo</b> (date salvate doar în acest browser). Pentru conturi reale și licitații între firme, treci pe platforma live.</p>
        {api.liveAvailable && <button className="btn primary" onClick={() => api.setMode('live')}>Treci pe platforma live</button>}
      </section>
    );
  }

  if (!session.loggedIn) {
    return (
      <section className="card narrow account">
        <h1>Intră în cont</h1>
        <p className="muted">Contul e gratuit. Expeditorii publică încărcături, transportatorii licitează.</p>
        <div className="tabs" role="tablist">
          {[['login', 'Am cont'], ['signup', 'Cont nou'], ['magic', 'Link pe email']].map(([k, t]) => (
            <button key={k} role="tab" className={tab === k ? 'on' : ''} onClick={() => { setTab(k); setErr(''); setInfo(''); }}>{t}</button>
          ))}
        </div>
        <form className="form-grid" onSubmit={(e) => {
          e.preventDefault();
          if (tab === 'login') run(async () => { await api.signInPassword(f.email, f.password); say('Bine ai revenit ✔'); });
          if (tab === 'signup') run(async () => { const r = await api.signUpPassword(f.email, f.password); if (r.confirmed) say('Cont creat ✔'); else setInfo('Ți-am trimis un email de confirmare. Deschide linkul din email, apoi revino aici.'); });
          if (tab === 'magic') run(async () => { await api.sendMagicLink(f.email); setInfo('Ți-am trimis un link de autentificare. Deschide-l pe acest dispozitiv.'); });
        }}>
          <label>Email<input type="email" required autoComplete="email" value={f.email} onChange={set('email')} name="email" /></label>
          {tab !== 'magic' && <label>Parolă<input type="password" required minLength={tab === 'signup' ? 8 : 1} autoComplete={tab === 'signup' ? 'new-password' : 'current-password'} value={f.password} onChange={set('password')} name="password" /></label>}
          {err && <div className="alert error-alert">{err}</div>}
          {info && <div className="alert">{info}</div>}
          <button className="btn primary" disabled={busy}>{busy ? 'Se trimite…' : tab === 'login' ? 'Intră în cont' : tab === 'signup' ? 'Creează cont' : 'Trimite-mi linkul'}</button>
        </form>
        <p className="hint">Vrei doar să vezi cum funcționează? <button className="link" onClick={() => api.setMode('demo')}>Încearcă modul demo</button> (fără cont, date locale).</p>
      </section>
    );
  }

  if (session.needsCompany) {
    return (
      <section className="card narrow account">
        <h1>Înregistrează firma</h1>
        <p className="muted">Autentificat ca {session.email}. Un cont aparține unei singure firme.</p>
        <form className="form-grid" onSubmit={(e) => { e.preventDefault(); run(async () => { await api.registerCompany(co); say('Firma a fost înregistrată ✔'); go('dashboard'); }); }}>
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
          <p className="hint">Telefonul firmei e vizibil doar partenerilor cu care ai o cursă atribuită. CUI-ul, licența și asigurarea CMR primesc insigna „verificat” după validare.</p>
          {err && <div className="alert error-alert">{err}</div>}
          <button className="btn primary" disabled={busy}>{busy ? 'Se salvează…' : 'Înregistrează firma'}</button>
        </form>
        <button className="link" onClick={() => run(api.signOut)}>Ieși din cont</button>
      </section>
    );
  }

  return (
    <section className="card narrow account">
      <h1>Contul meu</h1>
      <p><b>{session.company?.name}</b> · {{ shipper: 'Expeditor', carrier: 'Transportator', both: 'Expeditor și transportator' }[session.company?.type]}</p>
      <p className="muted">Autentificat ca {session.email}</p>
      <div className="head-btns">
        <button className="btn" onClick={() => go('company', session.companyId)}>Profilul firmei</button>
        <button className="btn" onClick={() => go('mine')}>Activitatea mea</button>
        <button className="btn danger" onClick={() => run(async () => { await api.signOut(); say('Ai ieșit din cont'); go('dashboard'); })}>Ieși din cont</button>
      </div>
    </section>
  );
}
