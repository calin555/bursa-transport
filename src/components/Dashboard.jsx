import { VEHICLE_TYPES } from '../data/constants';
import { todayISO } from '../utils';
import { isExpired } from '../validation';
import ListingCard from './ListingCard';

export default function Dashboard({ items, uid, go, onOpen, onReset }) {
  const active = items.filter((l) => !isExpired(l));
  const loads = active.filter((l) => l.kind === 'load');
  const trucks = active.filter((l) => l.kind === 'truck');
  const mine = items.filter((l) => l.ownerId === uid);
  const fb = active.filter((l) => l.source === 'facebook');
  const today = todayISO();
  const newToday = items.filter((l) => l.ownerId === uid && l.createdAt && new Date(l.createdAt).toISOString().slice(0, 10) === today && !l.demo).length;
  const byVehicle = VEHICLE_TYPES.map((t) => ({ ...t, n: active.filter((l) => l.vehicleType === t.id).length }));
  const max = Math.max(1, ...byVehicle.map((v) => v.n));
  const latest = (arr) => [...arr].sort((a, b) => b.createdAt - a.createdAt).slice(0, 4);

  return (
    <section>
      <div className="hero">
        <h1>Bursa de transport</h1>
        <p>Găsește încărcături și camioane libere în România și Europa – gratuit, direct, fără intermediari.</p>
        <div className="hero-actions">
          <button className="btn primary" onClick={() => go('add-load')}>＋ Adaugă încărcare</button>
          <button className="btn" onClick={() => go('add-truck')}>＋ Adaugă camion liber</button>
          <button className="btn" onClick={() => go('import')}>📥 Import din Facebook</button>
        </div>
      </div>

      <div className="alert info-alert">
        <span><strong>Date demo.</strong> Anunțurile marcate <span className="badge demo">DEMO</span> sunt fictive, pentru testare. Anunțurile tale sunt salvate doar în acest browser.</span>
        <button className="btn small" onClick={onReset}>Resetează datele demo</button>
      </div>

      <div className="stats">
        <button className="stat" onClick={() => go('loads')}><b>{loads.length}</b><span>Încărcături active</span></button>
        <button className="stat" onClick={() => go('trucks')}><b>{trucks.length}</b><span>Camioane libere</span></button>
        <button className="stat" onClick={() => go('mine')}><b>{mine.length}</b><span>Anunțurile mele</span></button>
        <button className="stat fb" onClick={() => go('loads')}><b>{fb.length}</b><span>Preluate din Facebook</span></button>
        <div className="stat plain"><b>{newToday}</b><span>Adăugate azi de tine</span></div>
      </div>

      <div className="two-col">
        <div>
          <div className="section-head"><h2>Ultimele încărcături</h2><button className="link" onClick={() => go('loads')}>Vezi toate →</button></div>
          <div className="list">{latest(loads).map((l) => <ListingCard key={l.id} l={l} onOpen={onOpen} />)}</div>
        </div>
        <div>
          <div className="section-head"><h2>Ultimele camioane libere</h2><button className="link" onClick={() => go('trucks')}>Vezi toate →</button></div>
          <div className="list">{latest(trucks).map((l) => <ListingCard key={l.id} l={l} onOpen={onOpen} />)}</div>
        </div>
      </div>

      <div className="card">
        <h2>Anunțuri după tip de vehicul</h2>
        <div className="bars">
          {byVehicle.map((v) => (
            <div className="bar-row" key={v.id}>
              <span className="bar-label">{v.label}</span>
              <div className="bar"><div style={{ width: `${(v.n / max) * 100}%` }} /></div>
              <span className="bar-n">{v.n}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
