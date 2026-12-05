import { VEHICLE_TYPES } from '../data/constants';
import { biddingOpen, canBookNow } from '../data/api';
import { isExpired } from '../validation';
import ListingCard from './ListingCard';

export default function Dashboard({ items, session, go, onOpen, onReset, companies }) {
  const available = items.filter((l) => !isExpired(l) && (l.kind !== 'load' || l.status === 'activ'));
  const loads = available.filter((l) => l.kind === 'load');
  const trucks = available.filter((l) => l.kind === 'truck');
  const auctions = loads.filter(biddingOpen);
  const bookNow = loads.filter(canBookNow);
  const fb = available.filter((l) => l.source === 'facebook');
  const myLoads = items.filter((l) => l.kind === 'load' && l.shipperId === session.companyId);
  const roleStat = session.role === 'shipper'
    ? { n: myLoads.reduce((s, l) => s + (l.status === 'activ' ? l.bidCount || 0 : 0), 0), label: 'Oferte primite de tine' }
    : { n: items.filter((l) => l.myBid && ['activa', 'contraoferta'].includes(l.myBid.status)).length, label: 'Ofertele tale active' };
  const byVehicle = VEHICLE_TYPES.map((t) => ({ ...t, n: available.filter((l) => l.vehicleType === t.id).length }));
  const max = Math.max(1, ...byVehicle.map((v) => v.n));
  const closingSoon = [...auctions].sort((a, b) => Date.parse(a.bidDeadline) - Date.parse(b.bidDeadline)).slice(0, 4);
  const latestTrucks = [...trucks].sort((a, b) => b.createdAt - a.createdAt).slice(0, 4);

  return (
    <section>
      <div className="hero">
        <h1>Bursa de transport cu licitație</h1>
        <p>Expeditorii publică încărcări, transportatorii verificați licitează sau rezervă instant la preț fix. Plus anunțurile din grupurile de Facebook, într-un singur loc.</p>
        <div className="hero-actions">
          {session.live && !session.role
            ? <><button className="btn primary" onClick={() => go('loads')}>Vezi încărcările</button><button className="btn" onClick={() => go('account')}>{session.loggedIn ? 'Înregistrează firma' : 'Intră în cont / Cont nou'}</button></>
            : session.role === 'shipper'
            ? <><button className="btn primary" onClick={() => go('add-load')}>＋ Publică o încărcare</button><button className="btn" onClick={() => go('mine')}>Ofertele primite</button></>
            : <><button className="btn primary" onClick={() => go('loads')}>Licitează la încărcări</button><button className="btn" onClick={() => go('add-truck')}>＋ Camion liber</button></>}
          <button className="btn" onClick={() => go('import')}>📥 Import din Facebook</button>
        </div>
      </div>

      <div className="steps">
        <div><b>1. Publică</b><span>Expeditorul pune ruta, ferestrele orare, greutatea, vehiculul și termenul licitației.</span></div>
        <div><b>2. Licitează</b><span>Transportatorii trimit oferte în EUR (cu €/km și media pieței) sau apasă „Rezervă acum”.</span></div>
        <div><b>3. Atribuie</b><span>Expeditorul acceptă oferta sau face o contraofertă, apoi contactele se deschid.</span></div>
        <div><b>4. Livrează și evaluează</b><span>Statusul trece prin În tranzit și Livrat, apoi părțile se evaluează reciproc.</span></div>
      </div>

      {session.live ? (
        <div className="alert info-alert">
          {!session.loggedIn
            ? <span><strong>Platformă live.</strong> Poți vedea încărcările fără cont. Ca să licitezi sau să publici, <button className="link" onClick={() => go('account')}>intră în cont și înregistrează-ți firma</button>. Anunțurile marcate <span className="badge demo">DEMO</span> sunt exemple fictive.</span>
            : session.needsCompany
              ? <span><strong>Mai ai un pas:</strong> <button className="link" onClick={() => go('account')}>înregistrează-ți firma</button> ca Expeditor sau Transportator.</span>
              : <span>Ești conectat ca <b>{session.company?.name}</b> ({session.role === 'carrier' ? 'Transportator' : 'Expeditor'}). Anunțurile marcate <span className="badge demo">DEMO</span> sunt exemple fictive.</span>}
        </div>
      ) : (
        <div className="alert info-alert">
          <span><strong>Mod demo.</strong> Comută sus între <b>Expeditor</b> și <b>Transportator</b> ca să încerci ambele roluri. Firmele și ofertele marcate <span className="badge demo">DEMO</span> sunt fictive; datele se salvează doar în acest browser.</span>
          <button className="btn small" onClick={onReset}>Resetează datele demo</button>
        </div>
      )}

      <div className="stats">
        <button className="stat" onClick={() => go('loads')}><b>{auctions.length}</b><span>Licitații deschise</span></button>
        <button className="stat" onClick={() => go('loads')}><b>{bookNow.length}</b><span>Cu „Rezervă acum”</span></button>
        <button className="stat" onClick={() => go('trucks')}><b>{trucks.length}</b><span>Camioane libere</span></button>
        <button className="stat fb" onClick={() => go('loads')}><b>{fb.length}</b><span>Preluate din Facebook</span></button>
        <button className="stat" onClick={() => go('mine')}><b>{roleStat.n}</b><span>{roleStat.label}</span></button>
      </div>

      <div className="two-col">
        <div>
          <div className="section-head"><h2>Licitații care se închid curând</h2><button className="link" onClick={() => go('loads')}>Vezi toate →</button></div>
          <div className="list">{closingSoon.map((l) => <ListingCard key={l.id} l={l} onOpen={onOpen} company={companies[l.shipperId]} />)}</div>
        </div>
        <div>
          <div className="section-head"><h2>Ultimele camioane libere</h2><button className="link" onClick={() => go('trucks')}>Vezi toate →</button></div>
          <div className="list">{latestTrucks.map((l) => <ListingCard key={l.id} l={l} onOpen={onOpen} company={companies[l.carrierId]} />)}</div>
        </div>
      </div>

      <div className="card">
        <h2>Anunțuri disponibile după tip de vehicul</h2>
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
