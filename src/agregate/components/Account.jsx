import { useEffect, useState } from 'react';
import { LogOut } from 'lucide-react';
import { Button, Card, Checkbox, Input, PageHeader, Segmented } from '../../components/kit';
import * as api from '../api';
import { Choice, F, Note, Num, useAct, useAgg, go } from './common';
import { MyOffers, MyRequests } from './Requests';

import { MAIN as HOME, STANDALONE } from '../site';
const Terms = () => <>Sunt de acord cu <a className="underline" href={`${HOME}#/termeni`} target="_blank" rel="noreferrer">termenii</a> și am citit <a className="underline" href={`${HOME}#/confidentialitate`} target="_blank" rel="noreferrer">politica de confidențialitate</a>.</>;

// autentificarea existentă a platformei (Supabase Auth): același cont, aceeași sesiune
// sigla Google (cerută de regulile Google pentru butonul de autentificare)
const GoogleMark = () => <svg viewBox="0 0 48 48" className="size-5" aria-hidden><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" /><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" /><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" /><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" /></svg>;
export const AFTER_GOOGLE = 'agg:dupa-google';
export function AuthCard({ intro }) {
  const [tab, setTab] = useState('in'), [f, setF] = useState({ email: '', password: '', terms: false }), [sent, setSent] = useState(false);
  const [act, busy] = useAct(), [google, setGoogle] = useState(false);
  useEffect(() => { let on = true; api.googleLoginEnabled().then((x) => on && setGoogle(x)); return () => { on = false; }; }, []);
  // după întoarcerea de la Google revenim pe pagina de unde a plecat omul (ruta din „#” nu trece prin Google)
  const withGoogle = () => act('g', async () => { try { sessionStorage.setItem(AFTER_GOOGLE, location.hash); } catch { /* mod privat */ } await api.signInWithGoogle(location.origin + location.pathname); });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = (e) => { e.preventDefault(); act('auth', async () => {
    if (tab === 'in') await api.signInPassword(f.email, f.password);
    else { if (!f.terms) throw new Error('Acceptă termenii ca să creezi contul.'); const r = await api.signUpPassword(f.email, f.password); if (!r.confirmed) setSent(true); }
  }); };
  if (sent) return <Note tone="ok"><b>Confirmă adresa de email.</b> Ți-am trimis un link la {f.email}. După confirmare, revino la această pagină: vei fi deja în cont.</Note>;
  return (
    <form className="grid gap-4" onSubmit={submit}>
      {intro && <p className="text-[14px] leading-relaxed text-fg-2">{intro}</p>}
      {google && <>
        <Button type="button" size="lg" onClick={withGoogle} disabled={!!busy} data-testid="google-login"><GoogleMark />Continuă cu Google</Button>
        <p className="-mt-2 text-[12px] text-muted">Pentru persoane fizice și firme. Dacă îți creezi contul așa, ești de acord cu <a className="underline" href={`${HOME}#/termeni`} target="_blank" rel="noreferrer">termenii</a>.</p>
        <div className="flex items-center gap-3 text-[12px] text-muted"><span className="h-px flex-1 bg-line" />sau cu email<span className="h-px flex-1 bg-line" /></div>
      </>}
      <Segmented aria-label="Cont" value={tab} onChange={setTab} options={[['in', 'Am cont'], ['up', 'Cont nou']]} />
      <F label="Email" required><Input type="email" required autoComplete="email" value={f.email} onChange={set('email')} /></F>
      <F label="Parolă" required hint={tab === 'up' ? 'Cel puțin 8 caractere.' : null}><Input type="password" required minLength={tab === 'up' ? 8 : undefined} autoComplete={tab === 'in' ? 'current-password' : 'new-password'} value={f.password} onChange={set('password')} /></F>
      {tab === 'up' && <Checkbox checked={f.terms} onChange={(e) => setF({ ...f, terms: e.target.checked })} label={<Terms />} />}
      <Button type="submit" size="lg" variant="primary" disabled={!!busy}>{busy ? 'Un moment…' : tab === 'in' ? 'Intră în cont' : 'Creează contul'}</Button>
      {tab === 'in' && <p className="text-[13px] text-muted">Merge contul tău CargoBursa{STANDALONE ? ' (același cont pe cargobursa.ro și constructbursa.ro)' : ''}. <a className="font-medium text-brand-fg underline" href={`${HOME}#/cont`}>Am uitat parola sau intru cu link pe email</a></p>}
    </form>
  );
}
export function AuthGate({ children, intro, page }) {
  const { session, ready } = useAgg();
  if (!ready) return null;
  if (session.loggedIn) return children;
  return page ? <Card className="mx-auto max-w-md p-6"><h1 className="mb-3 font-display text-[23px] font-semibold">Intră în cont</h1><AuthCard intro={intro} /></Card> : <AuthCard intro={intro} />;
}

const NOTIFS = [['cerere_noua', 'Cereri noi în apropiere'], ['cerere_urgenta', 'Cereri urgente'], ['oferta_primita', 'Oferte primite'], ['oferta_acceptata', 'Oferte acceptate'], ['mesaj', 'Mesaje noi'], ['comanda', 'Modificări ale comenzilor'], ['livrare', 'Livrări finalizate']];

function Settings() {
  const { me, session, reload } = useAgg();
  const m = me?.member, [act, busy] = useAct();
  const [f, setF] = useState(() => ({ is_client_pf: m?.is_client_pf ?? true, is_client_pj: !!m?.is_client_pj, contact_name: m?.contact_name || me?.company?.contact || '', phone: m?.phone || me?.company?.phone || '', company_name: m?.company_name || me?.company?.name || '', cui: m?.cui || me?.company?.cui || '', notify_radius_km: String(m?.notify_radius_km ?? 50), notify: m?.notify || {}, notify_email: m?.notify_email ?? true, terms: !!m }));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const chk = (k) => (e) => setF({ ...f, [k]: e.target.checked });
  const save = (e) => { e.preventDefault(); act('s', async () => { await api.saveMember({ ...f, ...(f.is_client_pj ? {} : { cui: '', company_name: '' }) }); await reload(); }, 'Datele au fost salvate'); };
  const p = me?.provider?.active ? me.provider : null, std = ['10', '25', '50', '100'];
  return (
    <form className="grid gap-4 lg:grid-cols-2" onSubmit={save}>
      <Card className="grid content-start gap-4 p-5">
        <h2 className="font-display text-[18px] font-semibold">Date de client</h2>
        <div className="flex flex-wrap gap-x-6 gap-y-2"><Checkbox checked={f.is_client_pf} onChange={chk('is_client_pf')} label="Persoană fizică" /><Checkbox checked={f.is_client_pj} onChange={chk('is_client_pj')} label="Firmă" /></div>
        <F label="Nume"><Input value={f.contact_name} maxLength={120} autoComplete="name" onChange={set('contact_name')} /></F><F label="Telefon"><Input type="tel" value={f.phone} maxLength={25} autoComplete="tel" onChange={set('phone')} /></F>
        {f.is_client_pj && <><F label="Denumire firmă" required><Input value={f.company_name} maxLength={160} onChange={set('company_name')} /></F><F label="CUI" required><Input value={f.cui} maxLength={14} onChange={set('cui')} /></F></>}
      </Card>
      <Card className="grid content-start gap-4 p-5">
        <h2 className="font-display text-[18px] font-semibold">Notificări</h2>
        <div className="grid gap-3">{NOTIFS.filter(([k]) => p || !/^cerere/.test(k)).map(([k, t]) => <Checkbox key={k} checked={String(f.notify[k]) !== 'false'} onChange={(e) => setF({ ...f, notify: { ...f.notify, [k]: e.target.checked } })} label={t} />)}<Checkbox checked={f.notify_email} onChange={chk('notify_email')} label="Trimite-mi și pe email (fără mesaje)" /></div>
        {p && <div><p className="mb-1.5 text-[12.5px] font-medium text-fg-2">Anunță-mă despre cereri aflate la cel mult</p><Choice label="Raza notificărilor" cols="grid-cols-4" value={f.notify_radius_km} onChange={(v) => setF({ ...f, notify_radius_km: v })} options={std.map((k) => [k, `${k} km`])} /><F className="mt-2.5" label="Sau altă rază, km"><Num value={std.includes(f.notify_radius_km) ? '' : f.notify_radius_km} onChange={(e) => setF({ ...f, notify_radius_km: e.target.value.replace(/\D/g, '').slice(0, 3) || '50' })} /></F></div>}
      </Card>
      <Card className="flex flex-wrap items-center gap-3 p-5 lg:col-span-2">
        <div className="min-w-0 flex-1 basis-64"><h2 className="font-display text-[18px] font-semibold">Furnizor sau transportator</h2><p className="mt-1 text-[13.5px] text-muted">{p ? `${p.name}: ${[p.is_supplier && 'furnizor', p.own_transport && 'transport propriu', p.is_transporter && 'transportator', p.services.length > 0 && 'servicii'].filter(Boolean).join(', ')}` : 'Poți cumula rolurile în același cont.'}</p></div>
        {p ? <Button onClick={() => go('firma-mea')}>Pagina firmei mele</Button> : <><Button onClick={() => go('devino-furnizor')}>Devino furnizor</Button><Button onClick={() => go('devino-transportator')}>Devino transportator</Button></>}
      </Card>
      {!m && <Checkbox className="lg:col-span-2" checked={f.terms} onChange={chk('terms')} label={<Terms />} />}
      <div className="flex flex-wrap items-center gap-3 lg:col-span-2"><Button type="submit" size="lg" variant="primary" disabled={!!busy}>Salvează</Button><span className="min-w-0 truncate text-[13px] text-muted">{session.email}</span><Button variant="ghost" className="ml-auto" onClick={() => api.signOut()}><LogOut />Ieși din cont</Button></div>
    </form>
  );
}

export default function Account({ tab }) {
  const { me } = useAgg();
  const t = ['cereri', 'oferte'].includes(tab) ? tab : 'date';
  return (
    <AuthGate page intro="Ai deja cont pe CargoBursa? Folosește-l și aici.">
      <PageHeader title="Contul meu" />
      {me?.member?.suspended && <Note tone="bad" className="mb-4">Contul este suspendat în modulul Agregate{me.member.suspended_reason ? `: ${me.member.suspended_reason}` : ''}.</Note>}
      <Segmented aria-label="Secțiuni cont" className="mb-5 max-sm:w-full" value={t} onChange={(v) => go(v === 'date' ? 'cont' : 'cont/' + v)} options={[['date', 'Date'], ['cereri', 'Cererile mele'], ...(me?.provider ? [['oferte', 'Ofertele mele']] : [])]} />
      {t === 'cereri' ? <MyRequests /> : t === 'oferte' ? <MyOffers /> : me !== undefined && <Settings key={JSON.stringify([me?.member, me?.provider?.id])} />}
    </AuthGate>
  );
}
