import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Building2, CheckCircle2, Loader2, MapPin, Receipt, ShieldCheck } from 'lucide-react';
import * as api from '../data/api';
import { Logo } from './ui';
import { Button, Card, CardBody, Field, Input, Select, cn } from './kit';

// Etapa 1 – cont gratuit în ~60 de secunde. Primul câmp este CUI/VAT: țara se deduce din prefix (RO implicit),
// datele firmei vin LIVE din ANAF (RO) / VIES (UE) – niciodată date de exemplu. Fără documente în această etapă.
const VAT_PREFIX = { EL: 'GR' };
const COUNTRY_NAME = Object.fromEntries(api.EU_COUNTRIES);
function parseCui(raw, override) {
  const v = String(raw || '').toUpperCase().replace(/[\s.-]/g, '');
  const m = v.match(/^([A-Z]{2})([0-9A-Z]+)$/);
  if (m) {
    const cc = VAT_PREFIX[m[1]] || m[1];
    if (COUNTRY_NAME[cc]) return { country: cc, num: m[2], fromPrefix: true };
  }
  return { country: override || 'RO', num: v.replace(/^[A-Z]{2}/, ''), fromPrefix: false };
}
function cuiOk(country, num) {
  if (country === 'RO') return api.roCuiValid(num);
  return /^[0-9A-Z]{6,14}$/.test(num);
}
const fiscalText = (c) => (c.struck_off ? 'Radiată' : c.inactive ? 'Inactivă fiscal' : c.vat_payer ? 'Activă · plătitoare de TVA' : c.vat_valid ? 'Cod TVA valid (VIES)' : 'Activă · neplătitoare de TVA');

export default function SignupWizard({ say, go, onLogin, loggedInEmail, onPersonal }) {
  const [type, setType] = useState('carrier');
  const [cui, setCui] = useState('');
  const [override, setOverride] = useState('RO');
  const [showCountry, setShowCountry] = useState(false);
  const [look, setLook] = useState({ state: 'idle' }); // idle | loading | found | notfound | error
  const [manualName, setManualName] = useState('');
  const [person, setPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(loggedInEmail || '');
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [claim, setClaim] = useState(null);
  const seq = useRef(0);

  const p = useMemo(() => parseCui(cui, override), [cui, override]);
  const valid = cuiOk(p.country, p.num);

  useEffect(() => {
    if (!valid) { setLook({ state: 'idle' }); return undefined; }
    const my = ++seq.current;
    setLook({ state: 'loading' });
    const t = setTimeout(async () => {
      const r = await api.lookupCompany(p.country, p.num);
      if (my !== seq.current) return;
      if (r?.ok && r.company) setLook({ state: 'found', c: r.company, source: r.source, at: r.checked_at });
      else setLook({ state: r?.status === 'not_found' ? 'notfound' : 'error', reason: r?.reason || 'Căutarea nu a funcționat acum.' });
    }, 450);
    return () => clearTimeout(t);
  }, [p.country, p.num, valid]);

  const officialName = look.state === 'found' ? look.c.name : '';
  const name = officialName || manualName;
  const needManual = valid && look.state !== 'loading' && look.state !== 'idle' && !officialName;

  const submit = async (e) => {
    e.preventDefault(); setErr('');
    const parts = person.trim().split(/\s+/);
    if (!valid) return setErr(p.country === 'RO' ? 'Introdu un CUI valid (verificăm cifra de control).' : 'Introdu codul de TVA al firmei.');
    if (!name.trim()) return setErr('Completează denumirea firmei.');
    if (parts.length < 2) return setErr('Scrie numele și prenumele (ex. Popescu Ion).');
    if (!terms) return setErr('Bifează acceptarea termenilor ca să continui.');
    setBusy(true);
    try {
      const c = look.state === 'found' ? look.c : {};
      const legal = {
        official_name: c.name, address: c.address, reg_com: c.reg_com, caen: c.caen, legal_form: c.legal_form, registration: c.registration,
        city: c.city, county: c.county, vat_payer: c.vat_payer, fiscal_status: look.state === 'found' ? fiscalText(c) : undefined,
        source: look.state === 'found' ? look.source : undefined, checked_at: look.state === 'found' ? look.at : undefined,
      };
      const r = await api.quickSignup({ type, country: p.country, cui: p.num, name: name.trim(), last: parts[0], first: parts.slice(1).join(' '), phone, email, terms, legal });
      if (r?.status === 'claim_review') { setClaim(r.company_name || 'această firmă'); return; }
      say('Cont creat. Poți explora bursa acum; verificarea o faci când vrei să licitezi sau să publici.', 'ok');
      go('dashboard');
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  if (claim) {
    return (
      <Card className="signup mx-auto max-w-lg animate-fade-up" data-testid="claim-review">
        <CardBody>
          <h1 className="font-display text-[22px] font-semibold tracking-[-0.02em]">Firma are deja un cont</h1>
          <p className="mt-2 text-[14px] text-fg-2"><b>{claim}</b> este deja înregistrată pe platformă. Am trimis cererea ta către echipa noastră, care verifică dacă reprezinți firma. Te anunțăm pe email.</p>
          <Button variant="primary" size="lg" className="btn primary mt-4" onClick={() => go('dashboard')}>Mergi la panou</Button>
        </CardBody>
      </Card>
    );
  }

  // indicator de pași: derivat din ce e completat (nu blochează nimic)
  const stepDone = [valid && !!name.trim(), person.trim().split(/\s+/).length >= 2 && !!email, terms];
  const stepNow = stepDone.findIndex((d) => !d);
  const STEPS = ['Firma', 'Contact', 'Confirmare'];

  return (
    <section className="signup animate-fade-up overflow-hidden rounded-2xl border border-line bg-surface shadow-pop" aria-labelledby="su-title">
      <div className=" border-b border-line bg-midnight px-6 py-7 text-white sm:px-9">
        <Logo variant="wordmark" height={38} onDark />
        <h1 id="su-title" className="mt-5 text-white font-display text-[26px] font-semibold leading-tight tracking-[-0.03em] sm:text-[30px]">Creează cont gratuit</h1>
        <p className="mt-1 text-[14px] text-white/65">Intră pe piața transporturilor în 60 de secunde</p>
        <p className="  mt-4 inline-flex items-center gap-2 rounded-full border border-orange/40 bg-orange/10 px-3 py-1 font-mono text-[11.5px] uppercase tracking-[.1em] text-orange" data-testid=" "><span className="live-dot" aria-hidden />Ofertă de lansare · 12 luni gratuit pentru primii înscriși</p>
        <p className=" mt-2 text-[12.5px] text-white/55">Fără abonament timp de 12 luni și fără card bancar.</p>
      </div>
      <ol className="su-steps flex border-b border-line bg-surface-2 text-[12.5px] font-semibold" aria-label="Pașii înregistrării">
        {STEPS.map((t, n) => {
          const done = stepDone[n]; const cur = n === stepNow;
          return (
            <li key={t} aria-current={cur ? 'step' : undefined} className={cn('flex flex-1 items-center justify-center gap-2 border-b-2 px-2 py-3', cur ? 'border-brand text-fg' : done ? 'border-ok text-ok' : 'border-transparent text-muted')}>
              <span className={cn('grid size-5 place-items-center rounded-full font-mono text-[11px]', done ? 'bg-ok text-white' : cur ? 'bg-brand text-white' : 'bg-surface-3 text-muted')}>{done ? <CheckCircle2 className="size-3.5" aria-hidden /> : n + 1}</span>{t}
            </li>
          );
        })}
      </ol>
      {onPersonal && <p className="su-personal border-b border-line bg-surface-2 px-6 py-3 text-[13px] text-fg-2 sm:px-9" data-testid="su-personal">Trimiți colete sau ești șofer fără firmă? <button type="button" className="font-semibold text-brand-fg hover:underline" onClick={onPersonal}>Creează cont fără firmă (CargoExtra)</button></p>}
      <form className="su-form grid gap-5 p-6 sm:p-9" onSubmit={submit} noValidate>
        <div role="radiogroup" aria-label="Tip cont" className=" grid grid-cols-3 gap-1 rounded-xl border border-line bg-surface-2 p-1">
          {api.COMPANY_TYPES.map(([k, t]) => (
            <button type="button" key={k} role="radio" aria-checked={type === k} onClick={() => setType(k)}
              className={cn('min-h-10 rounded-[9px] px-1.5 text-[12.5px] leading-tight sm:text-[13px] font-semibold transition-colors', type === k ? 'bg-surface text-fg shadow-[0_1px_3px_rgb(2_6_23/.18)] dark:bg-surface-3' : 'text-muted hover:text-fg')}>{t}</button>
          ))}
        </div>

        <label className=" block">
          <span className="mb-1.5 block text-[12.5px] font-medium text-fg-2">CUI firmă</span>
          <span className={cn('su-input flex h-12 items-center gap-2.5 rounded-xl border bg-surface px-3.5 transition-[border-color,box-shadow] focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/15', valid ? 'ok border-ok/60' : 'border-line-2')}>
            <Receipt className="size-[18px] shrink-0 text-muted" aria-hidden />
            <input className="h-full min-w-0 flex-1 bg-transparent font-mono text-[15px] text-fg outline-none placeholder:font-sans placeholder:text-faint" name="cui" inputMode="text" autoComplete="off" autoFocus placeholder={p.country === 'RO' ? 'ex. 14399840 sau RO14399840' : `ex. ${p.country === 'GR' ? 'EL' : p.country}123456789`}
              value={cui} onChange={(e) => setCui(e.target.value)} aria-invalid={cui.length > 3 && !valid ? true : undefined} />
            {valid && <CheckCircle2 className=" size-5 shrink-0 text-ok" aria-label="CUI valid" />}
          </span>
        </label>
        <div className="su-country -mt-3 flex flex-wrap items-center gap-1.5 text-[13px] text-muted">
          Țara: <b className="text-fg-2">{COUNTRY_NAME[p.country] || p.country}</b>{p.fromPrefix ? ' (din prefixul TVA)' : ''}
          {!p.fromPrefix && !showCountry && <> · <Button variant="link" size="sm" className="text-[13px]" onClick={() => setShowCountry(true)}>schimbă</Button></>}
          {!p.fromPrefix && showCountry && (
            <Select className="h-8 w-auto text-[13px]" aria-label="Țara firmei" value={override} onChange={(e) => setOverride(e.target.value)}>
              {api.EU_COUNTRIES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
            </Select>
          )}
        </div>

        {look.state === 'loading' && (
          <div className=" grid gap-2 rounded-xl border border-line bg-surface-2 p-4" aria-busy="true" data-testid="autofill-loading">
            <div className="h-3 w-[70%] animate-pulse rounded bg-surface-3" /><div className="h-3 w-[45%] animate-pulse rounded bg-surface-3" /><div className="h-3 w-[55%] animate-pulse rounded bg-surface-3" />
            <span className="inline-flex items-center gap-1.5 text-[12.5px] text-muted"><Loader2 className="size-4 animate-spin" aria-hidden /> Caut în {p.country === 'RO' ? 'ANAF' : 'VIES'}…</span>
          </div>
        )}
        {look.state === 'found' && (
          <div className={cn(' grid gap-2 rounded-xl border p-4', look.c.inactive || look.c.struck_off ? 'warn border-warn/40 bg-warn-soft' : 'border-ok/30 bg-ok-soft')} data-testid="autofill-card">
            <div className="flex items-center gap-2.5"><Building2 className="size-4 shrink-0 text-muted" aria-hidden /><b className="font-display text-[15px]" data-testid="autofill-name">{look.c.name || 'Denumire indisponibilă în VIES'}</b></div>
            <div className="flex items-center gap-2.5 text-[13px] text-fg-2"><MapPin className="size-4 shrink-0 text-muted" aria-hidden /><span>{[look.c.city, look.c.county].filter(Boolean).join(', ') || look.c.address || '—'} · {COUNTRY_NAME[p.country] || p.country}</span></div>
            <div className="flex items-center gap-2.5 text-[13px] text-fg-2"><ShieldCheck className="size-4 shrink-0 text-muted" aria-hidden /><span data-testid="autofill-status">{fiscalText(look.c)}{look.c.reg_com ? ` · ${look.c.reg_com}` : ''}</span></div>
            <span className="text-[12px] text-muted">Preluat acum din {look.source}. Verificarea oficială se salvează după crearea contului.</span>
            {(look.c.inactive || look.c.struck_off) && <div className="flex items-start gap-2 text-[13px] font-medium text-bad"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> Firma apare {look.c.struck_off ? 'radiată' : 'inactivă'} la ANAF: contul nu va putea fi activat comercial.</div>}
          </div>
        )}
        {needManual && (
          <div className=" grid gap-3 rounded-xl border border-warn/30 bg-warn-soft p-4" data-testid="autofill-manual">
            <span className="text-[13px] text-fg-2">{look.reason || 'Nu am găsit firma.'} Completează denumirea manual; o verificăm după înregistrare.</span>
            <Field label="Denumire firmă" htmlFor="su-company"><Input id="su-company" className="h-11" name="company" value={manualName} onChange={(e) => setManualName(e.target.value)} placeholder="Denumirea oficială" /></Field>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nume și prenume" htmlFor="su-person"><Input id="su-person" className="h-11" name="person" autoComplete="name" value={person} onChange={(e) => setPerson(e.target.value)} placeholder="ex. Popescu Ion" /></Field>
          <Field label="Telefon" htmlFor="su-phone"><Input id="su-phone" className="h-11" name="phone" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+40 7xx xxx xxx" /></Field>
          <Field label="Email" htmlFor="su-email" className="sm:col-span-2"><Input id="su-email" className="h-11" name="email" type="email" inputMode="email" autoComplete="email" value={email} readOnly={!!loggedInEmail} onChange={(e) => setEmail(e.target.value)} placeholder="nume@firma.ro" /></Field>
        </div>
        <label className=" flex cursor-pointer items-start gap-3 text-[13.5px] text-fg-2">
          <input className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]" type="checkbox" name="terms" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
          <span>Accept <a className="font-medium text-brand-fg underline-offset-2 hover:underline" href="#/termeni" target="_blank" rel="noopener">Termenii și condițiile</a> și <a className="font-medium text-brand-fg underline-offset-2 hover:underline" href="#/confidentialitate" target="_blank" rel="noopener">Politica de confidențialitate</a></span>
        </label>
        {err && <div className="alert error-alert rounded-[10px] border border-bad/25 bg-bad-soft px-3 py-2.5 text-[13px] text-bad" role="alert">{err}</div>}
        <Button type="submit" variant="primary" size="lg" className="btn primary lg wide h-12 w-full" disabled={busy} data-testid="signup-submit">{busy ? 'Se creează contul…' : 'Creează cont gratuit'}</Button>
        <p className=" text-center text-[13px] text-muted">Fără documente acum. Le ceri doar când vrei să publici sau să licitezi. {loggedInEmail ? <>Autentificat ca {loggedInEmail}. <Button variant="link" size="sm" className="text-[13px]" onClick={onLogin}>Ieși din cont</Button></> : <>Ai deja cont? <Button variant="link" size="sm" className="text-[13px]" onClick={onLogin}>Intră în cont</Button></>}</p>
      </form>
    </section>
  );
}
