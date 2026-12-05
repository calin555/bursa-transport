import ListingCard from './ListingCard';

export default function MyListings({ items, uid, onOpen, onEdit, onDelete, go }) {
  const mine = items.filter((l) => l.ownerId === uid).sort((a, b) => b.createdAt - a.createdAt);
  const section = (kind, title) => {
    const list = mine.filter((l) => l.kind === kind);
    return (
      <div>
        <h2>{title} ({list.length})</h2>
        {list.length === 0 ? <div className="card empty small">Nu ai niciun anunț aici încă.</div> : (
          <div className="list">
            {list.map((l) => (
              <ListingCard key={l.id} l={l} onOpen={onOpen} actions={<>
                <button className="btn small" onClick={() => onEdit(l)}>✏️ Editează</button>
                <button className="btn small danger" onClick={() => onDelete(l)}>🗑 Șterge</button>
              </>} />
            ))}
          </div>
        )}
      </div>
    );
  };
  return (
    <section>
      <div className="page-head">
        <div><h1>Anunțurile mele</h1><p className="muted">Anunțurile postate din acest browser (salvate local).</p></div>
        <div className="head-btns">
          <button className="btn primary" onClick={() => go('add-load')}>＋ Încărcare</button>
          <button className="btn" onClick={() => go('add-truck')}>＋ Camion</button>
        </div>
      </div>
      {section('load', 'Încărcările mele')}
      {section('truck', 'Camioanele mele')}
    </section>
  );
}
