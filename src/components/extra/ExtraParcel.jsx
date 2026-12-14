// CargoExtra – detaliul unui colet: negociere (ofertă, contraofertă, acceptare, refuz), comanda de transport
// (confirmare, PIN la preluare/livrare, anulare, incident, rating) și mesageria cu șoferul.
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Bike, Briefcase, Calendar, Clock, Copy, FileText, Gift, Hammer, MapPin, MessageCircle, Package, Route as RouteIcon, Send, Shirt, Smartphone, Wrench } from 'lucide-react';
import * as api from '../../data/api';
import { EmptyState, Skeleton, money, timeAgo } from '../ui';
import { useDialog } from '../Dialog';
import { Field, LegalNote, OrderStatus, ParcelStatus, PriceSplit, ProfileLink, fmtDate, fmtDT, nav, parcelLabel, routeLabel } from './bits';
import { CLIENT_CRITERIA, DRIVER_CRITERIA, INCIDENT_KINDS, TERMS_LABELS, categoryLabel, handoverCombo, handoverLabel, incidentKindLabel, incidentStatusLabel, isParcelExpired, validateRepost } from '../../data/extra/constants';
import { CANCEL_POLICY, OFFER_STATUS, TIMELINE, offerActions, offerPrice, orderActions, orderStatusLabel } from '../../data/extra/status';
import { splitPrice } from '../../data/extra/pricing';
import { ROAD_FACTOR, estimateDurationMin, fmtDuration, haversineKm } from '../../data/extra/geometry';
import { matchRoutes } from '../../data/extra/matching';

const ExtraMap = lazy(() => import('./ExtraMap'));

export default function ExtraParcel({ id, session, act, cfg, say, parcels, routes, reload: reloadAll }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    // vizitatorii neautentificați văd doar datele publice (view-ul extra_parcels_public)
    if (!session.loggedIn) { setD({ parcel: (parcels || []).find((x) => x.id === id) || null }); return; }
    try { setD((await api.extraParcelDetail(id)) || {}); setErr(''); } catch (e) { setErr(e.message); setD({}); }
  }, [id, session.loggedIn, parcels]);
  useEffect(() => { load(); }, [load]);
  const refresh = useCallback(async () => { await Promise.all([load(), reloadAll()]); }, [load, reloadAll]);
  if (!d) return <div className="card"><Skeleton rows={6} /></div>;
  const p = d.parcel || (d.id ? d : null);
  if (!p) return <div className="card narrow"><EmptyState icon={Package} title={err || 'Coletul nu mai este disponibil'} action={<button className="btn" onClick={() => nav('')}>Înapoi la CargoExtra</button>} /></div>;

  const uid = session.uid;
  const isSender = p.senderUser === uid;
  const order = (d.order && d.order.status !== 'anulat' ? d.order : null) || (act?.orders || []).find((o) => o.parcelId === p.id && o.status !== 'anulat') || null;
  const isDriver = !!order && order.driverUser === uid;
  const offers = d.offers || d.myOffers || [];
  const myOffer = !isSender ? offers.find((o) => o.driverUser === uid && ['activa', 'contraoferta'].includes(o.status)) : null;
  const priv = d.private || d.privateData || order?.private || null;
  const secrets = d.secrets || order?.secrets || null;
  const incidents = (act?.incidents || []).filter((i) => order && i.orderId === order.id);
  const ratings = (act?.ratings || []).filter((r) => order && r.orderId === order.id);
  const orderView = order && { ...order, myRating: ratings.find((r) => r.raterUser === uid) || null };
  const ctx = { p, order, session, say, refresh, cfg };

  return (
    <>
      <ParcelHeader p={p} isSender={isSender} />
      {isSender && isParcelExpired(p) && <ExpiredBanner p={p} say={say} refresh={refresh} />}
      <section className="card">
        <div className="card-head"><h2>{parcelLabel(p)}</h2><span className="right"><span className="badge">{p.code || 'cod nespecificat'}</span><ParcelStatus s={p.status} /></span></div>
        <div className="stat-rows">
          <div><span>Disponibil</span><b>{fmtDate(p.availableFrom)} – termen {fmtDate(p.deliverBy)}</b></div>
          <div><span>Obiect</span><b>{categoryLabel(p.category)}{p.fragile ? ' · fragil' : ''}</b></div>
          <div><span>Greutate / dimensiuni</span><b>{+p.weightKg} kg · {p.lengthCm}×{p.widthCm}×{p.heightCm} cm</b></div>
          <div><span>Predare</span><b>{handoverCombo(p.pickupMode, p.deliveryMode)}{p.meetingFlexible ? ' · loc flexibil' : ''}</b></div>
          <div><span>Buget</span><b>{money(p.budgetEur)}</b></div>
          {p.declaredValueEur != null && <div><span>Valoare declarată</span><b>{money(p.declaredValueEur)}</b></div>}
        </div>
        {p.description ? <p><b>Conținut declarat:</b> {p.description}</p> : <p className="hint">Descrierea conținutului e vizibilă după autentificare.</p>}
        {priv && (isSender || isDriver) && (
          <div className="alert info-alert"><span>
            {priv.pickupAddress && <>Preluare: <b>{priv.pickupAddress}</b><br /></>}
            {priv.deliveryAddress && <>Livrare: <b>{priv.deliveryAddress}</b><br /></>}
            Destinatar: <b>{priv.recipientName || 'nespecificat'}</b>{priv.recipientPhone ? ` · ${priv.recipientPhone}` : ''}
            {isDriver && <><br /><span className="small">Date personale – folosește-le doar pentru acest transport (GDPR).</span></>}
          </span></div>
        )}
        {p.fromLat != null && <Suspense fallback={<div className="map" />}><ExtraMap parcels={[{ id: p.id, from: [+p.fromLat, +p.fromLon], to: [+p.toLat, +p.toLon], label: parcelLabel(p), compatible: true }]} /></Suspense>}
        {isSender && ['publicat', 'oferta_primita'].includes(p.status) && <CancelParcel p={p} say={say} refresh={refresh} />}
      </section>

      {order && (isSender || isDriver || session.isAdmin) && <OrderPanel {...ctx} order={orderView} incidents={incidents} received={ratings.filter((r) => r.rateeUser === uid)} role={isDriver ? 'sofer' : 'client'} secrets={isSender ? secrets : null} />}
      {isSender && !order && ['publicat', 'oferta_primita'].includes(p.status) && !offers.length && <NoOffersYet p={p} routes={routes} session={session} cfg={cfg} say={say} />}
      {isSender && !order && <SenderOffers offers={offers} {...ctx} />}
      {!isSender && !order && session.loggedIn && <DriverOffer myOffer={myOffer} act={act} {...ctx} />}
      {!session.loggedIn && <section className="card"><EmptyState icon={Package} title="Intră în cont ca să trimiți o ofertă pentru acest colet." /></section>}
      {session.loggedIn && (isSender || myOffer || isDriver) && <Threads p={p} isSender={isSender} offers={offers} order={order} session={session} say={say} />}
    </>
  );
}

const CAT_ICON = { documente: FileText, haine: Shirt, bagaje: Briefcase, cadouri: Gift, piese_auto: Wrench, biciclete: Bike, electronice: Smartphone, scule: Hammer };

function ParcelHeader({ p, isSender }) {
  const Icon = CAT_ICON[p.category] || Package;
  const hasCoords = [p.fromLat, p.fromLon, p.toLat, p.toLon].every((v) => v != null && Number.isFinite(+v));
  const km = hasCoords ? Math.round(haversineKm([+p.fromLat, +p.fromLon], [+p.toLat, +p.toLon]) * ROAD_FACTOR) : null;
  const dur = estimateDurationMin(km);
  return (
    <section className="card cx-ph">
      <div className="cx-ph-top">
        <span className="cx-ph-ico" aria-hidden><Icon /></span>
        <span className="cx-ph-title"><b>{categoryLabel(p.category)}</b><span className="muted small">1 colet · {p.weightKg != null ? `${+p.weightKg} kg` : 'greutate nespecificată'}</span></span>
        <span className={`badge ${isSender ? 'mine' : ''}`}>{isSender ? 'Client' : 'Șofer'}</span>
      </div>
      <ol className="cx-ph-route" aria-label="Traseul coletului">
        <li><b>{p.fromCity || 'nespecificat'}</b><span className="muted small">{p.fromCountry || 'nespecificat'}</span></li>
        <li><b>{p.toCity || 'nespecificat'}</b><span className="muted small">{p.toCountry || 'nespecificat'}</span></li>
      </ol>
      <div className="cx-ph-chips">
        <span className="cx-pp-chip"><Calendar className="ico-sm" aria-hidden /> {fmtDate(p.availableFrom)} – {fmtDate(p.deliverBy)}</span>
        <span className="cx-pp-chip"><RouteIcon className="ico-sm" aria-hidden /> {km != null ? `~${km} km` : 'nespecificat'} Distanță</span>
        <span className="cx-pp-chip"><Clock className="ico-sm" aria-hidden /> {fmtDuration(dur)} Durată estimată</span>
      </div>
    </section>
  );
}

function ExpiredBanner({ p, say, refresh }) {
  const dialog = useDialog();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(new Date().toISOString().slice(0, 10));
  const [by, setBy] = useState('');
  const [busy, setBusy] = useState(false);
  const repost = async () => {
    const e = validateRepost(from, by);
    if (e) { say(e, 'err'); return; }
    setBusy(true);
    try { await api.extraRepostParcel(p.id, from, by); say('Cererea a fost repostată', 'ok'); setOpen(false); await refresh(); } catch (er) { say(er.message, 'err'); }
    setBusy(false);
  };
  const solved = async () => {
    if (!(await dialog.confirm({ title: 'Marchezi cererea ca rezolvată?', message: 'Cererea nu va mai apărea în căutări, iar ofertele deschise expiră.', confirmLabel: 'Am rezolvat' }))) return;
    setBusy(true);
    try { await api.extraCancelParcel(p.id); say('Cererea a fost marcată ca rezolvată', 'ok'); await refresh(); } catch (er) { say(er.message, 'err'); }
    setBusy(false);
  };
  return (
    <section className="card cx-expired" role="alert">
      <h2>Mai este valabilă cererea ta?</h2>
      <p>Data cerută a trecut. Dacă încă ai nevoie de transport, repostează cu noile date; dacă nu, marchează cererea ca rezolvată.</p>
      {open && (
        <div className="form-grid">
          <Field label="Disponibil de la"><input type="date" value={from} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="Termen de livrare"><input type="date" value={by} min={from} onChange={(e) => setBy(e.target.value)} /></Field>
        </div>
      )}
      <div className="row wrap cx-actions">
        {open
          ? <><button className="btn primary" disabled={busy} onClick={repost}>Repostează cu aceste date</button><button className="btn" disabled={busy} onClick={() => setOpen(false)}>Renunță</button></>
          : <button className="btn primary" disabled={busy} onClick={() => setOpen(true)}>Repostează</button>}
        <button className="btn" disabled={busy} onClick={solved}>Am rezolvat</button>
      </div>
    </section>
  );
}

function NoOffersYet({ p, routes, session, cfg, say }) {
  const [chat, setChat] = useState(null); // userId-ul șoferului cu firul deschis
  const rows = useMemo(() => {
    const active = (routes || []).filter((r) => r.driverUser && r.driverUser !== session.uid && (!r.status || r.status === 'activ'));
    return matchRoutes(p, active, { commission: api.extraCommission(cfg) }).slice(0, 10);
  }, [p, routes, session.uid, cfg]);
  if (!rows.length) return null;
  return (
    <section className="card">
      <div className="card-head"><h2>Încă nu ai primit oferte</h2><span className="right"><span className="badge">{rows.length}</span></span></div>
      <p className="muted small">Nu mai aștepta: scrie direct șoferilor care au trasee active pe direcția ta.</p>
      <ul className="cx-list">{rows.map(({ route: r, m }) => (
        <li key={r.id} className="cx-item static">
          <span className="cx-item-main">
            <b><ProfileLink userId={r.driverUser} name={r.driverName} /></b>
            <span className="small">Traseu {r.fromCity || 'nespecificat'} → {r.toCity || 'nespecificat'} · abatere ~{Math.round(m.detourKm ?? 0)} km</span>
          </span>
          <span className="cx-item-side"><button className="btn small cx-round" aria-label={`Scrie șoferului ${r.driverName || ''}`} onClick={() => setChat(chat === r.driverUser ? null : r.driverUser)}><MessageCircle className="ico-sm" aria-hidden /></button></span>
        </li>
      ))}</ul>
      {chat && <Thread key={chat} parcelId={p.id} driver={chat} session={session} say={say} />}
    </section>
  );
}

function CancelParcel({ p, say, refresh }) {
  const dialog = useDialog();
  const go = async () => {
    if (!(await dialog.confirm({ title: 'Retragi coletul?', message: 'Ofertele deschise expiră, iar coletul nu mai apare în căutări.', confirmLabel: 'Retrage coletul', tone: 'danger' }))) return;
    try { await api.extraCancelParcel(p.id); say('Coletul a fost retras', 'ok'); await refresh(); } catch (e) { say(e.message, 'err'); }
  };
  return <div className="cx-actions"><button className="btn small danger" onClick={go}>Retrage coletul</button></div>;
}

function useAction(say, refresh) {
  const [busy, setBusy] = useState(false);
  const run = (fn, ok) => async () => { setBusy(true); try { await fn(); if (ok) say(ok, 'ok'); await refresh(); } catch (e) { say(e.message, 'err'); } setBusy(false); };
  return [busy, run];
}

function OfferActions({ o, role, say, refresh }) {
  const [busy, run] = useAction(say, refresh);
  const [counter, setCounter] = useState('');
  const acts = offerActions(o, role);
  if (!acts.length) return null;
  return (
    <span className="row wrap">
      {acts.includes('accepta') && <button className="btn small primary" disabled={busy} onClick={run(() => api.extraAcceptOffer(o.id), 'Ofertă acceptată – comanda de transport a fost generată')}>Acceptă {money(offerPrice(o))}</button>}
      {acts.includes('contraoferta') && <><input type="number" min="1" className="cx-price-in" aria-label="Contraofertă (€)" value={counter} onChange={(e) => setCounter(e.target.value)} placeholder="€" />
        <button className="btn small" disabled={busy || !(+counter > 0)} onClick={run(() => api.extraCounterOffer(o.id, +counter), 'Contraoferta a fost trimisă')}>Contraofertă</button></>}
      {acts.includes('refuza') && <button className="btn small danger" disabled={busy} onClick={run(() => api.extraDeclineOffer(o.id), 'Oferta a fost refuzată')}>Refuză</button>}
      {acts.includes('retrage') && <button className="btn small" disabled={busy} onClick={run(() => api.extraWithdrawOffer(o.id), 'Oferta a fost retrasă')}>Retrage</button>}
    </span>
  );
}

function SenderOffers({ offers, p, say, refresh, cfg }) {
  const list = offers.filter((o) => o.parcelId === p.id || !o.parcelId);
  return (
    <section className="card">
      <h2>Oferte de la șoferi</h2>
      {!list.length ? <EmptyState icon={Package} title="Încă nu ai oferte">Șoferii cu trasee compatibile sunt anunțați automat. Poți căuta și tu trasee și solicita transport.</EmptyState> : (
        <ul className="cx-list">{list.map((o) => {
          const sp = splitPrice(offerPrice(o), api.extraCommission(cfg));
          return (
            <li key={o.id} className="cx-item static">
              <span className="cx-item-main">
                <b>{o.driverUser ? <ProfileLink userId={o.driverUser} name={o.driverName} /> : (o.driverName || 'Șofer')}{o.driverVerified ? ' · verificat' : ''} · {money(offerPrice(o))}</b>
                {!o.driverVerified && cfg?.requireVerifiedDriver !== false && <span className="small">Șoferul nu este încă verificat: comanda poate fi confirmată după verificarea lui de către un administrator.</span>}
                <span className="muted small">{o.direction === 'client_cerere' ? 'Cererea ta' : 'Oferta șoferului'}{o.status === 'contraoferta' ? ` · contraofertă (${o.counteredBy === 'client' ? 'a ta' : 'a șoferului'}) față de ${money(o.priceEur)}` : ''} · {OFFER_STATUS[o.status] || o.status} · {timeAgo(o.updatedAt || o.createdAt)}</span>
                {o.route && <span className="small">Traseu: <button className="link" onClick={() => nav('traseu/' + o.route.id)}>{routeLabel(o.route)}</button>{o.route.departAt ? ` · pleacă ${fmtDT(o.route.departAt)}` : ''}</span>}
                {o.message && <span className="small">„{o.message}”</span>}
                <span className="small muted">Din preț: comision platformă {money(sp.commission)}, net șofer {money(sp.net)}.</span>
              </span>
              <span className="cx-item-side"><OfferActions o={o} role="client" say={say} refresh={refresh} /></span>
            </li>
          );
        })}</ul>
      )}
      <LegalNote />
    </section>
  );
}

function DriverOffer({ myOffer, act, p, say, refresh }) {
  const routes = (act?.routes || []).filter((r) => r.status === 'activ');
  const [rid, setRid] = useState(routes[0]?.id || '');
  const [price, setPrice] = useState(String(Math.round(+p.budgetEur || 0) || ''));
  const [msg, setMsg] = useState('');
  const [busy, run] = useAction(say, refresh);
  if (p.senderUser && act?.profile == null) return <section className="card"><EmptyState icon={Package} title="Completează profilul CargoExtra ca să trimiți oferte." action={<button className="btn primary" onClick={() => nav('profil')}>Profil CargoExtra</button>} /></section>;
  if (myOffer) {
    return (
      <section className="card">
        <h2>Oferta ta</h2>
        <p><b>{money(offerPrice(myOffer))}</b> · {OFFER_STATUS[myOffer.status] || myOffer.status}{myOffer.status === 'contraoferta' ? ` (contraofertă ${myOffer.counteredBy === 'client' ? 'de la client' : 'a ta'}; inițial ${money(myOffer.priceEur)})` : ''}</p>
        <OfferActions o={myOffer} role="sofer" say={say} refresh={refresh} />
      </section>
    );
  }
  if (!['publicat', 'oferta_primita'].includes(p.status)) return null;
  return (
    <section className="card">
      <h2>Trimite o ofertă</h2>
      {!routes.length ? <EmptyState icon={Package} title="Publică întâi traseul pe care transporți coletul." action={<button className="btn primary" onClick={() => nav('traseu-nou')}>Publică traseul</button>} /> : (
        <div className="stack">
          <label className="field"><span className="field-label">Traseul tău</span><select value={rid} onChange={(e) => setRid(e.target.value)}>{routes.map((r) => <option key={r.id} value={r.id}>{routeLabel(r)} · {fmtDT(r.departAt)}</option>)}</select></label>
          <div className="row"><input type="number" min="1" className="cx-price-in" aria-label="Preț (€)" value={price} onChange={(e) => setPrice(e.target.value)} />
            <input className="grow" maxLength={500} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Mesaj opțional (ex. unde ne putem întâlni)" aria-label="Mesaj" />
            <button className="btn primary" disabled={busy || !rid || !(+price > 0)} onClick={run(() => api.extraMakeOffer(p.id, rid, +price, msg.trim() || null), 'Oferta a fost trimisă')}>Trimite oferta</button></div>
          <p className="hint">Poți refuza la preluare orice colet suspect sau neconform cu declarația.</p>
        </div>
      )}
    </section>
  );
}

// PIN greșit: serverul nu aruncă (contorul de încercări trebuie să rămână salvat), ci întoarce comanda cu pin_error
function pinCheck(r) { if (r?.pinError) throw new Error(r.pinError); return r; }
function copy(text, say) { navigator.clipboard?.writeText(text).then(() => say('Copiat', 'ok'), () => say('Nu am putut copia', 'err')); }

function OrderPanel({ p, order: o, role, secrets, session, say, refresh, incidents, received }) {
  const dialog = useDialog();
  const [busy, run] = useAction(say, refresh);
  const acts = orderActions(o, role);
  const [pin, setPin] = useState(''); const [kg, setKg] = useState(String(o.weightKg || p.weightKg || '')); const [okContent, setOk] = useState(true);
  const [dpin, setDpin] = useState('');
  const [inc, setInc] = useState({ kind: '', text: '' });
  const step = TIMELINE.indexOf(o.status);
  const sp = { price: +o.priceEur, commission: +o.commissionEur, net: +o.netEur, pct: +o.commissionPct, promo: +o.commissionEur === 0 };
  const trackUrl = secrets?.trackingToken ? `${api.SITE_URL}#/extra/urmarire/${secrets.trackingToken}` : '';
  const cancel = async () => {
    const txt = await dialog.prompt({ title: 'Anulezi comanda?', message: CANCEL_POLICY, label: 'Motivul anulării', confirmLabel: 'Anulează comanda', tone: 'danger', required: true });
    if (txt == null) return;
    if (String(txt).trim().length < 5) { say('Scrie motivul (minimum 5 caractere).', 'err'); return; }
    await run(() => api.extraCancelOrder(o.id, txt), 'Comanda a fost anulată')();
  };
  return (
    <section className="card">
      <div className="card-head"><h2>Comanda de transport {o.ref || ''}</h2><span className="right"><OrderStatus s={o.status} /></span></div>
      {step >= 0 && <ol className="cx-timeline" aria-label="Etapele transportului">{TIMELINE.map((s, i) => <li key={s} className={i < step ? 'done' : i === step ? 'now' : ''}>{orderStatusLabel(s)}</li>)}</ol>}
      <PriceSplit split={sp} />
      <p className="small">Confirmări: client {o.confirmedBySender ? '✓' : '—'} · șofer {o.confirmedByDriver ? '✓' : '—'}. {CANCEL_POLICY}</p>
      {o.termsSnapshot && <details className="small"><summary>Condițiile acceptate (comanda de transport)</summary>
        <ul>{Object.entries(o.termsSnapshot).filter(([k, v]) => v != null && typeof v !== 'object' && TERMS_LABELS[k]).map(([k, v]) => <li key={k}>{TERMS_LABELS[k]}: {k.endsWith('_mode') ? handoverLabel(v) : k === 'category' ? categoryLabel(v) : String(v)}</li>)}
          {o.termsSnapshot.cancel_policy?.text && <li>Anulare: {o.termsSnapshot.cancel_policy.text}</li>}</ul></details>}
      <LegalNote />

      {secrets && (
        <div className="alert info-alert cx-secrets"><span>
          <b>PIN preluare: {secrets.pickupPin}</b> – îl spui șoferului doar când îi predai coletul.<br />
          <b>PIN livrare: {secrets.deliveryPin}</b> – îl primește destinatarul (prin linkul de mai jos) și îl spune șoferului la predare.<br />
          {trackUrl && <>Link de urmărire pentru destinatar (fără cont): <button className="btn small" onClick={() => copy(trackUrl, say)}><Copy className="ico-sm" aria-hidden /> Copiază linkul</button></>}
        </span></div>
      )}

      <div className="row wrap cx-actions">
        {acts.includes('confirma') && <button className="btn primary" disabled={busy} onClick={run(() => api.extraConfirmOrder(o.id), 'Comanda a fost confirmată')}>Confirm condițiile</button>}
        {acts.filter((a) => a.startsWith('status:')).map((a) => { const s = a.slice(7); return <button key={a} className="btn" disabled={busy} onClick={run(() => api.extraAdvanceOrder(o.id, s), `Status: ${orderStatusLabel(s)}`)}>{orderStatusLabel(s)}</button>; })}
        {acts.includes('anuleaza') && <button className="btn danger" disabled={busy} onClick={cancel}>Anulează comanda</button>}
      </div>
      {role === 'sofer' && <p className="hint">Actualizează statusul doar cu vehiculul oprit, în siguranță.</p>}

      {acts.includes('preluare') && (
        <div className="stack cx-box">
          <h3>Preluarea coletului</h3>
          <p className="small">Verifică identitatea persoanei care predă, conținutul declarat, greutatea și dimensiunile. Fotografiază coletul (fotografiile în aplicație vin în faza 2).</p>
          <div className="form-grid three">
            <Field label="PIN de preluare (de la client)"><input inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} autoComplete="one-time-code" /></Field>
            <Field label="Greutate constatată (kg)"><input type="number" min="0" step="0.1" value={kg} onChange={(e) => setKg(e.target.value)} /></Field>
            <label className="row small"><input type="checkbox" checked={okContent} onChange={(e) => setOk(e.target.checked)} /> Conținutul corespunde declarației</label>
          </div>
          <button className={`btn ${okContent ? 'primary' : 'danger'}`} disabled={busy || pin.length !== 6} onClick={run(async () => { pinCheck(await api.extraConfirmPickup(o.id, pin, kg, okContent)); say(okContent ? 'Coletul a fost preluat' : 'Coletul a fost refuzat ca neconform; comanda e anulată', 'ok'); })}>
            {okContent ? 'Confirm preluarea' : 'Refuz coletul (neconform)'}</button>
        </div>
      )}
      {acts.includes('livrare') && (
        <div className="stack cx-box">
          <h3>Predarea coletului</h3>
          <div className="row"><input inputMode="numeric" maxLength={6} aria-label="PIN de livrare (de la destinatar)" placeholder="PIN destinatar" value={dpin} onChange={(e) => setDpin(e.target.value.replace(/\D/g, ''))} />
            <button className="btn primary" disabled={busy || dpin.length !== 6} onClick={run(async () => { pinCheck(await api.extraConfirmDelivery(o.id, dpin)); say('Coletul a fost livrat', 'ok'); })}>Confirm livrarea</button></div>
        </div>
      )}
      {acts.includes('evalueaza') && <RateBox o={o} role={role} say={say} refresh={refresh} />}
      {acts.includes('incident') && (
        <details className="cx-box"><summary>Raportează o problemă</summary>
          <div className="stack">
            <select value={inc.kind} onChange={(e) => setInc((s) => ({ ...s, kind: e.target.value }))} aria-label="Tipul problemei"><option value="">Alege tipul</option>{INCIDENT_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <textarea rows={3} maxLength={4000} value={inc.text} onChange={(e) => setInc((s) => ({ ...s, text: e.target.value }))} placeholder="Descrie ce s-a întâmplat (minimum 20 de caractere)" aria-label="Descriere" />
            <button className="btn danger" disabled={busy || !inc.kind || inc.text.trim().length < 20} onClick={run(() => api.extraReportIncident(o.id, inc.kind, inc.text), 'Incident raportat. Un administrator îl analizează; nimeni nu e declarat vinovat automat.')}>Trimite raportul</button>
            <p className="hint">Cealaltă parte are drept la răspuns. Decizia aparține unui administrator.</p>
          </div>
        </details>
      )}
      {(received || []).map((r) => <ReceivedRating key={r.id} r={r} say={say} refresh={refresh} />)}
      {o.myRating && <p className="small muted">Ai evaluat această comandă ({o.myRating.stars}★).</p>}
      {(incidents || []).map((i) => <IncidentRow key={i.id} i={i} uid={session.uid} say={say} refresh={refresh} />)}
    </section>
  );
}

function IncidentRow({ i, uid, say, refresh }) {
  const [busy, run] = useAction(say, refresh);
  const [txt, setTxt] = useState('');
  const canRespond = i.reporterUser !== uid && ['deschis', 'raspuns_primit'].includes(i.status);
  return (
    <div className="alert"><span><b>Incident: {incidentKindLabel(i.kind)}</b> · {incidentStatusLabel(i.status)}{i.decisionNote ? ` · decizie: ${i.decisionNote}` : ''}<br /><span className="small">{i.description}</span>
      {i.response && <><br /><span className="small">Răspuns: {i.response}</span></>}
      {canRespond && <span className="row"><input className="grow" value={txt} maxLength={4000} onChange={(e) => setTxt(e.target.value)} placeholder="Răspunsul tău" aria-label="Răspuns la incident" /><button className="btn small" disabled={busy || txt.trim().length < 5} onClick={run(() => api.extraRespondIncident(i.id, txt), 'Răspuns trimis')}>Răspunde</button></span>}
    </span></div>
  );
}

function ReceivedRating({ r, say, refresh }) {
  const dialog = useDialog();
  const [busy, run] = useAction(say, refresh);
  const dispute = async () => {
    const reason = await dialog.prompt({ title: 'Contești evaluarea?', message: 'Un administrator analizează contestația; recenzia rămâne vizibilă până la decizie.', label: 'Motivul contestației', confirmLabel: 'Trimite contestația', required: true });
    if (reason == null) return;
    if (String(reason).trim().length < 10) { say('Motivul trebuie să aibă minimum 10 caractere.', 'err'); return; }
    await run(() => api.extraDisputeRating(r.id, reason), 'Contestația a fost trimisă')();
  };
  return (
    <p className="small">Evaluare primită: <b>{r.stars}★</b>{r.comment ? ` – „${r.comment}”` : ''}{r.disputeStatus ? ` · contestație: ${r.disputeStatus}` : ''}
      {!r.disputed && !r.disputeStatus && <> <button className="link" disabled={busy} onClick={dispute}>Contestă</button></>}</p>
  );
}

function RateBox({ o, role, say, refresh }) {
  const crit = role === 'sofer' ? CLIENT_CRITERIA : DRIVER_CRITERIA;
  const [c, setC] = useState(Object.fromEntries(crit.map(([k]) => [k, 5])));
  const [comment, setComment] = useState('');
  const [busy, run] = useAction(say, refresh);
  const stars = Math.round(Object.values(c).reduce((s, x) => s + x, 0) / crit.length);
  return (
    <div className="stack cx-box">
      <h3>Evaluează {role === 'sofer' ? 'clientul' : 'șoferul'}</h3>
      <div className="form-grid">{crit.map(([k, l]) => (
        <Field key={k} label={l}><select value={c[k]} onChange={(e) => setC((s) => ({ ...s, [k]: +e.target.value }))}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{'★'.repeat(n)} {n}</option>)}</select></Field>
      ))}</div>
      <textarea rows={2} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Comentariu opțional (fără date personale)" aria-label="Comentariu" />
      <button className="btn primary" disabled={busy} onClick={run(() => api.extraRate(o.id, stars, c, comment.trim() || null), 'Mulțumim pentru evaluare')}>Trimite evaluarea ({stars}★)</button>
    </div>
  );
}

function Threads({ p, isSender, offers, order, session, say }) {
  const drivers = useMemo(() => {
    if (!isSender) return [session.uid];
    const ids = [order?.driverUser, ...offers.map((o) => o.driverUser)].filter(Boolean);
    return [...new Set(ids)];
  }, [isSender, offers, order, session.uid]);
  const names = Object.fromEntries(offers.map((o) => [o.driverUser, o.driverName]));
  const [drv, setDrv] = useState(drivers[0] || null);
  useEffect(() => { if (!drivers.includes(drv)) setDrv(drivers[0] || null); }, [drivers, drv]);
  if (!drv) return null;
  return (
    <section className="card">
      <h2>Mesaje</h2>
      {isSender && drivers.length > 1 && <div className="tabs">{drivers.map((d) => <button key={d} className={d === drv ? 'on' : ''} onClick={() => setDrv(d)}>{names[d] || 'Șofer'}</button>)}</div>}
      <Thread key={drv} parcelId={p.id} driver={drv} session={session} say={say} />
    </section>
  );
}

export function Thread({ parcelId, driver, session, say }) {
  const [msgs, setMsgs] = useState(null);
  const [text, setText] = useState('');
  const [pick, setPick] = useState(null);
  const [eta, setEta] = useState('');
  const [mapOpen, setMapOpen] = useState(false);
  const load = useCallback(async () => {
    try { const r = await api.extraThread(parcelId, driver); setMsgs(Array.isArray(r) ? r : r?.messages || []); api.extraMarkThreadRead(parcelId, driver).catch(() => {}); } catch (e) { setMsgs([]); say(e.message, 'err'); }
  }, [parcelId, driver, say]);
  useEffect(() => { load(); const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 20000); return () => clearInterval(t); }, [load]);
  const send = async (body) => {
    if (!body.trim()) return;
    try { await api.extraSendMessage(parcelId, driver, body); setText(''); await load(); } catch (e) { say(e.message, 'err'); }
  };
  const sendMeeting = () => {
    if (!pick) return;
    const url = `https://www.openstreetmap.org/?mlat=${pick[0]}&mlon=${pick[1]}#map=16/${pick[0]}/${pick[1]}`;
    send(`Propun punctul de întâlnire: ${pick[0]}, ${pick[1]} (${url})${eta ? ` · ora estimată: ${eta}` : ''}`);
    setMapOpen(false); setPick(null);
  };
  return (
    <div className="stack">
      {msgs == null ? <Skeleton rows={3} /> : !msgs.length ? <p className="muted small">Niciun mesaj încă. Stabiliți aici punctul și ora de întâlnire.</p> : (
        <ul className="cx-msgs">{msgs.map((m) => <li key={m.id} className={m.authorUser === session.uid ? 'me' : ''}><span>{m.body}</span><time className="small muted">{fmtDT(m.createdAt)}</time></li>)}</ul>
      )}
      <div className="row"><input className="grow" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') send(text); }} placeholder="Scrie un mesaj (fără date bancare sau parole)" aria-label="Mesaj" />
        <button className="btn primary" onClick={() => send(text)} aria-label="Trimite mesajul"><Send className="ico-sm" /></button>
        <button className="btn" onClick={() => setMapOpen((v) => !v)}><MapPin className="ico-sm" aria-hidden /> Punct de întâlnire</button></div>
      {mapOpen && (
        <div className="stack cx-box">
          <p className="small">Atinge harta ca să alegi un punct sigur (parcare de camioane, benzinărie, zonă de servicii), compatibil cu traseul și cu pauzele legale ale șoferului.</p>
          <Suspense fallback={<div className="map" />}><ExtraMap meeting={pick} onPick={(la, lo) => setPick([la, lo])} label="Alege punctul de întâlnire" /></Suspense>
          <div className="row"><input type="time" value={eta} onChange={(e) => setEta(e.target.value)} aria-label="Ora estimată" /><button className="btn primary" disabled={!pick} onClick={sendMeeting}>Trimite locația și ora</button></div>
        </div>
      )}
      <p className="hint">{handoverLabel('parcare')}: alegeți locuri publice, luminate. Nu cereți șoferului să răspundă în timp ce conduce.</p>
    </div>
  );
}
