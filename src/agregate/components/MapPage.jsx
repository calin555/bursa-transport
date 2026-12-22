import { lazy, Suspense, useMemo, useState } from 'react';
import { LocateFixed, X } from 'lucide-react';
import { Button, Card, Input, PageHeader, Select, cn } from '../../components/kit';
import { Stars } from '../../components/ui';
import * as api from '../api';
import { findPlace, PLACES } from '../geo';
import { kmText, MAP_KINDS } from '../logic';
import { F, go, placeText, useAgg, useLoad, Verified } from './common';
const MapView = lazy(() => import('./MapView'));
// filtrul activ duce la formularul potrivit
const ASK = { statie_betoane: 's-beton', pompa: 'pompa-beton', statie_asfalt: 's-asfalt', asfaltare: 'asfalt-la-cald/executie', utilaje: 's-utilaje', transportator: 's-agregate/transport' };

export default function MapPage({ kind }) {
  const { say } = useAgg();
  const [kinds, setKinds] = useState(MAP_KINDS[kind] ? [kind] : []), [center, setCenter] = useState(null), [radius, setRadius] = useState(50), [town, setTown] = useState(''), [active, setActive] = useState('');
  const q = useLoad(() => api.mapPoints({ kinds, ...(center ? { lat: center.lat, lng: center.lng, radius } : {}) }), [kinds, center, radius]);
  const points = useMemo(() => q.data || [], [q.data]);
  const at = (lat, lng, name = '') => { setCenter({ lat, lng }); setTown(name); };
  const locate = () => navigator.geolocation?.getCurrentPosition((g) => at(g.coords.latitude, g.coords.longitude), () => say('Locația nu este disponibilă. Alege localitatea sau atinge harta.', 'info'), { timeout: 10000 });
  return (
    <>
      <PageHeader title="Harta furnizorilor" sub="Alege locul lucrării ca să vezi firmele din jur." />
      <div role="group" aria-label="Filtre" className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">{Object.entries(MAP_KINDS).map(([k, [t, c]]) => { const on = kinds.includes(k); return <button key={k} type="button" aria-pressed={on} onClick={() => setKinds(on ? kinds.filter((x) => x !== k) : [...kinds, k])} className={cn('inline-flex h-10 shrink-0 items-center gap-2 rounded-full border px-3.5 text-[13.5px] font-medium', on ? 'border-brand bg-brand-soft text-fg' : 'border-line-2 bg-surface text-fg-2')}><span className="size-3 rounded-full border border-white" style={{ background: c }} aria-hidden />{t}</button>; })}</div>
      <div className="mb-4 flex flex-wrap items-end gap-3"><F label="Localitatea lucrării" className="min-w-52 flex-1 sm:max-w-xs"><Input value={town} list="agg-towns" placeholder="ex. Huedin" onChange={(e) => { setTown(e.target.value); const p = findPlace(e.target.value); if (p) at(p.lat, p.lng, e.target.value); }} /></F><datalist id="agg-towns">{PLACES.map((p) => <option key={p.county + p.name} value={p.name} />)}</datalist>
        <F label="Rază"><Select value={radius} disabled={!center} onChange={(e) => setRadius(Number(e.target.value))}>{[10, 25, 50, 100, 200].map((k) => <option key={k} value={k}>{k} km</option>)}</Select></F><Button onClick={locate}><LocateFixed />Locația mea</Button>{center && <Button variant="ghost" onClick={() => { setCenter(null); setTown(''); }}><X />Toată țara</Button>}</div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Suspense fallback={<div className="h-80 animate-pulse rounded-2xl bg-surface-2" />}><MapView points={points} center={center} radius={radius} active={active} onPick={(a, b) => at(a, b)} /></Suspense>
        <div className="grid content-start gap-3">
          <Card className="p-4"><b className="font-display text-[17px] font-semibold" aria-live="polite" data-testid="map-count">{q.err || (q.data ? (points.length === 0 ? 'Nicio firmă aici, deocamdată' : points.length === 1 ? 'Un punct pe hartă' : `${points.length} puncte pe hartă`) : 'Se încarcă…')}</b><p className="mt-1 text-[13px] text-muted">Trimiți o singură cerere, iar toate firmele potrivite din rază o primesc odată.</p><Button variant="primary" className="mt-3 w-full" onClick={() => go('cere-oferta' + (kinds.length === 1 && ASK[kinds[0]] ? '/' + ASK[kinds[0]] : ''))}>Cere oferte din zonă</Button></Card>
          <ul className="grid max-h-[460px] gap-2 overflow-y-auto pr-1">{points.slice(0, 100).map((p) => { const id = p.id + (p.plant || ''); return <li key={id} className={cn('rounded-xl border bg-surface p-3', id === active ? 'border-brand' : 'border-line')}><button type="button" className="w-full text-left" onClick={() => setActive(id)}><b className="block font-semibold leading-tight">{p.name}{p.plant ? `, ${p.plant}` : ''}</b><span className="mt-0.5 block text-[12.5px] text-muted">{placeText(p.county, p.locality)}{p.km != null && `, ${kmText(p.km)}`}</span></button><div className="mt-2 flex flex-wrap items-center gap-2"><Verified small on={p.verified} /><Stars small value={p.rating.avg} count={p.rating.count} /><a className="ml-auto text-[13px] font-semibold text-brand-fg" href={'#/firma/' + p.id}>Vezi firma</a></div></li>; })}</ul>
        </div>
      </div>
    </>
  );
}
