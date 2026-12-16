import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, Ban, CheckCircle2, Circle, CircleCheck, Clock, Info, Star, X } from 'lucide-react';
import { serverNow } from '../data/clock';
import { FLAGS } from '../data/flags';
import { countryName } from '../data/constants';
import { cn } from './kit/cn';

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
    <span className={cn('countdown inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-[12.5px] tnum', urgent ? 'urgent text-brand' : r ? 'text-fg-2' : 'closed text-muted')} aria-label={r ? `Timp rămas ${r}` : 'Licitație încheiată'}>
      <Clock className="size-3.5 shrink-0" aria-hidden /> {r ? (compact ? r.replace(/ \d+s$/, '') : r) : 'Încheiată'}
    </span>
  );
}

export function Stars({ value, count, small }) {
  if (value == null) return <span className="stars text-[12.5px] text-muted">fără evaluări</span>;
  const full = Math.round(value);
  return (
    <span className={cn('stars inline-flex items-center gap-0.5 text-amber-500', small ? 'text-[12px]' : 'text-[13px]')} title={`${value} din 5`} aria-label={`Rating ${Number(value).toFixed(1)} din 5`}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} className={cn(small ? 'size-3' : 'size-3.5', i > full && 'text-faint')} fill={i <= full ? 'currentColor' : 'none'} aria-hidden />)}
      <b className="ml-1 font-mono font-medium text-fg tnum">{Number(value).toFixed(1)}</b>{count != null && <span className="text-muted"> ({count})</span>}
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
    <span className={cn('vbadges flex flex-wrap gap-1.5', full && 'flex-col items-start')}>
      {c.isTest && <span className="vbadge test inline-flex h-6 items-center rounded-md border border-warn/30 bg-warn-soft px-2 text-[12px] font-medium text-warn" title="Cont de test – nu este o firmă reală verificată">Cont de test</span>}
      {items.map(([ok, label, title, cls]) => {
        if (!(full || ok || cls)) return null;
        const I = Ico(ok, cls);
        return <span key={label} className={cn(`vbadge ${ok ? 'ok' : cls || 'na'} inline-flex min-h-6 items-center gap-1.5 rounded-md border px-2 py-0.5 text-[12px] font-medium`, ok ? 'border-ok/25 bg-ok-soft text-ok' : cls ? 'border-bad/25 bg-bad-soft text-bad' : 'border-line-2 bg-surface-2 text-muted')} title={title}><I className="size-3.5 shrink-0" aria-hidden /> {full ? title : label}</span>;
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
  const tone = { open: 'border-ok/25 bg-ok-soft text-ok', closed: 'border-line-2 bg-surface-2 text-muted', awarded: 'border-brand/30 bg-brand-soft text-brand-fg', transit: 'border-info/25 bg-info-soft text-info', done: 'border-ok/25 bg-ok-soft text-ok' }[cls] || 'border-line-2 bg-surface-2 text-fg-2';
  return <span className={cn(`status-chip ${cls} inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-[12px] font-semibold`, tone)}>{cls === 'open' && <span className="size-1.5 rounded-full bg-current" aria-hidden />}{label}</span>;
}
export const BID_STATUS = { activa: 'Activă', contraoferta: 'Contraofertă', acceptata: 'Acceptată', respinsa: 'Respinsă', retrasa: 'Retrasă' };

/* ---------- identitate vizuală ---------- */
// Logo (imagini din public/brand, generate cu scripts/make-brand-assets.py):
// variant = 'mark' („B”), 'wordmark' (camion + „CargoBursa”), 'full' (cu slogan).
// onDark = fundal mereu închis (bara laterală); altfel varianta se alege după tema curentă (CSS: .logo-light / .logo-dark).
const LOGO_RATIO = { mark: 277 / 192, wordmark: 599 / 160, full: 898 / 240 };
export function Logo({ variant = 'mark', height = 30, onDark = false, className = '' }) {
  const src = (dark) => `${import.meta.env.BASE_URL}brand/logo-${variant}${dark ? '-dark' : ''}.png`;
  const dims = { height, width: Math.round(height * LOGO_RATIO[variant]) };
  if (onDark) return <img className={cn('logo block h-auto max-w-full', className)} src={src(true)} alt="CargoBursa" {...dims} decoding="async" />;
  return (
    <span className={cn('logo inline-flex shrink-0 leading-none', className)} role="img" aria-label="CargoBursa">
      <img className="logo-light block h-auto max-w-full dark:hidden" src={src(false)} alt="" {...dims} decoding="async" />
      <img className="logo-dark hidden h-auto max-w-full dark:block" src={src(true)} alt="" {...dims} decoding="async" />
    </span>
  );
}

export function Flag({ code }) {
  const src = FLAGS[code];
  if (!src) return code ? <span className="inline-flex h-4 items-center rounded border border-line-2 px-1 font-mono text-[10px] text-fg-2">{code}</span> : null;
  return <img className="flag inline-block h-3 w-[18px] shrink-0 rounded-[2px] object-cover shadow-[0_0_0_1px_rgb(0_0_0/.08)]" src={src} alt={countryName(code)} title={countryName(code)} width="18" height="12" loading="lazy" />;
}
export function Place({ city, country, sub }) {
  return (
    <span className="place inline-flex min-w-0 items-center gap-1.5"><Flag code={country} /><b className="truncate font-semibold text-fg">{city || countryName(country) || 'nespecificat'}</b>{sub ? <small className="truncate text-[12px] text-muted">{sub}</small> : country ? <small className="font-mono text-[11px] text-muted">{country}</small> : null}</span>
  );
}
export function RouteText({ from, fromC, to, toC }) {
  return (
    <span className="route-txt inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"><Place city={from} country={fromC} /><ArrowRight className="size-3.5 shrink-0 text-faint" aria-hidden /><Place city={to} country={toC} /></span>
  );
}

export function DemoBadge({ title = 'Date demonstrative – nu sunt tranzacții reale' }) {
  return <span className="badge demo inline-flex h-5 items-center rounded border border-amber-500/40 bg-amber-500/10 px-1.5 font-mono text-[10.5px] font-semibold text-amber-600 dark:text-amber-400" title={title} aria-label={title}>D</span>;
}

export function TestBadge({ title = 'Cont de test – nu este o firmă reală verificată' }) {
  return <span className="badge test inline-flex h-5 items-center rounded border border-warn/30 bg-warn-soft px-1.5 text-[11px] font-medium text-warn" title={title}>Cont de test</span>;
}

export function EmptyState({ icon: I = Info, title, children, action }) {
  return (
    <div className="empty-state flex flex-col items-center gap-2 px-6 py-12 text-center" role="status">
      <div className="mb-1 grid size-12 place-items-center rounded-2xl border border-line bg-surface-2 text-muted"><I className="size-5" aria-hidden /></div>
      {title && <b className="max-w-md font-display text-[16px] font-semibold text-fg">{title}</b>}
      {children && <p className="max-w-md text-[13.5px] leading-relaxed text-muted">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Skeleton({ rows = 5, kind = 'row' }) {
  const h = { row: 'h-14', kpi: 'h-24', line: 'h-4' }[kind] || 'h-14';
  return <div aria-busy="true" aria-label="Se încarcă" className="grid gap-2 p-1">{Array.from({ length: rows }, (_, i) => <div key={i} className={cn(`sk sk-${kind} animate-pulse rounded-xl bg-surface-2`, h)} />)}</div>;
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
      <div className="toasts fixed inset-x-3 bottom-[88px] z-[100] flex flex-col items-center gap-2 sm:inset-x-auto sm:right-5 sm:bottom-5 sm:items-end" aria-live="polite" role="status">
        {list.map((t) => {
          const Ic = I[t.type] || Info;
          return (
            <div key={t.id} className={cn(`toast ${t.type} flex w-full max-w-sm animate-fade-up items-start gap-3 rounded-xl border border-line-2 bg-surface px-4 py-3 text-[13.5px] text-fg shadow-pop`)}>
              <Ic className={cn('mt-0.5 size-4 shrink-0', { ok: 'text-ok', err: 'text-bad', info: 'text-brand' }[t.type])} aria-hidden /><span className="min-w-0 flex-1">{t.text}</span>
              <button className="fav-btn -m-1 grid size-6 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-fg" aria-label="Închide notificarea" onClick={() => setList((l) => l.filter((x) => x.id !== t.id))}><X className="size-3.5" /></button>
            </div>
          );
        })}
      </div>
    </ToastCtx.Provider>
  );
}
