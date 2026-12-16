import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Building2, CalendarDays, CheckCircle2, Clock, FileCheck2, History, MapPin, Star, Truck, Wallet } from 'lucide-react';
import * as api from '../data/api';
import ListingCard from './ListingCard';
import { DemoBadge, EmptyState, RouteText, Skeleton, Stars, STATUS_LABEL, TestBadge, VerifyBadges, money, timeAgo } from './ui';
import { openOnClick } from '../utils';
import { placeLabel } from '../data/constants';
import VerificationPanel from './VerificationPanel';
import TrustCard from './TrustCard';
import { Button, Card, CardBody, CardHeader, Eyebrow, Stat, StatStrip, cn } from './kit';

const hintCls = 'text-[12.5px] leading-relaxed text-muted';
const Row = ({ k, v }) => (v === '' || v == null ? null : <div className="flex items-baseline justify-between gap-4 border-b border-line px-5 py-2.5 last:border-b-0"><dt className="text-[13px] text-muted">{k}</dt><dd className="text-right text-[13.5px] font-medium text-fg">{v}</dd></div>);
const StatRow = ({ children, v }) => <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-2.5 text-[13.5px] last:border-b-0"><span className="inline-flex items-center gap-2 text-fg-2 [&_svg]:size-4 [&_svg]:text-muted">{children}</span><b className="font-mono tnum">{v}</b></div>;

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
  if (missing) return <Card><EmptyState icon={Building2} title="Firma nu a fost găsită" action={<Button onClick={() => go('loads')}>Înapoi</Button>} /></Card>;
  if (!c) return <Card className="p-4"><Skeleton rows={6} /></Card>;
  const isCarrier = c.type === 'carrier';
  const theirs = items.filter((l) => (isCarrier ? l.kind === 'truck' && l.carrierId === c.id : l.kind === 'load' && l.shipperId === c.id && l.status === 'activ'));
  const dist = [5, 4, 3, 2, 1].map((s) => [s, ratings.filter((r) => r.stars === s).length]);
  const delivered = history.filter((l) => l.status === 'livrat');
  const volume = history.reduce((s, l) => s + (Number(l.finalPrice) || 0), 0);
  const verifiedCount = [c.cuiVerified, c.viesVerified, c.licenseVerified, c.cmrVerified, c.ibanVerified, c.representativeVerified].filter(Boolean).length;

  return (
    <section className="animate-fade-up grid gap-5">
      <button className="inline-flex items-center gap-1.5 justify-self-start text-[13px] font-medium text-muted transition-colors hover:text-fg" onClick={() => window.history.back()}><ArrowLeft className="size-4" aria-hidden /> Înapoi</button>
      <Card className="flex flex-wrap items-start gap-5 rounded-3xl p-5 sm:p-6">
        <div className="grid size-16 shrink-0 place-items-center rounded-2xl bg-navy font-display text-[22px] font-semibold uppercase text-white shadow-pop" aria-hidden>{c.name.replace(/^(SC|S\.C\.)\s+/i, '').split(' ').slice(0, 2).map((w) => w[0]).join('')}</div>
        <div className="grow min-w-0 basis-64">
          <Eyebrow>{isCarrier ? 'Transportator' : 'Expeditor'}{c.me ? ' · firma ta' : ''}</Eyebrow>
          <h1 className="mt-1.5 flex flex-wrap items-center gap-2 font-display text-[26px] font-semibold leading-tight tracking-[-0.03em] sm:text-[30px]">{c.name} {c.demo && <DemoBadge title="Firmă fictivă pentru demonstrație – fără verificări reale" />} {c.isTest && <TestBadge />}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted">
            <span className="inline-flex items-center gap-1.5"><MapPin className="size-4" aria-hidden />{c.city || '—'}</span>
            <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-4" aria-hidden />membru din {String(c.memberSince || '').split('-').reverse().join('.') || '—'}</span>
            {c.cui && <span className="font-mono tnum">CUI {c.cui}</span>}
          </p>
          <div className="mt-3"><Stars value={c.ratingAvg} count={c.ratingCount} /></div>
        </div>
        <div className="w-full border-t border-line pt-4"><VerifyBadges c={c} /></div>
      </Card>

      <StatStrip className="sm:grid-cols-3">
        <Stat label={`Curse finalizate${c.demo ? ' (demonstrativ)' : ''}`} value={c.completed ?? 0} />
        {isCarrier ? <Stat label="Livrări la timp" value={c.onTimePct != null ? `${c.onTimePct}%` : '—'} sub={c.onTimePct == null ? 'fără date' : undefined} />
          : <Stat label="Termen mediu de plată" value={c.daysToPay != null ? `${c.daysToPay} zile` : '—'} sub={c.daysToPay == null ? 'fără date' : undefined} />}
        <Stat label="Verificări reușite" value={verifiedCount} tone="ok" sub={verifiedCount ? 'confirmate' : undefined} />
      </StatStrip>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader icon={Building2} title="Identitate juridică" />
          <dl>
            <Row k="Denumire afișată" v={c.name} />
            <Row k="Denumire oficială (ANAF)" v={c.officialName || (c.cuiVerified ? '—' : 'neverificată')} />
            <Row k="CUI" v={c.cui ? `${c.cui}${c.cuiVerified ? ' · verificat ANAF' : ' · declarat'}` : 'nedeclarat'} />
            <Row k="TVA intracomunitar" v={c.viesVerified ? 'valid în VIES' : 'neverificat'} />
            {isCarrier && <Row k="Licență transport" v={c.license ? `${c.license}${c.licenseVerified ? ' · verificată' : ' · declarată'}` : 'nedeclarată'} />}
            <Row k="Localitate" v={c.city} />
          </dl>
        </Card>
        <Card>
          <CardHeader icon={FileCheck2} title="Documente verificate" />
          <CardBody className="grid gap-3">
            <VerifyBadges c={c} full />
            <p className={hintCls}>Verde = verificat efectiv (ANAF / VIES automat sau document aprobat de administrator). Gri = declarat de firmă, neverificat.{c.demo ? ' Firmă demonstrativă: nu are verificări reale.' : ''}</p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader icon={Clock} title="Punctualitate și fiabilitate" action={c.demo ? <DemoBadge /> : null} />
          <div className="">
            {isCarrier && <StatRow v={c.onTimePct != null ? `${c.onTimePct}%` : 'fără date'}><Truck aria-hidden /> Livrări la timp</StatRow>}
            {!isCarrier && <StatRow v={c.daysToPay != null ? `${c.daysToPay} zile` : 'fără date'}><Wallet aria-hidden /> Termen mediu de plată</StatRow>}
            {isCarrier && c.fleet != null && <StatRow v={c.fleet}>Camioane în flotă (declarat)</StatRow>}
            {!isCarrier && c.creditScore != null && <StatRow v={`${c.creditScore}/100`}>Scor credit</StatRow>}
            <StatRow v={delivered.length}><CheckCircle2 aria-hidden /> Curse livrate pe platformă</StatRow>
            <StatRow v={ratings.length}>Evaluări primite</StatRow>
          </div>
          {!c.demo && c.onTimePct == null && c.daysToPay == null && <p className={cn(hintCls, 'border-t border-line px-5 py-3')}>Indicatorii se calculează pe măsură ce firma finalizează curse pe platformă.</p>}
        </Card>
        <Card>
          <CardHeader icon={Star} title="Rating" action={<span className="text-[12px] text-muted">{ratings.length} evaluări</span>} />
          <CardBody className="grid gap-2.5">
            {dist.map(([s, n]) => (
              <div key={s} className="flex items-center gap-3 text-[12.5px]"><span className="w-14 shrink-0 text-muted">{s} stele</span><div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-3" role="img" aria-label={`${n} evaluări de ${s} stele`}><div className="h-full rounded-full bg-amber-500" style={{ width: `${ratings.length ? (n / ratings.length) * 100 : 0}%` }} /></div><span className="w-6 text-right font-mono tnum">{n}</span></div>
            ))}
          </CardBody>
        </Card>
      </div>

      <TrustCard companyId={c.id} demo={c.demo} />

      {c.me && session?.companyId === c.id && <VerificationPanel company={c} say={say} onChanged={() => setTick((t) => t + 1)} />}

      <Card>
        <CardHeader icon={History} title="Istoric comercial" sub={`${history.length} curse atribuite · ${money(volume)} volum`} />
        {history.length === 0 ? <EmptyState icon={History} title="Nicio cursă atribuită încă">Cursele câștigate sau atribuite pe platformă apar aici, cu prețul final.</EmptyState> : (
          <ul className="">
            {history.slice(0, 12).map((l) => (
              <li key={l.id} className="flex cursor-pointer items-center gap-4 border-b border-line px-5 py-3 last:border-b-0 hover:bg-surface-2 focus-visible:bg-surface-2" {...openOnClick(() => onOpen(l))}>
                <div className="grid min-w-0 flex-1 gap-1">
                  <RouteText from={placeLabel(l.fromCity, l.fromPostalCode)} fromC={l.fromCountry} to={placeLabel(l.toCity, l.toPostalCode)} toC={l.toCountry} />
                  <span className="flex items-center gap-1.5 text-[12.5px] text-muted">{l.carrierId === id ? 'transportator' : 'expeditor'} · {STATUS_LABEL[l.status]} {l.demo && <DemoBadge />}</span>
                </div>
                <div className="grid shrink-0 justify-items-end"><b className="font-mono text-[15px] tnum">{money(l.finalPrice)}</b><span className="font-mono text-[12px] text-muted tnum">{l.finalPrice && l.distanceKm ? `${(l.finalPrice / l.distanceKm).toFixed(2)} €/km` : ''}</span></div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader title="Recenzii" action={<span className="font-mono text-[12px] text-muted tnum">{ratings.length}</span>} />
        {ratings.length === 0 && <EmptyState icon={Star} title="Nicio recenzie încă">Recenziile pot fi lăsate doar de părțile unei curse livrate.</EmptyState>}
        {ratings.map((r) => (
          <div key={r.id} className="border-b border-line px-5 py-4 last:border-b-0">
            <div className="flex flex-wrap items-center gap-2 text-[13.5px]"><Stars value={r.stars} small /> <b>{names[r.byCompanyId] || 'Firmă'}</b> <small className="text-[12px] text-muted">{timeAgo(r.createdAt)}</small></div>
            {r.comment && <p className="mt-1.5 text-[14px] text-fg-2">{r.comment}</p>}
          </div>
        ))}
      </Card>

      {theirs.length > 0 && (
        <div>
          <div className="mb-3"><h2 className="font-display text-[18px] font-semibold tracking-[-0.02em]">{isCarrier ? 'Camioane libere' : 'Încărcări active'}</h2></div>
          <div className="grid gap-3">{theirs.map((l) => <ListingCard key={l.id} l={l} onOpen={onOpen} session={session} />)}</div>
        </div>
      )}
    </section>
  );
}
