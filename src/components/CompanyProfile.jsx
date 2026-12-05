import { useEffect, useState } from 'react';
import * as api from '../data/api';
import ListingCard from './ListingCard';
import { Stars, VerifyBadges, timeAgo } from './ui';
import VerificationPanel from './VerificationPanel';

export default function CompanyProfile({ id, items, go, onOpen, session, say }) {
  const [tick, setTick] = useState(0);
  const [c, setC] = useState(null);
  const [ratings, setRatings] = useState([]);
  const [names, setNames] = useState({});
  useEffect(() => {
    (async () => {
      setC(await api.getCompany(id));
      setRatings(await api.listRatings(id));
      setNames(Object.fromEntries((await api.listCompanies()).map((x) => [x.id, x.name])));
    })();
  }, [id, items, tick]);
  if (!c) return <p className="muted">Se încarcă…</p>;
  const isCarrier = c.type === 'carrier';
  const theirs = items.filter((l) => (isCarrier ? l.kind === 'truck' && l.carrierId === c.id : l.kind === 'load' && l.shipperId === c.id && l.status === 'activ'));
  const dist = [5, 4, 3, 2, 1].map((s) => [s, ratings.filter((r) => r.stars === s).length]);
  return (
    <section>
      <button className="link back" onClick={() => history.back()}>← Înapoi</button>
      <div className="card profile-head">
        <div className="avatar">{c.name.split(' ').slice(0, 2).map((w) => w[0]).join('')}</div>
        <div>
          <div className="kind-tag">{isCarrier ? 'Transportator' : 'Expeditor'}{c.me ? ' · firma ta' : ''}{c.demo ? ' · DEMO' : ''}</div>
          <h1>{c.name}</h1>
          <p className="muted">📍 {c.city} · membru din {String(c.memberSince || '').split('-').reverse().join('.')}{c.cui ? ` · CUI ${c.cui}` : ''}{c.officialName ? ` · ${c.officialName}` : ''}</p>
          <Stars value={c.ratingAvg} count={c.ratingCount} />
        </div>
      </div>

      <div className="two-col">
        <div className="card">
          <h2>Verificări</h2>
          <VerifyBadges c={c} full />
          <p className="hint">✔ = verificat efectiv (ANAF / VIES automat sau document aprobat de administrator). ○ = declarat de firmă, neverificat.{c.demo ? ' Firmă DEMO (fictivă): nu are verificări reale.' : ''}</p>
        </div>
        <div className="card">
          <h2>Statistici</h2>
          <div className="profile-stats">
            <div><b>{c.completed}</b><span>curse finalizate</span></div>
            {isCarrier ? <div><b>{c.onTimePct != null ? `${c.onTimePct}%` : '—'}</b><span>livrări la timp</span></div> : <div><b>{c.daysToPay != null ? `${c.daysToPay} zile` : '—'}</b><span>termen mediu de plată</span></div>}
            {isCarrier ? <div><b>{c.fleet ?? '—'}</b><span>camioane în flotă</span></div> : <div><b>{c.creditScore ?? '—'}</b><span>scor credit /100</span></div>}
          </div>
          <div className="dist">
            {dist.map(([s, n]) => (
              <div key={s} className="bar-row"><span className="bar-label">{s} ★</span><div className="bar"><div style={{ width: `${ratings.length ? (n / ratings.length) * 100 : 0}%` }} /></div><span className="bar-n">{n}</span></div>
            ))}
          </div>
        </div>
      </div>

      {c.me && session?.companyId === c.id && <VerificationPanel company={c} say={say} onChanged={() => setTick((t) => t + 1)} />}

      <div className="card">
        <h2>Recenzii ({ratings.length})</h2>
        {ratings.length === 0 && <p className="muted">Nicio recenzie încă.</p>}
        {ratings.map((r) => (
          <div key={r.id} className="review">
            <div><span className="stars small">{'★'.repeat(r.stars)}<span className="off">{'★'.repeat(5 - r.stars)}</span></span> <b>{names[r.byCompanyId] || 'Firmă'}</b> <small className="muted">{timeAgo(r.createdAt)}</small></div>
            {r.comment && <p>{r.comment}</p>}
          </div>
        ))}
      </div>

      {theirs.length > 0 && (
        <div>
          <h2>{isCarrier ? 'Camioane libere' : 'Încărcări active'}</h2>
          <div className="list">{theirs.map((l) => <ListingCard key={l.id} l={l} onOpen={onOpen} />)}</div>
        </div>
      )}
    </section>
  );
}
