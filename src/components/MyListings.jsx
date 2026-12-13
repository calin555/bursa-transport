import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import * as api from '../data/api';
import ListingCard from './ListingCard';
import { BID_STATUS, money } from './ui';
import { openOnClick } from '../utils';
import { placeLabel } from '../data/constants';

export default function MyListings({ items, session, onOpen, onEdit, onDelete, go, companies }) {
  const [myBids, setMyBids] = useState([]);
  useEffect(() => { if (session.canBid) api.listMyBids().then(setMyBids); else setMyBids([]); }, [session.canBid, items]);
  const byId = Object.fromEntries(items.map((l) => [l.id, l]));
  const sortNew = (a, b) => b.createdAt - a.createdAt;

  // Orice firmă (expeditor, transportator, casă de expediții, admin) are ambele secțiuni: încărcările și camioanele publicate de ea.
  const mine = items.filter((l) => l.kind === 'load' && (l.shipperId === session.companyId || (l.ownerId === session.uid && !l.shipperId))).sort(sortNew);
  const groups = [
    ['Cu oferte / în licitație', mine.filter((l) => l.status === 'activ' && l.bidMode !== 'contact')],
    ['În desfășurare (atribuite / în tranzit)', mine.filter((l) => l.status === 'atribuit' || l.status === 'in_tranzit')],
    ['Doar contact', mine.filter((l) => l.status === 'activ' && l.bidMode === 'contact')],
    ['Finalizate / anulate', mine.filter((l) => l.status === 'livrat' || l.status === 'anulat')],
  ];
  const pending = mine.reduce((s, l) => s + (l.status === 'activ' ? l.bidCount || 0 : 0), 0);
  const awarded = items.filter((l) => l.kind === 'load' && l.carrierId === session.companyId).sort(sortNew);
  const trucks = items.filter((l) => l.kind === 'truck' && (l.carrierId === session.companyId || l.ownerId === session.uid)).sort(sortNew);
  const activeBids = myBids.filter((b) => ['activa', 'contraoferta'].includes(b.status));
  const closedBids = myBids.filter((b) => !['activa', 'contraoferta'].includes(b.status));
  const bidRow = (b) => {
    const l = byId[b.loadId];
    if (!l) return null;
    return (
      <div key={b.id} className="card bid-row" role="button" {...openOnClick(() => onOpen(l))}>
        <div><b>{placeLabel(l.fromCity, l.fromPostalCode)} → {placeLabel(l.toCity, l.toPostalCode)}</b> <span className="muted">· {l.distanceKm ? `${l.distanceKm} km` : ''}</span></div>
        <div className="bid-row-r">
          <span>Oferta ta: <b>{money(b.price)}</b></span>
          <span className={`bid-status ${b.status}`}>{BID_STATUS[b.status]}{b.status === 'contraoferta' ? ` – expeditorul propune ${money(b.counterPrice)}` : ''}</span>
          {l.status === 'activ' && l.bestBid && <span className="muted">cea mai bună: {money(l.bestBid)}</span>}
        </div>
      </div>
    );
  };
  return (
    <section>
      <div className="page-head">
        <div><h1>Activitatea mea</h1><p className="muted">{session.typeLabel ? `${session.typeLabel} · ` : ''}{companies[session.companyId]?.name} · {pending} oferte primite pe încărcările active</p></div>
        <div className="head-btns">
          <button className="btn primary" onClick={() => go('add-load')}><Plus className="ico-sm" aria-hidden /> Publică marfă</button>
          <button className="btn primary" onClick={() => go('add-truck')}><Plus className="ico-sm" aria-hidden /> Publică camion</button>
          {session.canBid && <button className="btn" onClick={() => go('loads')}>Caută încărcături</button>}
        </div>
      </div>
      <h2>Încărcările mele ({mine.length})</h2>
      {mine.length === 0 && <div className="card empty small">Nu ai publicat încă nicio încărcare.</div>}
      {groups.filter(([, list]) => list.length > 0).map(([title, list]) => (
        <div key={title}>
          <h3>{title} ({list.length})</h3>
          <div className="list">{list.map((l) => (
            <ListingCard key={l.id} l={l} onOpen={onOpen} session={session} actions={<>
              <button className="btn small primary" onClick={() => onOpen(l)}>{l.status === 'activ' && l.bidCount ? `Vezi ${l.bidCount} oferte` : 'Deschide'}</button>
              {l.status === 'activ' && !l.bidCount && <button className="btn small" onClick={() => onEdit(l)}><Pencil className="ico-sm" aria-hidden /> Editează</button>}
              {(l.status === 'activ' && !l.bidCount) && <button className="btn small danger" onClick={() => onDelete(l)}><Trash2 className="ico-sm" aria-hidden /> Șterge</button>}
            </>} />
          ))}</div>
        </div>
      ))}
      <h2>Camioanele mele ({trucks.length})</h2>
      {trucks.length === 0 ? <div className="card empty small">Nu ai camioane publicate.</div> : (
        <div className="list">{trucks.map((l) => (
          <ListingCard key={l.id} l={l} onOpen={onOpen} session={session} actions={<>
            <button className="btn small" onClick={() => onEdit(l)}><Pencil className="ico-sm" aria-hidden /> Editează</button>
            <button className="btn small danger" onClick={() => onDelete(l)}><Trash2 className="ico-sm" aria-hidden /> Șterge</button>
          </>} />
        ))}</div>
      )}
      {(session.canBid || activeBids.length > 0 || awarded.length > 0) && (
        <>
          <h2>Ofertele mele active ({activeBids.length})</h2>
          {activeBids.length === 0 ? <div className="card empty small">Nu ai oferte active. Licitează la o încărcare din listă.</div> : activeBids.map(bidRow)}
          <h2>Curse câștigate ({awarded.length})</h2>
          {awarded.length === 0 ? <div className="card empty small">Încă nicio cursă atribuită.</div> : <div className="list">{awarded.map((l) => <ListingCard key={l.id} l={l} onOpen={onOpen} />)}</div>}
          {closedBids.length > 0 && (<><h2>Istoric oferte ({closedBids.length})</h2>{closedBids.map(bidRow)}</>)}
        </>
      )}
    </section>
  );
}
