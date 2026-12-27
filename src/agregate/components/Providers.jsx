import { lazy, Suspense, useState } from 'react';
import { Factory, SearchX, Truck } from 'lucide-react';
import { Badge, Button, Card, PageHeader, Select } from '../../components/kit';
import { EmptyState, Stars } from '../../components/ui';
import { fmtDate } from '../../utils';
import * as api from '../api';
import { inclText, machineText, mobilText, VEHICLES } from '../materials';
import { BASIS, fmtNum, KINDS, lei, MAP_KINDS, SERVICES, STOCK, UNIT_SHORT } from '../logic';
import { vehText } from './ProviderSetup';
import { Back, CountySelect, F, go, Loaded, placeText, Rows, Thumb, useAgg, useLoad, Verified, AnafBadge } from './common';
import { Pager } from './Requests';
const MapPicker = lazy(() => import('./MapPicker'));
const roles = (p) => [...p.supplier_kinds.map((k) => KINDS[k]), p.own_transport && 'Transport propriu', p.is_transporter && 'Transportator', ...p.services.map((k) => SERVICES[k])].filter(Boolean);

export default function Providers({ title = 'Furnizori și servicii' }) {
  const { meta } = useAgg();
  const [f, setF] = useState({ kind: '', category: '', county: '', offset: 0 });
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? e.target.value : e, offset: 0 });
  const q = useLoad(() => api.listProviders(f), [f]);
  const name = (s) => meta?.categories?.find((c) => c.slug === s)?.name || s;
  return (
    <>
      <PageHeader title={title} actions={<><Button onClick={() => go('harta' + (f.kind ? '/' + f.kind : ''))}>Vezi pe hartă</Button><Button variant="primary" onClick={() => go('devino-furnizor')}>Înscrie firma ta</Button></>} />
      <Card className="mb-5 grid gap-3 p-4 sm:grid-cols-3"><F label="Tip de firmă"><Select value={f.kind} onChange={set('kind')}><option value="">Toate</option>{Object.entries(MAP_KINDS).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}</Select></F><F label="Material"><Select value={f.category} onChange={set('category')}><option value="">Toate</option>{(meta?.categories || []).map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</Select></F><F label="Județ"><CountySelect any="Toate" value={f.county} onChange={set('county')} /></F></Card>
      <Loaded q={q}>{(d) => !d.items.length ? <Card><EmptyState icon={Factory} title="Nicio firmă pentru filtrele alese" action={<Button variant="primary" onClick={() => go('cere-oferta')}>Publică o cerere</Button>}>O cerere publicată ajunge și la firmele din județele vecine.</EmptyState></Card>
        : <><div className="grid gap-3 md:grid-cols-2">{d.items.map((p) => (
          <a key={p.id} href={'#/firma/' + p.id} className="rounded-2xl border border-line bg-surface p-4 text-fg transition-shadow hover:shadow-pop sm:p-5">
            <div className="flex items-start gap-3">{p.photo ? <img src={api.publicUrl(p.photo)} alt="" className="size-14 rounded-xl object-cover" /> : <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-surface-2 text-muted">{p.is_supplier ? <Factory aria-hidden /> : <Truck aria-hidden />}</span>}<div className="min-w-0 flex-1"><b className="font-display text-[17px] font-semibold leading-tight">{p.name}</b><p className="mt-0.5 text-[13px] text-muted">{placeText(p.county, p.locality)}, livrează până la {p.radius_km} km</p></div></div>
            <div className="mt-3 flex flex-wrap items-center gap-2"><AnafBadge small s={p.anaf} /><Verified small on={p.verified} /><Stars small value={p.rating.avg} count={p.rating.count} /></div>
            <p className="mt-2.5 text-[13px] text-fg-2">{roles(p).join(', ')}</p>
            {p.products.length > 0 && <ul className="mt-3 grid gap-1 border-t border-line pt-3 text-[13px]">{p.products.slice(0, 3).map((g, i) => <li key={i} className="flex justify-between gap-3"><span className="truncate">{name(g.category)}{g.granulation && ` ${g.granulation}`}</span><b className="shrink-0 tnum">{g.price_ron ? `${lei(g.price_ron)} / ${UNIT_SHORT[g.unit]}` : 'la cerere'}</b></li>)}{p.products.length > 3 && <li className="text-muted">și încă {p.products.length - 3}</li>}</ul>}
          </a>))}</div><Pager d={d} offset={f.offset} set={(offset) => setF({ ...f, offset })} /></>}
      </Loaded>
    </>
  );
}

export function ProviderPage({ id }) {
  const { meta, session } = useAgg();
  const q = useLoad(() => api.getProvider(id), [id]);
  const name = (s) => meta?.categories?.find((c) => c.slug === s)?.name || s;
  if (!q.loading && !q.err && !q.data) return <Card><EmptyState icon={SearchX} title="Firma nu există sau nu mai este activă" action={<Button onClick={() => go('furnizori')}>Vezi furnizorii</Button>} /></Card>;
  return (
    <Loaded q={q}>{(p) => (
      <>
        <Back to="furnizori">Furnizori și servicii</Back>
        <header className="mb-6"><h1 className="font-display text-[29px] font-semibold leading-tight sm:text-[36px]">{p.name}</h1><div className="mt-3 flex flex-wrap items-center gap-2"><AnafBadge s={p.anaf} />{p.is_supplier && <Badge tone={p.supplier_verified ? 'ok' : 'outline'}>Furnizor {p.supplier_verified ? 'verificat' : 'neverificat'}</Badge>}{p.is_transporter && <Badge tone={p.transporter_verified ? 'ok' : 'outline'}>Transportator {p.transporter_verified ? 'verificat' : 'neverificat'}</Badge>}{p.services.length > 0 && <Badge tone={p.services_verified ? 'ok' : 'outline'}>{p.services.map((k) => SERVICES[k]).join(', ')}: {p.services_verified ? 'verificat' : 'neverificat'}</Badge>}<Stars value={p.rating.avg} count={p.rating.count} /></div></header>
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="grid content-start gap-5">
            {p.description && <p className="max-w-2xl whitespace-pre-line text-[15px] leading-relaxed text-fg-2">{p.description}</p>}
            {p.photos.length > 0 && <div className="flex flex-wrap gap-2.5">{p.photos.map((x) => <Thumb key={x} path={x} pub label="Fotografie firmă" />)}</div>}
            {(p.certificates || p.docs?.length > 0) && <Card className="p-5"><h2 className="font-display text-[18px] font-semibold">Certificări și documente</h2>{p.certificates && <p className="mt-3 whitespace-pre-line text-[13.5px] text-fg-2"><b>Certificări declarate:</b> {p.certificates}</p>}{p.docs?.length > 0 && (session.loggedIn ? <div className="mt-3 flex flex-wrap gap-2">{p.docs.map((y) => <Thumb key={y} path={y} label="Document al firmei" />)}</div> : <p className="mt-3 text-[13px] text-muted">Intră în cont ca să vezi documentele firmei ({p.docs.length}).</p>)}</Card>}
            {p.plants.map((x) => <Card key={x.id} className="p-5"><h2 className="font-display text-[18px] font-semibold">{x.name}</h2><p className="mb-4 mt-0.5 text-[13.5px] text-muted">{x.kind === 'beton' ? 'Stație de betoane' : 'Stație de asfalt'}, {placeText(x.county, x.locality)}</p><Rows items={[['Capacitate', x.capacity ? `${fmtNum(x.capacity)} ${x.kind === 'beton' ? 'm³' : 't'} pe oră` : 'nespecificat'], ['Rază de livrare', `${x.radius_km} km`], ['Comandă minimă', x.min_order ? `${fmtNum(x.min_order)} ${x.kind === 'beton' ? 'm³' : 't'}` : 'nespecificat'], ['Transport', x.own_transport ? 'disponibil' : 'fără transport'], x.kind === 'beton' && ['Autobetoniere', x.mixers ?? 'nespecificat'], x.kind === 'beton' && ['Pompe', x.pumps ?? 'nespecificat'], ['Program', x.schedule || 'nespecificat'], x.address && ['Adresă', x.address]]} />{x.certificates && <p className="mt-4 whitespace-pre-line text-[13.5px] text-fg-2"><b>Certificări declarate:</b> {x.certificates}</p>}{x.docs.length > 0 && (session.loggedIn ? <div className="mt-3 flex flex-wrap gap-2">{x.docs.map((y) => <Thumb key={y} path={y} label="Document de conformitate" />)}</div> : <p className="mt-3 text-[13px] text-muted">Intră în cont ca să vezi documentele de conformitate ({x.docs.length}).</p>)}</Card>)}
            {p.is_supplier && <Card className="p-5"><h2 className="mb-3 font-display text-[18px] font-semibold">Materiale și prețuri orientative</h2>{!p.products.length ? <p className="text-[14px] text-muted">Firma nu a publicat încă materiale.</p> : <div className="overflow-x-auto"><table className="w-full text-left text-[13.5px]"><thead><tr className="border-b border-line-2 text-muted"><th className="py-2 pr-3 font-medium">Material</th><th className="py-2 pr-3 font-medium">Preț</th><th className="py-2 font-medium">Stoc</th></tr></thead><tbody>{p.products.map((g) => <tr key={g.id} className="border-b border-line align-top"><td className="py-2.5 pr-3 font-medium">{name(g.category)}<span className="block text-[12.5px] font-normal text-muted">{g.granulation}</span></td><td className="py-2.5 pr-3 tnum">{g.price_ron ? `${lei(g.price_ron)} / ${UNIT_SHORT[g.unit]}` : 'la cerere'}{g.price_ron && <span className="block text-[12px] text-muted">{g.vat_included ? 'cu TVA' : 'fără TVA'}</span>}</td><td className="py-2.5">{STOCK[g.stock]}{g.stock_qty != null && <span className="block text-[12px] text-muted">{fmtNum(g.stock_qty)} {UNIT_SHORT[g.unit]}</span>}</td></tr>)}</tbody></table></div>}</Card>}
            {p.vehicles.some((v) => !VEHICLES[v.kind]?.machine) && <Card className="p-5"><h2 className="mb-3 font-display text-[18px] font-semibold">Vehicule de transport</h2><ul className="grid gap-2.5 text-[13.5px]">{p.vehicles.filter((v) => !VEHICLES[v.kind]?.machine).map((v) => <li key={v.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-b border-line pb-2.5"><span><b className="font-semibold">{VEHICLES[v.kind].label}</b>{vehText(v) && `, ${vehText(v).slice(0, -2)}`}<span className="block text-muted">{placeText(v.county, v.locality)}, {v.available ? 'disponibil' : 'indisponibil acum'}{inclText(v, VEHICLES[v.kind])}</span>{v.photos?.length > 0 && <span className="mt-2 flex flex-wrap gap-2">{v.photos.map((y) => <Thumb key={y} path={y} pub label="Fotografie vehicul" />)}</span>}</span><b className="tnum">{v.rate_ron ? `${lei(v.rate_ron)} ${BASIS[v.rate_basis]}` : 'tarif la cerere'}</b></li>)}</ul></Card>}
            {p.vehicles.some((v) => VEHICLES[v.kind]?.machine) && <Card className="role-EQUIPMENT p-5" data-testid="public-machines"><h2 className="mb-3 flex items-center gap-2 font-display text-[18px] font-semibold"><span className="size-2.5 rounded-full bg-brand" aria-hidden />Utilaje</h2><ul className="grid gap-2.5 text-[13.5px]">{p.vehicles.filter((v) => VEHICLES[v.kind]?.machine).map((v) => <li key={v.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-b border-line pb-2.5"><span className="min-w-0 flex-1 basis-56"><b className="font-semibold">{v.label || VEHICLES[v.kind].label}</b>{v.label ? `, ${VEHICLES[v.kind].label}` : ''}{machineText(v) && <span className="block text-fg-2">{machineText(v)}</span>}<span className="block text-muted">{placeText(v.county, v.locality)}{v.radius_km ? `, rază ${v.radius_km} km` : ''}, {v.available ? 'disponibil' : v.available_from ? `disponibil din ${fmtDate(v.available_from)}` : 'indisponibil acum'}{inclText(v, VEHICLES[v.kind])}{mobilText(v) && `, ${mobilText(v)}`}</span>{v.photos?.length > 0 && <span className="mt-2 flex flex-wrap gap-2">{v.photos.map((y) => <Thumb key={y} path={y} pub label="Fotografie utilaj" />)}</span>}</span><b className="tnum">{v.rate_ron ? `${lei(v.rate_ron)} ${BASIS[v.rate_basis]}` : 'tarif la cerere'}</b></li>)}</ul></Card>}
            <Card className="p-5"><h2 className="mb-3 font-display text-[18px] font-semibold">Recenzii</h2>{!p.reviews.length ? <p className="text-[14px] text-muted">Încă nu are recenzii. Apar doar după comenzi livrate prin platformă.</p> : <ul className="grid gap-4">{p.reviews.map((w, i) => <li key={i} className="border-b border-line pb-4 last:border-0 last:pb-0"><Stars small value={w.rating} /><p className="mt-1 text-[14px]">{w.comment || 'Fără comentariu'}</p><p className="mt-1 text-[12.5px] text-muted">{w.category}, {fmtDate(w.at.slice(0, 10))}</p></li>)}</ul>}</Card>
          </div>
          <aside className="grid content-start gap-4"><Card className="p-5"><Rows className="sm:grid-cols-1" items={[['CUI', p.cui], ['Registrul comerțului', p.reg_com || 'nespecificat'], ['Locație', placeText(p.county, p.locality)], p.address && ['Adresă', p.address], ['Program', p.schedule || 'nespecificat'], ['Rază de livrare', `${p.radius_km} km`], p.is_supplier && ['Transport propriu', p.own_transport ? 'Da' : 'Nu'], ['Livrări finalizate', p.done]]} /><Button variant="primary" size="lg" className="mt-5 w-full" onClick={() => go('cere-oferta')}>Cere oferte</Button><p className="mt-2 text-[12.5px] text-muted">Cererea ajunge la toate firmele potrivite din zonă, inclusiv la aceasta, dacă ești în raza ei.</p></Card>
            <Suspense fallback={null}><MapPicker lat={p.lat} lng={p.lng} pinned readOnly /></Suspense></aside>
        </div>
      </>)}
    </Loaded>
  );
}
