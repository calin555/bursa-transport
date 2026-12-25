import { demoLast } from '../data/demo-visitor-loads';
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Bookmark, BookmarkPlus, Filter, Gavel, Map as MapIcon, Package, Plus, Search, Star, Trash2, Truck, Weight, CalendarDays, Route as RouteIcon, X, Lock } from 'lucide-react';
import * as api from '../data/api';
import { COUNTRIES, VEHICLE_TYPES, countryName, vehicleLabel, vehicleTypesOf, placeLabel, vehicleLabels } from '../data/constants';
import { deleteSearch, getFavs, getSaved, saveSearch, setFavsLocal, toggleFav } from '../data/prefs';
import { fmtDate, fmtShort, norm, openOnClick } from '../utils';
import { useDialog } from './Dialog';
import { isExpired } from '../validation';
import { Badges, AuctionButton } from './ListingCard';
import { auctionEnded, isAuctionLoad } from '../data/auction-ui';
import { Countdown, DemoBadge, EmptyState, Place, Skeleton, money, useToast } from './ui';
import { Button, Card, Input, Select, cn } from './kit';
import { isGroupage, truckFreePallets } from '../data/groupage';

const RouteMap = lazy(() => import('./RouteMap'));
export const emptyFilters = { q: '', fromC: '', from: '', toC: '', to: '', dateFrom: '', dateTo: '', vehicle: '', minWeight: '', maxWeight: '', source: '', mode: '', space: '', hideExpired: true, favOnly: false };
const placeHay = (city, c, postal) => norm(`${city} ${postal || ''} ${c} ${countryName(c)}`);
const isContact = (l) => l.bidMode === 'contact' || l.source === 'facebook';

// prețul curent afișat în bursă + eticheta lui (nu inventăm valori: dacă nu există, „—”)
export function currentPrice(l) {
  if (l.kind !== 'load') return { v: null, label: '' };
  if (l.status !== 'activ') return { v: l.finalPrice, label: 'final' };
  if (isContact(l)) return { v: l.price || null, label: l.price ? 'cerut' : 'negociabil' };
  if (String(l.bidMode).includes('licitatie') && l.bestBid) return { v: l.bestBid, label: 'cea mai bună' };
  if (String(l.bidMode).includes('licitatie') && l.auctionVisibility === 'sealed' && l.bidCount) return { v: null, label: 'confidențială', sealed: true };
  if (l.bookNowPrice && String(l.bidMode).includes('fix')) return { v: l.bookNowPrice, label: 'rezervă acum' };
  return { v: l.price || null, label: l.price ? 'buget' : 'fără oferte' };
}
const deadlineOf = (l) => { const t = Date.parse(l.bidDeadline); return t > api.serverNow() ? t : 9e15; };

function QuickBid({ l, session, go, onDone, big }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const max = api.maxAllowedBid(l);
  const [price, setPrice] = useState(max != null ? String(max) : l.price ? String(l.price) : '');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const off = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', off); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc); };
  }, [open]);
  if (!api.biddingOpen(l) || isContact(l)) return null;
  const size = big ? 'md' : 'sm';
  if (!session.canBid) {
    if (session.role) return null;   // firmă care nu poate licita (ex. expeditor)
    return <Button size={size} className={cn('btn small', big && 'h-11 flex-1')} onClick={(e) => { e.stopPropagation(); go('account'); }} title="Intră în cont ca să licitezi">Licitează</Button>;
  }
  if (l.shipperId && l.shipperId === session.companyId) return null;
  const submit = async (e) => {
    e.preventDefault(); e.stopPropagation();
    setBusy(true);
    try { await api.placeBid(l.id, { price, note: '' }); toast(`Oferta de ${money(price)} a fost trimisă`, 'ok'); setOpen(false); onDone?.(); }
    catch (err) { toast(err.message, 'err'); }
    finally { setBusy(false); }
  };
  return (
    <span className={cn('qb relative inline-block', big && 'flex-1')} ref={ref} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <Button variant="primary" size={size} className={cn('btn small primary', big && 'h-11 w-full')} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((o) => !o)}><Gavel aria-hidden /> Licitează</Button>
      {open && (
        <form className="qb-pop absolute bottom-full right-0 z-30 mb-2 grid w-[min(20rem,calc(100vw-2.5rem))] cursor-default gap-2.5 rounded-xl border border-line-2 bg-surface p-3.5 text-left shadow-pop animate-fade-up xl:bottom-auto xl:top-full xl:mb-0 xl:mt-2" role="dialog" aria-label={`Ofertă rapidă ${l.fromCity} – ${l.toCity}`} onSubmit={submit}>
          <b className="text-[13px] font-semibold">Ofertă rapidă · {l.fromCity} → {l.toCity}</b>
          <div className="flex gap-2">
            <Input autoFocus inputMode="numeric" className="font-mono tnum" aria-label="Preț ofertă EUR" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d]/g, ''))} placeholder="EUR" />
            <Button type="submit" variant="primary" className="btn primary" disabled={busy || !price}>Trimite</Button>
          </div>
          <span className="text-[12px] leading-relaxed text-muted">
            {max != null ? <>Maxim {money(max)} (pas minim {money(l.minDecrement)}). </> : l.auctionVisibility === 'sealed' ? 'Licitație confidențială. ' : 'Prima ofertă. '}
            {Number(price) > 0 && l.distanceKm ? `${(Number(price) / l.distanceKm).toFixed(2)} €/km. ` : ''}Oferta e fermă.
          </span>
          <button type="button" className="link text-left text-[12.5px] font-semibold text-brand-fg hover:underline" onClick={() => go('load', l.id)}>Deschide licitația completă</button>
        </form>
      )}
    </span>
  );
}

// Căutare rapidă (sus pe pagină): Mărfuri / Camioane, încărcare, descărcare, de la data, tone; aplică la „Caută”.
const qsLabel = 'mb-1.5 block text-[11.5px] font-medium uppercase tracking-[.08em] text-white/60';
const qsInput = 'h-11 w-full rounded-[10px] border border-white/15 bg-white/[.07] px-3 text-[14px] text-white outline-none transition placeholder:text-white/35 focus:border-orange focus:bg-white/10 focus:ring-4 focus:ring-orange/20 [color-scheme:dark]';
function QuickSearch({ isLoad, f, setF, go }) {
  // la mărfuri: tonaj maxim (cât încape în camion); la camioane: capacitate minimă (cât trebuie să ducă)
  const wk = isLoad ? 'maxWeight' : 'minWeight';
  const tons = f[wk];
  const [d, setD] = useState({ from: f.from, to: f.to, dateFrom: f.dateFrom, [wk]: tons });
  useEffect(() => { setD({ from: f.from, to: f.to, dateFrom: f.dateFrom, [wk]: tons }); }, [f.from, f.to, f.dateFrom, tons, wk]);
  const ch = (k) => (e) => setD({ ...d, [k]: k === wk ? e.target.value.replace(/[^\d.,]/g, '') : e.target.value });
  const active = f.from || f.to || f.dateFrom || f[wk];
  const submit = (e) => { e.preventDefault(); setF({ ...f, ...d, from: d.from.trim(), to: d.to.trim() }); };
  const tab = (on) => cn('inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-lg px-4 text-[13.5px] font-semibold transition-colors sm:flex-none', on ? 'bg-orange text-white shadow-[0_2px_10px_rgb(249_115_22/.35)]' : 'text-white/65 hover:text-white');
  return (
    <form className="qs relative mb-4 overflow-hidden rounded-2xl border border-white/10 bg-midnight p-4 text-white shadow-pop sm:p-5" onSubmit={submit} role="search" aria-label={isLoad ? 'Caută marfă' : 'Caută camion'} data-testid="quick-search">
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-orange/10 blur-3xl" />
      <div className="relative">
        <div className="qs-tabs inline-flex w-full rounded-xl border border-white/10 bg-white/5 p-1 sm:w-auto" role="tablist">
          <button type="button" role="tab" aria-selected={isLoad} className={tab(isLoad)} onClick={() => !isLoad && go?.('loads')}><Package className="size-4" aria-hidden />Mărfuri</button>
          <button type="button" role="tab" aria-selected={!isLoad} className={tab(!isLoad)} onClick={() => isLoad && go?.('trucks')}><Truck className="size-4" aria-hidden />Camioane</button>
        </div>
        <div className="qs-grid mt-4 grid grid-cols-2 gap-3 lg:grid-cols-[1.3fr_1.3fr_1fr_.8fr_auto] lg:items-end">
          <label className="col-span-2 block min-w-0 lg:col-span-1"><span className={qsLabel}>{isLoad ? 'Încărcare' : 'Locația camionului'}</span>
            <span className="relative block"><span className="absolute left-3 top-1/2 size-2.5 -translate-y-1/2 rounded-full bg-emerald ring-4 ring-emerald/20" aria-hidden /><input className={cn(qsInput, 'pl-8')} value={d.from} onChange={ch('from')} placeholder="oraș sau țară, ex. Cluj" /></span></label>
          <label className="col-span-2 block min-w-0 lg:col-span-1"><span className={qsLabel}>{isLoad ? 'Descărcare' : 'Destinație'}</span>
            <span className="relative block"><span className="absolute left-3 top-1/2 size-2.5 -translate-y-1/2 rounded-full bg-orange ring-4 ring-orange/20" aria-hidden /><input className={cn(qsInput, 'pl-8')} value={d.to} onChange={ch('to')} placeholder="oraș sau țară, ex. Germania" /></span></label>
          <label className="block min-w-0"><span className={qsLabel}>Începând cu data de</span><input type="date" className={qsInput} value={d.dateFrom} onChange={ch('dateFrom')} /></label>
          <label className="block min-w-0"><span className={qsLabel}>{isLoad ? 'Tone (maxim)' : 'Tone (minim)'}</span><input inputMode="decimal" className={cn(qsInput, 'font-mono tnum')} value={d[wk]} onChange={ch(wk)} placeholder={isLoad ? 'ex. 24' : 'ex. 10'} /></label>
          <button className="btn primary qs-go inline-flex h-11 items-center justify-center gap-2 rounded-[10px] bg-orange px-6 text-[14px] font-semibold text-white shadow-[0_4px_18px_rgb(249_115_22/.35)] transition hover:bg-orange-600 active:translate-y-px col-span-2 lg:col-span-1" type="submit"><Search className="size-4" aria-hidden /> {isLoad ? 'Caută marfă' : 'Caută camion'}</button>
        </div>
        {active && <button type="button" className="link qs-reset mt-3 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-white/65 hover:text-white" onClick={() => setF({ ...f, from: '', to: '', dateFrom: '', [wk]: '' })}><X className="size-3.5" aria-hidden /> Șterge căutarea</button>}
      </div>
    </form>
  );
}

const thCls = 'whitespace-nowrap px-2 py-2.5 text-left text-[11.5px] font-medium uppercase tracking-[.06em] text-muted';
function SortTh({ k, sort, setSort, children, right }) {
  const [key, dir] = sort.split(':');
  const on = key === k;
  const I = on ? (dir === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <th className={cn(thCls, right && 'text-right')} aria-sort={on ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button className={cn('inline-flex items-center gap-1 uppercase tracking-[.06em] transition-colors hover:text-fg', on ? 'on text-fg' : 'text-muted', right && 'flex-row-reverse')} onClick={() => setSort(`${k}:${on && dir === 'asc' ? 'desc' : 'asc'}`)}>{children}<I className={cn('size-3', on ? 'text-brand' : 'text-faint')} aria-hidden /></button>
    </th>
  );
}

// memoria căutării (sessionStorage; dacă nu e disponibil, pornim de la zero)
function readSearchMem(key) {
  try { return JSON.parse(sessionStorage.getItem(key)) || {}; } catch { return {}; }
}
function writeSearchMem(key, patch) {
  try { sessionStorage.setItem(key, JSON.stringify({ ...readSearchMem(key), ...patch })); } catch { /* ignorăm */ }
}

// etichetă + control în filtrele avansate
const FL = ({ label, children }) => <label className="block min-w-0"><span className="mb-1.5 block text-[12.5px] font-medium text-fg-2">{label}</span>{children}</label>;

export default function ListingsPage({ kind, scope, preset, items: allItems, onOpen, onAdd, companies = {}, session = {}, go, onChanged, loading }) {
  const dialog = useDialog();
  const isLoad = kind === 'load';
  // „Licitații” = doar licitațiile; „Mărfuri” = restul (contact / Facebook, preț fix)
  const items = useMemo(() => (!isLoad || !scope ? allItems : allItems.filter((l) => (scope === 'auction') === isAuctionLoad(l))), [allItems, isLoad, scope]);
  const uid = session.uid;
  const toast = useToast();
  // #/incarcaturi/licitatii (din panou, „Licitații active”): doar licitațiile deschise
  // căutarea se păstrează pe durata sesiunii: la „înapoi” din detaliu revii la aceleași rezultate
  const memKey = `bt:search:${kind}:${scope || ''}:${preset || ''}`;
  const mem = useRef(null);
  if (mem.current === null) mem.current = readSearchMem(memKey);
  const [f, setF] = useState(() => (mem.current.f ? { ...emptyFilters, ...mem.current.f } : isLoad && preset === 'licitatii' ? { ...emptyFilters, mode: 'auction' } : emptyFilters));
  const [sort, setSort] = useState(() => mem.current.sort || (isLoad ? 'deadline:asc' : 'date:asc'));
  const [showFilters, setShowFilters] = useState(() => !!mem.current.showFilters);
  useEffect(() => { writeSearchMem(memKey, { f, sort, showFilters }); }, [memKey, f, sort, showFilters]);
  // poziția în listă: o salvăm la ieșire și o refacem după ce sosesc rezultatele
  const scrollDone = useRef(false);
  useEffect(() => () => writeSearchMem(memKey, { scrollY: window.scrollY }), [memKey]);
  useEffect(() => {
    if (scrollDone.current || !items.length) return;
    scrollDone.current = true;
    const y = mem.current.scrollY;
    if (y > 0) requestAnimationFrame(() => window.scrollTo(0, y));
  }, [items.length]);
  const [showMap, setShowMap] = useState(false);
  const [favs, setFavs] = useState(() => getFavs(uid));
  const [saved, setSaved] = useState(() => getSaved(uid));
  useEffect(() => { setFavs(getFavs(uid)); setSaved(getSaved(uid)); }, [uid]);
  // favorite pe server: la autentificare unim lista locală cu cea de pe server (urcăm ce lipsește)
  useEffect(() => {
    if (!uid || !session.loggedIn) return undefined;
    let alive = true;
    api.listFavorites().then((remote) => {
      if (!alive || !remote) return;
      const local = getFavs(uid);
      [...local].filter((id) => !remote.includes(id)).forEach((id) => api.setFavorite(id, true).catch(() => {}));
      setFavs(setFavsLocal(uid, new Set([...remote, ...local])));
    }).catch(() => {});
    return () => { alive = false; };
  }, [uid, session.loggedIn]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  // evidențiere scurtă a rândurilor schimbate în timp real (preț / nr. oferte)
  const prev = useRef(new Map());
  const [flash, setFlash] = useState(new Set());
  useEffect(() => {
    const changed = new Set();
    for (const l of items) {
      const sig = `${l.bestBid}|${l.bidCount}|${l.status}`;
      const p = prev.current.get(l.id);
      if (p && p !== sig) changed.add(l.id);
      prev.current.set(l.id, sig);
    }
    if (changed.size) { setFlash(changed); const t = setTimeout(() => setFlash(new Set()), 1300); return () => clearTimeout(t); }
    return undefined;
  }, [items]);

  const filtered = useMemo(() => {
    const q = norm(f.q), from = norm(f.from), to = norm(f.to);
    const num = (v) => (v === '' ? null : Number(String(v).replace(',', '.')));
    const mw = num(f.maxWeight), nw = num(f.minWeight);
    const list = items.filter((l) => {
      const date = isLoad ? l.loadDate : l.availDate;
      const weight = Number(isLoad ? l.weight : l.capacity);
      const fc = isLoad ? l.fromCountry : l.locCountry, tc = isLoad ? l.toCountry : l.destCountry;
      const fromHay = isLoad ? placeHay(l.fromCity, l.fromCountry, l.fromPostalCode) : placeHay(l.locCity, l.locCountry, l.locPostalCode);
      const toHay = isLoad ? placeHay(l.toCity, l.toCountry, l.toPostalCode) : placeHay(l.destCity, l.destCountry, l.destPostalCode);
      if (f.fromC && fc !== f.fromC) return false;
      if (f.toC && tc !== f.toC && !(!isLoad && !tc)) return false;
      if (from && !fromHay.includes(from)) return false;
      if (to && !toHay.includes(to) && !(!isLoad && !l.destCity)) return false;
      if (f.dateFrom && date < f.dateFrom) return false;
      if (f.dateTo && date > f.dateTo) return false;
      if (f.vehicle && !vehicleTypesOf(l).includes(f.vehicle)) return false;
      if (f.space === 'grupaj' && !(isLoad ? isGroupage(l) : truckFreePallets(l) != null)) return false;
      if (f.space === 'complet' && isLoad && isGroupage(l)) return false;
      if (mw != null && !Number.isNaN(mw) && weight > mw) return false;
      if (nw != null && !Number.isNaN(nw) && !(weight >= nw)) return false;
      if (f.source === 'fb' && l.source !== 'facebook') return false;
      if (f.source === 'direct' && l.source === 'facebook') return false;
      if (f.favOnly && !favs.has(l.id)) return false;
      if (f.hideExpired && (isExpired(l) || (isLoad && l.status && l.status !== 'activ'))) return false;
      if (f.hideExpired && isLoad && auctionEnded(l)) return false;   // licitație încheiată (termenul a trecut): se vede în „Curse”, nu în bursă
      if (isLoad && f.mode) {
        const contact = isContact(l);
        if (f.mode === 'auction' && !(String(l.bidMode).includes('licitatie') && !contact)) return false;
        if (f.mode === 'book' && !(String(l.bidMode).includes('fix') && !contact)) return false;
        if (f.mode === 'contact' && !contact) return false;
      }
      if (q) {
        const hay = norm([fromHay, toHay, l.contactName, l.notes, vehicleLabels(l), l.sourceGroup].join(' '));
        if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
      }
      return true;
    });
    const [key, dir] = sort.split(':');
    const sgn = dir === 'desc' ? -1 : 1;
    const dateOf = (l) => (isLoad ? l.loadDate : l.availDate) || '9999';
    const val = {
      date: (l) => dateOf(l), recent: (l) => -l.createdAt, weight: (l) => Number(isLoad ? l.weight : l.capacity) || 0,
      price: (l) => currentPrice(l).v ?? (dir === 'desc' ? -1 : Infinity), distance: (l) => l.distanceKm || (dir === 'desc' ? -1 : Infinity),
      deadline: (l) => deadlineOf(l), perKm: (l) => { const p = currentPrice(l).v; return p && l.distanceKm ? p / l.distanceKm : (dir === 'desc' ? -1 : Infinity); },
      bids: (l) => l.bidCount || 0,
    }[key] || ((l) => dateOf(l));
    return demoLast([...list].sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * sgn || dateOf(a).localeCompare(dateOf(b)); }));
  }, [items, f, sort, isLoad, favs]);

  const activeCount = Object.entries(f).filter(([k, v]) => v !== '' && v !== false && !(k === 'hideExpired' && v === true) && k !== 'q').length;
  const fav = (id) => {
    const next = new Set(toggleFav(uid, id));
    setFavs(next);
    if (uid && session.loggedIn) api.setFavorite(id, next.has(id)).catch(() => {});
  };
  const doSave = async () => {
    const name = await dialog.prompt({ title: 'Salvează căutarea', message: 'Filtrele curente se păstrează în acest browser și le poți reaplica dintr-un clic.', label: 'Nume', defaultValue: [f.fromC || f.from, f.toC || f.to, f.vehicle && vehicleLabel(f.vehicle)].filter(Boolean).join(' – ') || 'Căutarea mea', required: true, confirmLabel: 'Salvează' });
    if (!name) return;
    setSaved(saveSearch(uid, name.slice(0, 40), { ...f, kind }));
    toast('Căutare salvată în acest browser', 'ok');
  };
  const savedHere = saved.filter((s) => (s.filters.kind || 'load') === kind);
  const routes = useMemo(() => filtered.slice(0, 150).map((l) => ({
    id: l.id, label: isLoad ? (currentPrice(l).v ? money(currentPrice(l).v) : '') : vehicleLabels(l),
    from: isLoad ? { city: l.fromCity, country: l.fromCountry } : { city: l.locCity, country: l.locCountry },
    to: isLoad ? { city: l.toCity, country: l.toCountry } : { city: l.destCity, country: l.destCountry || l.locCountry },
  })), [filtered, isLoad]);
  const demoN = filtered.filter((l) => l.demo).length;
  const byId = useMemo(() => Object.fromEntries(items.map((l) => [l.id, l])), [items]);
  const openId = (id) => byId[id] && onOpen(byId[id]);

  const FavBtn = ({ l }) => (
    <button className={cn('fav-btn grid size-8 shrink-0 place-items-center rounded-lg transition-colors hover:bg-surface-3', favs.has(l.id) ? 'on text-orange' : 'text-faint hover:text-fg-2')} aria-pressed={favs.has(l.id)} aria-label={favs.has(l.id) ? 'Elimină din favorite' : 'Adaugă la favorite'} onClick={(e) => { e.stopPropagation(); fav(l.id); }}>
      <Star className="size-4" fill={favs.has(l.id) ? 'currentColor' : 'none'} />
    </button>
  );
  const PriceCell = ({ l }) => {
    const p = currentPrice(l);
    return (
      <div className="price-cell text-right">
        {p.sealed ? <b className="inline-flex items-center gap-1 font-mono text-[13.5px] font-semibold"><Lock className="size-3.5" aria-hidden /> ascuns</b> : <b className={cn('font-mono text-[14.5px] font-semibold tnum', p.v ? 'text-fg' : 'text-faint')}>{p.v ? money(p.v) : '—'}</b>}
        <div className="sub-line mt-0.5 text-[11.5px] text-muted">{p.label}</div>
      </div>
    );
  };
  const perKmCell = (l) => { const p = currentPrice(l).v; return p && l.distanceKm ? (p / l.distanceKm).toFixed(2) : '—'; };
  const td = 'px-2 py-2.5 align-middle';
  const tdNum = cn(td, 'text-right font-mono text-[13px] tnum');
  const rowCls = (l) => cn('cursor-pointer border-b border-line transition-colors last:border-0 hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none', flash.has(l.id) && 'flash bg-brand-soft');
  const stopRow = (e) => e.stopPropagation();
  const tool = 'inline-flex h-9 items-center gap-2 rounded-[10px] border px-3 text-[13px] font-semibold transition-colors [&_svg]:size-4';
  const toolCls = (on) => cn(tool, on ? 'border-brand bg-brand-soft text-brand-fg' : 'border-line-2 bg-surface text-fg-2 hover:bg-surface-2');

  return (
    <section className="animate-fade-up">
      <div className="mb-5 flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[.14em] text-brand"><span className="live-dot" aria-hidden />{isLoad ? 'Bursa de încărcături' : 'Bursa de camioane'}</div>
          <h1 className="font-display text-[26px] font-semibold leading-tight tracking-[-0.03em] sm:text-[30px]">{!isLoad ? 'Camioane libere' : scope === 'auction' ? 'Licitații' : scope === 'other' ? 'Mărfuri' : 'Licitații și încărcături'}</h1>
          <p className="mt-1.5 text-[13px] text-muted">{(() => { const n = filtered.length; const de = n % 100 >= 20 || n % 100 === 0 ? 'de ' : ''; const w = !isLoad ? ['camioane libere', 'camion liber'] : scope === 'auction' ? ['licitații', 'licitație'] : ['mărfuri', 'marfă']; return n === 0 ? `Nu sunt ${w[0]}` : n === 1 ? `Este 1 ${w[1]}` : `Sunt ${n} ${de}${w[0]}`; })()}</p>
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto [&>button]:flex-1 sm:[&>button]:flex-none">
          <Button variant={showMap ? 'primary' : 'secondary'} aria-pressed={showMap} onClick={() => setShowMap((s) => !s)}><MapIcon aria-hidden /> Hartă</Button>
          <Button variant="primary" onClick={onAdd}><Plus aria-hidden /> {isLoad ? 'Publică marfă' : 'Publică camion'}</Button>
        </div>
      </div>

      {showMap && (
        <Card className="mb-4 overflow-hidden">
          <Suspense fallback={<div className="map sk h-72 animate-pulse bg-surface-2" />}><RouteMap routes={routes} onSelect={openId} label="Hartă cu rutele filtrate" /></Suspense>
          <p className="map-note border-t border-line px-4 py-2.5 text-[12px] text-muted">Linii drepte între orașe (distanță estimată, nu traseu rutier). Linia întreruptă rar = poziție aproximativă (oraș necunoscut, centrul țării). Primele {routes.length} rezultate.</p>
        </Card>
      )}

      <QuickSearch isLoad={isLoad} f={f} setF={setF} go={go} />

      <Card className="overflow-visible">
        <div className="toolbar flex flex-wrap items-center gap-2 border-b border-line p-3">
          <button className={cn('filter-toggle', toolCls(showFilters))} aria-expanded={showFilters} aria-controls="filter-panel" onClick={() => setShowFilters((s) => !s)}>
            <Filter aria-hidden /> Filtre{activeCount ? <span className="rounded-full bg-brand px-1.5 font-mono text-[11px] text-white tnum">{activeCount}</span> : null}
          </button>
          <button className={toolCls(f.favOnly)} aria-pressed={f.favOnly} onClick={() => setF({ ...f, favOnly: !f.favOnly })}><Star aria-hidden /> <span className="lbl">Favorite</span> <span className="font-mono tnum">({favs.size})</span></button>
          <Select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sortare" className="h-9 w-auto min-w-[9.5rem] max-w-[200px] text-[13px] max-sm:ml-0 sm:ml-auto">
            {isLoad && <option value="deadline:asc">Termen apropiat</option>}
            <option value="date:asc">{isLoad ? 'Data încărcării' : 'Disponibilitate'}</option>
            <option value="recent:asc">Cele mai noi</option>
            {isLoad && <option value="price:asc">Preț crescător</option>}
            {isLoad && <option value="price:desc">Preț descrescător</option>}
            {isLoad && <option value="distance:asc">Distanță crescătoare</option>}
            {isLoad && <option value="distance:desc">Distanță descrescătoare</option>}
            {isLoad && <option value="perKm:desc">€/km descrescător</option>}
            <option value="weight:desc">{isLoad ? 'Greutate' : 'Capacitate'} descrescătoare</option>
          </Select>
          <button className={toolCls(false)} onClick={doSave} title="Salvează filtrele curente" aria-label="Salvează căutarea"><BookmarkPlus aria-hidden /> <span className="lbl max-sm:hidden">Salvează</span></button>
        </div>
        {showFilters && (
          <div id="filter-panel" className="filter-panel grid gap-3.5 border-b border-line bg-surface-2/50 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <FL label={isLoad ? 'Țara de încărcare' : 'Țara curentă'}>
              <Select value={f.fromC} onChange={set('fromC')}><option value="">Toate</option>{COUNTRIES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</Select></FL>
            <FL label={isLoad ? 'Oraș încărcare' : 'Oraș curent'}><Input value={f.from} onChange={set('from')} placeholder="ex. Cluj" /></FL>
            <FL label={isLoad ? 'Țara de descărcare' : 'Țara destinație'}>
              <Select value={f.toC} onChange={set('toC')}><option value="">Toate</option>{COUNTRIES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</Select></FL>
            <FL label={isLoad ? 'Oraș descărcare' : 'Oraș destinație'}><Input value={f.to} onChange={set('to')} placeholder="ex. München" /></FL>
            <FL label="Tip vehicul">
              <Select value={f.vehicle} onChange={set('vehicle')}><option value="">Toate</option>{VEHICLE_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</Select></FL>
            {isLoad && scope !== 'auction' && (
              <FL label="Mod de atribuire">
                <Select value={f.mode} onChange={set('mode')}><option value="">Toate</option>{scope !== 'other' && <option value="auction">Licitație</option>}<option value="book">Rezervă acum (preț fix)</option><option value="contact">Doar contact (ex. Facebook)</option></Select></FL>
            )}
            <FL label={isLoad ? 'Tip încărcătură' : 'Grupaj'}>
              <Select value={f.space} onChange={set('space')} data-testid="filter-space">{isLoad
                ? <><option value="">Toate</option><option value="complet">Complet (camion întreg)</option><option value="grupaj">Grupaj (parțial)</option></>
                : <><option value="">Toate</option><option value="grupaj">Doar cu loc pentru grupaj</option></>}</Select></FL>
            <FL label={isLoad ? 'Încărcare de la' : 'Disponibil de la'}><Input type="date" value={f.dateFrom} onChange={set('dateFrom')} /></FL>
            <FL label={isLoad ? 'Încărcare până la' : 'Disponibil până la'}><Input type="date" value={f.dateTo} onChange={set('dateTo')} /></FL>
            <FL label={isLoad ? 'Greutate min. (t)' : 'Capacitate min. (t)'}><Input inputMode="decimal" className="font-mono tnum" value={f.minWeight} onChange={set('minWeight')} placeholder="ex. 5" /></FL>
            <FL label={isLoad ? 'Greutate max. (t)' : 'Capacitate max. (t)'}><Input inputMode="decimal" className="font-mono tnum" value={f.maxWeight} onChange={set('maxWeight')} placeholder="ex. 24" /></FL>
            <FL label="Sursă">
              <Select value={f.source} onChange={set('source')}><option value="">Toate</option><option value="direct">Postate pe platformă</option><option value="fb">Preluate din Facebook</option></Select></FL>
            <div className="actions flex flex-wrap items-center justify-between gap-3 sm:col-span-2 lg:col-span-4">
              <label className="check inline-flex cursor-pointer items-center gap-2.5 text-[13.5px] text-fg-2"><input type="checkbox" className="size-4 accent-[var(--brand)]" checked={f.hideExpired} onChange={set('hideExpired')} /> Doar anunțuri disponibile</label>
              <Button size="sm" className="btn small" onClick={() => setF(emptyFilters)}><X aria-hidden /> Resetează filtrele</Button>
            </div>
          </div>
        )}
        {savedHere.length > 0 && (
          <div className="saved flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5" aria-label="Căutări salvate">
            <Bookmark className="size-4 text-muted" aria-hidden />
            {savedHere.map((s) => (
              <span key={s.name} className="inline-flex items-center rounded-full border border-line-2 bg-surface-2 pl-3 pr-0.5">
                <button className="chip-btn text-[12.5px] font-medium text-fg-2 hover:text-fg" onClick={() => { const { kind: _k, ...rest } = s.filters; setF({ ...emptyFilters, ...rest }); }}>{s.name}</button>
                <button className="fav-btn grid size-6 place-items-center rounded-full text-faint hover:text-bad" aria-label={`Șterge căutarea ${s.name}`} onClick={() => setSaved(deleteSearch(uid, s.name))}><Trash2 className="size-3.5" /></button>
              </span>
            ))}
          </div>
        )}

        {loading ? <div className="p-3"><Skeleton rows={8} /></div> : !items.some((l) => l.kind === kind) ? (
          <EmptyState icon={isLoad ? Gavel : Truck} title={isLoad ? 'Încă nu există încărcături publicate' : 'Încă nu există camioane libere publicate'}
            action={<Button variant="primary" size="sm" onClick={onAdd}><Plus aria-hidden /> {isLoad ? 'Publică prima încărcare' : 'Publică primul camion'}</Button>}>
            {isLoad ? 'Încărcăturile noi apar aici în timp real.' : 'Camioanele libere noi apar aici în timp real.'}
          </EmptyState>
        ) : filtered.length === 0 ? (
          <EmptyState icon={Search} title="Niciun anunț nu corespunde filtrelor" action={<Button size="sm" onClick={() => setF(emptyFilters)}>Resetează filtrele</Button>}>
            {f.favOnly ? 'Nu ai favorite care să corespundă. Marchează anunțuri cu steaua din listă.' : 'Încearcă alte criterii sau elimină filtrele.'}
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap board scroll-thin overflow-x-auto max-xl:hidden">
              <table className="dt w-full border-collapse text-[13px]">
                <thead className="border-b border-line bg-surface-2/60">
                  {isLoad ? (
                    <tr>
                      <th aria-label="Favorite" className="w-10" />
                      <th className={thCls}>Origine</th><th className={thCls}>Destinație</th>
                      <SortTh k="distance" sort={sort} setSort={setSort} right>Distanță</SortTh>
                      <SortTh k="weight" sort={sort} setSort={setSort} right>Greutate</SortTh>
                      <th className={cn(thCls, 'max-2xl:hidden')}>Vehicul</th>
                      <SortTh k="date" sort={sort} setSort={setSort}>Încărcare</SortTh>
                      <SortTh k="price" sort={sort} setSort={setSort} right>Preț curent</SortTh>
                      <SortTh k="perKm" sort={sort} setSort={setSort} right>€/km</SortTh>
                      <SortTh k="bids" sort={sort} setSort={setSort} right>Oferte</SortTh>
                      <SortTh k="deadline" sort={sort} setSort={setSort}>Timp rămas</SortTh>
                      <th className={cn(thCls, 'text-right')}><span className="sr-only">Acțiuni</span></th>
                    </tr>
                  ) : (
                    <tr>
                      <th aria-label="Favorite" className="w-10" />
                      <th className={thCls}>Locație</th><th className={thCls}>Destinație dorită</th>
                      <SortTh k="date" sort={sort} setSort={setSort}>Disponibil</SortTh>
                      <th className={thCls}>Vehicul</th>
                      <SortTh k="weight" sort={sort} setSort={setSort} right>Capacitate</SortTh>
                      <th className={thCls}>Firmă / sursă</th><th className={thCls} />
                    </tr>
                  )}
                </thead>
                <tbody>
                  {filtered.map((l) => isLoad ? (
                    <tr key={l.id} data-id={l.id} className={rowCls(l)} {...openOnClick(() => onOpen(l))} aria-label={`${l.fromCity} – ${l.toCity}`}>
                      <td className="pl-3"><FavBtn l={l} /></td>
                      <td className={td}><div className="route-cell grid gap-1"><Place city={placeLabel(l.fromCity, l.fromPostalCode)} country={l.fromCountry} /><div className="sub-line flex flex-wrap gap-1 empty:hidden [&_.shipper-rep]:hidden [&_.badge]:h-5 [&_.badge]:px-1.5 [&_.badge]:text-[10.5px]"><Badges l={l} /></div></div></td>
                      <td className={td}><Place city={placeLabel(l.toCity, l.toPostalCode)} country={l.toCountry} /></td>
                      <td className={tdNum}>{l.distanceKm ? `${l.distanceKm} km` : '—'}</td>
                      <td className={tdNum}>{l.weight ? `${l.weight} t` : '—'}</td>
                      <td className={cn(td, 'max-w-[110px] text-[12.5px] leading-tight text-fg-2 max-2xl:hidden')}>{vehicleLabels(l)}</td>
                      <td className={cn(td, 'whitespace-nowrap font-mono text-[13px] tnum text-fg-2')}>{l.loadDate ? fmtShort(l.loadDate) : '—'}</td>
                      <td className={td}><PriceCell l={l} /></td>
                      <td className={cn(tdNum, 'text-fg-2')}>{perKmCell(l)}</td>
                      <td className={tdNum}>{isContact(l) ? '—' : (l.bidCount || 0)}</td>
                      <td className={td}>{api.biddingOpen(l) ? <Countdown iso={l.bidDeadline} compact /> : <span className="text-[12.5px] text-muted">{isContact(l) ? 'doar contact' : l.status === 'activ' ? (String(l.bidMode).includes('fix') ? 'preț fix' : 'încheiată') : '—'}</span>}</td>
                      <td className={cn(td, 'text-right')}><span className="auction-actions inline-flex justify-end" onClick={stopRow}>{isAuctionLoad(l) && <AuctionButton l={l} session={session} onOpen={onOpen} />}{!isAuctionLoad(l) && <QuickBid l={l} session={session} go={go} onDone={onChanged} />}</span></td>
                    </tr>
                  ) : (
                    <tr key={l.id} className={rowCls(l)} {...openOnClick(() => onOpen(l))}>
                      <td className="pl-3"><FavBtn l={l} /></td>
                      <td className={td}><div className="route-cell grid gap-1"><Place city={placeLabel(l.locCity, l.locPostalCode)} country={l.locCountry} /><div className="sub-line flex flex-wrap gap-1 empty:hidden [&_.shipper-rep]:hidden [&_.badge]:h-5 [&_.badge]:px-1.5 [&_.badge]:text-[10.5px]"><Badges l={l} /></div></div></td>
                      <td className={td}>{l.destCity || l.destCountry ? <Place city={placeLabel(l.destCity, l.destPostalCode)} country={l.destCountry} /> : <span className="text-muted">Oriunde</span>}</td>
                      <td className={cn(td, 'whitespace-nowrap font-mono text-[13px] tnum')}>{l.availDate ? fmtDate(l.availDate) : '—'}</td>
                      <td className={cn(td, 'max-w-[110px] text-[12.5px] leading-tight text-fg-2')}>{vehicleLabels(l)}</td>
                      <td className={tdNum}>{l.capacity ? `${l.capacity} t` : '—'}</td>
                      <td className={td}>{companies[l.carrierId]?.name || (l.source === 'facebook' ? <span className="text-muted">Facebook{l.sourceGroup ? ` · ${l.sourceGroup}` : ''}</span> : '—')}</td>
                      <td className={cn(td, 'text-right')}><Button size="sm" className="btn small">Detalii</Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="board-cards grid gap-3 bg-bg-2/60 p-3 md:grid-cols-2 xl:hidden">
              {filtered.map((l) => {
                const p = currentPrice(l);
                const ppk = p.v && l.distanceKm ? (p.v / l.distanceKm).toFixed(2) : null;
                const wt = isLoad ? l.weight : l.capacity;
                return (
                  <article key={l.id} className={cn('lcard flex cursor-pointer flex-col gap-3 rounded-2xl border border-line bg-surface p-4 shadow-[0_1px_2px_rgb(2_6_23/.05)] transition-colors active:bg-surface-2', flash.has(l.id) && 'flash border-brand bg-brand-soft')} {...openOnClick(() => onOpen(l))}>
                    <div className="lc-top flex items-start gap-3">
                      <div className="lc-route relative grid min-w-0 flex-1 gap-2.5 pl-5 before:absolute before:bottom-2 before:left-[4px] before:top-2 before:w-px before:bg-gradient-to-b before:from-emerald before:to-orange">
                        <div className="lc-stop relative min-w-0 text-[15px]"><span className="absolute -left-5 top-1/2 size-[9px] -translate-y-1/2 rounded-full bg-emerald ring-4 ring-surface" aria-hidden />{isLoad ? <Place city={placeLabel(l.fromCity, l.fromPostalCode)} country={l.fromCountry} /> : <Place city={placeLabel(l.locCity, l.locPostalCode)} country={l.locCountry} />}</div>
                        <div className="lc-stop relative min-w-0 text-[15px]"><span className="absolute -left-5 top-1/2 size-[9px] -translate-y-1/2 rounded-full bg-orange ring-4 ring-surface" aria-hidden />{isLoad ? <Place city={placeLabel(l.toCity, l.toPostalCode)} country={l.toCountry} /> : <Place city={l.destCity ? placeLabel(l.destCity, l.destPostalCode) : 'Oriunde'} country={l.destCountry} />}</div>
                      </div>
                      {isLoad && (p.v || p.sealed) ? <div className="lc-price shrink-0 text-right"><b className="block font-mono text-[22px] font-semibold leading-none tracking-[-0.02em] tnum">{p.sealed ? 'ascuns' : money(p.v)}</b><span className="mt-1 block text-[11.5px] text-muted">{p.label}</span></div> : null}
                      <FavBtn l={l} />
                    </div>
                    <div className="facts flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-muted [&_svg]:size-3.5 [&_svg]:text-faint [&>span]:inline-flex [&>span]:items-center [&>span]:gap-1.5">
                      {isLoad && l.distanceKm ? <span className="font-mono tnum"><RouteIcon aria-hidden />{l.distanceKm} km</span> : null}
                      <span className="font-mono tnum"><Weight aria-hidden />{wt ? `${wt} t` : '—'}</span>
                      <span><Truck aria-hidden />{vehicleLabels(l)}</span>
                      <span className="font-mono tnum"><CalendarDays aria-hidden />{isLoad ? (l.loadDate ? fmtShort(l.loadDate) : '—') : (l.availDate ? fmtDate(l.availDate) : '—')}</span>
                    </div>
                    <div className="badges flex flex-wrap gap-1.5 empty:hidden"><Badges l={l} /></div>
                    {isLoad && (
                      <div className="bottom grid gap-3 border-t border-line pt-3">
                        <div className="flex items-center justify-between gap-3 text-[12.5px] text-muted">
                          <span className="lc-sum min-w-0">{isContact(l)
                            ? (p.v ? `preț cerut${ppk ? ` · ${ppk} €/km` : ''}` : 'Preț negociabil')
                            : !l.bidCount ? 'Fără oferte încă' : `${l.bidCount} ${l.bidCount === 1 ? 'ofertă' : 'oferte'}${ppk ? ` · ${ppk} €/km` : ''}`}</span>
                          {api.biddingOpen(l) && <Countdown iso={l.bidDeadline} compact />}
                        </div>
                        <div className="lcard-act flex gap-2 empty:hidden" onClick={stopRow}>
                          {isAuctionLoad(l) && <AuctionButton l={l} session={session} onOpen={onOpen} small={false} />}
                          {!isAuctionLoad(l) && <QuickBid l={l} session={session} go={go} onDone={onChanged} big />}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
            <div className="board-foot flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-[12px] text-muted">
              <span>Favoritele și căutările salvate sunt păstrate doar în acest browser.</span>
              {demoN > 0 && <span className="inline-flex items-center gap-2"><DemoBadge /> anunț demonstrativ</span>}
            </div>
          </>
        )}
      </Card>
    </section>
  );
}
