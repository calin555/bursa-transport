import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, Ban, CheckCircle2, Circle, CircleCheck, Clock, Info, Star, X } from 'lucide-react';
import { serverNow } from '../data/clock';
import { FLAGS } from '../data/flags';
import { countryName } from '../data/constants';

export const money = (n) => (n == null || n === '' ? '—' : `${Number(n).toLocaleString('ro-RO')} €`);
export const perKmText = (price, km) => (price && km ? `${(Number(price) / Number(km)).toFixed(2)} €/km` : '');
export const fmtDateTime = (iso) => {
  if (!iso) return 'nespecificat';
  const d = new Date(iso);
  return d.toLocaleString('ro-RO', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};
export const timeAgo = (iso) => {
  const s = Math.max(0, (Date.now() - (typeof iso === 'number' ? iso : Date.parse(iso))) / 1000);
  if (s < 60) return 'acum';
  if (s < 3600) return `acum ${Math.floor(s / 60)} min`;
  if (s < 86400) return `acum ${Math.floor(s / 3600)} h`;
  return `acum ${Math.floor(s / 86400)} zile`;
};

// ora SERVERULUI (offset calculat din rpc server_now), nu ceasul dispozitivului
export function useNow(ms = 1000) {
  const [now, setNow] = useState(serverNow());
  useEffect(() => { const t = setInterval(() => setNow(serverNow()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}
export function remaining(iso, now = serverNow()) {
  const ms = Date.parse(iso) - now;
  if (!(ms > 0)) return null;
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (d > 0) return `${d}z ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${String(sec).padStart(2, '0')}s`;
}
export const URGENT_MS = 3 * 3600e3;
export function Countdown({ iso, compact }) {
  const now = useNow(compact ? 30000 : 1000);
  if (!iso) return null;
  const r = remaining(iso, now);
  const urgent = r && Date.parse(iso) - now < URGENT_MS;
  return (
    <span className={`countdown${urgent ? ' urgent' : ''}${r ? '' : ' closed'}`} aria-label={r ? `Timp rămas ${r}` : 'Licitație încheiată'}>
      <Clock className="ico-sm" aria-hidden /> {r ? (compact ? r.replace(/ \d+s$/, '') : r) : 'Încheiată'}
    </span>
  );
}

export function Stars({ value, count, small }) {
  if (value == null) return <span className="stars muted">fără evaluări</span>;
  const full = Math.round(value);
  return (
    <span className={`stars${small ? ' small' : ''}`} title={`${value} din 5`} aria-label={`Rating ${Number(value).toFixed(1)} din 5`}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} className={`ico-sm${i <= full ? '' : ' off'}`} fill={i <= full ? 'currentColor' : 'none'} aria-hidden style={{ verticalAlign: -2 }} />)}
      <b> {Number(value).toFixed(1)}</b>{count != null && <span className="muted"> ({count})</span>}
    </span>
  );
}

// Insigna „verificat” apare DOAR când serverul are o verificare reală reușită (ANAF / VIES automat sau document
// aprobat de admin). Datele doar declarate de firmă sunt marcate explicit „declarat, neverificat”.
export function VerifyBadges({ c, full }) {
  if (!c) return null;
  const items = [];
  if (c.blocked) items.push([false, 'Firmă blocată', 'Firmă blocată temporar de administrator', 'blocked']);
  items.push([c.cuiVerified, 'CUI verificat ANAF', c.cuiVerified ? `CUI ${c.cui} – activ la ANAF${c.officialName ? ` (${c.officialName})` : ''}. Confirmă că firma există, nu identitatea persoanei din cont (vezi „Reprezentant verificat”).` : c.cui ? `CUI ${c.cui} – declarat, neverificat` : 'CUI nedeclarat']);
  if (c.viesVerified || full) items.push([c.viesVerified, 'TVA UE (VIES)', c.viesVerified ? 'Cod TVA valid în VIES' : 'Cod TVA intracomunitar neverificat în VIES']);
  if (c.type !== 'shipper') {
    items.push([c.licenseVerified, 'Licență verificată', c.licenseVerified ? `Licență transport ${c.license || ''} – document verificat` : c.license ? `${/^licen/i.test(c.license) ? '' : 'Licență '}${c.license} – declarată, neverificată` : 'Licență transport nedeclarată']);
    const cmrOk = c.cmrVerified && c.cmrInsurance && c.cmrInsurance.validUntil >= new Date().toISOString().slice(0, 10);
    items.push([cmrOk, 'CMR verificat', cmrOk ? `Asigurare CMR ${money(c.cmrInsurance.amount)}, valabilă până la ${c.cmrInsurance.validUntil.split('-').reverse().join('.')} – poliță verificată` : c.cmrInsurance ? `Asigurare CMR ${money(c.cmrInsurance.amount)} – declarată, neverificată` : 'Asigurare CMR nedeclarată']);
  }
  if (full) {
    items.push([c.ibanVerified, 'IBAN verificat', c.ibanVerified ? 'Titularul contului IBAN verificat (extras/adeverință bancară)' : 'Titular IBAN neverificat']);
    items.push([c.representativeVerified, 'Reprezentant verificat', c.representativeVerified ? 'Identitatea reprezentantului legal verificată' : 'Reprezentant legal neverificat']);
  }
  const Ico = (ok, cls) => (ok ? CircleCheck : cls ? Ban : Circle);
  return (
    <span className="vbadges">
      {c.isTest && <span className="vbadge test" title="Cont de test – nu este o firmă reală verificată">Cont de test</span>}
      {items.map(([ok, label, title, cls]) => {
        if (!(full || ok || cls)) return null;
        const I = Ico(ok, cls);
        return <span key={label} className={`vbadge ${ok ? 'ok' : cls || 'na'}`} title={title}><I className="ico-sm" aria-hidden /> {full ? title : label}</span>;
      })}
    </span>
  );
}

export const STATUS_LABEL = { activ: 'Publicat', atribuit: 'Atribuit', in_tranzit: 'În tranzit', livrat: 'Livrat', anulat: 'Anulat' };
export function loadStatusLabel(l, now = serverNow()) {
  if (l.status !== 'activ') return STATUS_LABEL[l.status] || l.status;
  if (String(l.bidMode).includes('licitatie')) return l.bidDeadline && Date.parse(l.bidDeadline) > now ? 'Licitație deschisă' : 'Licitație închisă';
  return 'Publicat';
}
export function StatusChip({ l }) {
  const label = loadStatusLabel(l);
  const cls = { 'Licitație deschisă': 'open', 'Licitație închisă': 'closed', Publicat: 'open', Atribuit: 'awarded', 'În tranzit': 'transit', Livrat: 'done', Anulat: 'closed' }[label] || '';
  return <span className={`status-chip ${cls}`}>{label}</span>;
}
export const BID_STATUS = { activa: 'Activă', contraoferta: 'Contraofertă', acceptata: 'Acceptată', respinsa: 'Respinsă', retrasa: 'Retrasă' };

/* ---------- identitate vizuală ---------- */
// Logo (imagini din public/brand, generate cu scripts/make-brand-assets.py):
// variant = 'mark' („B”), 'wordmark' (camion + „Bursa Transport”), 'full' (cu slogan).
// onDark = fundal mereu închis (bara laterală); altfel varianta se alege după tema curentă (CSS: .logo-light / .logo-dark).
const LOGO_RATIO = { mark: 277 / 192, wordmark: 590 / 160, full: 803 / 240 };
export function Logo({ variant = 'mark', height = 30, onDark = false, className = '' }) {
  const src = (dark) => `${import.meta.env.BASE_URL}brand/logo-${variant}${dark ? '-dark' : ''}.png`;
  const dims = { height, width: Math.round(height * LOGO_RATIO[variant]) };
  if (onDark) return <img className={`logo ${className}`} src={src(true)} alt="Bursa Transport" {...dims} decoding="async" />;
  return (
    <span className={`logo ${className}`} role="img" aria-label="Bursa Transport">
      <img className="logo-light" src={src(false)} alt="" {...dims} decoding="async" />
      <img className="logo-dark" src={src(true)} alt="" {...dims} decoding="async" />
    </span>
  );
}

export function Flag({ code }) {
  const src = FLAGS[code];
  if (!src) return code ? <span className="badge" style={{ height: 16, padding: '0 4px' }}>{code}</span> : null;
  return <img className="flag" src={src} alt={countryName(code)} title={countryName(code)} width="18" height="12" loading="lazy" />;
}
export function Place({ city, country, sub }) {
  return (
    <span className="place"><Flag code={country} /><b>{city || countryName(country) || 'nespecificat'}</b>{sub ? <small>{sub}</small> : country ? <small>{country}</small> : null}</span>
  );
}
export function RouteText({ from, fromC, to, toC }) {
  return (
    <span className="route-txt"><Place city={from} country={fromC} /><ArrowRight className="ico-sm sep" aria-hidden /><Place city={to} country={toC} /></span>
  );
}

export function DemoBadge({ title = 'Date demonstrative – nu sunt tranzacții reale' }) {
  return <span className="badge demo" title={title}>Date demonstrative</span>;
}

export function TestBadge({ title = 'Cont de test – nu este o firmă reală verificată' }) {
  return <span className="badge test" title={title}>Cont de test</span>;
}

export function EmptyState({ icon: I = Info, title, children, action }) {
  return (
    <div className="empty-state" role="status">
      <div className="ico-wrap"><I className="ico" aria-hidden /></div>
      {title && <b>{title}</b>}
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Skeleton({ rows = 5, kind = 'row' }) {
  return <div aria-busy="true" aria-label="Se încarcă">{Array.from({ length: rows }, (_, i) => <div key={i} className={`sk sk-${kind}`} />)}</div>;
}

/* ---------- toasts ---------- */
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }) {
  const [list, setList] = useState([]);
  const idRef = useRef(0);
  const push = useCallback((text, type = 'info', ms = 4200) => {
    const id = ++idRef.current;
    setList((l) => [...l.slice(-3), { id, text, type }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), ms);
  }, []);
  const api = useMemo(() => push, [push]);
  const I = { ok: CheckCircle2, err: AlertTriangle, info: Info };
  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div className="toasts" aria-live="polite" role="status">
        {list.map((t) => {
          const Ic = I[t.type] || Info;
          return (
            <div key={t.id} className={`toast ${t.type}`}>
              <Ic className="ico" aria-hidden /><span className="grow">{t.text}</span>
              <button className="fav-btn" aria-label="Închide notificarea" onClick={() => setList((l) => l.filter((x) => x.id !== t.id))}><X className="ico-sm" /></button>
            </div>
          );
        })}
      </div>
    </ToastCtx.Provider>
  );
}
