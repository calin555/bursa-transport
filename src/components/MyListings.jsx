import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import * as api from '../data/api';
import ListingCard from './ListingCard';
import { BID_STATUS, money } from './ui';
import { openOnClick } from '../utils';
import { placeLabel } from '../data/constants';
import { Button, PageHeader, cn } from './kit';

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
  const bidTone = { activa: 'text-ok', contraoferta: 'text-warn', acceptata: 'text-ok', respinsa: 'text-bad', retrasa: 'text-muted' };
  const bidRow = (b) => {
    const l = byId[b.loadId];
    if (!l) return null;
    return (
      <div key={b.id} className="bid-row flex cursor-pointer flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-2xl border border-line bg-surface px-4 py-3.5 transition-colors hover:bg-surface-2" role="button" {...openOnClick(() => onOpen(l))}>
        <div className="min-w-0"><b className="font-display text-[15px] font-semibold">{placeLabel(l.fromCity, l.fromPostalCode)} → {placeLabel(l.toCity, l.toPostalCode)}</b> <span className="font-mono text-[12.5px] text-muted tnum">{l.distanceKm ? `· ${l.distanceKm} km` : ''}</span></div>
        <div className="bid-row-r flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-muted">
          <span>Oferta ta: <b className="font-mono text-[14px] font-semibold text-fg tnum">{money(b.price)}</b></span>
          <span className={cn('bid-status font-semibold', b.status, bidTone[b.status])}>{BID_STATUS[b.status]}{b.status === 'contraoferta' ? ` – expeditorul propune ${money(b.counterPrice)}` : ''}</span>
          {l.status === 'activ' && l.bestBid && <span>cea mai bună: <span className="font-mono tnum">{money(l.bestBid)}</span></span>}
        </div>
      </div>
    );
  };
  const H2 = ({ children }) => <h2 className="mb-3 mt-9 font-display text-[18px] font-semibold tracking-[-0.02em]">{children}</h2>;
  const Empty = ({ children }) => <div className="empty small rounded-2xl border border-dashed border-line-2 bg-surface/50 px-5 py-6 text-center text-[13.5px] text-muted">{children}</div>;
  return (
    <section className="animate-fade-up max-lg:pb-24">
      <PageHeader title="Activitatea mea" eyebrow="Cont"
        sub={`${session.typeLabel ? `${session.typeLabel} · ` : ''}${companies[session.companyId]?.name || ''} · ${pending} oferte primite pe încărcările active`}
        actions={<>
          <Button variant="primary" onClick={() => go('add-load')}><Plus aria-hidden /> Publică marfă</Button>
          <Button variant="primary" onClick={() => go('add-truck')}><Plus aria-hidden /> Publică camion</Button>
          {session.canBid && <Button onClick={() => go('loads')}>Caută încărcături</Button>}
        </>} />
      <H2>Încărcările mele ({mine.length})</H2>
      {mine.length === 0 && <Empty>Nu ai publicat încă nicio încărcare.</Empty>}
      {groups.filter(([, list]) => list.length > 0).map(([title, list]) => (
        <div key={title} className="mb-5">
          <h3 className="mb-2.5 text-[12px] font-medium uppercase tracking-[.08em] text-muted">{title} <span className="font-mono tnum">({list.length})</span></h3>
          <div className="list grid gap-3">{list.map((l) => (
            <ListingCard key={l.id} l={l} onOpen={onOpen} session={session} actions={<>
              <Button variant="primary" size="sm" onClick={() => onOpen(l)}>{l.status === 'activ' && l.bidCount ? `Vezi ${l.bidCount} oferte` : 'Deschide'}</Button>
              {l.status === 'activ' && !l.bidCount && <Button size="sm" onClick={() => onEdit(l)}><Pencil aria-hidden /> Editează</Button>}
              {(l.status === 'activ' && !l.bidCount) && <Button variant="danger" size="sm" className="btn danger" onClick={() => onDelete(l)}><Trash2 aria-hidden /> Șterge</Button>}
            </>} />
          ))}</div>
        </div>
      ))}
      <H2>Camioanele mele ({trucks.length})</H2>
      {trucks.length === 0 ? <Empty>Nu ai camioane publicate.</Empty> : (
        <div className="list grid gap-3">{trucks.map((l) => (
          <ListingCard key={l.id} l={l} onOpen={onOpen} session={session} actions={<>
            <Button size="sm" onClick={() => onEdit(l)}><Pencil aria-hidden /> Editează</Button>
            <Button variant="danger" size="sm" className="btn danger" onClick={() => onDelete(l)}><Trash2 aria-hidden /> Șterge</Button>
          </>} />
        ))}</div>
      )}
      {(session.canBid || activeBids.length > 0 || awarded.length > 0) && (
        <>
          <H2>Ofertele mele active ({activeBids.length})</H2>
          {activeBids.length === 0 ? <Empty>Nu ai oferte active. Licitează la o încărcare din listă.</Empty> : <div className="grid gap-2.5">{activeBids.map(bidRow)}</div>}
          <H2>Curse câștigate ({awarded.length})</H2>
          {awarded.length === 0 ? <Empty>Încă nicio cursă atribuită.</Empty> : <div className="list grid gap-3">{awarded.map((l) => <ListingCard key={l.id} l={l} onOpen={onOpen} />)}</div>}
          {closedBids.length > 0 && (<><H2>Istoric oferte ({closedBids.length})</H2><div className="grid gap-2.5">{closedBids.map(bidRow)}</div></>)}
        </>
      )}
    </section>
  );
}
