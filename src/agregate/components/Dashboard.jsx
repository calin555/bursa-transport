// Panourile de control ale celor patru roluri (cumpărător, furnizor, transportator, utilaje și servicii). Refolosesc paginile existente
// (cereri, oferte, comenzi, catalog, flotă) filtrate pe rol; datele vin din aceleași funcții RPC, verificate pe server.
import { useState } from 'react';
import { ArrowRight, MapPin, Navigation, Plus, ShieldCheck } from 'lucide-react';
import { Button, Card, Input, PageHeader, Select, cn } from '../../components/kit';
import { EmptyState } from '../../components/ui';
import * as api from '../api';
import { coverText, lei, num, OFFER_STATUS, STOCK, UNIT_SHORT } from '../logic';
import { earned, isActiveOrder, isCarrierWork, isEquipmentWork, isSupplierWork, NEEDS, ROLES } from '../roles';
import { VEHICLES } from '../materials';
import { go, Loaded, Note, placeText, Status, useAct, useAgg, useLoad, AnafBadge } from './common';
import { AuthGate } from './Account';
import { MyOffers, MyRequests, RequestCard } from './Requests';
import Requests from './Requests';
import Providers from './Providers';
import { OrderList } from './Orders';
import { AccountState, Plants, Products, Vehicles } from './ProviderSetup';
import Machines from './Machines';
import { ITEM_ICON, RoleBar, RoleIcon } from './RoleUi';

const DONE = (o) => !isActiveOrder(o) && o.status !== 'anulat';

export default function Dashboard({ role, tab, held }) {
  const { me } = useAgg(); const r = ROLES[role];
  const t = r.items.some(([k]) => k === tab) ? tab : 'panou';
  return (
    <AuthGate page intro={`${r.title}: intră în cont ca să deschizi panoul.`}>
      {me === undefined ? null : !held.includes(role) ? <Activate role={role} /> : (
        <div className={'role-' + role}>
          <RoleBar role={role} current={t} />
          <Section role={role} tab={t} />
        </div>
      )}
    </AuthGate>
  );
}

function Section({ role, tab }) {
  const { me } = useAgg();
  if (tab === 'panou') return <Overview role={role} />;
  const k = role + ':' + tab;
  switch (k) {
    case 'BUYER:cereri': return <><PageHeader title="Cererile mele" actions={<New />} /><MyRequests /></>;
    case 'BUYER:oferte': return <ReceivedOffers />;
    case 'BUYER:comenzi': return <RoleOrders title="Comenzi" pick={(o) => o.role === 'client'} empty="O comandă apare aici după ce accepți o ofertă." />;
    case 'BUYER:apropiere': return <Providers title="Furnizori din apropiere" />;
    case 'SUPPLIER:cereri': return <Requests needs={NEEDS.SUPPLIER} title="Cereri disponibile" />;
    case 'SUPPLIER:oferte': return <><PageHeader title="Oferte trimise" sub="Ofertele tale care includ material." /><MyOffers filter={(o) => isSupplierWork(o.covers)} /></>;
    case 'SUPPLIER:catalog': return <><PageHeader title="Catalog produse" sub="Materialele, sortimentele și prețurile văzute de clienți pe pagina firmei." /><Part render={(d, reload) => <Products d={d} reload={reload} />} /></>;
    case 'SUPPLIER:preturi': return <><PageHeader title="Prețuri și stocuri" sub="Actualizezi rapid prețul și stocul fiecărui material." /><Part render={(d, reload) => <PriceStock d={d} reload={reload} />} /></>;
    case 'SUPPLIER:puncte': return <><PageHeader title="Puncte de lucru" /><Part render={(d, reload) => <WorkPoints d={d} reload={reload} p={me.provider} />} /></>;
    case 'SUPPLIER:vanzari': return <RoleOrders title="Vânzări" pick={(o) => o.role === 'provider' && isSupplierWork(o.covers)} total="Valoarea vânzărilor livrate" empty="Vânzările apar aici după ce un client îți acceptă oferta." />;
    case 'CARRIER:curse': return <Requests needs={NEEDS.CARRIER} title="Curse disponibile" />;
    case 'CARRIER:oferte': return <><PageHeader title="Oferte de transport" sub="Ofertele tale care includ transport." /><MyOffers filter={(o) => isCarrierWork(o.covers)} /></>;
    case 'CARRIER:flota': return <><PageHeader title="Flotă" sub="Basculante, camioane și autobetoniere, cu tarifele tale." /><Part render={(d, reload) => <Vehicles d={d} reload={reload} scope="transport" />} /></>;
    case 'CARRIER:active': return <RoleOrders title="Transporturi active" pick={(o) => o.role === 'provider' && isCarrierWork(o.covers) && isActiveOrder(o)} empty="Nu ai transporturi în desfășurare." />;
    case 'CARRIER:istoric': return <RoleOrders title="Istoric și încasări" pick={(o) => o.role === 'provider' && isCarrierWork(o.covers) && o.status !== 'anulat' && !isActiveOrder(o)} total="Încasări din transporturile livrate" empty="Transporturile livrate apar aici." />;
    case 'EQUIPMENT:lucrari': return <Requests needs={NEEDS.EQUIPMENT} title="Lucrări disponibile" fit />;
    case 'EQUIPMENT:oferte': return <><PageHeader title="Oferte" sub="Ofertele tale pentru închirieri de utilaje, pompare și lucrări." /><MyOffers filter={(o) => isEquipmentWork(o.covers)} /></>;
    case 'EQUIPMENT:utilaje': return <><PageHeader title="Utilajele mele" sub="Tipul, datele tehnice, tariful, raza de lucru și disponibilitatea fiecărui utilaj." /><Part render={(d, reload) => <Machines d={d} reload={reload} />} /></>;
    default: return null;
  }
}

const New = () => <Button variant="primary" onClick={() => go('cere-oferta')}><Plus />Solicită ofertă</Button>;

// datele firmei (catalog, stații, flotă), încărcate o singură dată pentru secțiunea deschisă
function Part({ render }) {
  const { me } = useAgg(); const id = me?.provider?.id;
  const q = useLoad(() => api.getProvider(id), [id]);
  return <Loaded q={q}>{(d) => render(d, q.reload)}</Loaded>;
}

function RoleOrders({ title, pick, total, empty }) {
  const q = useLoad(api.myOrders, []);
  return (
    <>
      <PageHeader title={title} />
      <Loaded q={q}>{(all) => {
        const list = all.filter(pick);
        return <>
          {total && list.length > 0 && <Card className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1 p-4"><span className="text-[13.5px] text-muted">{total}</span><b className="font-display text-[22px] font-semibold tnum text-brand-fg">{lei(earned(list))}</b><span className="w-full text-[12.5px] text-muted">Clienții plătesc direct firmei tale; CargoBursa nu încasează banii. Suma adună comenzile livrate și finalizate.</span></Card>}
          {!list.length ? <Card><EmptyState title="Nimic aici încă">{empty}</EmptyState></Card> : <OrderList list={list} />}
        </>;
      }}</Loaded>
    </>
  );
}

function ReceivedOffers() {
  const q = useLoad(api.receivedOffers, []);
  return (
    <>
      <PageHeader title="Oferte primite" sub="Toate ofertele de la furnizori și transportatori, pentru cererile tale. Deschide cererea ca să compari și să accepți." actions={<New />} />
      <Loaded q={q}>{(list) => !list.length ? <Card><EmptyState title="Nicio ofertă primită încă" action={<New />}>Publici o cerere în două minute, iar ofertele apar aici.</EmptyState></Card>
        : <div className="grid gap-3 lg:grid-cols-2" data-testid="received-offers">{list.map((o) => <RequestCard key={o.id} r={o.request} extra={
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px]"><b className="text-fg">{o.provider?.name || 'Ofertant'}</b><AnafBadge small s={o.provider?.anaf} /><Status map={OFFER_STATUS} s={o.status} /><b className="ml-auto tnum">{lei(o.total_ron)}</b><span className="w-full text-muted">Oferă: {coverText(o.covers) || 'nespecificat'}</span></div>} />)}</div>}
      </Loaded>
    </>
  );
}

function PriceStock({ d, reload }) {
  const { meta } = useAgg(); const [act, busy] = useAct();
  const [edit, setEdit] = useState({});
  const name = (s) => meta?.categories?.find((c) => c.slug === s)?.name || s;
  const val = (x, k) => edit[x.id]?.[k] ?? (k === 'stock' ? x.stock : String(x[k] ?? '').replace('.', ','));
  const set = (x, k) => (e) => setEdit({ ...edit, [x.id]: { ...edit[x.id], [k]: e.target.value } });
  const save = async (x) => { if (await act('p' + x.id, () => api.saveProduct({ ...x, price_ron: num(val(x, 'price_ron')), stock: val(x, 'stock'), stock_qty: num(val(x, 'stock_qty')) }), 'Prețul și stocul au fost salvate')) { setEdit({ ...edit, [x.id]: undefined }); reload(); } };
  if (!d.products.length) return <Card><EmptyState title="Catalogul este gol" action={<Button variant="primary" onClick={() => go('furnizor/catalog')}>Adaugă materiale</Button>}>Adaugă întâi materialele în catalog.</EmptyState></Card>;
  return (
    <div className="grid gap-3" data-testid="price-stock">
      {d.products.map((x) => (
        <Card key={x.id} as="form" className="grid grid-cols-2 items-end gap-3 p-4 sm:grid-cols-[1.4fr_1fr_1fr_1fr_auto]" onSubmit={(e) => { e.preventDefault(); save(x); }}>
          <div className="col-span-2 sm:col-span-1"><b className="font-semibold">{name(x.category)}</b><span className="block text-[12.5px] text-muted">{x.granulation || 'sortiment nespecificat'}, {x.vat_included ? 'TVA inclus' : 'fără TVA'}</span></div>
          <label className="grid gap-1 text-[12px] font-medium text-fg-2">Preț, lei / {UNIT_SHORT[x.unit] || x.unit}<Input inputMode="decimal" value={val(x, 'price_ron')} onChange={set(x, 'price_ron')} placeholder="la cerere" /></label>
          <label className="grid gap-1 text-[12px] font-medium text-fg-2">Stoc<Select value={val(x, 'stock')} onChange={set(x, 'stock')}>{Object.entries(STOCK).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></label>
          <label className="grid gap-1 text-[12px] font-medium text-fg-2">Cantitate, {UNIT_SHORT[x.unit] || x.unit}<Input inputMode="decimal" value={val(x, 'stock_qty')} onChange={set(x, 'stock_qty')} placeholder="nespecificat" /></label>
          <Button type="submit" variant="primary" className="col-span-2 sm:col-span-1" disabled={!edit[x.id] || busy === 'p' + x.id}>Salvează</Button>
        </Card>
      ))}
    </div>
  );
}

function WorkPoints({ d, reload, p }) {
  const plants = p.supplier_kinds.some((k) => /^statie/.test(k));
  return (
    <div className="grid gap-4">
      <Card className="flex flex-wrap items-start gap-4 p-5">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-fg"><MapPin className="size-5" aria-hidden /></span>
        <div className="min-w-0 flex-1 basis-56"><h2 className="font-display text-[17px] font-semibold">Punctul principal</h2><p className="mt-1 text-[14px] text-fg-2">{placeText(p.county, p.locality)}{p.address ? `, ${p.address}` : ''}</p><p className="mt-1 text-[12.5px] text-muted">De aici se calculează distanțele până la clienți și raza de livrare{p.radius_km ? ` (${p.radius_km} km)` : ''}.</p></div>
        <div className="flex flex-wrap gap-2">{p.lat != null && <Button as="a" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`}><Navigation />Hartă</Button>}<Button onClick={() => go('firma-mea')}>Modifică</Button></div>
      </Card>
      {plants ? <><h2 className="font-display text-[18px] font-semibold">Stații</h2><Plants d={d} reload={reload} /></>
        : <Note>Stațiile de betoane și de asfalt apar aici ca puncte de lucru separate, fiecare cu raza și programul ei. Pentru balastiere, cariere și depozite, punctul principal este cel de mai sus.</Note>}
    </div>
  );
}

function Overview({ role }) {
  const { me } = useAgg(); const r = ROLES[role]; const p = me?.provider;
  const q = useLoad(() => Promise.all([
    role === 'BUYER' ? api.myRequests() : api.myOffers(),
    role === 'BUYER' ? api.receivedOffers() : Promise.resolve(null),
    api.myOrders(),
    role === 'BUYER' || !p ? Promise.resolve(null) : api.getProvider(p.id),
  ]), [role, p?.id]);
  return (
    <>
      <PageHeader eyebrow={<span className="inline-flex items-center gap-1.5"><RoleIcon role={role} className="size-3.5" />Rol activ: {r.label}</span>} title={`Panou ${r.label.toLowerCase()}`}
        sub={role === 'BUYER' ? 'Cererile, ofertele și comenzile tale.' : p?.name} actions={role === 'BUYER' ? <New /> : <Button onClick={() => go('firma-mea')}>Datele firmei</Button>} />
      {role !== 'BUYER' && p && <AccountState p={p} />}
      <Loaded q={q}>{([a, b, orders, d]) => {
        const mine = (pick) => orders.filter(pick);
        const n = role === 'BUYER' ? {
          solicita: [null, 'Publici gratuit, primești oferte cu totalul cu TVA'],
          cereri: [a.filter((x) => ['publicata', 'oferte_primite'].includes(x.status)).length, 'cereri deschise'],
          oferte: [b.filter((x) => x.status === 'activa').length, 'oferte active de comparat'],
          comenzi: [mine((o) => o.role === 'client' && isActiveOrder(o)).length, 'comenzi în desfășurare'],
          apropiere: [null, 'Balastiere, stații și transportatori pe hartă'],
        } : role === 'SUPPLIER' ? {
          cereri: [null, 'Cereri cu material din zona ta'],
          oferte: [a.filter((o) => isSupplierWork(o.covers) && o.status === 'activa').length, 'oferte active'],
          catalog: [d?.products.length ?? 0, 'materiale în catalog'],
          preturi: [d?.products.filter((x) => x.stock === 'epuizat').length ?? 0, 'materiale epuizate'],
          puncte: [1 + (d?.plants?.length || 0), 'puncte de lucru'],
          vanzari: [mine((o) => o.role === 'provider' && isSupplierWork(o.covers) && isActiveOrder(o)).length, 'vânzări în desfășurare'],
        } : role === 'EQUIPMENT' ? {
          lucrari: [null, 'Închirieri și lucrări din raza utilajelor tale'],
          oferte: [a.filter((o) => isEquipmentWork(o.covers) && o.status === 'activa').length, 'oferte active'],
          utilaje: [d?.vehicles?.filter((x) => VEHICLES[x.kind]?.machine).length ?? 0, `utilaje înscrise, ${d?.vehicles?.filter((x) => VEHICLES[x.kind]?.machine && x.available).length ?? 0} disponibile`],
        } : {
          curse: [null, 'Curse de transport din zona ta'],
          oferte: [a.filter((o) => isCarrierWork(o.covers) && o.status === 'activa').length, 'oferte active'],
          flota: [d?.vehicles?.filter((x) => !VEHICLES[x.kind]?.machine).length ?? 0, 'vehicule de transport'],
          active: [mine((o) => o.role === 'provider' && isCarrierWork(o.covers) && isActiveOrder(o)).length, 'transporturi în desfășurare'],
          istoric: [lei(earned(mine((o) => o.role === 'provider' && isCarrierWork(o.covers) && DONE(o)))), 'încasări din transporturi livrate'],
        };
        return (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3" data-testid="role-overview">
            {r.items.map(([k, label, to], i) => {
              const I = ITEM_ICON[k], [val, cap] = n[k] || [];
              return (
                <a key={k} href={'#/' + to} className={cn('group flex min-h-[132px] flex-col gap-2 rounded-2xl border p-4 transition-shadow hover:shadow-pop', i === 0 ? 'border-brand bg-brand text-white' : 'border-line bg-surface text-fg')}>
                  <span className="flex items-center justify-between"><span className={cn('grid size-10 place-items-center rounded-xl', i === 0 ? 'bg-white/15' : 'bg-brand-soft text-brand-fg')}>{I && <I className="size-5" aria-hidden />}</span><ArrowRight className={cn('size-4 transition-transform group-hover:translate-x-0.5', i === 0 ? 'text-white/80' : 'text-muted')} aria-hidden /></span>
                  <b className="font-display text-[15.5px] font-semibold leading-tight">{label}</b>
                  {val != null && <span className="font-display text-[24px] font-semibold leading-none tnum">{val}</span>}
                  <span className={cn('text-[12.5px] leading-snug', i === 0 ? 'text-white/85' : 'text-muted')}>{cap}</span>
                </a>
              );
            })}
          </div>
        );
      }}</Loaded>
      {role === 'EQUIPMENT' && <div className="mt-8"><RoleOrders title="Lucrări contractate" pick={(o) => o.role === 'provider' && isEquipmentWork(o.covers) && o.status !== 'anulat'} total="Valoarea lucrărilor finalizate" empty="Lucrările apar aici după ce un client îți acceptă oferta." /></div>}
    </>
  );
}

// rol nedeținut: explicăm ce trebuie și unde se activează (verificările sunt pe server)
function Activate({ role }) {
  const { me, reload } = useAgg(); const r = ROLES[role]; const p = me?.provider; const [act, busy] = useAct();
  // transportator / utilaje: rolul se adaugă direct firmei existente (același CUI și aceleași verificări), fără cont nou
  const quick = p && ['CARRIER', 'EQUIPMENT'].includes(role), owner = me?.provider_role === 'titular';
  const add = () => act('r', async () => { await api.addRole(role); await reload(); }, `Rolul „${r.label}” a fost adăugat firmei ${p.name}.`);
  const steps = role === 'BUYER'
    ? ['Poți cumpăra ca persoană fizică sau ca firmă (cu CUI).', 'Rolul se activează la prima cerere sau din datele contului.']
    : ['Verificăm firma prin CUI, direct la ANAF (denumire, statut fiscal, TVA).', 'Încarci documentele de reprezentare și, după caz, certificările.', role === 'SUPPLIER' ? 'Adaugi materialele, prețurile și stocurile.' : role === 'EQUIPMENT' ? 'Adaugi utilajele: tipul, datele tehnice, tariful, raza de lucru și fotografiile.' : 'Adaugi basculantele, camioanele și autobetonierele, cu tarifele tale.'];
  return (
    <div className={cn('role-' + role, 'mx-auto max-w-2xl')}>
      <Card className="overflow-hidden">
        <div className="flex items-center gap-4 bg-brand p-5 text-white sm:p-6"><span className="grid size-12 place-items-center rounded-2xl bg-white/15"><RoleIcon role={role} className="size-6" /></span><div><p className="text-[12px] font-semibold uppercase tracking-[.08em] text-white/80">Rol: {r.label}</p><h1 className="font-display text-[24px] font-semibold leading-tight text-white">{r.title}</h1></div></div>
        <div className="grid gap-4 p-5 sm:p-6">
          <p className="text-[14.5px] text-fg-2">{r.text}</p>
          <ol className="grid gap-2.5">{steps.map((s, i) => <li key={s} className="flex gap-3 text-[14px]"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-soft text-[12px] font-bold text-brand-fg">{i + 1}</span>{s}</li>)}</ol>
          {role !== 'BUYER' && <p className="flex items-center gap-2 text-[12.5px] text-muted"><ShieldCheck className="size-4 text-ok" aria-hidden />Ofertele se pot trimite doar după verificarea ANAF și aprobarea reprezentantului.</p>}
          <div className="flex flex-wrap gap-2.5">
            {role === 'BUYER' ? <><Button variant="primary" size="lg" onClick={() => go('cere-oferta')}>Solicită ofertă<ArrowRight /></Button><Button size="lg" onClick={() => go('cont')}>Setează în cont</Button></>
              : quick ? <Button variant="primary" size="lg" disabled={!owner || !!busy} onClick={add} data-testid="add-role">Adaugă rolul la {p.name}<ArrowRight /></Button>
              : <Button variant="primary" size="lg" onClick={() => go(p ? 'firma-mea' : r.activate)}>{p ? `Adaugă rolul de ${r.label.toLowerCase()} la firmă` : r.cta}<ArrowRight /></Button>}
          </div>
          {quick && <p className="text-[12.5px] text-muted">{owner ? 'Folosim aceeași firmă, cu aceeași verificare ANAF și aceleași documente. Nu îți trebuie alt cont.' : 'Doar titularul contului firmei poate adăuga roluri.'}</p>}
          {p && role === 'SUPPLIER' && <p className="text-[12.5px] text-muted">În datele firmei bifezi „Furnizor” și tipul (balastieră, carieră, depozit, stație) și salvezi.</p>}
        </div>
      </Card>
    </div>
  );
}
