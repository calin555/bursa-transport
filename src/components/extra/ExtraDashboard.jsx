// CargoExtra – activitatea mea: dashboard șofer (traseu activ, colete acceptate, capacitate, următoarea oprire,
// venituri, rating, istoric, simulator) și dashboard client (colete, comenzi, oferte).
import { useEffect, useState } from 'react';
import { Package, Star, Truck } from 'lucide-react';
import * as api from '../../data/api';
import { EmptyState, money } from '../ui';
import { OrderStatus, ParcelStatus, fmtDate, fmtDT, nav, parcelLabel, routeLabel } from './bits';
import { isDriverRole, routeStatusLabel } from '../../data/extra/constants';
import { ACTIVE, OFFER_STATUS, offerActions, offerPrice } from '../../data/extra/status';
import { peakLoad } from '../../data/extra/matching';
import { reservationsOf } from '../../data/extra/rows';
import { IncomeSimulator } from './ExtraHome';

const sumNet = (list) => list.reduce((s, o) => s + (+o.netEur || 0), 0);
export function incomeBuckets(orders, uid, now = new Date()) {
  const done = (orders || []).filter((o) => o.driverUser === uid && o.status === 'livrat' && o.deliveredAt);
  const since = (ms) => done.filter((o) => now - new Date(o.deliveredAt) <= ms);
  return { day: sumNet(since(86400e3)), week: sumNet(since(7 * 86400e3)), month: sumNet(since(30 * 86400e3)), total: sumNet(done), count: done.length };
}

export default function ExtraDashboard({ act, session, cfg, profile }) {
  const [rating, setRating] = useState(null);
  useEffect(() => { if (session.uid) api.extraUserRating(session.uid).then(setRating).catch(() => {}); }, [session.uid]);
  const orders = act?.orders || [];
  const routes = act?.routes || [];
  const driver = isDriverRole(profile?.role) || routes.length > 0;
  const asDriver = orders.filter((o) => o.driverUser === session.uid);
  const asSender = orders.filter((o) => o.senderUser === session.uid);
  const pendingOffers = (act?.offers || []).filter((o) => offerActions(o, o.driverUser === session.uid ? 'sofer' : 'client').some((a) => a !== 'retrage'));

  const active = routes.filter((r) => ['activ', 'plin'].includes(r.status)).sort((a, b) => new Date(a.departAt) - new Date(b.departAt))[0] || null;
  const onActive = active ? asDriver.filter((o) => o.routeId === active.id && ACTIVE.includes(o.status)) : [];
  const peak = active ? peakLoad(reservationsOf(orders, active.id)) : null;
  // următoarea oprire: cea mai apropiată preluare (dacă nu e preluat) sau livrare, după km pe traseu
  const nextStop = onActive.map((o) => (['rezervat', 'confirmat', 'asteapta_preluarea'].includes(o.status)
    ? { km: +o.pickupKm, kind: 'Preluare', o } : { km: +o.dropKm, kind: 'Livrare', o })).sort((a, b) => a.km - b.km)[0];
  const inc = incomeBuckets(orders, session.uid);

  return (
    <>
      {!profile && <div className="alert info-alert">Completează <button className="link" onClick={() => nav('profil')}>profilul CargoExtra</button> ca să publici trasee sau colete.</div>}
      {driver && (
        <>
          <div className="kpis">
            <div className="kpi"><span className="muted small">Venit azi</span><b className="kpi-value">{money(inc.day)}</b></div>
            <div className="kpi"><span className="muted small">Ultimele 7 zile</span><b className="kpi-value">{money(inc.week)}</b></div>
            <div className="kpi"><span className="muted small">Ultimele 30 de zile</span><b className="kpi-value">{money(inc.month)}</b></div>
            <div className="kpi"><span className="muted small">Rating CargoExtra</span><b className="kpi-value">{rating?.count ? <><Star className="ico" aria-hidden /> {Number(rating.avg).toFixed(1)}</> : '—'}</b><span className="muted small">{rating?.count || 0} evaluări · {inc.count} livrări</span></div>
          </div>
          <section className="card">
            <div className="card-head"><h2>Traseul activ</h2><span className="right"><button className="btn small primary" onClick={() => nav('traseu-nou')}>Publică traseu</button></span></div>
            {!active ? <EmptyState icon={Truck} title="Nu ai un traseu activ" action={<button className="btn primary" onClick={() => nav('traseu-nou')}>Publică traseul</button>} /> : (
              <>
                <p><button className="link" onClick={() => nav('traseu/' + active.id)}><b>{routeLabel(active)}</b></button> · pleacă {fmtDT(active.departAt)}</p>
                <div className="stat-rows">
                  <div><span>Colete acceptate</span><b>{onActive.length}</b></div>
                  <div><span>Capacitate disponibilă (cel mai încărcat segment)</span><b>{Math.max(0, Math.round(active.maxWeightKg - peak.weightKg))} kg · {Math.max(0, Math.round(active.maxVolumeL - peak.volumeL))} l</b></div>
                  <div><span>Următoarea oprire</span><b>{nextStop ? `${nextStop.kind}: ${parcelLabel(nextStop.o.parcel || nextStop.o)} (km ~${Math.round(nextStop.km)})` : 'nespecificat'}</b></div>
                  <div><span>Venit estimat al cursei (net)</span><b>{money(sumNet(onActive))}</b></div>
                </div>
                <button className="btn" onClick={() => nav('traseu/' + active.id)}>Vezi coletele disponibile pe traseu</button>
              </>
            )}
          </section>
        </>
      )}

      {pendingOffers.length > 0 && (
        <section className="card"><h2>Oferte care așteaptă răspunsul tău</h2>
          <ul className="cx-list">{pendingOffers.map((o) => (
            <li key={o.id}><button className="cx-item" onClick={() => nav('colet/' + o.parcelId)}>
              <span className="cx-item-main"><b>{parcelLabel(o.parcel || o)}</b><span className="muted small">{OFFER_STATUS[o.status]} · {money(offerPrice(o))}</span></span>
            </button></li>))}</ul>
        </section>
      )}

      <OrdersCard title={driver ? 'Transporturile mele (șofer)' : null} list={asDriver} />
      <OrdersCard title="Comenzile mele (expeditor)" list={asSender} />

      <section className="card">
        <div className="card-head"><h2>Coletele mele</h2><span className="right"><button className="btn small primary" onClick={() => nav('colet-nou')}>Trimite un colet</button></span></div>
        {!(act?.parcels || []).length ? <EmptyState icon={Package} title="Nu ai publicat colete" /> : (
          <ul className="cx-list">{act.parcels.map((p) => (
            <li key={p.id}><button className="cx-item" onClick={() => nav('colet/' + p.id)}>
              <span className="cx-item-main"><b>{p.code} · {parcelLabel(p)}</b><span className="muted small">{fmtDate(p.availableFrom)} – {fmtDate(p.deliverBy)} · {money(p.budgetEur)}</span></span>
              <span className="cx-item-side"><ParcelStatus s={p.status} /></span>
            </button></li>))}</ul>
        )}
      </section>

      {routes.length > 0 && (
        <section className="card"><h2>Traseele mele</h2>
          <ul className="cx-list">{routes.map((r) => (
            <li key={r.id}><button className="cx-item" onClick={() => nav('traseu/' + r.id)}>
              <span className="cx-item-main"><b>{r.favorite ? '★ ' : ''}{routeLabel(r)}</b><span className="muted small">{fmtDT(r.departAt)} · {routeStatusLabel(r.status)}{r.recurrence === 'weekly' ? ' · săptămânal' : ''}</span></span>
            </button></li>))}</ul>
        </section>
      )}
      {driver && <IncomeSimulator cfg={cfg} />}
    </>
  );
}

function OrdersCard({ title, list }) {
  if (!title || !list.length) return null;
  return (
    <section className="card"><h2>{title}</h2>
      <ul className="cx-list">{list.map((o) => (
        <li key={o.id}><button className="cx-item" onClick={() => nav('colet/' + o.parcelId)}>
          <span className="cx-item-main"><b>{o.ref} · {parcelLabel(o.parcel || o)}</b><span className="muted small">{money(o.priceEur)} · net {money(o.netEur)}{o.deliveredAt ? ` · livrat ${fmtDT(o.deliveredAt)}` : ''}</span></span>
          <span className="cx-item-side"><OrderStatus s={o.status} /></span>
        </button></li>))}</ul>
    </section>
  );
}
