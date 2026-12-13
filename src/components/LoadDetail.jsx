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
import { BID_STATUS, DemoBadge, EmptyState, Flag, Skeleton, STATUS_LABEL, StatusChip, Stars, URGENT_MS, VerifyBadges, fmtDateTime, money, remaining, timeAgo, useNow } from './ui';
import { isGroupage, groupageTruckMatches, truckFreePallets } from '../data/groupage';
import { canBidOnLoad, isLoadOwner } from '../data/permissions';

const RouteMap = lazy(() => import('./RouteMap'));
// Camioane libere cu loc pentru acest grupaj (aceeași țară de plecare, destinație și tip compatibile).
function GroupageTrucks({ l, go }) {
  const [list, setList] = useState(null);
  useEffect(() => { let on = true; api.listListings('truck').then((t) => on && setList(groupageTruckMatches(l, t.filter((x) => x.kind === 'truck')))).catch(() => on && setList([])); return () => { on = false; }; }, [l]);
  if (!list) return null;
  return (
    <div className="card" data-testid="groupage-trucks">
      <div className="card-head"><Truck className="ico" aria-hidden /><h2>Camioane cu loc pentru grupaj</h2></div>
      {list.length === 0 ? <p className="hint">Niciun camion liber potrivit acum (din {countryName(l.fromCountry) || 'nespecificat'}, tip {vehicleLabels(l)}).</p> : (
        <ul className="plain-list">
          {list.slice(0, 5).map((t) => (
            <li key={t.id}><b>{placeLabel(t.locCity, t.locPostalCode) || 'nespecificat'}</b>{t.destCity || t.destCountry ? ` → ${t.destCity ? placeLabel(t.destCity, t.destPostalCode) : countryName(t.destCountry)}` : ' → oriunde'} · {vehicleLabels(t)} · {truckFreePallets(t) != null ? `loc: ${t.freePallets ? `${t.freePallets} paleți` : `${t.freeLdm} m`}` : 'camion gol'}</li>
          ))}
        </ul>
      )}
      <button className="btn small" onClick={() => go('trucks')}>Vezi toate camioanele libere</button>
    </div>
  );
}

const Row = ({ k, v }) => (v === '' || v == null ? null : <div className="drow"><dt>{k}</dt><dd>{v}</dd></div>);
const place = (city, c, postal) => { const n = postal ? placeLabel(orUnspec(city), postal) : orUnspec(city); return c ? (postal ? `${n}, ${countryName(c)}` : `${n} (${countryName(c)})`) : n; };
const STEPS = ['activ', 'atribuit', 'in_tranzit', 'livrat'];
const EVENT_LABEL = { placed: 'ofertă nouă', updated: 'a actualizat oferta', withdrawn: 'a retras oferta', countered: 'contraofertă expeditor', counter_declined: 'a refuzat contraoferta', accepted: 'acceptată', rejected: 'respinsă', book_now: 'Rezervă acum' };
const CMP = { sub: 'sub media pieței', in: 'în media pieței', peste: 'peste media pieței' };

function Timer({ l }) {
  const now = useNow(1000);
  const r = remaining(l.bidDeadline, now);
  const left = Date.parse(l.bidDeadline) - now;
  const urgent = r && left < URGENT_MS;
  const total = Date.parse(l.bidDeadline) - (l.createdAt || now);
  const frac = r && total > 0 ? Math.min(1, Math.max(0, 1 - left / total)) : 1;
  return (
    <div className="timer">
      <span className="label">Timp rămas · ora serverului</span>
      <span className={`big${urgent ? ' urgent' : ''}${r ? '' : ' closed'}`} aria-live="off">{r || 'Licitație încheiată'}</span>
      <div className={`bar${urgent ? ' urgent' : ''}`} aria-hidden><span style={{ width: `${frac * 100}%` }} /></div>
      <small className="muted">Închidere {fmtDateTime(l.bidDeadline)}{l.extensions ? ` · prelungită de ${l.extensions}× (anti-sniping)` : ''}</small>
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

  const reload = useCallback(async () => {
    const x = await api.getListing(id);
    if (!x) { setMissing(true); return; }
    setL(x);
    const [b, m, cs, r, ev, px] = await Promise.all([api.listBids(id), api.listMessages(id), api.listCompanies(), api.myRatingFor(id), api.listBidEvents(id), api.myProxyBid(id)]);
    setBids(b); setMsgs(m); setCompanies(Object.fromEntries(cs.map((c) => [c.id, c]))); setMyRating(r); setEvents(ev); setProxy(px);
    setIns(x.distanceKm && x.loadType !== 'grupaj' ? await api.laneInsights({ fromCity: x.fromCity, toCity: x.toCity, fromCountry: x.fromCountry, toCountry: x.toCountry, vehicleType: x.vehicleType, distanceKm: x.distanceKm }) : null);
  }, [id]);
  useEffect(() => { reload(); }, [reload, session.role, session.companyId]);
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

  if (missing) return <div className="card"><EmptyState title="Anunțul nu mai există" action={<button className="btn" onClick={() => go('loads')}>Înapoi la licitații</button>} /></div>;
  if (!l) return <div className="card"><Skeleton rows={6} /></div>;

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

  return (
    <section className="detail-page fade-in">
      <button className="link back" onClick={() => go('loads')}><ArrowLeft className="ico-sm" aria-hidden /> Înapoi la licitații</button>
      <div className="detail-head">
        <div className="grow">
          <div className="kind-tag">Încărcare {l.id.startsWith('demo') ? '' : `#${l.id.slice(0, 6)}`}</div>
          <h1 className="route-big">
            <Flag code={l.fromCountry} />{placeLabel(orUnspec(l.fromCity), l.fromPostalCode)}
            <ArrowRight className="ico faint" aria-label="către" />
            <Flag code={l.toCountry} />{l.toCity ? placeLabel(l.toCity, l.toPostalCode) : orUnspec(countryName(l.toCountry))}
          </h1>
          <div className="meta big">
            <span><RouteIcon className="ico-sm" aria-hidden />{km ? `${km} km (estimat)` : 'distanță nespecificată'}</span>
            <span><CalendarDays className="ico-sm" aria-hidden />{fmtDate(l.loadDate)}{l.unloadDate ? ` → ${fmtDate(l.unloadDate)}` : ''}</span>
            <span><Truck className="ico-sm" aria-hidden />{vehicleLabels(l)}</span>
            <span><Weight className="ico-sm" aria-hidden />{hasVal(l.weight) ? `${l.weight} t` : 'nespecificat'}</span>
            {l.pallets ? <span><Package className="ico-sm" aria-hidden />{l.pallets} paleți</span> : null}
          </div>
          <div className="badges" style={{ marginTop: 8 }}><StatusChip l={l} /><Badges l={l} />{sealed && <span className="badge sealed"><Lock className="ico-sm" aria-hidden /> Confidențială</span>}</div>
        </div>
        {rt === 'SUBSCRIBED' && <span className="rt-live" title="Actualizări în timp real active">live</span>}
      </div>

      <div className="detail-grid">
        <div className="detail-main">
          <div className="card">
            <div className="card-head"><MapPin className="ico" aria-hidden /><h2>Rută</h2><span className="sub">{km ? `${km} km · distanță estimată` : 'distanță estimată'}</span></div>
            <Suspense fallback={<div className="map sk" />}>
              <RouteMap routes={[{ id: l.id, from: { city: l.fromCity, country: l.fromCountry }, to: { city: l.toCity, country: l.toCountry } }]} label={`Hartă: ${l.fromCity} – ${l.toCity}`} />
            </Suspense>
            <p className="map-note">Linie dreaptă între puncte – nu este traseul rutier. Distanța afișată este estimată (haversine × factor rutier) sau declarată de expeditor.</p>
          </div>

          {!contactOnly && (
            <div className="card">
              <div className="card-head"><h2>Status cursă</h2></div>
              <ol className="timeline">
                {STEPS.map((st, i) => (
                  <li key={st} className={i <= stepIdx ? 'done' : ''}>
                    <span className="dot">{i < stepIdx || l.status === 'livrat' ? <Check className="ico-sm" aria-hidden /> : i + 1}</span>
                    <span><b>{st === 'activ' ? (isAuction ? 'Licitație' : 'Publicat') : STATUS_LABEL[st]}</b>{histAt(st) && <small>{fmtDateTime(histAt(st))}</small>}</span>
                  </li>
                ))}
              </ol>
              {l.status === 'anulat' && <div className="alert error-alert">Încărcarea a fost anulată de expeditor.</div>}
            </div>
          )}

          {isAuction && !contactOnly && (
            <div className="card">
              <div className="card-head"><TrendingDown className="ico" aria-hidden /><h2>Evoluția ofertelor</h2>{l.demo && <DemoBadge />}<span className="right sub">sursă: jurnal server</span></div>
              {!session.loggedIn ? <EmptyState icon={Lock} title="Disponibil după autentificare">Graficul și istoricul ofertelor sunt vizibile firmelor înregistrate.</EmptyState>
                : chartEvents.length === 0 ? <EmptyState icon={TrendingDown} title="Nicio ofertă încă">Graficul apare după prima ofertă.</EmptyState>
                : <BidChart events={chartEvents} budget={l.price} />}
              {session.loggedIn && !events.length && chartEvents.length > 0 && <p className="hint">Construit din ofertele curente (fără jurnal de evenimente pentru această licitație).</p>}
              {session.loggedIn && hideBest && <p className="hint">Licitație confidențială: graficul conține doar ofertele tale.</p>}
            </div>
          )}

          <div className="card">
            <div className="card-head"><h2>Detalii încărcare</h2></div>
            <dl className="details">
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
            {l.source !== 'facebook' && l.notes ? <p className="hint" style={{ marginTop: 10 }}><b>Observații:</b> {l.notes}</p> : null}
          </div>

          {ins && !isGroupage(l) && (
            <div className="card">
              <div className="card-head"><TrendingUp className="ico" aria-hidden /><h2>Tarif mediu pe rută</h2><DemoBadge title="Calcul care include istoric sintetic demonstrativ" /></div>
              <div className="insight-row">
                <div><b>{ins.avgPerKm.toFixed(2)} €/km</b><span>medie</span></div>
                <div><b>{ins.minPerKm.toFixed(2)}–{ins.maxPerKm.toFixed(2)}</b><span>interval €/km</span></div>
                <div><b>{money(ins.suggested)}</b><span>estimat pentru {km} km</span></div>
              </div>
              <p className="hint">Bază: {ins.basis}{ins.n ? `, ${ins.n} curse în ultimele 30 de zile` : ''}. Include istoric demonstrativ până când platforma are suficiente curse reale atribuite. Tarif all-in, fără TVA.</p>
            </div>
          )}

          {isAuction && session.loggedIn && events.length > 0 && (
            <div className="card">
              <div className="card-head"><History className="ico" aria-hidden /><h2>Istoric oferte</h2><span className="right sub">{events.length} evenimente</span></div>
              <p className="hint">Jurnal imuabil, scris de server la fiecare ofertă (nu poate fi modificat sau șters).{hideBest ? ' La licitația confidențială vezi doar evenimentele tale.' : ''}</p>
              <ol className="bid-history">
                {events.slice(0, 40).map((e) => (
                  <li key={e.id}>
                    <small className="muted num">{fmtDateTime(e.at)}</small> <b>{companies[e.carrierId]?.name || 'Transportator'}</b> <span className="muted">{EVENT_LABEL[e.event] || e.event}</span>
                    {e.price != null && <b className="num">{money(e.price)}</b>}{e.source === 'proxy' && <span className="badge book"><Bot className="ico-sm" aria-hidden /> automat</span>}
                  </li>
                ))}
              </ol>
            </div>
          )}

          {!contactOnly && (
            <div className="card">
              <div className="card-head"><MessageSquare className="ico" aria-hidden /><h2>Întrebări și mesaje</h2><span className="sub">{msgs.length}</span></div>
              {msgs.length === 0 && <p className="muted small">Nicio întrebare încă.</p>}
              <div className="msgs">
                {msgs.map((m) => (
                  <div key={m.id} className={`msg${m.fromShipper ? ' from-shipper' : ''}`}>
                    <b>{m.fromShipper && !m.companyId ? 'Expeditor' : companies[m.companyId]?.name || 'Firmă'}</b> {m.fromShipper && <span className="badge mine">expeditor</span>} <small className="muted">{timeAgo(m.createdAt)}</small>
                    <p>{m.text}</p>
                  </div>
                ))}
              </div>
              {!session.companyId && session.live && <p className="hint">Întrebările sunt vizibile firmelor înregistrate. <button className="link" onClick={() => go('account')}>Intră în cont</button></p>}
              {(session.companyId || !session.live) && <form className="msg-form" onSubmit={(e) => { e.preventDefault(); const t = e.target.elements.msg.value; act(() => api.sendMessage(l.id, t), 'Mesaj trimis'); e.target.reset(); }}>
                <input name="msg" aria-label="Mesaj" placeholder={isOwner && anonToCarriers ? 'Răspunde ca „Expeditor” (numele firmei rămâne ascuns până la atribuire)…' : `Scrie ca ${companies[session.companyId]?.name || 'firma ta'}…`} />
                <button className="btn">Trimite</button>
              </form>}
              <p className="hint">{isOwner && anonToCarriers ? 'Până la atribuire rămâi anonim: nu scrie numele firmei sau telefonul în răspunsuri.' : 'Nu publica telefonul înainte de atribuire; datele de contact se deschid automat după rezervare.'}</p>
            </div>
          )}

          {l.source === 'facebook' && (
            <div className="card fb-source">
              <div><strong>Sursă:</strong> {l.sourceGroup ? `grupul „${l.sourceGroup}”` : 'Facebook'}{l.sourceAuthor ? ` · ${l.sourceAuthor}` : ''}</div>
              {l.sourceUrl && <a href={l.sourceUrl} target="_blank" rel="noopener noreferrer">Vezi postarea originală <ExternalLink className="ico-sm" aria-hidden /></a>}
              {(l.sourceText || l.notes) && <details open><summary>Text original</summary><p>{l.sourceText || l.notes}</p></details>}
              <p className="hint">Anunț preluat din Facebook: nu acceptă oferte online. Detaliile au fost extrase automat – verifică-le în postarea originală.</p>
            </div>
          )}
        </div>

        <aside className="detail-side">
          {contactOnly ? (
            <div className="card">
              <div className="card-head"><h2>Contact</h2></div>
              <p className="muted small">Acest anunț nu are licitație: contactezi direct expeditorul.</p>
              {l.contactHidden ? (
                <div className="contact-locked" data-testid="contact-locked"><Lock className="ico-sm" aria-hidden /> <span>Datele de contact sunt vizibile după activarea contului comercial.</span>
                  <a className="btn small primary" href="#/activare">Activează contul</a></div>
              ) : (
              <div className="contact">
                <div className="contact-name"><User className="ico-sm" aria-hidden /> {orUnspec(l.contactName)}{hasVal(l.phone) && <span className="phone-text">{l.phone}</span>}</div>
                <div className="contact-btns">
                  {hasVal(l.phone) ? (<>
                    <a className="btn primary" href={telHref(l.phone)}><Phone className="ico-sm" aria-hidden /> Sună</a>
                    <a className="btn wa" href={waHref(l.phone, `Bună ziua, mă interesează încărcarea ${l.fromCity} → ${l.toCity} (CargoBursa).`)} target="_blank" rel="noopener noreferrer"><MessageCircle className="ico-sm" aria-hidden /> WhatsApp</a>
                  </>) : l.sourceUrl ? <a className="btn primary fb-contact" href={l.sourceUrl} target="_blank" rel="noopener noreferrer"><MessageCircle className="ico-sm" aria-hidden /> Contact prin Facebook</a> : <span className="muted">Telefon nespecificat</span>}
                </div>
              </div>
              )}
            </div>
          ) : (
            <>
              {l.status === 'activ' && (
                <div className="card auction auction-panel">
                  {isAuction && <Timer l={l} />}
                  <div className="auction-stats">
                    {isAuction && <div className="best"><b className="num">{hideBest ? <Lock className="ico-sm" aria-label="ascunsă" /> : money(best)}</b><span>{hideBest ? 'cea mai bună: ascunsă' : 'cea mai bună'}</span></div>}
                    {isAuction && <div><b className="num">{bidCount}</b><span>oferte</span></div>}
                    {isAuction && <div><b className="num">{!hideBest && best && km ? perKm(best, km).toFixed(2) : '—'}</b><span>€/km</span></div>}
                    {!isAuction && l.bookNowPrice && <div><b>{money(l.bookNowPrice)}</b><span>Rezervă acum</span></div>}
                  </div>
                  {isAuction && (
                    <p className="auction-rules">
                      {sealed ? 'Licitație confidențială: fiecare transportator își vede doar oferta proprie; expeditorul le vede pe toate.' : 'Licitație inversă publică: câștigă prețul cel mai mic.'}
                      {' '}Pas minim {money(l.minDecrement)}. O ofertă în ultimul minut prelungește termenul cu 60 s.
                      {l.autoAward ? ' La închidere, cea mai mică ofertă e atribuită automat.' : ' La închidere, expeditorul alege oferta.'}
                    </p>
                  )}

                  {session.canBid && !isOwner && (
                    <>
                      {bookable && (
                        <button className="btn book-btn" onClick={confirmBook}>
                          <Zap className="ico-sm" aria-hidden /> Rezervă acum la {money(l.bookNowPrice)}{km ? <small> · {perKm(l.bookNowPrice, km).toFixed(2)} €/km</small> : null}
                        </button>
                      )}
                      {myBid && myBid.status === 'contraoferta' && (
                        <div className="alert warn-alert counter">
                          <span>Expeditorul îți propune <b>{money(myBid.counterPrice)}</b> (oferta ta: {money(myBid.price)}).</span>
                          <span className="btns">
                            <button className="btn small success" onClick={() => act(() => api.acceptCounter(myBid.id), 'Contraofertă acceptată – cursa îți este atribuită')}>Accept</button>
                            <button className="btn small" onClick={() => act(() => api.declineBid(myBid.id), 'Contraofertă refuzată; oferta ta rămâne activă')}>Refuz</button>
                          </span>
                        </div>
                      )}
                      {open ? <BidForm l={l} ins={ins} myBid={myBid} maxBid={maxBid} onSubmit={(price, note) => act(() => api.placeBid(l.id, { price, note }), myBid ? 'Oferta a fost actualizată' : 'Oferta a fost trimisă')} onWithdraw={myBid && ['activa', 'contraoferta'].includes(myBid.status) ? () => act(() => api.withdrawBid(myBid.id), 'Oferta a fost retrasă') : null} />
                        : isAuction && <p className="muted small">Licitația s-a încheiat; expeditorul alege o ofertă.{myBid ? ` Oferta ta: ${money(myBid.price)}.` : ''}</p>}
                      {canDm && l.status === 'activ' && !anonToCarriers && (
                        <button className="btn wide dm-btn" style={{ marginTop: 10 }} onClick={() => dm(l.shipperId)}><MessagesSquare className="ico-sm" aria-hidden /> Mesaj privat către expeditor</button>
                      )}
                      {open && !sealed && <ProxyForm proxy={proxy} maxBid={maxBid} onSet={(v) => act(() => api.setProxyBid(l.id, v), 'Licitare automată activă')} onCancel={() => act(() => api.cancelProxyBid(l.id), 'Licitare automată oprită')} />}
                    </>
                  )}
                  {session.role && !session.canBid && !isOwner && <p className="hint">Doar transportatorii, casele de expediții și administratorii pot licita sau rezerva. Tu poți publica însă atât încărcări, cât și camioane libere.</p>}
                  {session.live && !session.role && (
                    <div className="guest-cta">
                      <p className="hint">{session.loggedIn ? 'Înregistrează-ți firma ca transportator ca să licitezi sau să rezervi.' : 'Intră în cont (gratuit) ca să licitezi sau să rezervi această încărcare.'}</p>
                      <button className="btn primary wide" onClick={() => go('account')}>{session.loggedIn ? 'Înregistrează firma' : 'Intră în cont ca să licitezi'}</button>
                    </div>
                  )}
                  {isOwner && (
                    <div className="owner-tools">
                      <p className="hint">Ești expeditorul acestei încărcări: alege o ofertă, fă o contraofertă sau așteaptă o rezervare la preț fix.{isAuction && !open ? ' Licitația s-a încheiat – poți accepta în continuare una dintre oferte.' : ''}</p>
                      <button className="btn small danger" onClick={async () => (await dialog.confirm({ title: 'Anulezi încărcarea?', message: 'Licitația se închide, iar ofertele primite sunt respinse automat. Acțiunea nu poate fi anulată.', confirmLabel: 'Anulează încărcarea', cancelLabel: 'Înapoi', tone: 'danger' })) && act(() => api.setLoadStatus(l.id, 'anulat'), 'Încărcare anulată')}>Anulează încărcarea</button>
                    </div>
                  )}
                </div>
              )}

              {l.status !== 'activ' && l.status !== 'anulat' && (
                <div className="card awarded">
                  <div className="card-head"><CheckCircle2 className="ico ok-text" aria-hidden /><h2>Atribuit</h2></div>
                  <p className="small">Transportator: <button className="link" onClick={() => go('company', carrier?.id)}>{carrier?.name}</button></p>
                  <p className="price-line">{money(l.finalPrice)}{km ? <small> · {perKm(l.finalPrice, km).toFixed(2)} €/km</small> : null}</p>
                  {ins && <p className="hint">Față de media pieței (include date demonstrative): {{ sub: 'sub medie', in: 'în medie', peste: 'peste medie' }[compareToMarket(l.finalPrice, km, ins)]}</p>}
                  {(isOwner || isAssigned) && (
                    <div className="contact">
                      <div className="contact-name">Contact {isOwner ? 'transportator' : 'expeditor'}: {(isOwner ? carrier : shipper)?.contactName} <span className="phone-text">{(isOwner ? carrier : shipper)?.phone}</span></div>
                      <div className="contact-btns">
                        <a className="btn" href={telHref((isOwner ? carrier : shipper)?.phone)}><Phone className="ico-sm" aria-hidden /> Sună</a>
                        <a className="btn wa" href={waHref((isOwner ? carrier : shipper)?.phone)} target="_blank" rel="noopener noreferrer"><MessageCircle className="ico-sm" aria-hidden /> WhatsApp</a>
                      </div>
                    </div>
                  )}
                  {(isOwner || isAssigned) && canDm && <button className="btn wide dm-btn" style={{ marginTop: 10 }} onClick={() => dm(isOwner ? l.carrierId : l.shipperId)}><MessagesSquare className="ico-sm" aria-hidden /> Mesaj privat către {isOwner ? 'transportator' : 'expeditor'}</button>}
                  {(isOwner || isAssigned) && l.status === 'atribuit' && <button className="btn primary wide" style={{ marginTop: 10 }} onClick={() => act(() => api.setLoadStatus(l.id, 'in_tranzit'), 'Status: În tranzit')}><Truck className="ico-sm" aria-hidden /> Marfa a fost încărcată – În tranzit</button>}
                  {(isOwner || isAssigned) && l.status === 'in_tranzit' && <button className="btn primary wide" style={{ marginTop: 10 }} onClick={() => act(() => api.setLoadStatus(l.id, 'livrat'), 'Status: Livrat')}><Package className="ico-sm" aria-hidden /> Marfa a fost livrată – Livrat</button>}
                  {(isOwner || isAssigned) && l.status === 'livrat' && (myRating
                    ? <p className="hint">Ai evaluat: <Stars value={myRating.stars} small /> „{myRating.comment}”</p>
                    : <RatingForm target={isOwner ? carrier : shipper} onSubmit={(stars, comment) => act(() => api.rateCounterparty(l.id, { stars, comment }), 'Mulțumim pentru evaluare')} />)}
                  {(isOwner || isAssigned) && l.carrierId && ['atribuit', 'in_tranzit', 'livrat'].includes(l.status) && (
                    <button className="btn danger wide" style={{ marginTop: 10 }} onClick={() => go('incidents', `nou-${l.id}`)}><ShieldAlert className="ico-sm" aria-hidden /> Raportează incident</button>
                  )}
                  {!isOwner && !isAssigned && <p className="hint">Încărcarea nu mai este disponibilă.</p>}
                </div>
              )}

              {isAuction && (
                <div className="card">
                  <div className="card-head"><h2>Oferte</h2><span className="sub">{liveBids.length}</span></div>
                  {hideBest && session.canBid && <p className="hint"><Lock className="ico-sm" aria-hidden /> Confidențială: vezi doar oferta ta.</p>}
                  {sealed && session.isAdmin && !isOwner && <p className="hint"><Lock className="ico-sm" aria-hidden /> Confidențială – vezi toate ofertele pentru că ești administrator.</p>}
                  {!session.loggedIn && <p className="muted small">Ofertele sunt vizibile firmelor înregistrate.</p>}
                  {session.loggedIn && liveBids.length === 0 && <p className="muted small">Nicio ofertă vizibilă încă.</p>}
                  <div className="bids">
                    {liveBids.map((b) => {
                      const c = companies[b.carrierId];
                      const cmp = compareToMarket(b.price, km, ins);
                      return (
                        <div key={b.id} className={`bid st-${b.status}${b.carrierId === session.companyId ? ' me' : ''}`}>
                          <div className="bid-top">
                            <button className="link" onClick={() => go('company', b.carrierId)}>{c?.name}</button>
                            <span className="bid-price">{money(b.price)}</span>
                          </div>
                          <div className="bid-meta">
                            <Stars value={c?.ratingAvg} count={c?.ratingCount} small />
                            {km && <span className="num">{perKm(b.price, km).toFixed(2)} €/km{cmp && <em className={`cmp ${cmp}`}> · {CMP[cmp]}</em>}</span>}
                            <span>{timeAgo(b.createdAt)}</span>
                          </div>
                          <VerifyBadges c={c} />
                          {b.note && <p className="bid-note">„{b.note}”</p>}
                          <div className="bid-foot">
                            <span className={`bid-status ${b.status}`}>{BID_STATUS[b.status]}{b.status === 'contraoferta' ? `: ${money(b.counterPrice)}` : ''}{b.bookNow ? ' · Rezervă acum' : ''}</span>
                            {isOwner && canDm && l.status === 'activ' && !anonToCarriers && <button className="btn small dm-btn" onClick={() => dm(b.carrierId)} aria-label={`Mesaj privat către ${c?.name || 'transportator'}`}><MessagesSquare className="ico-sm" aria-hidden /> Mesaj</button>}
                            {isOwner && l.status === 'activ' && ['activa', 'contraoferta'].includes(b.status) && (
                              <span className="btns">
                                <button className="btn small success" onClick={async () => (await dialog.confirm({ title: 'Accepți oferta?', message: 'Încărcarea va fi atribuită acestui transportator, iar celelalte oferte se închid. Datele de contact devin vizibile pentru ambele părți.', details: <><div><span>Transportator</span><b>{c?.name || 'nespecificat'}</b></div><div><span>Preț</span><b>{money(b.price)}</b></div>{km ? <div><span>€/km</span><b>{perKm(b.price, km).toFixed(2)}</b></div> : null}</>, confirmLabel: 'Acceptă și atribuie', tone: 'success' })) && act(() => api.acceptBid(b.id), 'Ofertă acceptată – încărcarea este Atribuită')}>Acceptă</button>
                                <button className="btn small" onClick={async () => { const v = await dialog.prompt({ title: 'Trimite o contraofertă', message: `Oferta actuală a ${c?.name || 'transportatorului'}: ${money(b.price)}. Transportatorul poate accepta sau refuza contraoferta.`, label: 'Preț propus (EUR)', defaultValue: String(Math.round(b.price * 0.95 / 10) * 10), inputMode: 'numeric', required: true, confirmLabel: 'Trimite contraoferta' }); if (v) act(() => api.counterBid(b.id, v.replace(/[^\d]/g, '')), 'Contraofertă trimisă'); }}>Contraofertă</button>
                                <button className="btn small danger" onClick={() => act(() => api.declineBid(b.id), 'Ofertă respinsă')}>Refuză</button>
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {shipper && <CompanyCard c={shipper} kind="Expeditor" go={go} />}
              {!shipper && l.shipperAnonymous && <AnonymousShipperCard l={l} />}
              {carrier && l.status !== 'activ' && <CompanyCard c={carrier} kind="Transportator" go={go} />}
            </>
          )}
          {isGroupage(l) && l.status === 'activ' && <GroupageTrucks l={l} go={go} />}
          {km ? <MarginCalc km={km} load={l} revenue={calcRevenue} revenueLabel={l.status !== 'activ' ? 'Preț inițial: prețul final al cursei.' : !hideBest && best ? 'Preț inițial: cea mai bună ofertă curentă. Modifică-l cu oferta ta.' : 'Preț inițial: bugetul / prețul afișat. Modifică-l cu oferta ta.'} /> : null}
        </aside>
      </div>

      {l.status === 'activ' && !contactOnly && (canBid || (bookable && session.canBid && !isOwner) || (session.live && !session.role)) && (
        <div className="mobile-bidbar" role="region" aria-label="Licitare rapidă">
          <div className="grow"><b>{isAuction ? (hideBest ? 'Ofertă ascunsă' : money(best)) : money(l.bookNowPrice)}</b><span>{isAuction ? `${bidCount} oferte · ${remaining(l.bidDeadline) || 'încheiată'}` : 'Rezervă acum'}</span></div>
          {canBid ? <button className="btn primary lg" onClick={scrollToBid}><Gauge className="ico-sm" aria-hidden /> Licitează</button>
            : bookable && session.canBid ? <button className="btn primary lg" onClick={scrollToBid}><Zap className="ico-sm" aria-hidden /> Rezervă</button>
            : <button className="btn primary lg" onClick={() => go('account')}>Intră în cont</button>}
        </div>
      )}
    </section>
  );
}

// Expeditorul în timpul licitației: reputația da, identitatea și contactul nu (le dă serverul doar după atribuire).
function AnonymousShipperCard({ l }) {
  return (
    <div className="card company-mini" data-testid="anonymous-shipper">
      <div className="kind-tag">Expeditor</div>
      <div className="row"><Lock className="ico-sm" aria-hidden /><b>Identitate ascunsă până la atribuire</b></div>
      {l.shipperReputationShown ? (<>
        <div>{l.shipperRatingBand !== '0' && l.shipperRatingAvg != null ? <span className="row" style={{ gap: 6 }}><Stars value={l.shipperRatingAvg} /> <span className="muted small">{l.shipperRatingBand} evaluări</span></span> : <span className="muted small">Fără evaluări încă</span>}</div>
        <div className="mini-stats">
          {l.shipperVerified && <span><BadgeCheck className="ico-sm" aria-hidden /> Firmă verificată (ANAF / VIES)</span>}
          <span><CheckCircle2 className="ico-sm" aria-hidden /> {l.shipperCompletedBand === '0' ? 'Nicio cursă finalizată încă' : `${l.shipperCompletedBand} curse finalizate`}</span>
          <span><Wallet className="ico-sm" aria-hidden /> Termen de plată: <b>{l.paymentTerms ? `${l.paymentTerms} zile` : 'nespecificat'}</b></span>
        </div>
      </>) : (
        <div className="mini-stats">
          <span className="muted small">Reputația nu se afișează: profilul acestui expeditor ar fi ușor de recunoscut.</span>
          <span><Wallet className="ico-sm" aria-hidden /> Termen de plată: <b>{l.paymentTerms ? `${l.paymentTerms} zile` : 'nespecificat'}</b></span>
        </div>
      )}
      <p className="hint" style={{ margin: 0 }}>Numele firmei și datele de contact se văd după ce expeditorul îți acceptă oferta. Ratingul și numărul de curse sunt rotunjite, ca să nu poată fi recunoscut expeditorul.</p>
    </div>
  );
}

function CompanyCard({ c, kind, go }) {
  return (
    <div className="card company-mini">
      <div className="kind-tag">{kind}</div>
      <div className="row"><button className="link big" onClick={() => go('company', c.id)}>{c.name}</button>{c.demo && <DemoBadge />}</div>
      <div><Stars value={c.ratingAvg} count={c.ratingCount} /></div>
      <VerifyBadges c={c} />
      <div className="mini-stats">
        {c.daysToPay != null && <span><Wallet className="ico-sm" aria-hidden /> Plătește în medie în <b>{c.daysToPay} zile</b></span>}
        {c.onTimePct != null && <span><BadgeCheck className="ico-sm" aria-hidden /> Punctualitate <b>{c.onTimePct}%</b></span>}
        <span><CheckCircle2 className="ico-sm" aria-hidden /> {c.completed || 0} curse finalizate</span>
      </div>
    </div>
  );
}

function ProxyForm({ proxy, maxBid, onSet, onCancel }) {
  const [min, setMin] = useState(proxy ? String(proxy.minPrice) : '');
  return (
    <details className="proxy-form" open={!!proxy}>
      <summary><Bot className="ico-sm" aria-hidden /> Licitare automată {proxy ? <b className="ok-text">activă · minim {money(proxy.minPrice)}</b> : <span className="muted">(proxy)</span>}</summary>
      <form onSubmit={(e) => { e.preventDefault(); onSet(min); }}>
        <p className="hint">Setezi prețul minim sub care nu cobori. Serverul îți plasează automat cea mai mică ofertă necesară (cu pasul minim) doar când ești depășit – niciodată sub minimul tău. Minimul nu e vizibil nimănui.</p>
        <label className="field"><span className="field-label">Prețul meu minim (EUR)</span>
          <input inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value.replace(/[^\d]/g, ''))} placeholder={maxBid ? `ex. ${Math.max(10, Math.round(maxBid * 0.9))}` : 'ex. 800'} />
        </label>
        <button className="btn wide">{proxy ? 'Actualizează minimul' : 'Activează licitarea automată'}</button>
        {proxy && <button type="button" className="btn small danger wide" onClick={onCancel}>Oprește licitarea automată</button>}
      </form>
    </details>
  );
}

function BidForm({ l, ins, myBid, maxBid, onSubmit, onWithdraw }) {
  const [price, setPrice] = useState(myBid && ['activa', 'contraoferta'].includes(myBid.status) ? String(myBid.price) : (maxBid != null ? String(maxBid) : ins ? String(ins.suggested) : ''));
  const [note, setNote] = useState('');
  const km = l.distanceKm;
  const n = Number(price);
  const cmp = compareToMarket(n, km, ins);
  return (
    <form id="bid-form" className="bid-form" onSubmit={(e) => { e.preventDefault(); onSubmit(price, note); }}>
      <label className="field"><span className="field-label">{myBid ? 'Actualizează oferta (EUR, total all-in)' : 'Oferta ta (EUR, total all-in)'}</span>
        <input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d]/g, ''))} placeholder="ex. 950" aria-describedby="bid-help" />
      </label>
      <p id="bid-help" className="hint">
        {maxBid != null && <>Maxim <b>{money(maxBid)}</b> (cea mai bună − pasul minim). </>}
        {n > 0 && km ? <>= <b className="num">{(n / km).toFixed(2)} €/km</b>{cmp && <> · <em className={`cmp ${cmp}`}>{CMP[cmp]}</em></>}</> : null}
      </p>
      <label className="field"><span className="field-label">Mesaj (opțional)</span><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="ex. pot încărca mâine dimineață" /></label>
      <button className="btn primary wide lg">{myBid ? 'Actualizează oferta' : 'Trimite oferta'}</button>
      {onWithdraw && <button type="button" className="btn small danger wide" onClick={onWithdraw}>Retrage oferta</button>}
      <p className="hint">Oferta e fermă: dacă expeditorul o acceptă, cursa îți este atribuită.</p>
    </form>
  );
}

function RatingForm({ target, onSubmit }) {
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState('');
  return (
    <form className="rating-form" onSubmit={(e) => { e.preventDefault(); onSubmit(stars, comment); }}>
      <p><b>Evaluează {target?.name}</b></p>
      <div className="star-pick" role="radiogroup" aria-label="Număr de stele">{[1, 2, 3, 4, 5].map((s) => <button type="button" key={s} className={s <= stars ? 'on' : ''} onClick={() => setStars(s)} aria-label={`${s} stele`} aria-checked={s === stars} role="radio"><Star className="ico" fill={s <= stars ? 'currentColor' : 'none'} /></button>)}</div>
      <input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Cum a decurs colaborarea?" aria-label="Comentariu" />
      <button className="btn primary wide">Trimite evaluarea</button>
    </form>
  );
}
