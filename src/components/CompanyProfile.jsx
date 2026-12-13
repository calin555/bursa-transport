import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Building2, CalendarDays, CheckCircle2, Clock, FileCheck2, History, MapPin, Star, Truck, Wallet } from 'lucide-react';
import * as api from '../data/api';
import ListingCard from './ListingCard';
import { DemoBadge, EmptyState, RouteText, Skeleton, Stars, STATUS_LABEL, TestBadge, VerifyBadges, money, timeAgo } from './ui';
import { openOnClick } from '../utils';
import { placeLabel } from '../data/constants';
import VerificationPanel from './VerificationPanel';
import TrustCard from './TrustCard';

const Row = ({ k, v }) => (v === '' || v == null ? null : <div className="drow"><dt>{k}</dt><dd>{v}</dd></div>);

export default function CompanyProfile({ id, items, go, onOpen, session, say }) {
  const [tick, setTick] = useState(0);
  const [c, setC] = useState(null);
  const [missing, setMissing] = useState(false);
  const [ratings, setRatings] = useState([]);
  const [names, setNames] = useState({});
  useEffect(() => {
    (async () => {
      const x = await api.getCompany(id);
      if (!x) { setMissing(true); return; }
      setC(x);
      setRatings(await api.listRatings(id));
      setNames(Object.fromEntries((await api.listCompanies()).map((y) => [y.id, y.name])));
    })().catch(() => setMissing(true));
  }, [id, items, tick]);
  const history = useMemo(() => items.filter((l) => l.kind === 'load' && (l.carrierId === id || l.shipperId === id) && ['atribuit', 'in_tranzit', 'livrat'].includes(l.status)).sort((a, b) => b.createdAt - a.createdAt), [items, id]);
  if (missing) return <div className="card"><EmptyState icon={Building2} title="Firma nu a fost găsită" action={<button className="btn" onClick={() => go('loads')}>Înapoi</button>} /></div>;
  if (!c) return <div className="card"><Skeleton rows={6} /></div>;
  const isCarrier = c.type === 'carrier';
  const theirs = items.filter((l) => (isCarrier ? l.kind === 'truck' && l.carrierId === c.id : l.kind === 'load' && l.shipperId === c.id && l.status === 'activ'));
  const dist = [5, 4, 3, 2, 1].map((s) => [s, ratings.filter((r) => r.stars === s).length]);
  const delivered = history.filter((l) => l.status === 'livrat');
  const volume = history.reduce((s, l) => s + (Number(l.finalPrice) || 0), 0);
  const verifiedCount = [c.cuiVerified, c.viesVerified, c.licenseVerified, c.cmrVerified, c.ibanVerified, c.representativeVerified].filter(Boolean).length;

  return (
    <section className="fade-in">
      <button className="link back" onClick={() => window.history.back()}><ArrowLeft className="ico-sm" aria-hidden /> Înapoi</button>
      <div className="card profile-head">
        <div className="avatar" aria-hidden>{c.name.replace(/^(SC|S\.C\.)\s+/i, '').split(' ').slice(0, 2).map((w) => w[0]).join('')}</div>
        <div className="grow">
          <div className="kind-tag">{isCarrier ? 'Transportator' : 'Expeditor'}{c.me ? ' · firma ta' : ''}</div>
          <h1 className="row wrap">{c.name} {c.demo && <DemoBadge title="Firmă fictivă pentru demonstrație – fără verificări reale" />} {c.isTest && <TestBadge />}</h1>
          <p className="muted small row wrap" style={{ gap: 12 }}>
            <span className="row" style={{ gap: 4 }}><MapPin className="ico-sm" aria-hidden />{c.city || '—'}</span>
            <span className="row" style={{ gap: 4 }}><CalendarDays className="ico-sm" aria-hidden />membru din {String(c.memberSince || '').split('-').reverse().join('.') || '—'}</span>
            {c.cui && <span>CUI {c.cui}</span>}
          </p>
          <Stars value={c.ratingAvg} count={c.ratingCount} />
        </div>
        <VerifyBadges c={c} />
      </div>

      <div className="profile-stats" style={{ marginTop: 12 }}>
        <div><b>{c.completed ?? 0}</b><span>curse finalizate{c.demo ? ' (demonstrativ)' : ''}</span></div>
        {isCarrier ? <div><b>{c.onTimePct != null ? `${c.onTimePct}%` : '—'}</b><span>livrări la timp{c.onTimePct == null ? ' · fără date' : ''}</span></div>
          : <div><b>{c.daysToPay != null ? `${c.daysToPay} zile` : '—'}</b><span>termen mediu de plată{c.daysToPay == null ? ' · fără date' : ''}</span></div>}
        <div><b>{verifiedCount}</b><span>verificări reușite</span></div>
      </div>

      <div className="two-col">
        <div className="card">
          <div className="card-head"><Building2 className="ico" aria-hidden /><h2>Identitate juridică</h2></div>
          <dl className="details" style={{ gridTemplateColumns: '1fr' }}>
            <Row k="Denumire afișată" v={c.name} />
            <Row k="Denumire oficială (ANAF)" v={c.officialName || (c.cuiVerified ? '—' : 'neverificată')} />
            <Row k="CUI" v={c.cui ? `${c.cui}${c.cuiVerified ? ' · verificat ANAF' : ' · declarat'}` : 'nedeclarat'} />
            <Row k="TVA intracomunitar" v={c.viesVerified ? 'valid în VIES' : 'neverificat'} />
            {isCarrier && <Row k="Licență transport" v={c.license ? `${c.license}${c.licenseVerified ? ' · verificată' : ' · declarată'}` : 'nedeclarată'} />}
            <Row k="Localitate" v={c.city} />
          </dl>
        </div>
        <div className="card">
          <div className="card-head"><FileCheck2 className="ico" aria-hidden /><h2>Documente verificate</h2></div>
          <VerifyBadges c={c} full />
          <p className="hint">Verde = verificat efectiv (ANAF / VIES automat sau document aprobat de administrator). Gri = declarat de firmă, neverificat.{c.demo ? ' Firmă demonstrativă: nu are verificări reale.' : ''}</p>
        </div>
      </div>

      <div className="two-col" style={{ marginTop: 12 }}>
        <div className="card">
          <div className="card-head"><Clock className="ico" aria-hidden /><h2>Punctualitate și fiabilitate</h2>{c.demo && <DemoBadge />}</div>
          <div className="stat-rows">
            {isCarrier && <div><span><Truck className="ico-sm" aria-hidden style={{ verticalAlign: -2 }} /> Livrări la timp</span><b>{c.onTimePct != null ? `${c.onTimePct}%` : 'fără date'}</b></div>}
            {!isCarrier && <div><span><Wallet className="ico-sm" aria-hidden style={{ verticalAlign: -2 }} /> Termen mediu de plată</span><b>{c.daysToPay != null ? `${c.daysToPay} zile` : 'fără date'}</b></div>}
            {isCarrier && c.fleet != null && <div><span>Camioane în flotă (declarat)</span><b>{c.fleet}</b></div>}
            {!isCarrier && c.creditScore != null && <div><span>Scor credit</span><b>{c.creditScore}/100</b></div>}
            <div><span><CheckCircle2 className="ico-sm" aria-hidden style={{ verticalAlign: -2 }} /> Curse livrate pe platformă</span><b>{delivered.length}</b></div>
            <div><span>Evaluări primite</span><b>{ratings.length}</b></div>
          </div>
          {!c.demo && c.onTimePct == null && c.daysToPay == null && <p className="hint">Indicatorii se calculează pe măsură ce firma finalizează curse pe platformă.</p>}
        </div>
        <div className="card">
          <div className="card-head"><Star className="ico" aria-hidden /><h2>Rating</h2><span className="sub">{ratings.length} evaluări</span></div>
          <div className="dist">
            {dist.map(([s, n]) => (
              <div key={s} className="bar-row"><span className="bar-label">{s} stele</span><div className="bar" role="img" aria-label={`${n} evaluări de ${s} stele`}><div style={{ width: `${ratings.length ? (n / ratings.length) * 100 : 0}%` }} /></div><span className="bar-n">{n}</span></div>
            ))}
          </div>
        </div>
      </div>

      <TrustCard companyId={c.id} demo={c.demo} />

      {c.me && session?.companyId === c.id && <div style={{ marginTop: 12 }}><VerificationPanel company={c} say={say} onChanged={() => setTick((t) => t + 1)} /></div>}

      <div className="card" style={{ marginTop: 12 }}>
        <div className="card-head"><History className="ico" aria-hidden /><h2>Istoric comercial</h2><span className="sub">{history.length} curse atribuite · {money(volume)} volum</span></div>
        {history.length === 0 ? <EmptyState icon={History} title="Nicio cursă atribuită încă">Cursele câștigate sau atribuite pe platformă apar aici, cu prețul final.</EmptyState> : (
          <ul className="mini-list">
            {history.slice(0, 12).map((l) => (
              <li key={l.id} {...openOnClick(() => onOpen(l))}>
                <div className="grow" style={{ display: 'grid', gap: 2 }}>
                  <RouteText from={placeLabel(l.fromCity, l.fromPostalCode)} fromC={l.fromCountry} to={placeLabel(l.toCity, l.toPostalCode)} toC={l.toCountry} />
                  <span className="muted small">{l.carrierId === id ? 'transportator' : 'expeditor'} · {STATUS_LABEL[l.status]} {l.demo && <DemoBadge />}</span>
                </div>
                <div className="meta-r"><b>{money(l.finalPrice)}</b><span className="muted">{l.finalPrice && l.distanceKm ? `${(l.finalPrice / l.distanceKm).toFixed(2)} €/km` : ''}</span></div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <div className="card-head"><h2>Recenzii</h2><span className="sub">{ratings.length}</span></div>
        {ratings.length === 0 && <EmptyState icon={Star} title="Nicio recenzie încă">Recenziile pot fi lăsate doar de părțile unei curse livrate.</EmptyState>}
        {ratings.map((r) => (
          <div key={r.id} className="review">
            <div className="row wrap"><Stars value={r.stars} small /> <b>{names[r.byCompanyId] || 'Firmă'}</b> <small className="muted">{timeAgo(r.createdAt)}</small></div>
            {r.comment && <p>{r.comment}</p>}
          </div>
        ))}
      </div>

      {theirs.length > 0 && (
        <div>
          <div className="section-head"><h2>{isCarrier ? 'Camioane libere' : 'Încărcări active'}</h2></div>
          <div className="list">{theirs.map((l) => <ListingCard key={l.id} l={l} onOpen={onOpen} session={session} />)}</div>
        </div>
      )}
    </section>
  );
}
