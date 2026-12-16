import { useEffect, useState } from 'react';
import { useDialog } from './Dialog';
import { BadgeCheck, Bell, Building2, ClipboardList, Download, FileDown, Fingerprint, Gavel, HelpCircle, KeyRound, Lock, LogOut, Monitor, Moon, ShieldCheck, Sun, Trash2, Truck } from 'lucide-react';
import * as api from '../data/api';
import { getThemePref } from '../data/prefs';
import { Logo } from './ui';
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, PageHeader, Segmented, cn } from './kit';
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
      <div className="auth-wrap mx-auto w-full max-w-2xl animate-fade-up">
        <SignupWizard say={say} go={go} onLogin={() => { setTab('login'); setErr(''); setInfo(''); }} onPersonal={extraOn ? () => { setTab('personal'); setErr(''); setInfo(''); } : undefined} />
      </div>
    );
  }
  if (!session.loggedIn) {
    const switchTab = (k) => { setTab(k); setErr(''); setInfo(''); };
    const submitLabel = tab === 'login' ? 'Intră în cont' : tab === 'personal' ? 'Creează cont fără firmă' : tab === 'forgot' ? 'Trimite-mi linkul de resetare' : 'Trimite-mi linkul';
    return (
      <section className="account mx-auto grid w-full max-w-5xl animate-fade-up overflow-hidden rounded-2xl border border-line bg-surface shadow-pop lg:grid-cols-[1fr_1.1fr]">
        <aside className="relative hidden flex-col justify-between gap-10 overflow-hidden bg-midnight p-9 text-white lg:flex">
          <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-orange/15 blur-3xl" />
          <Logo variant="wordmark" height={40} onDark />
          <div className="relative">
            <h2 className="font-display text-[32px] text-white font-semibold leading-[1.1] tracking-[-0.03em]">Transport rutier,<br />la prețul pieței.</h2>
            <p className="mt-3 max-w-sm text-[14px] leading-relaxed text-white/65">Bursa de transport RO/UE, cu încărcări, camioane libere și licitații pe viu.</p>
            <ul className="mt-8 grid gap-4">
              {[[Gavel, 'Licitații transparente', 'Transportatorii și casele de expediții licitează la încărcările publicate.'], [BadgeCheck, 'Firme verificate', 'Datele firmelor vin din ANAF și VIES, nu din declarații.'], [Lock, 'Contacte protejate', 'Telefonul și emailul rămân ascunse până la atribuirea cursei.']].map(([I, t, d]) => (
                <li key={t} className="flex gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-[10px] border border-white/10 bg-white/5 text-orange"><I className="size-[18px]" aria-hidden /></span>
                  <span><b className="block text-[14px] font-semibold">{t}</b><span className="text-[13px] leading-snug text-white/60">{d}</span></span>
                </li>
              ))}
            </ul>
          </div>
          <p className="relative font-mono text-[11px] uppercase tracking-[.14em] text-white/45">12 luni gratuit pentru primii înscriși</p>
        </aside>

        <div className="p-6 sm:p-9">
          <div className="mb-5 lg:hidden"><Logo variant="wordmark" height={40} /></div>
          <h1 className="font-display text-[26px] font-semibold leading-tight tracking-[-0.03em] sm:text-[28px]">Intră în cont</h1>
          <p className="mt-1.5 text-[14px] text-muted"><b className="font-semibold text-fg-2">12 luni gratuit pentru primii înscriși</b>, fără card bancar. Orice firmă publică încărcări și camioane libere; transportatorii și casele de expediții licitează.</p>
          {tab === 'personal' && <p className="mt-4 rounded-[10px] bg-brand-soft px-3 py-2.5 text-[13px] text-fg-2"><b>Cont fără firmă</b> pentru CargoExtra – colete pe traseu: trimiți colete sau, ca șofer, transporți colete pe drumul pe care îl faci oricum. Pentru bursa de transport (licitații) ai nevoie de firmă; o poți adăuga oricând.</p>}
          {tab === 'forgot' && <p className="mt-4 rounded-[10px] bg-info-soft px-3 py-2.5 text-[13px] text-fg-2"><b>Resetare parolă.</b> Introdu emailul contului; primești un link cu care îți alegi o parolă nouă.</p>}
          <Segmented className="tabs mt-5 w-full" value={tab === 'forgot' ? 'login' : tab} onChange={switchTab} aria-label="Mod autentificare"
            options={[['login', 'Am cont'], ['signup', extraOn ? 'Cont firmă' : 'Cont nou'], ...(extraOn ? [['personal', 'Fără firmă']] : []), ['magic', 'Link pe email']]} />
          <form className="mt-5 grid gap-4" onSubmit={(e) => {
            e.preventDefault();
            if (tab === 'login') run(async () => { await api.signInPassword(f.email, f.password); say('Bine ai revenit', 'ok'); });
            if (tab === 'signup') run(async () => { const r = await api.signUpPassword(f.email, f.password); if (r.confirmed) say('Cont creat', 'ok'); else setInfo('Ți-am trimis un email de confirmare. Deschide linkul din email, apoi revino aici.'); });
            if (tab === 'personal') run(async () => { const r = await api.signUpPassword(f.email, f.password); if (r.confirmed) { say('Cont creat', 'ok'); go('extra'); } else setInfo('Ți-am trimis un email de confirmare. Deschide linkul din email, apoi intră la Colete pe traseu.'); });
            if (tab === 'magic') run(async () => { await api.sendMagicLink(f.email); setInfo('Ți-am trimis un link de autentificare. Deschide-l pe acest dispozitiv.'); });
            if (tab === 'forgot') run(async () => { await api.requestPasswordReset(f.email); setInfo('Dacă există un cont cu această adresă, ți-am trimis un link de resetare. Deschide-l în acest browser, apoi alege parola nouă.'); });
          }}>
            <Field label="Email" htmlFor="auth-email"><Input id="auth-email" className="h-11" type="email" required autoComplete="email" value={f.email} onChange={set('email')} name="email" /></Field>
            {tab !== 'magic' && tab !== 'forgot' && <Field label="Parolă" htmlFor="auth-password"><Input id="auth-password" className="h-11" type="password" required minLength={tab === 'personal' ? 8 : 1} autoComplete={tab === 'personal' ? 'new-password' : 'current-password'} value={f.password} onChange={set('password')} name="password" /></Field>}
            {err && <Alert tone="bad">{err}</Alert>}
            {info && <Alert tone="info">{info}</Alert>}
            <Button type="submit" variant="primary" size="lg" className="btn primary w-full" disabled={busy}>{busy ? 'Se trimite…' : submitLabel}</Button>
            {tab === 'login' && <Button variant="link" size="sm" className="justify-self-start text-[13px]" onClick={() => switchTab('forgot')}>Ai uitat parola?</Button>}
            {tab === 'forgot' && <Button variant="link" size="sm" className="justify-self-start text-[13px]" onClick={() => switchTab('login')}>Înapoi la autentificare</Button>}
          </form>
          {tab !== 'forgot' && (
            <Button size="lg" className="mt-3 w-full" disabled={busy} data-testid="passkey-login"
              onClick={() => run(async () => { await api.signInWithPasskey(); say('Bine ai revenit', 'ok'); })}>
              <Fingerprint aria-hidden /> Intră cu passkey (amprentă / Face ID)
            </Button>
          )}
          <p className="mt-5 text-[13px] text-muted">Fără cont poți vedea toate anunțurile și licitațiile. Contul nou se face în 60 de secunde, fără documente: <Button variant="link" size="sm" className="text-[13px]" onClick={() => setTab('signup')}>Creează cont gratuit</Button>.</p>
        </div>
      </section>
    );
  }

  if (session.needsCompany) {
    if (session.claim && session.claim.status === 'review') {
      return (
        <Card className="account mx-auto max-w-lg animate-fade-up" data-testid="claim-review">
          <CardBody>
            <h1 className="font-display text-[22px] font-semibold tracking-[-0.02em]">Cerere în verificare</h1>
            <p className="mt-2 text-[14px] text-fg-2">Firma <b>{session.claim.company_name}</b> are deja un cont pe platformă. Verificăm dacă o reprezinți; te anunțăm când e gata.</p>
            <Button className="mt-4" onClick={() => run(api.signOut)}><LogOut aria-hidden /> Ieși din cont</Button>
          </CardBody>
        </Card>
      );
    }
    return (
      <div className="auth-wrap mx-auto grid w-full max-w-2xl gap-4 animate-fade-up">
        {session.recovery && <PasswordCard session={session} say={say} />}
        {extraOn && (
          <Card data-testid="no-company-extra">
            <CardBody>
              <b className="font-display text-[16px] font-semibold">Folosești doar CargoExtra – colete pe traseu?</b>
              <p className="mt-1.5 text-[13.5px] text-muted">Nu ai nevoie de firmă ca să trimiți colete sau să le transporți pe traseul tău. Firma e necesară doar pentru bursa de transport (licitații, camioane libere).</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="primary" className="btn primary" onClick={() => go('extra')}>Mergi la Colete pe traseu</Button>
                <Button onClick={() => run(api.signOut)}>Ieși din cont</Button>
              </div>
            </CardBody>
          </Card>
        )}
        <SignupWizard say={say} go={go} loggedInEmail={session.email} onLogin={() => run(api.signOut)} />
      </div>
    );
  }

  const initials = (session.company?.name || '?').replace(/^(SC|S\.C\.)\s+/i, '').split(' ').slice(0, 2).map((w) => w[0]).join('');
  return (
    <section className="account mx-auto grid w-full max-w-3xl gap-4 animate-fade-up max-lg:pb-24">
      <PageHeader title="Contul meu" sub={`Autentificat ca ${session.email}`} className="mb-2" />
      {session.recovery && <PasswordCard session={session} say={say} />}
      <Card>
        <CardBody className="flex flex-wrap items-center gap-4">
          <div className="avatar grid size-14 shrink-0 place-items-center rounded-2xl bg-midnight font-display text-[18px] font-semibold uppercase text-orange" aria-hidden>{initials}</div>
          <div className="min-w-0 flex-1">
            <b className="block truncate font-display text-[17px] font-semibold tracking-[-0.01em]">{session.company?.name}</b>
            <div className="text-[13px] text-muted">{{ shipper: 'Expeditor', carrier: 'Transportator', both: 'Expeditor și transportator', forwarder: 'Casă de expediții' }[session.company?.type]}{session.isAdmin ? ' · administrator' : ''}</div>
          </div>
          <Button onClick={() => go('company', session.companyId)}><Building2 aria-hidden /> Profil și verificări</Button>
        </CardBody>
        {session.blocked && <div className="px-5 pb-5"><Alert tone="bad">Firma este blocată temporar de administrator: nu poți publica sau licita.</Alert></div>}
      </Card>
      <Card>
        <CardHeader title="Navigare rapidă" />
        <CardBody className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <Button onClick={() => go('mine')}><ClipboardList aria-hidden /> Cursele mele</Button>
          <Button onClick={() => go('trucks')}><Truck aria-hidden /> Camioane libere</Button>
          {session.isAdmin && <Button onClick={() => go('import')}><Download aria-hidden /> Import Facebook</Button>}
          <Button onClick={() => go('help')}><HelpCircle aria-hidden /> Ajutor</Button>
          {session.isAdmin && <Button onClick={() => go('admin')}><ShieldCheck aria-hidden /> Administrare</Button>}
        </CardBody>
      </Card>
      <ActivationCard session={session} go={go} />
      {!session.recovery && <PasswordCard session={session} say={say} />}
      <PasskeyCard say={say} />
      <EmailNotifCard session={session} say={say} />
      <PrivacyCard say={say} />
      <Card>
        <CardHeader title="Aspect" sub="Alege tema interfeței." />
        <CardBody>
          <div role="radiogroup" aria-label="Temă" className="inline-flex w-full rounded-xl border border-line bg-surface-2 p-1 sm:w-auto">
            {[['light', 'Luminoasă', Sun], ['dark', 'Întunecată', Moon], ['system', 'Ca sistemul', Monitor]].map(([k, t, I]) => (
              <button key={k} type="button" role="radio" aria-checked={pref === k} onClick={() => { setPref(k); onTheme?.(k); }}
                className={cn('inline-flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[9px] px-3.5 text-[13px] font-semibold transition-colors [&_svg]:size-4', pref === k ? 'bg-surface text-fg shadow-[0_1px_3px_rgb(2_6_23/.18)] dark:bg-surface-3' : 'text-muted hover:text-fg')}>
                <I aria-hidden /> {t}
              </button>
            ))}
          </div>
        </CardBody>
      </Card>
      <Button variant="danger" size="lg" className="justify-self-start max-sm:w-full" onClick={() => run(async () => { await api.signOut(); say('Ai ieșit din cont'); go('dashboard'); })}><LogOut aria-hidden /> Ieși din cont</Button>
    </section>
  );
}

function Alert({ tone = 'bad', children, className }) {
  return <div role={tone === 'bad' ? 'alert' : 'status'} className={cn('alert rounded-[10px] border px-3 py-2.5 text-[13px]', tone === 'bad' ? 'error-alert border-bad/25 bg-bad-soft text-bad' : 'border-info/25 bg-info-soft text-fg-2', className)}>{children}</div>;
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
  const lvlCls = ['bg-line-2', 'bg-bad', 'bg-warn', 'bg-ok'];
  return (
    <Card as="div" id="parola" data-testid="password-card">
      <CardHeader icon={KeyRound} title={recovery ? 'Setează parola nouă' : 'Parolă și securitate'}
        action={!open && <Button size="sm" onClick={() => setOpen(true)}>Schimbă parola</Button>} />
      <CardBody>
        {session.recovery && <p className="mb-3 text-[13.5px] text-fg-2">Ai deschis linkul de resetare. Alege acum o parolă nouă pentru {session.email}.</p>}
        {!session.recovery && session.hasPassword === false && <p className="mb-3 text-[13.5px] text-fg-2">Intri acum cu link pe email (fără parolă). Poți seta opțional o parolă.</p>}
        {!open ? <p className="text-[13px] text-muted">Folosește o parolă de cel puțin 10 caractere, pe care nu o mai folosești în alte locuri.</p> : (
          <form className="grid max-w-md gap-4" onSubmit={submit}>
            <input type="email" autoComplete="username" value={session.email || ''} readOnly hidden />
            {!recovery && <Field label="Parola actuală" htmlFor="pw-cur"><Input id="pw-cur" type="password" required autoComplete="current-password" name="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>}
            <Field label="Parola nouă" htmlFor="pw-new"><Input id="pw-new" type="password" required minLength={10} autoComplete="new-password" name="new-password" value={pw} onChange={(e) => setPw(e.target.value)} aria-describedby="pw-strength" /></Field>
            {pw && (
              <div id="pw-strength" className="pw-strength -mt-2 flex items-center gap-2" data-level={st.level} aria-live="polite">
                <span className="bars flex gap-1" aria-hidden>{[1, 2, 3].map((n) => <i key={n} className={cn('h-1.5 w-8 rounded-full', st.level >= n ? lvlCls[Math.min(st.level, 3)] : 'bg-line-2')} />)}</span><span className="text-[12.5px] text-muted">{st.label}</span>
              </div>
            )}
            <Field label="Confirmă parola nouă" htmlFor="pw-conf" error={mismatch ? 'Parolele nu coincid.' : undefined}><Input id="pw-conf" type="password" required minLength={10} autoComplete="new-password" name="confirm-password" value={pw2} onChange={(e) => setPw2(e.target.value)} aria-invalid={mismatch || undefined} /></Field>
            {err && <Alert tone="bad">{err}</Alert>}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="primary" className="btn primary" disabled={busy}>{busy ? 'Se salvează…' : recovery ? 'Setează parola' : 'Schimbă parola'}</Button>
              {!recovery && <Button onClick={() => { setOpen(false); setErr(''); setCur(''); setPw(''); setPw2(''); }}>Renunță</Button>}
            </div>
            <p className="text-[12.5px] text-muted">Celelalte sesiuni deschise rămân active până expiră; dacă bănuiești acces neautorizat, schimbă parola și ieși din cont pe celelalte dispozitive.</p>
          </form>
        )}
      </CardBody>
    </Card>
  );
}

const COMMERCIAL = {
  none: ['Neactivat', 'warn', 'Poți vedea anunțurile. Ca să publici, să licitezi sau să contactezi firme, finalizează activarea.'],
  pending: ['În verificare', 'warn', 'Am primit datele. Le verificăm; te anunțăm în aplicație când contul e aprobat.'],
  approved: ['Activat comercial', 'ok', 'Poți publica, licita, rezerva și contacta firme.'],
  rejected: ['Respins', 'bad', 'Activarea a fost respinsă. Vezi detaliile și trimite din nou documentele.'],
  suspended: ['Suspendat', 'bad', 'Contul este suspendat temporar. Contactează suportul.'],
};
function ActivationCard({ session, go }) {
  const st = COMMERCIAL[session.commercial] || COMMERCIAL.none;
  const steps = (session.onboarding?.steps || []).filter((s) => s.required);
  const done = steps.filter((s) => s.status === 'verified').length;
  return (
    <Card as="div" data-testid="activation-card">
      <CardHeader icon={BadgeCheck} title="Activare cont" action={<Badge tone={st[1]}>{st[0]}</Badge>} />
      <CardBody className="grid gap-3">
        <p className="text-[13.5px] text-fg-2">{st[2]}</p>
        {steps.length > 0 && <div className="su-progress h-1.5 overflow-hidden rounded-full bg-surface-3" aria-label={`${done} din ${steps.length} verificări`}><i className="block h-full rounded-full bg-brand transition-[width]" style={{ width: `${Math.round((done / steps.length) * 100)}%` }} /></div>}
        <Button variant="primary" className="btn primary justify-self-start max-sm:w-full" onClick={() => go('activation')}>{session.commercial === 'approved' ? 'Vezi verificările și IBAN' : 'Continuă activarea'}</Button>
      </CardBody>
    </Card>
  );
}
function PasskeyCard({ say }) {
  const [caps, setCaps] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.authCapabilities().then(setCaps); }, []);
  return (
    <Card as="div" data-testid="passkey-card">
      <CardHeader icon={Fingerprint} title="Passkey (fără parolă)" action={caps && !caps.passkeys ? <Badge>Neconfigurat</Badge> : null} />
      <CardBody className="grid gap-3">
        <p className="text-[13.5px] text-muted">Intri cu amprenta, Face ID sau PIN-ul dispozitivului. {caps && !caps.passkeys ? 'Funcția va fi disponibilă după activarea ei de către administratorul platformei.' : ''}</p>
        <Button className="justify-self-start max-sm:w-full" disabled={busy || !caps?.passkeys} onClick={async () => { setBusy(true); try { await api.registerPasskey(); say('Passkey adăugat', 'ok'); } catch (e) { say(e.message, 'err'); } finally { setBusy(false); } }}>Adaugă passkey</Button>
      </CardBody>
    </Card>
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
    <Card as="div" data-testid="email-notif-card">
      <CardHeader icon={Bell} title="Notificări pe email" />
      <CardBody className="grid gap-4">
        <p className="text-[13.5px] text-fg-2">Anunțuri când ești depășit la o licitație, când o licitație se încheie sau când oferta ta e aleasă. Mesajele apar oricum în clopoțelul din aplicație. Emailul se trimite doar după ce configurăm un furnizor (Resend sau Brevo); până atunci rămâne în așteptare.</p>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[14px]">
          <input type="checkbox" className="size-5 accent-[var(--brand)]" checked={on} disabled={busy} onChange={toggle} />
          <span>Vreau să primesc aceste anunțuri și pe email</span>
        </label>
      </CardBody>
    </Card>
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
    <Card as="div" data-testid="privacy-card">
      <CardHeader title="Datele mele (GDPR)" action={<a className="text-[12.5px] font-medium text-brand-fg hover:underline" href="#/confidentialitate">Politica de confidențialitate</a>} />
      <CardBody className="grid gap-2 sm:flex sm:flex-wrap">
        <Button disabled={busy} onClick={download}><FileDown aria-hidden /> Descarcă datele mele</Button>
        <Button variant="danger" disabled={busy} onClick={del}><Trash2 aria-hidden /> Cere ștergerea contului</Button>
      </CardBody>
    </Card>
  );
}
