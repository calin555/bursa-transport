import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { ShieldAlert, ArrowLeft, ArrowRight, BadgeCheck, Bot, CalendarDays, Check, CheckCircle2, ExternalLink, Gauge, History, Lock, MapPin, MessageSquare, MessageCircle, MessagesSquare, Package, Phone, Radio, Route as RouteIcon, Star, TrendingDown, TrendingUp, Truck, User, Wallet, Weight, Zap } from 'lucide-react';
import * as api from '../data/api';
import { countryName, vehicleLabels, placeLabel } from '../data/constants';
import { perKm, compareToMarket } from '../data/market';
import { fmtDate, hasVal, orUnspec, telHref, waHref } from '../utils';
import { Badges } from './ListingCard';
import BidChart from './BidChart';
import MarginCalc from './MarginCalc';
import { useDialog } from './Dialog';
import { Badge, Button, Card, CardHeader, CardBody, Eyebrow, Field, Input, cn } from './kit';
import { BID_STATUS, DemoBadge, EmptyState, Flag, Skeleton, STATUS_LABEL, StatusChip, Stars, URGENT_MS, VerifyBadges, fmtDateTime, money, remaining, timeAgo, useNow } from './ui';
import { isGroupage, groupageTruckMatches, truckFreePallets } from '../data/groupage';
import { canBidOnLoad, isLoadOwner } from '../data/permissions';

const RouteMap = lazy(() => import('./RouteMap'));

const lbl = 'text-[11px] font-medium uppercase tracking-[.08em] text-muted';
const hintCls = 'text-[12.5px] leading-relaxed text-muted';
const linkCls = 'font-semibold text-fg underline-offset-4 hover:text-brand-fg hover:underline';

// greutate lizibilă: sub 1 t în kg (0.8 t → 800 kg)
const fmtWeight = (w) => { const n = Number(w); if (!hasVal(w) || !Number.isFinite(n)) return 'nespecificat'; return n < 1 ? `${Math.round(n * 1000)} kg` : `${String(n).replace('.', ',')} t`; };
const fmtDayDate = (d) => { if (!d) return 'nespecificat'; const x = new Date(`${String(d).slice(0, 10)}T12:00:00`); if (Number.isNaN(x.getTime())) return fmtDate(d); const day = x.toLocaleDateString('ro-RO', { weekday: 'long' }); return `${day.charAt(0).toUpperCase()}${day.slice(1)}, ${fmtDate(d)}`; };

// Anunțuri fără licitație (ex. preluate din Facebook): rezumat structurat, afișat sus, plus textul original citat.
function ContactSummary({ l, km }) {
  const rows = [
    ['Încărcare', `${place(l.fromCity, l.fromCountry, l.fromPostalCode)}`, `${fmtDayDate(l.loadDate)}${l.loadWindow ? ` · ${l.loadWindow}` : ''}`],
    ['Descărcare', l.toCity ? place(l.toCity, l.toCountry, l.toPostalCode) : orUnspec(countryName(l.toCountry)), l.unloadDate ? `${fmtDayDate(l.unloadDate)}${l.unloadWindow ? ` · ${l.unloadWindow}` : ''}` : 'dată nespecificată'],
    ['Distanță', km ? `aprox. ${km} km` : 'nespecificat', km ? 'estimare, nu traseu rutier' : ''],
    ['Greutate', fmtWeight(l.weight), ''],
    ['Paleți', l.pallets ? `${l.pallets} ${Number(l.pallets) === 1 ? 'palet' : 'paleți'}` : 'nespecificat', ''],
    ['Vehicul', vehicleLabels(l) || 'nespecificat', ''],
    ...(l.source === 'facebook' ? [] : [['Tip transport', isGroupage(l) ? 'Grupaj (LTL) – parțial' : 'Complet (FTL)', '']]),
    ['Preț', l.price ? money(l.price) : 'La negociere', l.price && km ? `${perKm(l.price, km).toFixed(2)} €/km` : ''],
  ];
  const text = l.sourceText || l.notes;
  return (
    <Card className="contact-summary mt-5 overflow-hidden" data-testid="contact-summary">
      <CardHeader icon={Package} title="Detalii cursă" sub={l.source === 'facebook' ? 'extrase automat din anunț' : undefined} />
      <dl className="grid grid-cols-2">
        {rows.map(([k, v, sub]) => (
          <div key={k} className="min-w-0 border-t border-line px-4 py-3 sm:px-5 [&:nth-child(even)]:border-l">
            <dt className={lbl}>{k}</dt>
            <dd className={cn('mt-1 break-words text-[14.5px] font-semibold', v === 'nespecificat' ? 'font-normal text-muted' : 'text-fg')}>{v}</dd>
            {sub ? <dd className="text-[12.5px] text-muted">{sub}</dd> : null}
          </div>
        ))}
      </dl>
      {text ? (
        <div className="border-t border-line px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={lbl}>Anunțul original</span>
            {l.sourceUrl && <a className={cn(linkCls, 'inline-flex items-center gap-1.5 text-[13px]')} href={l.sourceUrl} target="_blank" rel="noopener noreferrer">Vezi pe Facebook <ExternalLink className="size-3.5" aria-hidden /></a>}
          </div>
          <blockquote className="mt-2 whitespace-pre-line border-l-2 border-brand/50 pl-3.5 text-[14px] italic leading-relaxed text-fg-2">{text}</blockquote>
          {l.source === 'facebook' && <p className="mt-2 text-[12px] text-muted">Sursă: {l.sourceGroup ? `grupul „${l.sourceGroup}”` : 'Facebook'}. Verifică detaliile cu expeditorul înainte de a confirma cursa.</p>}
        </div>
      ) : null}
    </Card>
  );
}

// Camioane libere cu loc pentru acest grupaj (aceeași țară de plecare, destinație și tip compatibile).
function GroupageTrucks({ l, go }) {
  const [list, setList] = useState(null);
  useEffect(() => { let on = true; api.listListings('truck').then((t) => on && setList(groupageTruckMatches(l, t.filter((x) => x.kind === 'truck')))).catch(() => on && setList([])); return () => { on = false; }; }, [l]);
  if (!list) return null;
  return (
    <Card data-testid="groupage-trucks">
      <CardHeader icon={Truck} title="Camioane cu loc pentru grupaj" />
      <CardBody className="grid gap-3">
        {list.length === 0 ? <p className={hintCls}>Niciun camion liber potrivit acum (din {countryName(l.fromCountry) || 'nespecificat'}, tip {vehicleLabels(l)}).</p> : (
          <ul className="grid gap-2">
            {list.slice(0, 5).map((t) => (
              <li key={t.id} className="rounded-xl border border-line bg-surface-2 px-3 py-2 text-[13px] text-fg-2"><b className="text-fg">{placeLabel(t.locCity, t.locPostalCode) || 'nespecificat'}</b>{t.destCity || t.destCountry ? ` → ${t.destCity ? placeLabel(t.destCity, t.destPostalCode) : countryName(t.destCountry)}` : ' → oriunde'} · {vehicleLabels(t)} · {truckFreePallets(t) != null ? `loc: ${t.freePallets ? `${t.freePallets} paleți` : `${t.freeLdm} m`}` : 'camion gol'}</li>
            ))}
          </ul>
        )}
        <Button size="sm" onClick={() => go('trucks')}>Vezi toate camioanele libere</Button>
      </CardBody>
    </Card>
  );
}

// „Fapt” din grila de detalii: etichetă mică + valoare
const Row = ({ k, v }) => (v === '' || v == null ? null : <div className="min-w-0 border-t border-line bg-surface px-4 py-3 sm:[&:nth-child(even)]:border-l"><dt className={lbl}>{k}</dt><dd className="mt-1 break-words text-[14px] font-medium text-fg">{v}</dd></div>);
const place = (city, c, postal) => { const n = postal ? placeLabel(orUnspec(city), postal) : orUnspec(city); return c ? (postal ? `${n}, ${countryName(c)}` : `${n} (${countryName(c)})`) : n; };
const STEPS = ['activ', 'atribuit', 'in_tranzit', 'livrat'];
const EVENT_LABEL = { placed: 'ofertă nouă', updated: 'a actualizat oferta', withdrawn: 'a retras oferta', countered: 'contraofertă expeditor', counter_declined: 'a refuzat contraoferta', accepted: 'acceptată', rejected: 'respinsă', book_now: 'Rezervă acum' };
const CMP = { sub: 'sub media pieței', in: 'în media pieței', peste: 'peste media pieței' };
const CMP_TONE = { sub: 'text-ok', in: 'text-muted', peste: 'text-warn' };
const BID_TONE = { activa: 'ok', contraoferta: 'warn', acceptata: 'brand', respinsa: 'bad', retrasa: 'neutral' };

function Timer({ l }) {
  const now = useNow(1000);
  const r = remaining(l.bidDeadline, now);
  const left = Date.parse(l.bidDeadline) - now;
  const urgent = r && left < URGENT_MS;
  const total = Date.parse(l.bidDeadline) - (l.createdAt || now);
  const frac = r && total > 0 ? Math.min(1, Math.max(0, 1 - left / total)) : 1;
  const s = r ? Math.floor(left / 1000) : 0;
  const parts = [[Math.floor(s / 86400), 'zile'], [Math.floor((s % 86400) / 3600), 'ore'], [Math.floor((s % 3600) / 60), 'min'], [s % 60, 'sec']].filter(([v, u]) => u !== 'zile' || v > 0);
  return (
    <div className="timer">
      <span className={lbl}>Timp rămas · ora serverului</span>
      <span className={cn('big mt-2 flex items-stretch gap-2 font-mono', urgent && 'urgent', !r && 'closed')} aria-live="off" aria-label={r || 'Licitație încheiată'}>
        {r ? parts.map(([v, u]) => (
          <span key={u} className={cn('flex min-w-0 flex-1 flex-col items-center rounded-xl border py-2.5', urgent ? 'border-brand/40 bg-brand-soft text-brand-fg' : 'border-line bg-surface-2 text-fg')}>
            <b className="text-[28px] font-semibold leading-none tracking-[-0.02em] tnum">{String(v).padStart(2, '0')}</b>
            <small className="mt-1.5 text-[10.5px] font-medium uppercase tracking-[.1em] text-muted">{u}</small>
          </span>
        )) : <span className="flex-1 rounded-xl border border-line bg-surface-2 py-4 text-center font-sans text-[15px] font-semibold text-muted">Licitație încheiată</span>}
      </span>
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-3" aria-hidden><span className={cn('block h-full rounded-full', urgent ? 'bg-brand' : 'bg-emerald')} style={{ width: `${frac * 100}%` }} /></div>
      <small className="mt-2 block text-[12px] text-muted">Închidere {fmtDateTime(l.bidDeadline)}{l.extensions ? ` · prelungită de ${l.extensions}× (anti-sniping)` : ''}</small>
    </div>
  );
}

export default function LoadDetail({ id, session, go, onChanged, say }) {
  const dialog = useDialog();
  const [l, setL] = useState(null);
  const [bids, setBids] = useState([]);
  const [msgs, setMsgs] = useState([]);
  const [companies, setCompanies] = useState({});
  const [ins, setIns] = useState(null);
  const [myRating, setMyRating] = useState(null);
  const [missing, setMissing] = useState(false);
  const [events, setEvents] = useState([]);
  const [proxy, setProxy] = useState(null);
  const [rt, setRt] = useState('');
  const [calcCost, setCalcCost] = useState(null); // costul estimat din calculatorul de marjă (sugestie pentru ofertă)

  const reload = useCallback(async () => {
    const x = await api.getListing(id);
    if (!x) { setMissing(true); return; }
    setL(x);
    const [b, m, cs, r, ev, px] = await Promise.all([api.listBids(id), api.listMessages(id), api.listCompanies(), api.myRatingFor(id), api.listBidEvents(id), api.myProxyBid(id)]);
    setBids(b); setMsgs(m); setCompanies(Object.fromEntries(cs.map((c) => [c.id, c]))); setMyRating(r); setEvents(ev); setProxy(px);
    setIns(x.distanceKm && x.loadType !== 'grupaj' ? await api.laneInsights({ fromCity: x.fromCity, toCity: x.toCity, fromCountry: x.fromCountry, toCountry: x.toCountry, vehicleType: x.vehicleType, distanceKm: x.distanceKm }) : null);
  }, [id]);
  // Prima încărcare: o reîncercare după 1,5 s (sesiune expirată pe telefon revenit din fundal, rețea instabilă),
  // apoi mesaj cu „Reîncearcă” în loc de schelet infinit și eroare netratată.
  const [loadErr, setLoadErr] = useState('');
  const first = useCallback(() => {
    let on = true; setLoadErr('');
    reload().catch(() => new Promise((r) => setTimeout(r, 1500)).then(() => on && reload())).catch((e) => on && setLoadErr(e?.message || 'Nu am putut încărca anunțul.'));
    return () => { on = false; };
  }, [reload]);
  useEffect(() => first(), [first, session.role, session.companyId]);
  // Realtime: serverul anunță orice ofertă / schimbare pe topicul load:<id>; plus rezervă de siguranță la 60 s
  // și recitire la revenirea online (evenimentele pierdute cât ai fost offline nu lasă pagina în urmă)
  useEffect(() => {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined;
    let t = null;
    const soon = () => { clearTimeout(t); t = setTimeout(() => reload().catch(() => {}), 250); };
    const unsub = api.subscribeLoad(id, soon, (st) => setRt(st));
    const unre = api.onReconnect(soon);
    const poll = setInterval(() => { if (document.visibilityState === 'visible') soon(); }, 60000);
    return () => { clearTimeout(t); unsub(); unre(); clearInterval(poll); };
  }, [id, reload]);

  const act = async (fn, okMsg) => {
    try { await fn(); say(okMsg, 'ok'); await reload(); onChanged(); }
    catch (e) { say(e.message, 'err'); }
  };

  if (missing) return <Card><EmptyState title="Anunțul nu mai există" action={<Button onClick={() => go('loads')}>Înapoi la licitații</Button>} /></Card>;
  if (!l && loadErr) return <Card><EmptyState title="Nu am putut încărca anunțul" action={<Button onClick={first}>Reîncearcă</Button>}>{loadErr}</EmptyState></Card>;
  if (!l) return <Card className="p-4"><Skeleton rows={6} /></Card>;

  const km = l.distanceKm;
  const confirmBook = async () => {
    const ok = await dialog.confirm({
      title: 'Confirmi rezervarea?',
      message: 'Rezervarea este fermă: încărcarea îți este atribuită imediat, iar datele de contact ale expeditorului devin vizibile.',
      details: (
        <>
          <div><span>Rută</span><b>{placeLabel(orUnspec(l.fromCity), l.fromPostalCode)} → {l.toCity ? placeLabel(l.toCity, l.toPostalCode) : orUnspec(l.toCountry && countryName(l.toCountry))}</b></div>
          {l.loadDate ? <div><span>Încărcare</span><b>{fmtDate(l.loadDate)}</b></div> : null}
          <div><span>Preț</span><b>{money(l.bookNowPrice)}</b></div>
          {km ? <div><span>€/km</span><b>{perKm(l.bookNowPrice, km).toFixed(2)}</b></div> : null}
        </>
      ),
      confirmLabel: `Rezervă la ${money(l.bookNowPrice)}`,
    });
    if (ok) act(() => api.bookNow(l.id), 'Încărcare rezervată. Contactul expeditorului este acum vizibil.');
  };
  const shipper = companies[l.shipperId];
  const carrier = companies[l.carrierId];
  const contactOnly = l.bidMode === 'contact' || l.source === 'facebook' || (!l.shipperId && !l.shipperAnonymous);
  const anonToCarriers = api.shipperAnonymousToCarriers(l);
  const isOwner = isLoadOwner(session, l);   // proprietar = firma care a publicat încărcarea, indiferent de tipul ei
  const isAssigned = !!session.companyId && l.carrierId === session.companyId;
  const open = api.biddingOpen(l);
  const bookable = api.canBookNow(l);
  const isAuction = String(l.bidMode).includes('licitatie');
  const sealed = l.auctionVisibility === 'sealed';
  const maxBid = api.maxAllowedBid(l);
  const myBid = bids.find((b) => b.carrierId === session.companyId && b.status !== 'retrasa');
  const stepIdx = STEPS.indexOf(l.status);
  const histAt = (st) => (l.statusHistory || []).find((h) => h.status === st)?.at;
  const activeBids = bids.filter((b) => ['activa', 'contraoferta'].includes(b.status));
  const best = activeBids.length ? Math.min(...activeBids.map((b) => b.price)) : l.bestBid;
  const hideBest = sealed && !isOwner && !session.isAdmin;
  const liveBids = bids.filter((b) => b.status !== 'retrasa');
  const bidCount = bids.length ? liveBids.length : (l.bidCount || 0);
  const canBid = canBidOnLoad(session, l) && open;
  const chartEvents = events.length ? events : liveBids.map((b) => ({ id: b.id, bidId: b.id, event: 'placed', price: b.price, at: b.createdAt, source: 'manual' }));
  const calcRevenue = l.status !== 'activ' ? l.finalPrice : (!hideBest && best) || l.bookNowPrice || l.price;
  const canDm = !contactOnly && !!l.shipperId && session.companyId && !session.blocked;
  const dm = async (other) => {
    try { const id = await api.startConversation(l.id, other); go('messages', id); } catch (e) { say(e.message, 'err'); }
  };
  const scrollToBid = () => { const f = document.getElementById('bid-form'); f?.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => f?.querySelector('input')?.focus(), 350); };

  const bidderRows = [...liveBids].sort((a, b) => a.price - b.price);
  const bidBarShown = l.status === 'activ' && !contactOnly && (canBid || (bookable && session.canBid && !isOwner) || (session.live && !session.role));
  const contactBtn = 'w-full';

  return (
    <section className={cn('detail-page animate-fade-up', bidBarShown && 'max-lg:pb-24')}>
      <button className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-muted transition-colors hover:text-fg" onClick={() => go(isAuction && !contactOnly ? 'loads' : 'cargo')}><ArrowLeft className="size-4" aria-hidden /> {isAuction && !contactOnly ? 'Înapoi la licitații' : 'Înapoi la mărfuri'}</button>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-[auto_1fr]">
        {/* ordine pe mobil: titlu → licitare → hartă și detalii; pe desktop licitarea stă în coloana din dreapta */}
        <header className="min-w-0 lg:col-start-1 lg:row-start-1">
            <div className="flex flex-wrap items-center gap-2">
              <Eyebrow>Încărcare {l.id.startsWith('demo') ? '' : <span className="tnum">#{l.id.slice(0, 6)}</span>}</Eyebrow>
              {rt === 'SUBSCRIBED' && <span className="rt-live inline-flex items-center gap-1.5 rounded-full border border-ok/25 bg-ok-soft px-2 py-0.5 font-mono text-[11px] font-medium text-ok" title="Actualizări în timp real active"><span className="live-dot" aria-hidden />live</span>}
            </div>
            <h1 className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-display text-[26px] font-semibold leading-tight tracking-[-0.03em] sm:text-[34px]">
              <span className="inline-flex items-center gap-2.5"><Flag code={l.fromCountry} />{placeLabel(orUnspec(l.fromCity), l.fromPostalCode)}</span>
              <ArrowRight className="size-6 shrink-0 text-faint" aria-label="către" />
              <span className="inline-flex items-center gap-2.5"><Flag code={l.toCountry} />{l.toCity ? placeLabel(l.toCity, l.toPostalCode) : orUnspec(countryName(l.toCountry))}</span>
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-[13px] text-fg-2 tnum">
              <span className="inline-flex items-center gap-1.5"><RouteIcon className="size-4 text-muted" aria-hidden />{km ? `${km} km (estimat)` : 'distanță nespecificată'}</span>
              <span className="inline-flex items-center gap-1.5"><Weight className="size-4 text-muted" aria-hidden />{fmtWeight(l.weight)}</span>
              <span className="inline-flex items-center gap-1.5"><Truck className="size-4 text-muted" aria-hidden />{vehicleLabels(l)}</span>
              <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-4 text-muted" aria-hidden />{fmtDate(l.loadDate)}{l.unloadDate ? ` → ${fmtDate(l.unloadDate)}` : ''}</span>
              {l.pallets ? <span className="inline-flex items-center gap-1.5"><Package className="size-4 text-muted" aria-hidden />{l.pallets} paleți</span> : null}
            </div>
            <div className="mt-3.5 flex flex-wrap items-center gap-2"><StatusChip l={l} /><Badges l={l} />{sealed && <Badge tone="info"><Lock aria-hidden /> Confidențială</Badge>}</div>
            {contactOnly && <ContactSummary l={l} km={km} />}
        </header>

        <aside className="detail-side grid min-w-0 gap-5 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto lg:pr-1 scroll-thin">
          {contactOnly ? (
            <Card>
              <CardHeader icon={Phone} title="Contact" />
              <CardBody className="grid gap-4">
                <p className="text-[13.5px] text-muted">Acest anunț nu are licitație: contactezi direct expeditorul.</p>
                {l.contactHidden ? (
                  <div className="contact-locked grid gap-3 rounded-xl border border-line bg-surface-2 p-4 text-[13.5px] text-fg-2" data-testid="contact-locked"><span className="flex items-start gap-2"><Lock className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden /> <span>Datele de contact sunt vizibile după activarea contului comercial.</span></span>
                    <Button as="a" variant="primary" href="#/activare">Activează contul</Button></div>
                ) : (
                  <div className="grid gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-[14px] font-medium"><User className="size-4 text-muted" aria-hidden /> {hasVal(l.contactName) ? l.contactName : 'Expeditor'}{hasVal(l.phone) && <span className="font-mono text-[13px] text-fg-2 tnum">{l.phone}</span>}</div>
                    <div className="grid gap-2">
                      {hasVal(l.phone) ? (<>
                        <Button as="a" variant="primary" className={contactBtn} href={telHref(l.phone)}><Phone aria-hidden /> Sună</Button>
                        <Button as="a" variant="success" className={contactBtn} href={waHref(l.phone, `Bună ziua, mă interesează încărcarea ${l.fromCity} → ${l.toCity} (CargoBursa).`)} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden /> WhatsApp</Button>
                      </>) : l.sourceUrl ? <Button as="a" variant="primary" className={cn(contactBtn, 'fb-contact')} href={l.sourceUrl} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden /> Contact prin Facebook</Button> : <span className="text-[13px] text-muted">Telefon nespecificat</span>}
                    </div>
                  </div>
                )}
              </CardBody>
            </Card>
          ) : (
            <>
              {l.status === 'activ' && (
                <Card className="overflow-hidden border-line-2 shadow-pop">
                  <div className="grid gap-5 p-5">
                    {isAuction && <Timer l={l} />}
                    <div className={cn('auction-stats grid gap-px overflow-hidden rounded-xl border border-line bg-line', isAuction ? 'grid-cols-2' : 'grid-cols-1')}>
                      {isAuction && <div className="best col-span-2 bg-surface px-4 py-3.5"><span className={lbl}>{hideBest ? 'Cea mai bună: ascunsă' : 'Cea mai bună ofertă'}</span><b className="num mt-1 block font-mono text-[34px] font-semibold leading-none tracking-[-0.03em] text-fg tnum">{hideBest ? <Lock className="size-6 text-muted" aria-label="ascunsă" /> : money(best)}</b></div>}
                      {isAuction && <div className="bg-surface px-4 py-3"><b className="num block font-mono text-[20px] font-semibold tnum">{bidCount}</b><span className={lbl}>oferte</span></div>}
                      {isAuction && <div className="bg-surface px-4 py-3"><b className="num block font-mono text-[20px] font-semibold tnum">{!hideBest && best && km ? perKm(best, km).toFixed(2) : '—'}</b><span className={lbl}>€/km</span></div>}
                      {!isAuction && l.bookNowPrice && <div className="bg-surface px-4 py-3.5"><b className="block font-mono text-[30px] font-semibold leading-none tracking-[-0.02em] tnum">{money(l.bookNowPrice)}</b><span className={cn(lbl, 'mt-1.5 block')}>Rezervă acum</span></div>}
                    </div>
                    {isAuction && (
                      <p className="auction-rules text-[12.5px] leading-relaxed text-muted">
                        {sealed ? 'Licitație confidențială: fiecare transportator își vede doar oferta proprie; expeditorul le vede pe toate.' : 'Licitație inversă publică: câștigă prețul cel mai mic.'}
                        {' '}Pas minim {money(l.minDecrement)}. O ofertă în ultimul minut prelungește termenul cu 60 s.
                        {l.autoAward ? ' La închidere, cea mai mică ofertă e atribuită automat.' : ' La închidere, expeditorul alege oferta.'}
                      </p>
                    )}

                    {session.canBid && !isOwner && (
                      <div className="grid gap-3">
                        {bookable && (
                          <Button variant="dark" size="lg" className="w-full" onClick={confirmBook}>
                            <Zap aria-hidden /> Rezervă acum la {money(l.bookNowPrice)}{km ? <small className="font-mono text-[12px] font-normal opacity-80"> · {perKm(l.bookNowPrice, km).toFixed(2)} €/km</small> : null}
                          </Button>
                        )}
                        {myBid && myBid.status === 'contraoferta' && (
                          <div className="grid gap-3 rounded-xl border border-warn/30 bg-warn-soft p-3.5 text-[13.5px]" role="alert">
                            <span>Expeditorul îți propune <b className="font-mono tnum">{money(myBid.counterPrice)}</b> (oferta ta: {money(myBid.price)}).</span>
                            <span className="btns flex gap-2">
                              <Button size="sm" variant="success" onClick={() => act(() => api.acceptCounter(myBid.id), 'Contraofertă acceptată – cursa îți este atribuită')}>Accept</Button>
                              <Button size="sm" onClick={() => act(() => api.declineBid(myBid.id), 'Contraofertă refuzată; oferta ta rămâne activă')}>Refuz</Button>
                            </span>
                          </div>
                        )}
                        {open ? <BidForm l={l} ins={ins} myBid={myBid} maxBid={maxBid} costHint={calcCost} onSubmit={(price, note) => act(() => api.placeBid(l.id, { price, note }), myBid ? 'Oferta a fost actualizată' : 'Oferta a fost trimisă')} onWithdraw={myBid && ['activa', 'contraoferta'].includes(myBid.status) ? () => act(() => api.withdrawBid(myBid.id), 'Oferta a fost retrasă') : null} />
                          : isAuction && <p className="text-[13px] text-muted">Licitația s-a încheiat; expeditorul alege o ofertă.{myBid ? ` Oferta ta: ${money(myBid.price)}.` : ''}</p>}
                        {canDm && l.status === 'activ' && !anonToCarriers && (
                          <Button className="w-full" onClick={() => dm(l.shipperId)}><MessagesSquare aria-hidden /> Mesaj privat către expeditor</Button>
                        )}
                        {open && !sealed && <ProxyForm proxy={proxy} maxBid={maxBid} onSet={(v) => act(() => api.setProxyBid(l.id, v), 'Licitare automată activă')} onCancel={() => act(() => api.cancelProxyBid(l.id), 'Licitare automată oprită')} />}
                      </div>
                    )}
                    {session.role && !session.canBid && !isOwner && <p className={hintCls}>Doar transportatorii, casele de expediții și administratorii pot licita sau rezerva. Tu poți publica însă atât încărcări, cât și camioane libere.</p>}
                    {session.live && !session.role && (
                      <div className="grid gap-3">
                        <p className={hintCls}>{session.loggedIn ? 'Înregistrează-ți firma ca transportator ca să licitezi sau să rezervi.' : 'Intră în cont (gratuit) ca să licitezi sau să rezervi această încărcare.'}</p>
                        <Button variant="primary" size="lg" className="w-full" onClick={() => go('account')}>{session.loggedIn ? 'Înregistrează firma' : 'Intră în cont ca să licitezi'}</Button>
                      </div>
                    )}
                    {isOwner && (
                      <div className="grid gap-3 border-t border-line pt-4">
                        <p className={hintCls}>Ești expeditorul acestei încărcări: alege o ofertă, fă o contraofertă sau așteaptă o rezervare la preț fix.{isAuction && !open ? ' Licitația s-a încheiat – poți accepta în continuare una dintre oferte.' : ''}</p>
                        <Button size="sm" variant="danger" className="justify-self-start" onClick={async () => (await dialog.confirm({ title: 'Anulezi încărcarea?', message: 'Licitația se închide, iar ofertele primite sunt respinse automat. Acțiunea nu poate fi anulată.', confirmLabel: 'Anulează încărcarea', cancelLabel: 'Înapoi', tone: 'danger' })) && act(() => api.setLoadStatus(l.id, 'anulat'), 'Încărcare anulată')}>Anulează încărcarea</Button>
                      </div>
                    )}
                  </div>
                </Card>
              )}

              {l.status !== 'activ' && l.status !== 'anulat' && (
                <Card className="">
                  <CardHeader icon={CheckCircle2} title="Atribuit" />
                  <CardBody className="grid gap-3">
                    <p className="text-[13.5px]">Transportator: <button className={linkCls} onClick={() => go('company', carrier?.id)}>{carrier?.name}</button></p>
                    <p className="font-mono text-[30px] font-semibold leading-none tracking-[-0.02em] tnum">{money(l.finalPrice)}{km ? <small className="text-[13px] font-normal text-muted"> · {perKm(l.finalPrice, km).toFixed(2)} €/km</small> : null}</p>
                    {ins && <p className={hintCls}>Față de media pieței (include date demonstrative): {{ sub: 'sub medie', in: 'în medie', peste: 'peste medie' }[compareToMarket(l.finalPrice, km, ins)]}</p>}
                    {(isOwner || isAssigned) && (
                      <div className="grid gap-3 rounded-xl border border-line bg-surface-2 p-3.5">
                        <div className="text-[13.5px]">Contact {isOwner ? 'transportator' : 'expeditor'}: <b>{(isOwner ? carrier : shipper)?.contactName}</b> <span className="font-mono text-[13px] text-fg-2 tnum">{(isOwner ? carrier : shipper)?.phone}</span></div>
                        <div className="grid grid-cols-2 gap-2">
                          <Button as="a" href={telHref((isOwner ? carrier : shipper)?.phone)}><Phone aria-hidden /> Sună</Button>
                          <Button as="a" variant="success" href={waHref((isOwner ? carrier : shipper)?.phone)} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden /> WhatsApp</Button>
                        </div>
                      </div>
                    )}
                    {(isOwner || isAssigned) && canDm && <Button className="w-full" onClick={() => dm(isOwner ? l.carrierId : l.shipperId)}><MessagesSquare aria-hidden /> Mesaj privat către {isOwner ? 'transportator' : 'expeditor'}</Button>}
                    {(isOwner || isAssigned) && l.status === 'atribuit' && <Button variant="primary" className="w-full" onClick={() => act(() => api.setLoadStatus(l.id, 'in_tranzit'), 'Status: În tranzit')}><Truck aria-hidden /> Marfa a fost încărcată – În tranzit</Button>}
                    {(isOwner || isAssigned) && l.status === 'in_tranzit' && <Button variant="primary" className="w-full" onClick={() => act(() => api.setLoadStatus(l.id, 'livrat'), 'Status: Livrat')}><Package aria-hidden /> Marfa a fost livrată – Livrat</Button>}
                    {(isOwner || isAssigned) && l.status === 'livrat' && (myRating
                      ? <p className={cn(hintCls, 'flex flex-wrap items-center gap-1.5')}>Ai evaluat: <Stars value={myRating.stars} small /> „{myRating.comment}”</p>
                      : <RatingForm target={isOwner ? carrier : shipper} onSubmit={(stars, comment) => act(() => api.rateCounterparty(l.id, { stars, comment }), 'Mulțumim pentru evaluare')} />)}
                    {(isOwner || isAssigned) && l.carrierId && ['atribuit', 'in_tranzit', 'livrat'].includes(l.status) && (
                      <Button variant="danger" className="w-full" onClick={() => go('incidents', `nou-${l.id}`)}><ShieldAlert aria-hidden /> Raportează incident</Button>
                    )}
                    {!isOwner && !isAssigned && <p className={hintCls}>Încărcarea nu mai este disponibilă.</p>}
                  </CardBody>
                </Card>
              )}

              {isAuction && (
                <Card>
                  <CardHeader title="Oferte" action={<span className="font-mono text-[12px] text-muted tnum">{liveBids.length}</span>} />
                  <CardBody className="grid gap-3">
                    {hideBest && session.canBid && <p className={cn(hintCls, 'flex items-center gap-1.5')}><Lock className="size-3.5" aria-hidden /> Confidențială: vezi doar oferta ta.</p>}
                    {sealed && session.isAdmin && !isOwner && <p className={cn(hintCls, 'flex items-center gap-1.5')}><Lock className="size-3.5" aria-hidden /> Confidențială – vezi toate ofertele pentru că ești administrator.</p>}
                    {!session.loggedIn && <p className="text-[13px] text-muted">Ofertele sunt vizibile firmelor înregistrate.</p>}
                    {session.loggedIn && liveBids.length === 0 && <p className="text-[13px] text-muted">Nicio ofertă vizibilă încă.</p>}
                    <div className="grid gap-2.5">
                      {bidderRows.map((b, i) => {
                        const c = companies[b.carrierId];
                        const cmp = compareToMarket(b.price, km, ins);
                        const mine = b.carrierId === session.companyId;
                        // ceilalți licitatori nu văd cine a mai licitat: doar „Licitator” (expeditorul și adminul văd firma)
                        const anon = !mine && !isOwner && !session.isAdmin;
                        return (
                          <div key={b.id} className={cn(`bid st-${b.status} grid gap-2 rounded-xl border p-3.5`, mine ? 'me border-brand/40 bg-brand-soft' : 'border-line bg-surface')}>
                            <div className="flex items-center gap-3">
                              <span className={cn('grid size-6 shrink-0 place-items-center rounded-md font-mono text-[11px] font-semibold tnum', i === 0 ? 'bg-emerald text-white' : 'bg-surface-3 text-muted')} title="Loc în clasament">{i + 1}</span>
                              {anon ? <span className="min-w-0 flex-1 truncate text-[14px] text-fg-2">Licitator</span> : c ? <button className={cn(linkCls, 'min-w-0 flex-1 truncate text-left text-[14px]')} onClick={() => go('company', b.carrierId)}>{mine ? `${c.name} (tu)` : c.name}</button> : <span className="min-w-0 flex-1 truncate text-[14px] text-fg-2">Transportator</span>}
                              <span className="bid-price font-mono text-[18px] font-semibold tnum">{money(b.price)}</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted">
                              {!anon && <Stars value={c?.ratingAvg} count={c?.ratingCount} small />}
                              {km && <span className="num font-mono tnum">{perKm(b.price, km).toFixed(2)} €/km{cmp && <em className={cn('cmp not-italic', cmp, CMP_TONE[cmp])}> · {CMP[cmp]}</em>}</span>}
                              <span>{timeAgo(b.createdAt)}</span>
                            </div>
                            {!anon && <VerifyBadges c={c} />}
                            {!anon && b.note && <p className="text-[13px] italic text-fg-2">„{b.note}”</p>}
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge size="sm" tone={BID_TONE[b.status] || 'neutral'} className={`bid-status ${b.status}`}>{BID_STATUS[b.status]}{b.status === 'contraoferta' ? `: ${money(b.counterPrice)}` : ''}{b.bookNow ? ' · Rezervă acum' : ''}</Badge>
                              {isOwner && canDm && l.status === 'activ' && !anonToCarriers && <Button size="sm" className="" onClick={() => dm(b.carrierId)} aria-label={`Mesaj privat către ${c?.name || 'transportator'}`}><MessagesSquare aria-hidden /> Mesaj</Button>}
                              {isOwner && l.status === 'activ' && ['activa', 'contraoferta'].includes(b.status) && (
                                <span className="btns ml-auto flex flex-wrap gap-1.5">
                                  <Button size="sm" variant="success" onClick={async () => (await dialog.confirm({ title: 'Accepți oferta?', message: 'Încărcarea va fi atribuită acestui transportator, iar celelalte oferte se închid. Datele de contact devin vizibile pentru ambele părți.', details: <><div><span>Transportator</span><b>{c?.name || 'nespecificat'}</b></div><div><span>Preț</span><b>{money(b.price)}</b></div>{km ? <div><span>€/km</span><b>{perKm(b.price, km).toFixed(2)}</b></div> : null}</>, confirmLabel: 'Acceptă și atribuie', tone: 'success' })) && act(() => api.acceptBid(b.id), 'Ofertă acceptată – încărcarea este Atribuită')}>Acceptă</Button>
                                  <Button size="sm" onClick={async () => { const v = await dialog.prompt({ title: 'Trimite o contraofertă', message: `Oferta actuală a ${c?.name || 'transportatorului'}: ${money(b.price)}. Transportatorul poate accepta sau refuza contraoferta.`, label: 'Preț propus (EUR)', defaultValue: String(Math.round(b.price * 0.95 / 10) * 10), inputMode: 'numeric', required: true, confirmLabel: 'Trimite contraoferta' }); if (v) act(() => api.counterBid(b.id, v.replace(/[^\d]/g, '')), 'Contraofertă trimisă'); }}>Contraofertă</Button>
                                  <Button size="sm" variant="danger" onClick={() => act(() => api.declineBid(b.id), 'Ofertă respinsă')}>Refuză</Button>
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </CardBody>
                </Card>
              )}

              {shipper && <CompanyCard c={shipper} kind="Expeditor" go={go} />}
              {!shipper && l.shipperAnonymous && <AnonymousShipperCard l={l} />}
              {carrier && l.status !== 'activ' && <CompanyCard c={carrier} kind="Transportator" go={go} />}
            </>
          )}
          {isGroupage(l) && l.status === 'activ' && <GroupageTrucks l={l} go={go} />}
          {km ? <MarginCalc km={km} load={l} revenue={calcRevenue} onCost={setCalcCost} revenueLabel={l.status !== 'activ' ? 'Preț inițial: prețul final al cursei.' : !hideBest && best ? 'Preț inițial: cea mai bună ofertă curentă. Modifică-l cu oferta ta.' : 'Preț inițial: bugetul / prețul afișat. Modifică-l cu oferta ta.'} /> : null}
        </aside>

        <div className="detail-main grid min-w-0 gap-5 lg:col-start-1 lg:row-start-2">
          <Card className="overflow-hidden rounded-3xl">
            <CardHeader icon={MapPin} title="Rută" sub={km ? `${km} km · distanță estimată` : 'distanță estimată'} />
            <Suspense fallback={<div className="h-[340px] animate-pulse bg-surface-2 max-sm:h-[240px]" />}>
              <RouteMap routes={[{ id: l.id, from: { city: l.fromCity, country: l.fromCountry }, to: { city: l.toCity, country: l.toCountry } }]} label={`Hartă: ${l.fromCity} – ${l.toCity}`} />
            </Suspense>
            <p className={cn(hintCls, 'map-note px-5 py-3 text-[11.5px]')}>Linie dreaptă între puncte – nu este traseul rutier. Distanța afișată este estimată (haversine × factor rutier) sau declarată de expeditor.</p>
          </Card>

          {!contactOnly && (
            <Card>
              <CardHeader title="Status cursă" />
              <CardBody>
                <ol className="grid grid-cols-4 gap-2">
                  {STEPS.map((st, i) => {
                    const done = i <= stepIdx;
                    return (
                      <li key={st} className={cn('relative grid min-w-0 gap-2', done && 'done')}>
                        <span className="flex items-center gap-2">
                          <span className={cn('grid size-7 shrink-0 place-items-center rounded-full border font-mono text-[12px] font-semibold', done ? 'border-emerald bg-emerald text-white' : 'border-line-2 bg-surface-2 text-muted')}>{i < stepIdx || l.status === 'livrat' ? <Check className="size-3.5" aria-hidden /> : i + 1}</span>
                          {i < STEPS.length - 1 && <span className={cn('h-0.5 flex-1 rounded-full', i < stepIdx ? 'bg-emerald' : 'bg-line')} aria-hidden />}
                        </span>
                        <span className="min-w-0"><b className={cn('block text-[13px] font-semibold', done ? 'text-fg' : 'text-muted')}>{st === 'activ' ? (isAuction ? 'Licitație' : 'Publicat') : STATUS_LABEL[st]}</b>{histAt(st) && <small className="block font-mono text-[11px] text-muted tnum">{fmtDateTime(histAt(st))}</small>}</span>
                      </li>
                    );
                  })}
                </ol>
                {l.status === 'anulat' && <div className="mt-4 rounded-xl border border-bad/25 bg-bad-soft px-4 py-3 text-[13.5px] text-bad" role="alert">Încărcarea a fost anulată de expeditor.</div>}
              </CardBody>
            </Card>
          )}

          {!contactOnly && <Card>
            <CardHeader title="Detalii încărcare" />
            <dl className="-mt-px grid overflow-hidden rounded-b-2xl sm:grid-cols-2">
              <Row k="Încărcare" v={`${place(l.fromCity, l.fromCountry, l.fromPostalCode)} · ${fmtDate(l.loadDate)}${l.loadWindow ? ' · ' + l.loadWindow : ''}`} />
              <Row k="Descărcare" v={`${place(l.toCity, l.toCountry, l.toPostalCode)}${l.unloadDate ? ' · ' + fmtDate(l.unloadDate) : ''}${l.unloadWindow ? ' · ' + l.unloadWindow : ''}`} />
              <Row k="Tip încărcătură" v={isGroupage(l) ? 'Grupaj (LTL) – parțial' : 'Complet (FTL) – camion întreg'} />
              <Row k="Greutate" v={hasVal(l.weight) ? `${l.weight} t` : 'nespecificat'} />
              <Row k="Paleți" v={l.pallets} />
              {isGroupage(l) && <Row k="Metri de podea" v={l.ldm ? `${l.ldm} m din 13,6` : ''} />}
              <Row k="Volum" v={l.volume ? `${l.volume} m³` : ''} />
              <Row k="Vehicul necesar" v={vehicleLabels(l)} />
              <Row k={contactOnly ? 'Preț' : 'Buget orientativ'} v={l.price ? `${money(l.price)}${km ? ` · ${perKm(l.price, km).toFixed(2)} €/km` : ''}` : 'Negociabil'} />
              {!contactOnly && <Row k="Termen de plată" v={l.paymentTerms ? `${l.paymentTerms} zile de la CMR${Number(l.paymentTerms) <= 7 ? ' (plată rapidă)' : ''}` : 'nespecificat'} />}
              {isAuction && <Row k="Pas minim" v={money(l.minDecrement)} />}
              {isAuction && <Row k="Atribuire" v={l.autoAward ? 'automată, cea mai mică ofertă' : 'aleasă de expeditor'} />}
            </dl>
            {l.source !== 'facebook' && l.notes ? <p className="border-t border-line px-5 py-4 text-[13.5px] text-fg-2"><b className="text-fg">Observații:</b> {l.notes}</p> : null}
          </Card>}

          {isAuction && !contactOnly && (
            <Card>
              <CardHeader icon={TrendingDown} title="Evoluția ofertelor" action={<span className="flex items-center gap-2">{l.demo && <DemoBadge />}<span className="text-[12px] text-muted">sursă: jurnal server</span></span>} />
              <CardBody>
                {!session.loggedIn ? <EmptyState icon={Lock} title="Disponibil după autentificare">Graficul și istoricul ofertelor sunt vizibile firmelor înregistrate.</EmptyState>
                  : chartEvents.length === 0 ? <EmptyState icon={TrendingDown} title="Nicio ofertă încă">Graficul apare după prima ofertă.</EmptyState>
                  : <BidChart events={chartEvents} budget={l.price} />}
                {session.loggedIn && !events.length && chartEvents.length > 0 && <p className={cn(hintCls, 'mt-3')}>Construit din ofertele curente (fără jurnal de evenimente pentru această licitație).</p>}
                {session.loggedIn && hideBest && <p className={cn(hintCls, 'mt-3')}>Licitație confidențială: graficul conține doar ofertele tale.</p>}
              </CardBody>
            </Card>
          )}

          {ins && !isGroupage(l) && (
            <Card>
              <CardHeader icon={TrendingUp} title="Tarif mediu pe rută" action={<DemoBadge title="Calcul care include istoric sintetic demonstrativ" />} />
              <CardBody className="grid gap-4">
                <div className="grid grid-cols-3 gap-3">
                  {[[`${ins.avgPerKm.toFixed(2)} €/km`, 'medie'], [`${ins.minPerKm.toFixed(2)}–${ins.maxPerKm.toFixed(2)}`, 'interval €/km'], [money(ins.suggested), `estimat pentru ${km} km`]].map(([v, k]) => (
                    <div key={k} className="min-w-0 rounded-xl border border-line bg-surface-2 px-3 py-3"><b className="block break-words font-mono text-[14px] font-semibold leading-tight tnum sm:text-[19px]">{v}</b><span className="mt-1 block text-[11.5px] text-muted">{k}</span></div>
                  ))}
                </div>
                <p className={hintCls}>Bază: {ins.basis}{ins.n ? `, ${ins.n} curse în ultimele 30 de zile` : ''}. Include istoric demonstrativ până când platforma are suficiente curse reale atribuite. Tarif all-in, fără TVA.</p>
              </CardBody>
            </Card>
          )}

          {isAuction && session.loggedIn && events.length > 0 && (
            <Card>
              <CardHeader icon={History} title="Istoric oferte" action={<span className="text-[12px] text-muted">{events.length} evenimente</span>} />
              <CardBody className="grid gap-3">
                <p className={hintCls}>Jurnal imuabil, scris de server la fiecare ofertă (nu poate fi modificat sau șters).{hideBest ? ' La licitația confidențială vezi doar evenimentele tale.' : ''}</p>
                <ol className="-mx-2 max-h-96 overflow-y-auto scroll-thin">
                  {events.slice(0, 40).map((e) => (
                    <li key={e.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg px-2 py-2 text-[13px] hover:bg-surface-2">
                      <small className="w-[112px] shrink-0 font-mono text-[11.5px] text-muted tnum">{fmtDateTime(e.at)}</small>
                      <b className="font-semibold">{e.carrierId === session.companyId ? `${companies[e.carrierId]?.name || 'Firma ta'} (tu)` : !isOwner && !session.isAdmin ? 'Licitator' : companies[e.carrierId]?.name || 'Transportator'}</b> <span className="text-muted">{EVENT_LABEL[e.event] || e.event}</span>
                      {e.price != null && <b className="bid-price ml-auto font-mono tnum">{money(e.price)}</b>}
                      {e.source === 'proxy' && <Badge size="sm" tone="info"><Bot aria-hidden /> automat</Badge>}
                    </li>
                  ))}
                </ol>
              </CardBody>
            </Card>
          )}

          {!contactOnly && (
            <Card>
              <CardHeader icon={MessageSquare} title="Întrebări și mesaje" action={<span className="font-mono text-[12px] text-muted tnum">{msgs.length}</span>} />
              <CardBody className="grid gap-4">
                {msgs.length === 0 && <p className="text-[13px] text-muted">Nicio întrebare încă.</p>}
                {msgs.length > 0 && (
                  <div className="grid gap-2.5">
                    {msgs.map((m) => (
                      <div key={m.id} className={cn('msg max-w-[92%] rounded-2xl border px-3.5 py-2.5', m.fromShipper ? 'from-shipper border-brand/25 bg-brand-soft' : 'border-line bg-surface-2')}>
                        <div className="flex flex-wrap items-center gap-2 text-[13px]"><b>{m.fromShipper && !m.companyId ? 'Expeditor' : companies[m.companyId]?.name || 'Firmă'}</b> {m.fromShipper && <Badge size="sm" tone="brand">expeditor</Badge>} <small className="text-[11.5px] text-muted">{timeAgo(m.createdAt)}</small></div>
                        <p className="mt-1 whitespace-pre-line text-[14px] text-fg-2">{m.text}</p>
                      </div>
                    ))}
                  </div>
                )}
                {!session.companyId && session.live && <p className={hintCls}>Întrebările sunt vizibile firmelor înregistrate. <button className={linkCls} onClick={() => go('account')}>Intră în cont</button></p>}
                {(session.companyId || !session.live) && <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const t = e.target.elements.msg.value; act(() => api.sendMessage(l.id, t), 'Mesaj trimis'); e.target.reset(); }}>
                  <Input name="msg" aria-label="Mesaj" placeholder={isOwner && anonToCarriers ? 'Răspunde ca „Expeditor” (numele firmei rămâne ascuns până la atribuire)…' : `Scrie ca ${companies[session.companyId]?.name || 'firma ta'}…`} />
                  <Button type="submit" variant="secondary">Trimite</Button>
                </form>}
                <p className={hintCls}>{isOwner && anonToCarriers ? 'Până la atribuire rămâi anonim: nu scrie numele firmei sau telefonul în răspunsuri.' : 'Nu publica telefonul înainte de atribuire; datele de contact se deschid automat după rezervare.'}</p>
              </CardBody>
            </Card>
          )}

          {l.source === 'facebook' && !contactOnly && (
            <Card className="grid gap-3 p-5">
              <div className="text-[13.5px]"><strong>Sursă:</strong> {l.sourceGroup ? `grupul „${l.sourceGroup}”` : 'Facebook'}{l.sourceAuthor ? ` · ${l.sourceAuthor}` : ''}</div>
              {l.sourceUrl && <a className={cn(linkCls, 'inline-flex items-center gap-1.5 text-[13.5px]')} href={l.sourceUrl} target="_blank" rel="noopener noreferrer">Vezi postarea originală <ExternalLink className="size-3.5" aria-hidden /></a>}
              {(l.sourceText || l.notes) && <details open className="rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-[13.5px]"><summary className="cursor-pointer font-medium">Text original</summary><p className="mt-2 whitespace-pre-line text-fg-2">{l.sourceText || l.notes}</p></details>}
              <p className={hintCls}>Anunț preluat din Facebook: nu acceptă oferte online. Detaliile au fost extrase automat – verifică-le în postarea originală.</p>
            </Card>
          )}
        </div>
      </div>

      {bidBarShown && (
        <div className="mobile-bidbar fixed inset-x-0 bottom-[76px] z-30 flex items-center gap-3 border-t border-line bg-surface/95 px-4 py-2.5 shadow-pop backdrop-blur-xl lg:hidden" role="region" aria-label="Licitare rapidă">
          <div className="grow min-w-0"><b className="block font-mono text-[18px] font-semibold leading-tight tnum">{isAuction ? (hideBest ? 'Ofertă ascunsă' : money(best)) : money(l.bookNowPrice)}</b><span className="block truncate text-[12px] text-muted">{isAuction ? `${bidCount} oferte · ${remaining(l.bidDeadline) || 'încheiată'}` : 'Rezervă acum'}</span></div>
          {canBid ? <Button variant="primary" size="lg" className="h-11 shrink-0" onClick={scrollToBid}><Gauge aria-hidden /> Licitează</Button>
            : bookable && session.canBid ? <Button variant="primary" size="lg" className="h-11 shrink-0" onClick={scrollToBid}><Zap aria-hidden /> Rezervă</Button>
            : <Button variant="primary" size="lg" className="h-11 shrink-0" onClick={() => go('account')}>Intră în cont</Button>}
        </div>
      )}
    </section>
  );
}

// Expeditorul în timpul licitației: reputația (rating, curse atribuite și finalizate) se vede; numele și contactul apar după atribuire.
const nr = (v, one, many) => (v == null ? 'nespecificat' : `${v} ${v === 1 ? one : many}`);
const miniLine = 'flex items-center gap-2 text-[13px] text-fg-2 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted';
function AnonymousShipperCard({ l }) {
  const rating = l.shipperRatingExact ?? l.shipperRatingAvg;
  const ratings = l.shipperRatingCount;
  return (
    <Card className="" data-testid="anonymous-shipper">
      <CardBody className="grid gap-3.5">
        <Eyebrow className="text-muted">Expeditor · reputație</Eyebrow>
        <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
          {rating != null && ratings > 0
            ? <><Stars value={rating} /> <b className="font-mono tnum">{String(rating).replace('.', ',')}</b> <span className="text-muted">din {nr(ratings, 'evaluare', 'evaluări')}</span></>
            : <span className="text-muted">Fără evaluări încă</span>}
        </div>
        <div className="grid gap-2 border-t border-line pt-3.5">
          <span className={miniLine}><CheckCircle2 aria-hidden /> Curse atribuite: <b className="font-mono tnum text-fg">{l.shipperAwardedCount ?? 'nespecificat'}</b></span>
          <span className={miniLine}><CheckCircle2 aria-hidden /> Curse finalizate: <b className="font-mono tnum text-fg">{l.shipperCompletedCount ?? 'nespecificat'}</b></span>
          {l.shipperVerified && <span className={cn(miniLine, '[&_svg]:text-ok')}><BadgeCheck aria-hidden /> Firmă verificată (ANAF / VIES)</span>}
          <span className={miniLine}><Wallet aria-hidden /> Termen de plată: <b className="font-mono tnum text-fg">{l.paymentTerms ? `${l.paymentTerms} zile` : 'nespecificat'}</b></span>
        </div>
        <p className="flex items-start gap-2 rounded-xl bg-surface-2 px-3 py-2.5 text-[12.5px] leading-relaxed text-muted"><Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden /> Numele firmei și datele de contact apar după ce expeditorul îți acceptă oferta.</p>
      </CardBody>
    </Card>
  );
}

function CompanyCard({ c, kind, go }) {
  return (
    <Card className="">
      <CardBody className="grid gap-3">
        <Eyebrow className="text-muted">{kind}</Eyebrow>
        <div className="flex items-center gap-2"><button className={cn(linkCls, 'link big font-display text-[17px]')} onClick={() => go('company', c.id)}>{c.name}</button>{c.demo && <DemoBadge />}</div>
        <div><Stars value={c.ratingAvg} count={c.ratingCount} /></div>
        <VerifyBadges c={c} />
        <div className="grid gap-2 border-t border-line pt-3">
          {c.daysToPay != null && <span className={miniLine}><Wallet aria-hidden /> Plătește în medie în <b className="font-mono tnum text-fg">{c.daysToPay} zile</b></span>}
          {c.onTimePct != null && <span className={miniLine}><BadgeCheck aria-hidden /> Punctualitate <b className="font-mono tnum text-fg">{c.onTimePct}%</b></span>}
          <span className={miniLine}><CheckCircle2 aria-hidden /> {c.completed || 0} curse finalizate</span>
        </div>
      </CardBody>
    </Card>
  );
}

function ProxyForm({ proxy, maxBid, onSet, onCancel }) {
  const [min, setMin] = useState(proxy ? String(proxy.minPrice) : '');
  return (
    <details className="group rounded-xl border border-line bg-surface-2" open={!!proxy}>
      <summary className="flex cursor-pointer items-center gap-2 px-3.5 py-3 text-[13.5px] font-medium [&_svg]:size-4 [&_svg]:text-muted"><Bot aria-hidden /> Licitare automată {proxy ? <b className="text-ok">activă · minim {money(proxy.minPrice)}</b> : <span className="text-muted">(proxy)</span>}</summary>
      <form className="grid gap-3 border-t border-line p-3.5" onSubmit={(e) => { e.preventDefault(); onSet(min); }}>
        <p className={hintCls}>Setezi prețul minim sub care nu cobori. Serverul îți plasează automat cea mai mică ofertă necesară (cu pasul minim) doar când ești depășit – niciodată sub minimul tău. Minimul nu e vizibil nimănui.</p>
        <Field label="Prețul meu minim (EUR)" htmlFor="proxy-min">
          <Input id="proxy-min" inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value.replace(/[^\d]/g, ''))} placeholder={maxBid ? `ex. ${Math.max(10, Math.round(maxBid * 0.9))}` : 'ex. 800'} />
        </Field>
        <Button type="submit" className="w-full">{proxy ? 'Actualizează minimul' : 'Activează licitarea automată'}</Button>
        {proxy && <Button size="sm" variant="danger" className="w-full" onClick={onCancel}>Oprește licitarea automată</Button>}
      </form>
    </details>
  );
}

function BidForm({ l, ins, myBid, maxBid, costHint, onSubmit, onWithdraw }) {
  const [price, setPrice] = useState(myBid && ['activa', 'contraoferta'].includes(myBid.status) ? String(myBid.price) : (maxBid != null ? String(maxBid) : ins ? String(ins.suggested) : ''));
  const [note, setNote] = useState('');
  const km = l.distanceKm;
  const n = Number(price);
  const cmp = compareToMarket(n, km, ins);
  return (
    <form id="bid-form" className="bid-form grid gap-3 rounded-xl border border-line-2 bg-surface-2 p-4" onSubmit={(e) => { e.preventDefault(); onSubmit(price, note); }}>
      <Field label={myBid ? 'Actualizează oferta (EUR, total all-in)' : 'Oferta ta (EUR, total all-in)'} htmlFor="bid-price">
        <Input id="bid-price" className="h-12 font-mono text-[20px] font-semibold tnum" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d]/g, ''))} placeholder={costHint > 0 ? String(costHint) : 'Suma în EUR'} aria-describedby="bid-help" />
      </Field>
      <p id="bid-help" className="-mt-1 text-[12.5px] text-muted">
        {!price && costHint > 0 && <>Costul tău estimat (din calculatorul de marjă): <b className="font-mono text-fg tnum">{money(costHint)}</b>. </>}
        {maxBid != null && <>Maxim <b className="font-mono text-fg tnum">{money(maxBid)}</b> (cea mai bună − pasul minim). </>}
        {n > 0 && km ? <>= <b className="num font-mono text-fg tnum">{(n / km).toFixed(2)} €/km</b>{cmp && <> · <em className={cn('cmp not-italic', cmp, CMP_TONE[cmp])}>{CMP[cmp]}</em></>}</> : null}
      </p>
      <Field label="Mesaj (opțional)" htmlFor="bid-note"><Input id="bid-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="ex. pot încărca mâine dimineață" /></Field>
      <Button type="submit" variant="primary" size="lg" className="w-full">{myBid ? 'Actualizează oferta' : 'Trimite oferta'}</Button>
      {onWithdraw && <Button size="sm" variant="danger" className="w-full" onClick={onWithdraw}>Retrage oferta</Button>}
      <p className={hintCls}>Oferta e fermă: dacă expeditorul o acceptă, cursa îți este atribuită.</p>
    </form>
  );
}

function RatingForm({ target, onSubmit }) {
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState('');
  return (
    <form className="grid gap-3 rounded-xl border border-line bg-surface-2 p-3.5" onSubmit={(e) => { e.preventDefault(); onSubmit(stars, comment); }}>
      <p className="text-[14px]"><b>Evaluează {target?.name}</b></p>
      <div className="flex gap-1" role="radiogroup" aria-label="Număr de stele">{[1, 2, 3, 4, 5].map((s) => <button type="button" key={s} className={cn('grid size-10 place-items-center rounded-lg transition-colors hover:bg-surface-3', s <= stars ? 'on text-amber-500' : 'text-faint')} onClick={() => setStars(s)} aria-label={`${s} stele`} aria-checked={s === stars} role="radio"><Star className="size-6" fill={s <= stars ? 'currentColor' : 'none'} /></button>)}</div>
      <Input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Cum a decurs colaborarea?" aria-label="Comentariu" />
      <Button type="submit" variant="primary" className="w-full">Trimite evaluarea</Button>
    </form>
  );
}
