import { useCallback, useEffect, useState } from 'react';
import * as api from '../data/api';
import { countryName, vehicleLabel } from '../data/constants';
import { perKm, compareToMarket } from '../data/market';
import { fmtDate, hasVal, orUnspec, telHref, waHref } from '../utils';
import { Badges, priceText } from './ListingCard';
import { BID_STATUS, Countdown, STATUS_LABEL, StatusChip, Stars, VerifyBadges, fmtDateTime, money, timeAgo } from './ui';

const Row = ({ k, v }) => (v === '' || v == null ? null : <div className="drow"><dt>{k}</dt><dd>{v}</dd></div>);
const place = (city, c) => { const n = orUnspec(city); return c ? `${n} (${countryName(c)})` : n; };
const STEPS = ['activ', 'atribuit', 'in_tranzit', 'livrat'];

export default function LoadDetail({ id, session, go, onChanged, say }) {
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
    setIns(x.distanceKm ? await api.laneInsights({ fromCity: x.fromCity, toCity: x.toCity, fromCountry: x.fromCountry, toCountry: x.toCountry, vehicleType: x.vehicleType, distanceKm: x.distanceKm }) : null);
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
    try { await fn(); say(okMsg); await reload(); onChanged(); }
    catch (e) { say('⚠️ ' + e.message); }
  };

  if (missing) return <div className="card empty">Anunțul nu mai există. <button className="link" onClick={() => go('loads')}>Înapoi la încărcături</button></div>;
  if (!l) return <p className="muted">Se încarcă…</p>;

  const km = l.distanceKm;
  const shipper = companies[l.shipperId];
  const carrier = companies[l.carrierId];
  const contactOnly = l.bidMode === 'contact' || l.source === 'facebook' || !l.shipperId;
  const isOwner = session.role === 'shipper' && l.shipperId === session.companyId;
  const isAssigned = session.role === 'carrier' && l.carrierId === session.companyId;
  const open = api.biddingOpen(l);
  const bookable = api.canBookNow(l);
  const isAuction = String(l.bidMode).includes('licitatie');
  const sealed = l.auctionVisibility === 'sealed';
  const maxBid = api.maxAllowedBid(l);
  const myBid = bids.find((b) => b.carrierId === session.companyId && b.status !== 'retrasa');
  const stepIdx = STEPS.indexOf(l.status);
  const histAt = (st) => (l.statusHistory || []).find((h) => h.status === st)?.at;

  return (
    <section className="detail-page">
      <button className="link back" onClick={() => go('loads')}>← Înapoi la încărcături</button>
      <div className="detail-head card">
        <div className="kind-tag">Încărcare {l.id.startsWith('demo') ? '' : `#${l.id.slice(0, 6)}`}</div>
        <h1>{orUnspec(l.fromCity)} → {orUnspec(l.toCity || countryName(l.toCountry))}</h1>
        <div className="meta big">
          {km ? <span>🛣️ {km} km (estimat)</span> : <span>🛣️ distanță nespecificată</span>}
          <span>📅 {fmtDate(l.loadDate)}{l.unloadDate ? ` → ${fmtDate(l.unloadDate)}` : ''}</span>
          <span>🚚 {vehicleLabel(l.vehicleType)}</span>
          <span>⚖️ {hasVal(l.weight) ? `${l.weight} t` : 'nespecificat'}</span>
        </div>
        <div className="badges"><StatusChip l={l} /><Badges l={l} /></div>
      </div>

      <div className="detail-grid">
        <div className="detail-main">
          {!contactOnly && (
            <div className="card">
              <h2>Status cursă</h2>
              <ol className="timeline">
                {STEPS.map((st, i) => (
                  <li key={st} className={i <= stepIdx ? 'done' : ''}>
                    <span className="dot">{i < stepIdx || l.status === 'livrat' ? '✔' : i + 1}</span>
                    <span><b>{st === 'activ' ? (isAuction ? 'Publicat / licitație' : 'Publicat') : STATUS_LABEL[st]}</b>{histAt(st) && <small>{fmtDateTime(histAt(st))}</small>}</span>
                  </li>
                ))}
              </ol>
              {l.status === 'anulat' && <div className="alert error-alert">Încărcarea a fost anulată de expeditor.</div>}
            </div>
          )}

          <div className="card">
            <h2>Detalii încărcare</h2>
            <dl className="details">
              <Row k="Încărcare" v={`${place(l.fromCity, l.fromCountry)} · ${fmtDate(l.loadDate)}${l.loadWindow ? ' · ' + l.loadWindow : ''}`} />
              <Row k="Descărcare" v={`${place(l.toCity, l.toCountry)}${l.unloadDate ? ' · ' + fmtDate(l.unloadDate) : ''}${l.unloadWindow ? ' · ' + l.unloadWindow : ''}`} />
              <Row k="Greutate" v={hasVal(l.weight) ? `${l.weight} t` : 'nespecificat'} />
              <Row k="Paleți" v={l.pallets} />
              <Row k="Volum" v={l.volume ? `${l.volume} m³` : ''} />
              <Row k="Vehicul necesar" v={vehicleLabel(l.vehicleType)} />
              <Row k={contactOnly ? 'Preț' : 'Buget orientativ'} v={l.price ? `${money(l.price)}${km ? ` · ${perKm(l.price, km).toFixed(2)} €/km` : ''}` : 'Negociabil'} />
              {!contactOnly && <Row k="Termen de plată" v={l.paymentTerms ? `${l.paymentTerms} zile de la primirea CMR-ului${Number(l.paymentTerms) <= 7 ? ' (plată rapidă)' : ''}` : 'nespecificat'} />}
              <Row k="Observații" v={l.source === 'facebook' ? '' : l.notes} />
            </dl>
          </div>

          {ins && (
            <div className="card insight">
              <h2>📈 Tarif mediu pe rută</h2>
              <div className="insight-row">
                <div><b>{ins.avgPerKm.toFixed(2)} €/km</b><span>media pieței</span></div>
                <div><b>{ins.minPerKm.toFixed(2)}–{ins.maxPerKm.toFixed(2)}</b><span>interval €/km</span></div>
                <div><b>{money(ins.suggested)}</b><span>preț estimat pentru {km} km</span></div>
              </div>
              <p className="hint">Bază: {ins.basis}{ins.n ? `, ${ins.n} curse în ultimele 30 de zile (date demo)` : ''}. Tarif all-in (fără TVA), inclusiv combustibil și taxe de drum.</p>
            </div>
          )}

          {!contactOnly && (
            <div className="card">
              <h2>Întrebări și mesaje ({msgs.length})</h2>
              {msgs.length === 0 && <p className="muted">Nicio întrebare încă.</p>}
              <div className="msgs">
                {msgs.map((m) => (
                  <div key={m.id} className={`msg${m.companyId === l.shipperId ? ' from-shipper' : ''}`}>
                    <b>{companies[m.companyId]?.name || 'Firmă'}</b>{m.companyId === l.shipperId && <span className="badge mine">expeditor</span>} <small className="muted">{timeAgo(m.createdAt)}</small>
                    <p>{m.text}</p>
                  </div>
                ))}
              </div>
              {!session.companyId && session.live && <p className="hint">Întrebările sunt vizibile firmelor înregistrate. <button className="link" onClick={() => go('account')}>Intră în cont</button></p>}
              {(session.companyId || !session.live) && <form className="msg-form" onSubmit={(e) => { e.preventDefault(); const t = e.target.elements.msg.value; act(() => api.sendMessage(l.id, t), 'Mesaj trimis'); e.target.reset(); }}>
                <input name="msg" placeholder={`Scrie ca ${companies[session.companyId]?.name}…`} />
                <button className="btn">Trimite</button>
              </form>}
              <p className="hint">Nu publica telefonul înainte de atribuire; datele de contact se deschid automat după rezervare.</p>
            </div>
          )}

          {l.source === 'facebook' && (
            <div className="card fb-source">
              <div><strong>Sursă:</strong> {l.sourceGroup ? `grupul „${l.sourceGroup}”` : 'Facebook'}{l.sourceAuthor ? ` · ${l.sourceAuthor}` : ''}</div>
              {l.sourceUrl && <a href={l.sourceUrl} target="_blank" rel="noopener noreferrer">Vezi postarea originală ↗</a>}
              {(l.sourceText || l.notes) && <details open><summary>Text original</summary><p>{l.sourceText || l.notes}</p></details>}
              <p className="hint">Anunț preluat din Facebook: nu acceptă oferte online. Detaliile au fost extrase automat – verifică-le în postarea originală.</p>
            </div>
          )}
        </div>

        <aside className="detail-side">
          {contactOnly ? (
            <div className="card">
              <h2>Contact</h2>
              <p className="muted">Acest anunț nu are licitație: contactezi direct expeditorul.</p>
              <div className="contact">
                <div className="contact-name">👤 {orUnspec(l.contactName)}{hasVal(l.phone) && <span className="phone-text">{l.phone}</span>}</div>
                <div className="contact-btns">
                  {hasVal(l.phone) ? (<>
                    <a className="btn primary" href={telHref(l.phone)}>📞 Sună</a>
                    <a className="btn wa" href={waHref(l.phone, `Bună ziua, mă interesează încărcarea ${l.fromCity} → ${l.toCity} (Bursa Transport).`)} target="_blank" rel="noopener noreferrer">💬 WhatsApp</a>
                  </>) : l.sourceUrl ? <a className="btn primary fb-contact" href={l.sourceUrl} target="_blank" rel="noopener noreferrer">💬 Contact prin Facebook</a> : <span className="muted">Telefon nespecificat</span>}
                </div>
              </div>
            </div>
          ) : (
            <>
              {l.status === 'activ' && (
                <div className="card auction">
                  {isAuction && <div className="auction-top"><span>Termen licitație</span><Countdown iso={l.bidDeadline} /><small className="muted">{fmtDateTime(l.bidDeadline)}{l.extensions ? ` · prelungită de ${l.extensions}× (anti-sniping)` : ''}</small></div>}
                  {isAuction && (
                    <p className="auction-rules hint">
                      {sealed ? '🔒 Licitație confidențială: fiecare transportator își vede doar oferta proprie; expeditorul le vede pe toate.' : '📉 Licitație inversă publică: câștigă prețul cel mai mic.'}
                      {' '}Pas minim {money(l.minDecrement)}. O ofertă în ultimul minut prelungește termenul cu 60 s.
                      {l.autoAward ? ' La închidere, cea mai mică ofertă e atribuită automat.' : ' La închidere, expeditorul alege oferta.'}
                      {rt === 'SUBSCRIBED' && <span className="rt-live" title="Actualizări în timp real active"> ● live</span>}
                    </p>
                  )}
                  <div className="auction-stats">
                    {isAuction && <div><b>{bids.length ? bids.filter((b) => b.status !== 'retrasa').length : (l.bidCount || 0)}</b><span>oferte</span></div>}
                    {isAuction && <div><b>{sealed && !isOwner ? '🔒' : (() => { const a = bids.filter((b) => ['activa', 'contraoferta'].includes(b.status)); return a.length ? money(Math.min(...a.map((b) => b.price))) : l.bestBid ? money(l.bestBid) : '—'; })()}</b><span>{sealed && !isOwner ? 'ascunsă' : 'cea mai bună'}</span></div>}
                    {l.bookNowPrice && String(l.bidMode).includes('fix') && <div><b>{money(l.bookNowPrice)}</b><span>Rezervă acum</span></div>}
                  </div>

                  {session.role === 'carrier' && !isOwner && (
                    <>
                      {bookable && (
                        <button className="btn book-btn" onClick={() => window.confirm(`Rezervi încărcarea la ${money(l.bookNowPrice)}? Rezervarea este fermă.`) && act(() => api.bookNow(l.id), 'Încărcare rezervată ✔ Contactul expeditorului este acum vizibil.')}>
                          ⚡ Rezervă acum la {money(l.bookNowPrice)}{km ? <small> · {perKm(l.bookNowPrice, km).toFixed(2)} €/km</small> : null}
                        </button>
                      )}
                      {myBid && myBid.status === 'contraoferta' && (
                        <div className="alert warn-alert counter">
                          <span>Expeditorul îți propune <b>{money(myBid.counterPrice)}</b> (oferta ta: {money(myBid.price)}).</span>
                          <span className="btns">
                            <button className="btn small primary" onClick={() => act(() => api.acceptCounter(myBid.id), 'Contraofertă acceptată – cursa îți este atribuită ✔')}>Accept</button>
                            <button className="btn small" onClick={() => act(() => api.declineBid(myBid.id), 'Contraofertă refuzată; oferta ta rămâne activă')}>Refuz</button>
                          </span>
                        </div>
                      )}
                      {open && !sealed && <ProxyForm proxy={proxy} maxBid={maxBid} onSet={(v) => act(() => api.setProxyBid(l.id, v), 'Licitare automată activă ✔')} onCancel={() => act(() => api.cancelProxyBid(l.id), 'Licitare automată oprită')} />}
                      {open ? <BidForm l={l} ins={ins} myBid={myBid} maxBid={maxBid} onSubmit={(price, note) => act(() => api.placeBid(l.id, { price, note }), myBid ? 'Oferta a fost actualizată' : 'Oferta a fost trimisă ✔')} onWithdraw={myBid && ['activa', 'contraoferta'].includes(myBid.status) ? () => act(() => api.withdrawBid(myBid.id), 'Oferta a fost retrasă') : null} />
                        : isAuction && <p className="muted">Licitația s-a încheiat; expeditorul alege o ofertă.{myBid ? ` Oferta ta: ${money(myBid.price)}.` : ''}</p>}
                    </>
                  )}
                  {session.role === 'shipper' && !isOwner && <p className="hint">{session.canSwitch ? 'Ești în rolul „Expeditor”. Comută pe „Transportator” (sus) ca să licitezi sau să rezervi.' : 'Firma ta este înregistrată ca expeditor: doar transportatorii pot licita sau rezerva.'}</p>}
                  {session.live && !session.role && (
                    <div className="guest-cta">
                      <p className="hint">{session.loggedIn ? 'Înregistrează-ți firma ca transportator ca să licitezi sau să rezervi.' : 'Intră în cont (gratuit) ca să licitezi sau să rezervi această încărcare.'}</p>
                      <button className="btn primary wide" onClick={() => go('account')}>{session.loggedIn ? 'Înregistrează firma' : 'Intră în cont ca să licitezi'}</button>
                    </div>
                  )}
                  {isOwner && (
                    <div className="owner-tools">
                      <p className="hint">Ești expeditorul acestei încărcări: alege o ofertă, fă o contraofertă sau așteaptă o rezervare la preț fix.{isAuction && !open ? ' Licitația s-a încheiat – poți accepta în continuare una dintre oferte.' : ''}</p>
                      <button className="btn small danger" onClick={() => window.confirm('Anulezi încărcarea?') && act(() => api.setLoadStatus(l.id, 'anulat'), 'Încărcare anulată')}>Anulează încărcarea</button>
                    </div>
                  )}
                </div>
              )}

              {l.status !== 'activ' && l.status !== 'anulat' && (
                <div className="card awarded">
                  <h2>Atribuit</h2>
                  <p>Transportator: <button className="link" onClick={() => go('company', carrier?.id)}>{carrier?.name}</button></p>
                  <p className="price-line">{money(l.finalPrice)}{km ? <small> · {perKm(l.finalPrice, km).toFixed(2)} €/km</small> : null}</p>
                  {ins && <p className="hint">Față de media pieței: {{ sub: 'sub medie', in: 'în medie', peste: 'peste medie' }[compareToMarket(l.finalPrice, km, ins)]}</p>}
                  {(isOwner || isAssigned) && (
                    <div className="contact">
                      <div className="contact-name">Contact {isOwner ? 'transportator' : 'expeditor'}: {(isOwner ? carrier : shipper)?.contactName} <span className="phone-text">{(isOwner ? carrier : shipper)?.phone}</span></div>
                      <div className="contact-btns">
                        <a className="btn" href={telHref((isOwner ? carrier : shipper)?.phone)}>📞 Sună</a>
                        <a className="btn wa" href={waHref((isOwner ? carrier : shipper)?.phone)} target="_blank" rel="noopener noreferrer">💬 WhatsApp</a>
                      </div>
                    </div>
                  )}
                  {(isOwner || isAssigned) && l.status === 'atribuit' && <button className="btn primary wide" onClick={() => act(() => api.setLoadStatus(l.id, 'in_tranzit'), 'Status: În tranzit')}>🚚 Marfa a fost încărcată → În tranzit</button>}
                  {(isOwner || isAssigned) && l.status === 'in_tranzit' && <button className="btn primary wide" onClick={() => act(() => api.setLoadStatus(l.id, 'livrat'), 'Status: Livrat ✔')}>📦 Marfa a fost livrată → Livrat</button>}
                  {(isOwner || isAssigned) && l.status === 'livrat' && (myRating
                    ? <p className="hint">Ai evaluat: {'★'.repeat(myRating.stars)} „{myRating.comment}”</p>
                    : <RatingForm target={isOwner ? carrier : shipper} onSubmit={(stars, comment) => act(() => api.rateCounterparty(l.id, { stars, comment }), 'Mulțumim pentru evaluare ✔')} />)}
                  {!isOwner && !isAssigned && <p className="hint">Încărcarea nu mai este disponibilă.</p>}
                </div>
              )}

              {isAuction && session.loggedIn && events.length > 0 && (
                <div className="card">
                  <h2>Istoric oferte</h2>
                  <p className="hint">Jurnal imuabil, scris de server la fiecare ofertă (nu poate fi modificat sau șters).{sealed && !isOwner ? ' La licitația confidențială vezi doar evenimentele tale.' : ''}</p>
                  <ol className="bid-history">
                    {events.slice(0, 40).map((e) => (
                      <li key={e.id}>
                        <small className="muted">{fmtDateTime(e.at)}</small> <b>{companies[e.carrierId]?.name || 'Transportator'}</b> · {EVENT_LABEL[e.event] || e.event}
                        {e.price != null && <> · {money(e.price)}</>}{e.source === 'proxy' && <span className="badge"> automat</span>}
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {isAuction && (
                <div className="card">
                  <h2>Oferte ({bids.filter((b) => b.status !== 'retrasa').length})</h2>
                  {sealed && !isOwner && session.role === 'carrier' && !session.isAdmin && <p className="hint">🔒 Confidențială: vezi doar oferta ta.</p>}{sealed && session.isAdmin && !isOwner && <p className="hint">🔒 Confidențială – vezi toate ofertele pentru că ești administrator.</p>}
                  {bids.length === 0 && <p className="muted">Nicio ofertă încă.</p>}
                  <div className="bids">
                    {bids.filter((b) => b.status !== 'retrasa').map((b) => {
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
                            {km && <span>{perKm(b.price, km).toFixed(2)} €/km{cmp && <em className={`cmp ${cmp}`}> · {{ sub: 'sub piață', in: 'în piață', peste: 'peste piață' }[cmp]}</em>}</span>}
                            <span className="muted">{timeAgo(b.createdAt)}</span>
                          </div>
                          <VerifyBadges c={c} />
                          {b.note && <p className="bid-note">„{b.note}”</p>}
                          <div className="bid-foot">
                            <span className={`bid-status ${b.status}`}>{BID_STATUS[b.status]}{b.status === 'contraoferta' ? `: ${money(b.counterPrice)}` : ''}{b.bookNow ? ' · Rezervă acum' : ''}</span>
                            {isOwner && l.status === 'activ' && ['activa', 'contraoferta'].includes(b.status) && (
                              <span className="btns">
                                <button className="btn small primary" onClick={() => window.confirm(`Accepți oferta ${c?.name} de ${money(b.price)}? Încărcarea va fi atribuită.`) && act(() => api.acceptBid(b.id), 'Ofertă acceptată – încărcarea este Atribuită ✔')}>Acceptă</button>
                                <button className="btn small" onClick={() => { const v = window.prompt('Contraofertă (EUR):', String(Math.round(b.price * 0.95 / 10) * 10)); if (v) act(() => api.counterBid(b.id, v), 'Contraofertă trimisă'); }}>Contraofertă</button>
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

              {shipper && (
                <div className="card company-mini">
                  <div className="kind-tag">Expeditor</div>
                  <button className="link big" onClick={() => go('company', shipper.id)}>{shipper.name}</button>
                  <div><Stars value={shipper.ratingAvg} count={shipper.ratingCount} /></div>
                  <VerifyBadges c={shipper} />
                  <div className="mini-stats">
                    {shipper.daysToPay != null && <span>💶 Plătește în medie în <b>{shipper.daysToPay} zile</b></span>}
                    {shipper.creditScore != null && <span>📊 Scor credit <b>{shipper.creditScore}/100</b></span>}
                    <span>✅ {shipper.completed} curse finalizate</span>
                  </div>
                </div>
              )}
            </>
          )}
        </aside>
      </div>
    </section>
  );
}

const EVENT_LABEL = { placed: 'ofertă nouă', updated: 'a actualizat oferta', withdrawn: 'a retras oferta', countered: 'contraofertă expeditor', counter_declined: 'a refuzat contraoferta', accepted: 'acceptată', rejected: 'respinsă', book_now: 'Rezervă acum' };

function ProxyForm({ proxy, maxBid, onSet, onCancel }) {
  const [min, setMin] = useState(proxy ? String(proxy.minPrice) : '');
  return (
    <details className="proxy-form" open={!!proxy}>
      <summary>🤖 Licitare automată {proxy ? <b>activă · minim {money(proxy.minPrice)}</b> : '(proxy)'}</summary>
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
  const [price, setPrice] = useState(myBid && ['activa', 'contraoferta'].includes(myBid.status) ? String(myBid.price) : (ins ? String(ins.suggested) : ''));
  const [note, setNote] = useState('');
  const km = l.distanceKm;
  const n = Number(price);
  const cmp = compareToMarket(n, km, ins);
  return (
    <form className="bid-form" onSubmit={(e) => { e.preventDefault(); onSubmit(price, note); }}>
      <label className="field"><span className="field-label">{myBid ? 'Actualizează oferta (EUR, total all-in)' : 'Oferta ta (EUR, total all-in)'}</span>
        <input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d]/g, ''))} placeholder="ex. 950" />
      </label>
      {maxBid != null && <p className="hint">Oferta trebuie să fie de cel mult <b>{money(maxBid)}</b> (cea mai bună − pasul minim).</p>}
      {n > 0 && km ? <p className="hint">= <b>{(n / km).toFixed(2)} €/km</b>{cmp && <> · <em className={`cmp ${cmp}`}>{{ sub: 'sub media pieței', in: 'în media pieței', peste: 'peste media pieței' }[cmp]}</em></>}</p> : null}
      <label className="field"><span className="field-label">Mesaj (opțional)</span><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="ex. pot încărca mâine dimineață" /></label>
      <button className="btn primary wide">{myBid ? 'Actualizează oferta' : 'Trimite oferta'}</button>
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
      <div className="star-pick">{[1, 2, 3, 4, 5].map((s) => <button type="button" key={s} className={s <= stars ? 'on' : ''} onClick={() => setStars(s)} aria-label={`${s} stele`}>★</button>)}</div>
      <input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Cum a decurs colaborarea?" />
      <button className="btn primary wide">Trimite evaluarea</button>
    </form>
  );
}
