import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Building2, CheckCircle2, Loader2, MapPin, Receipt, ShieldCheck } from 'lucide-react';
import * as api from '../data/api';
import { Logo } from './ui';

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
      <section className="card narrow signup" data-testid="claim-review">
        <h1>Firma are deja un cont</h1>
        <p><b>{claim}</b> este deja înregistrată pe platformă. Am trimis cererea ta către echipa noastră, care verifică dacă reprezinți firma. Te anunțăm pe email.</p>
        <button className="btn primary" onClick={() => go('dashboard')}>Mergi la panou</button>
      </section>
    );
  }

  return (
    <section className="signup" aria-labelledby="su-title">
      <div className="su-head">
        <Logo variant="wordmark" height={60} className="auth-logo" />
        <h1 id="su-title">Creează cont gratuit</h1>
        <p className="muted">Intră pe piața transporturilor în 60 de secunde</p>
        <p className="lp-offer su-offer" data-testid="su-offer">Ofertă de lansare · 12 luni gratuit pentru primii înscriși</p>
        <p className="small muted su-offer-sub">Fără abonament timp de 12 luni și fără card bancar.</p>
      </div>
      {onPersonal && <p className="small su-personal" data-testid="su-personal">Trimiți colete sau ești șofer fără firmă? <button type="button" className="link small" onClick={onPersonal}>Creează cont fără firmă (CargoExtra)</button></p>}
      <form className="su-form" onSubmit={submit} noValidate>
        <div className="seg su-type" role="radiogroup" aria-label="Tip cont">
          {api.COMPANY_TYPES.map(([k, t]) => (
            <button type="button" key={k} role="radio" aria-checked={type === k} className={type === k ? 'on' : ''} onClick={() => setType(k)}>{t}</button>
          ))}
        </div>

        <label className="su-field">
          <span>CUI firmă</span>
          <span className={`su-input${valid ? ' ok' : ''}`}>
            <Receipt className="ico-sm" aria-hidden />
            <input name="cui" inputMode="text" autoComplete="off" autoFocus placeholder={p.country === 'RO' ? 'ex. 14399840 sau RO14399840' : `ex. ${p.country === 'GR' ? 'EL' : p.country}123456789`}
              value={cui} onChange={(e) => setCui(e.target.value)} aria-invalid={cui.length > 3 && !valid ? true : undefined} />
            {valid && <CheckCircle2 className="ico-sm su-ok" aria-label="CUI valid" />}
          </span>
        </label>
        <div className="su-country small muted">
          Țara: <b>{COUNTRY_NAME[p.country] || p.country}</b>{p.fromPrefix ? ' (din prefixul TVA)' : ''}
          {!p.fromPrefix && !showCountry && <> · <button type="button" className="link small" onClick={() => setShowCountry(true)}>schimbă</button></>}
          {!p.fromPrefix && showCountry && (
            <select aria-label="Țara firmei" value={override} onChange={(e) => setOverride(e.target.value)}>
              {api.EU_COUNTRIES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
            </select>
          )}
        </div>

        {look.state === 'loading' && (
          <div className="su-card" aria-busy="true" data-testid="autofill-loading">
            <div className="sk sk-line" style={{ width: '70%' }} /><div className="sk sk-line" style={{ width: '45%' }} /><div className="sk sk-line" style={{ width: '55%' }} />
            <span className="small muted"><Loader2 className="ico-sm spin" aria-hidden /> Caut în {p.country === 'RO' ? 'ANAF' : 'VIES'}…</span>
          </div>
        )}
        {look.state === 'found' && (
          <div className={`su-card found${look.c.inactive || look.c.struck_off ? ' warn' : ''}`} data-testid="autofill-card">
            <div className="su-row"><Building2 className="ico-sm" aria-hidden /><b data-testid="autofill-name">{look.c.name || 'Denumire indisponibilă în VIES'}</b></div>
            <div className="su-row"><MapPin className="ico-sm" aria-hidden /><span>{[look.c.city, look.c.county].filter(Boolean).join(', ') || look.c.address || '—'} · {COUNTRY_NAME[p.country] || p.country}</span></div>
            <div className="su-row"><ShieldCheck className="ico-sm" aria-hidden /><span data-testid="autofill-status">{fiscalText(look.c)}{look.c.reg_com ? ` · ${look.c.reg_com}` : ''}</span></div>
            <span className="tiny muted">Preluat acum din {look.source}. Verificarea oficială se salvează după crearea contului.</span>
            {(look.c.inactive || look.c.struck_off) && <div className="small" style={{ color: 'var(--red)' }}><AlertTriangle className="ico-sm" aria-hidden /> Firma apare {look.c.struck_off ? 'radiată' : 'inactivă'} la ANAF: contul nu va putea fi activat comercial.</div>}
          </div>
        )}
        {needManual && (
          <div className="su-card manual" data-testid="autofill-manual">
            <span className="small">{look.reason || 'Nu am găsit firma.'} Completează denumirea manual; o verificăm după înregistrare.</span>
            <label className="su-field"><span>Denumire firmă</span><input name="company" value={manualName} onChange={(e) => setManualName(e.target.value)} placeholder="Denumirea oficială" /></label>
          </div>
        )}

        <label className="su-field"><span>Nume și prenume</span><input name="person" autoComplete="name" value={person} onChange={(e) => setPerson(e.target.value)} placeholder="ex. Popescu Ion" /></label>
        <label className="su-field"><span>Telefon</span><input name="phone" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+40 7xx xxx xxx" /></label>
        <label className="su-field"><span>Email</span><input name="email" type="email" inputMode="email" autoComplete="email" value={email} readOnly={!!loggedInEmail} onChange={(e) => setEmail(e.target.value)} placeholder="nume@firma.ro" /></label>
        <label className="check su-terms">
          <input type="checkbox" name="terms" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
          <span>Accept <a href="#/termeni" target="_blank" rel="noopener">Termenii și condițiile</a> și <a href="#/confidentialitate" target="_blank" rel="noopener">Politica de confidențialitate</a></span>
        </label>
        {err && <div className="alert error-alert" role="alert">{err}</div>}
        <button className="btn primary lg wide" disabled={busy} data-testid="signup-submit">{busy ? 'Se creează contul…' : 'Creează cont gratuit'}</button>
        <p className="small muted su-foot">Fără documente acum. Le ceri doar când vrei să publici sau să licitezi. {loggedInEmail ? <>Autentificat ca {loggedInEmail}. <button type="button" className="link small" onClick={onLogin}>Ieși din cont</button></> : <>Ai deja cont? <button type="button" className="link small" onClick={onLogin}>Intră în cont</button></>}</p>
      </form>
    </section>
  );
}
