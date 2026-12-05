import { useEffect, useMemo, useState } from 'react';
import { MessagesSquare, LogIn } from 'lucide-react';
import * as api from '../data/api';
import { EmptyState, RouteText, Skeleton, timeAgo } from './ui';

// Conversațiile mele = întrebările de pe încărcările mele, de pe cele la care am licitat/am câștigat sau unde am scris.
export default function MessagesPage({ items, session, companies, go }) {
  const [msgs, setMsgs] = useState(null);
  const [bidLoads, setBidLoads] = useState(new Set());
  useEffect(() => {
    if (!session.loggedIn) { setMsgs([]); return; }
    api.listRecentMessages(500).then(setMsgs).catch(() => setMsgs([]));
    if (session.role === 'carrier') api.listMyBids().then((b) => setBidLoads(new Set(b.map((x) => x.loadId)))).catch(() => {});
  }, [session.loggedIn, session.role, items]);

  const convs = useMemo(() => {
    if (!msgs) return null;
    const byId = Object.fromEntries(items.map((l) => [l.id, l]));
    const mineLoad = (l) => l && (l.shipperId === session.companyId || l.carrierId === session.companyId);
    const groups = new Map();
    for (const m of msgs) {
      const l = byId[m.loadId];
      const relevant = m.companyId === session.companyId || mineLoad(l) || bidLoads.has(m.loadId);
      if (!relevant || !l) continue;
      if (!groups.has(m.loadId)) groups.set(m.loadId, { l, list: [] });
      groups.get(m.loadId).list.push(m);
    }
    return [...groups.values()].sort((a, b) => Date.parse(b.list[0].createdAt) - Date.parse(a.list[0].createdAt));
  }, [msgs, items, session.companyId, bidLoads]);

  return (
    <section className="fade-in">
      <div className="page-head"><div><h1>Mesaje</h1><p className="muted small">Întrebările și răspunsurile de pe încărcările tale sau la care ai licitat.</p></div></div>
      <div className="card flush">
        {!session.loggedIn ? <EmptyState icon={LogIn} title="Intră în cont ca să vezi mesajele" action={<button className="btn primary" onClick={() => go('account')}>Intră în cont</button>} />
          : !session.companyId ? <EmptyState icon={MessagesSquare} title="Înregistrează-ți firma" action={<button className="btn primary" onClick={() => go('account')}>Înregistrează firma</button>}>Mesajele sunt legate de firmă și de încărcări.</EmptyState>
          : convs == null ? <div style={{ padding: 12 }}><Skeleton rows={4} /></div>
          : convs.length === 0 ? <EmptyState icon={MessagesSquare} title="Nicio conversație">Când pui o întrebare la o încărcare sau primești una, apare aici.</EmptyState>
          : (
            <div className="conv">
              {convs.map(({ l, list }) => (
                <div key={l.id} className="conv-item" role="button" tabIndex={0} onClick={() => go('load', l.id)} onKeyDown={(e) => e.key === 'Enter' && go('load', l.id)}>
                  <div className="grow" style={{ display: 'grid', gap: 3 }}>
                    <RouteText from={l.fromCity} fromC={l.fromCountry} to={l.toCity} toC={l.toCountry} />
                    <span className="last"><b>{companies[list[0].companyId]?.name || 'Firmă'}:</b> {list[0].text}</span>
                  </div>
                  <div style={{ textAlign: 'right' }} className="small muted">{timeAgo(list[0].createdAt)}<br /><span className="badge">{list.length} mesaje</span></div>
                </div>
              ))}
            </div>
          )}
      </div>
    </section>
  );
}
