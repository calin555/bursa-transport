import { useState } from 'react';
import { Clock, MapPin, Package, Plus } from 'lucide-react';
import { Badge, Button, Card, Checkbox, PageHeader, Select } from '../../components/kit';
import { EmptyState, timeAgo } from '../../components/ui';
import { fmtDate } from '../../utils';
import * as api from '../api';
import { countyOf } from '../geo';
import { SECTIONS } from '../materials';
import { kmText, lei, MODES, OFFER_STATUS, qtyText, REQ_STATUS } from '../logic';
import { CountySelect, F, go, imgOf, Loaded, Num, placeText, Status, useAct, useAgg, useLoad } from './common';

export function RequestCard({ r, extra }) {
  return (
    <a href={'#/cerere/' + r.id} className="flex gap-3.5 rounded-2xl border border-line bg-surface p-3 text-fg transition-shadow hover:shadow-pop sm:gap-4 sm:p-4">
      <img src={imgOf(r.category)} alt="" className="size-[72px] shrink-0 rounded-xl object-cover sm:size-24" loading="lazy" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2"><b className="font-display text-[16.5px] font-semibold leading-tight">{r.category_name}{r.granulation && r.section !== 'agregate' ? ` ${r.granulation}` : ''}, {qtyText(r.qty, r.unit)}</b>{r.urgent && <Badge tone="bad" size="sm">Urgent</Badge>}</div>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted"><span className="inline-flex items-center gap-1 text-fg-2"><MapPin className="size-3.5" aria-hidden />{placeText(r.county, r.locality)}{r.distance_km != null && `, ${kmText(r.distance_km)}`}</span><span className="inline-flex items-center gap-1"><Clock className="size-3.5" aria-hidden />{['executie', 'utilaje'].includes(r.mode) ? 'începe' : 'livrare'} {fmtDate(r.delivery_date)}{r.time_from ? `, ora ${r.time_from}` : ''}</span></p>
        <p className="mt-1 text-[13px] text-muted">{r.mode === 'utilaje' ? (r.specs?.service === 'lucrare' ? 'Executare lucrare' : 'Închiriere utilaj') : MODES[r.mode]}{r.granulation && r.section === 'agregate' ? `, ${r.granulation}` : ''}{r.specs?.pump ? ', cu pompă' : ''}{r.slots?.length > 1 ? `, ${r.slots.length} livrări` : ''}{r.truck_access === 'mic' ? ', doar camion mic' : ''}</p>
        {extra}
      </div>
    </a>
  );
}

// needs: doar cererile care cer una dintre aceste componente (panourile furnizor / transportator); title: titlul paginii
export default function Requests({ fit, needs, title = 'Cereri disponibile' }) {
  const { me, meta } = useAgg();
  const p = me?.provider;
  // furnizorul pornește de la locația lui; ceilalți aleg județul
  const [f, setF] = useState({ section: '', category: '', county: '', mode: '', radius: p && !fit ? '50' : '', custom: '', urgent: '', sort: p ? 'distanta' : '', offset: 0, fit: !!fit });
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? e.target.value : e, offset: 0 });
  const rad = f.radius === 'x' ? f.custom : f.radius;
  const origin = p ? { lat: p.lat, lng: p.lng } : f.county && rad ? { lat: countyOf(f.county).lat, lng: countyOf(f.county).lng } : {};
  const q = useLoad(() => api.listRequests({ section: f.section, category: f.category, mode: f.mode, urgent: f.urgent, sort: f.sort, offset: f.offset, ...(needs ? { needs_any: needs } : {}), ...(fit && f.fit ? { fit: 'utilaje' } : {}), ...origin, radius: rad || '', county: rad && (p || f.county) ? (p ? f.county : '') : f.county }), [f, p?.id, needs?.join()]);
  return (
    <>
      <PageHeader title={title} sub={p ? 'Distanțele sunt calculate de la punctul firmei tale.' : 'Adresa exactă o vede doar ofertantul ales de client.'} actions={<Button variant="primary" onClick={() => go('cere-oferta')}><Plus />Publică o cerere</Button>} />
      <Card className="mb-5 grid grid-cols-2 gap-3 p-4 lg:grid-cols-6">
        <F label="Secțiune"><Select value={f.section} onChange={(e) => setF({ ...f, section: e.target.value, category: '', offset: 0 })}><option value="">Toate</option>{SECTIONS.filter((s) => s.db !== false).map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</Select></F>
        <F label={fit ? 'Utilaj sau lucrare' : 'Material'}><Select value={f.category} onChange={set('category')}><option value="">Toate</option>{(meta?.categories || []).filter((c) => !f.section || c.section === f.section).map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</Select></F>
        <F label="Județ"><CountySelect any="Toate" value={f.county} onChange={set('county')} /></F>
        <F label={p ? 'Distanță' : 'Distanță de reședința județului'}><Select value={f.radius} disabled={!p && !f.county} onChange={set('radius')}><option value="">{p ? 'Oricare' : 'Tot județul'}</option>{[10, 25, 50, 100].map((k) => <option key={k} value={k}>{k} km</option>)}<option value="x">Altă rază</option></Select></F>
        {f.radius === 'x' && <F label="Raza, km"><Num value={f.custom} onChange={(e) => set('custom')(e.target.value.replace(/\D/g, '').slice(0, 3))} /></F>}
        <F label="Variantă"><Select value={f.mode} onChange={set('mode')}><option value="">Toate</option>{Object.entries(MODES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></F>
        <F label="Urgență"><Select value={f.urgent} onChange={set('urgent')}><option value="">Toate</option><option value="true">Doar urgente</option></Select></F>
        {fit && <Checkbox className="col-span-2 lg:col-span-6" checked={f.fit} onChange={(e) => setF({ ...f, fit: e.target.checked, offset: 0 })} label="Doar ce pot face cu utilajele mele (tipul potrivit, în raza lor de lucru)" />}
      </Card>
      <Loaded q={q}>{(d) => d.items.length === 0
        ? <Card><EmptyState icon={Package} title="Nicio cerere pentru filtrele alese" action={<Button onClick={() => setF({ ...f, section: '', category: '', county: '', mode: '', radius: '', urgent: '', offset: 0 })}>Arată toate cererile</Button>}>Mărește raza sau alege alt material.</EmptyState></Card>
        : <><p className="mb-3 text-[13px] text-muted">{d.total === 1 ? 'O cerere' : `${d.total} cereri`}</p><div className="grid gap-3 lg:grid-cols-2">{d.items.map((r) => <RequestCard key={r.id} r={r} extra={<p className="mt-1.5 text-[12.5px] text-muted">{r.offers === 0 ? 'Nicio ofertă încă' : r.offers === 1 ? 'O ofertă' : `${r.offers} oferte`}, publicată {timeAgo(r.created_at)}</p>} />)}</div><Pager d={d} offset={f.offset} set={(offset) => { setF({ ...f, offset }); window.scrollTo(0, 0); }} /></>}
      </Loaded>
    </>
  );
}
export function Pager({ d, offset, set }) {
  if (d.total <= 20) return null;
  return <div className="mt-5 flex items-center justify-center gap-3"><Button disabled={!offset} onClick={() => set(offset - 20)}>Înapoi</Button><span className="text-[13px] text-muted tnum">{offset / 20 + 1} din {Math.ceil(d.total / 20)}</span><Button disabled={offset + 20 >= d.total} onClick={() => set(offset + 20)}>Înainte</Button></div>;
}

export function MyRequests() {
  const q = useLoad(api.myRequests, []);
  const { dialog } = useAgg(); const [act] = useAct();
  const cancel = async (e, r) => { e.preventDefault(); if (await dialog.confirm({ title: 'Anulezi cererea?', message: 'Ofertanții sunt anunțați, iar cererea dispare din listă.', confirmLabel: 'Anulează cererea', cancelLabel: 'Păstrează', tone: 'danger' }) && await act('c', () => api.cancelRequest(r.id), 'Cererea a fost anulată')) q.reload(); };
  return (
    <Loaded q={q}>{(list) => !list.length ? <Card><EmptyState icon={Package} title="Nu ai publicat nicio cerere" action={<Button variant="primary" onClick={() => go('cere-oferta')}>Cere oferte</Button>}>Publici în două minute și primești oferte de la mai mulți furnizori.</EmptyState></Card>
      : <div className="grid gap-3">{list.map((r) => <RequestCard key={r.id} r={r} extra={<div className="mt-2 flex flex-wrap items-center gap-2 text-[13px]"><Status map={REQ_STATUS} s={r.status} />{r.offers > 0 && <span className="text-fg-2">{r.offers === 1 ? 'o ofertă' : `${r.offers} oferte`}{r.best_ron ? `, de la ${lei(r.best_ron)}` : ''}</span>}{['publicata', 'oferte_primite'].includes(r.status) && <Button size="sm" variant="ghost" className="ml-auto" onClick={(e) => cancel(e, r)}>Anulează</Button>}</div>} />)}</div>}
    </Loaded>
  );
}
// filter: păstrează doar ofertele unui rol (ex. cele cu transport, în panoul transportatorului)
export function MyOffers({ filter }) {
  const q = useLoad(api.myOffers, []);
  return (
    <Loaded q={q}>{(all) => { const list = filter ? all.filter(filter) : all; return !list.length ? <Card><EmptyState icon={Package} title="Nu ai trimis nicio ofertă" action={<Button variant="primary" onClick={() => go('cereri')}>Vezi cererile</Button>} /></Card>
      : <div className="grid gap-3">{list.map((o) => <RequestCard key={o.id} r={o.request} extra={<div className="mt-2 flex flex-wrap items-center gap-2 text-[13px]"><Status map={OFFER_STATUS} s={o.status} /><b className="tnum">{lei(o.total_ron)}</b></div>} />)}</div>; }}
    </Loaded>
  );
}
