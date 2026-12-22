import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Card, Checkbox, Input, PageHeader, Segmented, Select, Textarea } from '../../components/kit';
import { EmptyState } from '../../components/ui';
import * as api from '../api';
import { VEHICLES } from '../materials';
import { BASIS, fmtNum, KINDS, lei, num, STOCK, UNIT_SHORT } from '../logic';
import { CountySelect, F, Files, go, Loaded, Note, Num, placeText, PlacePicker, useAct, useAgg, useLoad, Verified } from './common';
import { AuthGate } from './Account';

export function ProviderForm({ want }) {
  const { me, reload } = useAgg();
  const p = me?.provider, c = me?.company, locked = !!c?.cui, [act, busy] = useAct();
  const [f, setF] = useState(() => ({ is_supplier: !!p?.is_supplier || want === 'furnizor', is_transporter: !!p?.is_transporter || want === 'transportator', own_transport: !!p?.own_transport, supplier_kinds: p?.supplier_kinds || [], name: (locked && c.name) || p?.name || '', cui: (locked && c.cui) || p?.cui || '', reg_com: p?.reg_com || '', place: p?.active ? { county: p.county, locality: p.locality, lat: p.lat, lng: p.lng, exact: true } : {}, address: p?.address || '', radius_km: String(p?.radius_km ?? 50), schedule: p?.schedule || '', description: p?.description || '', phone: p?.phone || c?.phone || '', contact_name: p?.contact_name || c?.contact || '', photos: p?.photos || [], terms: !!me?.member }));
  const [look, setLook] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const chk = (k) => (e) => setF({ ...f, [k]: e.target.checked });
  // datele firmei din ANAF, prin aceeași funcție ca la înregistrarea pe platformă
  const anaf = async () => { if (!api.roCuiValid(f.cui)) { setLook(f.cui ? 'CUI invalid: verifică cifrele.' : ''); return; } setLook('Caut firma…'); const r = await api.lookupCompany('RO', f.cui.replace(/^RO|\s/gi, '')).catch(() => null); if (r?.ok && r.company?.name) { setF((o) => ({ ...o, name: r.company.name, reg_com: r.company.reg_com || o.reg_com })); setLook('Date preluate de la ANAF.'); } else setLook('Nu am putut prelua datele. Completează denumirea manual.'); };
  const save = (e) => { e.preventDefault(); act('p', async () => {
    if (f.place.lat == null || !f.place.locality) throw new Error('Alege localitatea și punctul pe hartă.');
    if (!me?.member) await api.saveMember({ terms: f.terms, contact_name: f.contact_name, phone: f.phone });
    const { place, terms: _t, ...rest } = f;
    await api.saveProvider({ ...rest, radius_km: num(f.radius_km), county: place.county, locality: place.locality, lat: place.lat, lng: place.lng });
    await reload(); go(p ? 'firma-mea' : f.is_supplier ? 'firma-mea/materiale' : 'firma-mea/vehicule');
  }, p ? 'Datele firmei au fost salvate' : 'Firma este înscrisă. Adaugă acum ce oferi.'); };
  return (
    <form className="grid gap-4" onSubmit={save} noValidate>
      <Card className="grid gap-4 p-5"><h2 className="font-display text-[18px] font-semibold">Ce oferi</h2>
        <div className="grid gap-3"><Checkbox checked={f.is_supplier} onChange={chk('is_supplier')} label="Vând agregate (furnizor)" />
          {f.is_supplier && <div className="ml-6 grid gap-3 border-l-2 border-line-2 pl-4"><div className="flex flex-wrap gap-x-6 gap-y-2">{Object.entries(KINDS).map(([k, t]) => <Checkbox key={k} checked={f.supplier_kinds.includes(k)} onChange={(e) => setF({ ...f, supplier_kinds: e.target.checked ? [...f.supplier_kinds, k] : f.supplier_kinds.filter((x) => x !== k) })} label={t} />)}</div><Checkbox checked={f.own_transport} onChange={chk('own_transport')} label="Am transport propriu pentru livrări" /></div>}
          <Checkbox checked={f.is_transporter} onChange={chk('is_transporter')} label="Transport agregate (transportator)" /></div></Card>
      <Card className="grid gap-4 p-5"><h2 className="font-display text-[18px] font-semibold">Firma</h2>
        {locked && <Note>Datele de identificare sunt cele din contul tău CargoBursa.</Note>}
        <div className="grid gap-4 sm:grid-cols-2"><F label="CUI" required hint={look}><Input value={f.cui} disabled={locked} maxLength={14} onChange={set('cui')} onBlur={locked ? undefined : anaf} /></F><F label="Denumire firmă" required><Input value={f.name} disabled={locked} maxLength={160} onChange={set('name')} /></F><F label="Nr. registrul comerțului"><Input value={f.reg_com} maxLength={40} onChange={set('reg_com')} /></F><F label="Persoană de contact"><Input value={f.contact_name} maxLength={120} onChange={set('contact_name')} /></F><F label="Telefon" required hint="Clientul îl vede după ce îți acceptă oferta."><Input type="tel" value={f.phone} maxLength={25} onChange={set('phone')} /></F></div></Card>
      <Card className="grid gap-4 p-5"><h2 className="font-display text-[18px] font-semibold">{f.is_supplier ? 'Punctul de încărcare' : 'De unde pleci'}</h2>
        <PlacePicker value={f.place} onChange={(place) => setF((o) => ({ ...o, place }))} />
        <div className="grid gap-4 sm:grid-cols-2"><F label="Adresă" hint="Apare pe pagina publică a firmei."><Input value={f.address} maxLength={200} onChange={set('address')} /></F><F label="Rază de livrare, km"><Num value={f.radius_km} onChange={set('radius_km')} /></F></div></Card>
      <Card className="grid gap-4 p-5"><h2 className="font-display text-[18px] font-semibold">Prezentare</h2>
        <F label="Program de lucru"><Input value={f.schedule} maxLength={200} onChange={set('schedule')} placeholder="ex. luni–vineri 7–17, sâmbătă 7–13" /></F><F label="Descriere"><Textarea value={f.description} maxLength={1500} onChange={set('description')} /></F><Files label="Fotografii (publice)" pub max={8} value={f.photos} onChange={(photos) => setF((o) => ({ ...o, photos }))} /></Card>
      {!me?.member && <Checkbox checked={f.terms} onChange={chk('terms')} label={<>Sunt de acord cu <a className="underline" href={`${import.meta.env.BASE_URL}#/termeni`} target="_blank" rel="noreferrer">termenii</a> și am citit <a className="underline" href={`${import.meta.env.BASE_URL}#/confidentialitate`} target="_blank" rel="noreferrer">politica de confidențialitate</a>.</>} />}
      <Button type="submit" size="lg" variant="primary" className="sm:justify-self-start" disabled={!!busy}>{busy ? 'Se salvează…' : p ? 'Salvează' : 'Înscrie firma'}</Button>
    </form>
  );
}

function Products({ d, reload }) {
  const { meta, dialog } = useAgg(); const [act, busy] = useAct(); const [f, setF] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => { e.preventDefault(); if (await act('s', () => api.saveProduct({ ...f, price_ron: num(f.price_ron), stock_qty: num(f.stock_qty), vat_included: f.vat === '1' }), 'Materialul a fost salvat')) { setF(null); reload(); } };
  const open = (x) => setF(x ? { ...x, price_ron: String(x.price_ron ?? '').replace('.', ','), stock_qty: String(x.stock_qty ?? '').replace('.', ','), vat: x.vat_included ? '1' : '0', granulation: x.granulation || '' } : { category: '', granulation: '', price_ron: '', unit: 't', vat: '1', stock: 'in_stoc', stock_qty: '' });
  const quick = async (x, stock) => { if (await act('q', () => api.saveProduct({ ...x, stock }), 'Stocul a fost actualizat')) reload(); };
  const del = async (x) => { if (await dialog.confirm({ title: 'Ștergi materialul?', message: 'Dispare din pagina firmei tale.', confirmLabel: 'Șterge', tone: 'danger' }) && await act('d', () => api.deleteItem('produs', x.id), 'Materialul a fost șters')) reload(); };
  const name = (s) => meta?.categories?.find((c) => c.slug === s)?.name || s;
  return (
    <div className="grid gap-3">
      {!f && <Button variant="primary" className="sm:justify-self-start" onClick={() => open(null)}><Plus />Adaugă material</Button>}
      {f && <Card as="form" className="grid gap-4 p-5" onSubmit={save}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4"><F label="Material" required><Select required value={f.category} onChange={set('category')}><option value="">Alege</option>{(meta?.categories || []).map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</Select></F><F label="Granulație"><Select value={f.granulation} onChange={set('granulation')}><option value="">nespecificat</option>{(meta?.granulations || []).filter((g) => !g.category || g.category === f.category).map((g) => <option key={g.label}>{g.label}</option>)}</Select></F><F label="Preț orientativ, lei"><Num value={f.price_ron} onChange={set('price_ron')} /></F><F label="Pentru"><Select value={f.unit} onChange={set('unit')}><option value="t">o tonă</option><option value="m3">un metru cub</option></Select></F><F label="TVA"><Select value={f.vat} onChange={set('vat')}><option value="1">TVA inclus</option><option value="0">fără TVA</option></Select></F><F label="Stoc"><Select value={f.stock} onChange={set('stock')}>{Object.entries(STOCK).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></F><F label={`Cantitate, ${UNIT_SHORT[f.unit]}`}><Num value={f.stock_qty} onChange={set('stock_qty')} /></F></div>
        <div className="flex gap-2"><Button type="submit" variant="primary" disabled={!!busy}>Salvează</Button><Button onClick={() => setF(null)}>Renunță</Button></div></Card>}
      {!d.products.length && !f && <Card><EmptyState title="Catalogul este gol">Adaugă materialele cu preț și stoc. Clienții le văd pe pagina firmei.</EmptyState></Card>}
      {d.products.map((x) => <Card key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4"><div className="min-w-0 flex-1 basis-44"><b className="font-semibold">{name(x.category)}</b><span className="block text-[13px] text-muted">{x.granulation || 'granulație nespecificată'}</span></div><b className="tnum">{x.price_ron ? `${lei(x.price_ron)} / ${UNIT_SHORT[x.unit]}` : 'preț la cerere'}{x.price_ron && <span className="block text-right text-[12px] font-normal text-muted">{x.vat_included ? 'cu TVA' : 'fără TVA'}</span>}</b><Select aria-label={`Stoc ${name(x.category)}`} className="w-36" value={x.stock} onChange={(e) => quick(x, e.target.value)}>{Object.entries(STOCK).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select><span className="flex"><Button size="icon" variant="ghost" aria-label="Modifică" onClick={() => open(x)}><Pencil /></Button><Button size="icon" variant="ghost" aria-label="Șterge" onClick={() => del(x)}><Trash2 /></Button></span></Card>)}
    </div>
  );
}
function Vehicles({ d, reload }) {
  const { dialog, me } = useAgg(); const [act, busy] = useAct(); const [f, setF] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value }); const c = (v) => String(v ?? '').replace('.', ',');
  const open = (x) => setF(x ? { ...x, payload_t: c(x.payload_t), volume_m3: c(x.volume_m3), rate_ron: c(x.rate_ron), label: x.label || '' } : { kind: 'camion_8x4', label: '', payload_t: '', volume_m3: '', county: me.provider.county, locality: me.provider.locality, rate_ron: '', rate_basis: 'cursa', available: true });
  const save = async (e) => { e.preventDefault(); if (await act('s', () => api.saveVehicle({ ...f, payload_t: num(f.payload_t), volume_m3: num(f.volume_m3), rate_ron: num(f.rate_ron) }), 'Vehiculul a fost salvat')) { setF(null); reload(); } };
  const del = async (x) => { if (await dialog.confirm({ title: 'Ștergi vehiculul?', confirmLabel: 'Șterge', tone: 'danger' }) && await act('d', () => api.deleteItem('vehicul', x.id), 'Vehiculul a fost șters')) reload(); };
  return (
    <div className="grid gap-3">
      {!f && <Button variant="primary" className="sm:justify-self-start" onClick={() => open(null)}><Plus />Adaugă vehicul</Button>}
      {f && <Card as="form" className="grid gap-4 p-5" onSubmit={save}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4"><F label="Tip" className="col-span-2"><Select value={f.kind} onChange={set('kind')}>{Object.entries(VEHICLES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></F><F label="Denumire" className="col-span-2"><Input value={f.label} maxLength={80} onChange={set('label')} placeholder="ex. MAN alb" /></F><F label="Sarcină utilă, t" required hint="Din certificatul de înmatriculare."><Num value={f.payload_t} onChange={set('payload_t')} /></F><F label="Volum benă, m³"><Num value={f.volume_m3} onChange={set('volume_m3')} /></F><F label="Județ"><CountySelect value={f.county} onChange={(county) => setF({ ...f, county })} /></F><F label="Localitate"><Input value={f.locality} maxLength={80} onChange={set('locality')} /></F><F label="Tarif orientativ, lei"><Num value={f.rate_ron} onChange={set('rate_ron')} /></F><F label="Tarifare"><Select value={f.rate_basis} onChange={set('rate_basis')}>{Object.entries(BASIS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></F></div>
        <div className="flex gap-2"><Button type="submit" variant="primary" disabled={!!busy}>Salvează</Button><Button onClick={() => setF(null)}>Renunță</Button></div></Card>}
      {!d.vehicles.length && !f && <Card><EmptyState title="Niciun vehicul înscris">Adaugă basculantele cu sarcina utilă legală, ca să apari la cererile de transport.</EmptyState></Card>}
      {d.vehicles.map((x) => <Card key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4"><div className="min-w-0 flex-1 basis-52"><b className="font-semibold">{x.label || VEHICLES[x.kind].label}</b><span className="block text-[13px] text-muted">{x.label && VEHICLES[x.kind].label + ', '}{fmtNum(x.payload_t)} t{x.volume_m3 && `, ${fmtNum(x.volume_m3)} m³`}, {placeText(x.county, x.locality)}</span></div><b className="tnum">{x.rate_ron ? `${lei(x.rate_ron)} ${BASIS[x.rate_basis]}` : 'tarif la cerere'}</b><Checkbox checked={x.available} label="Disponibil" onChange={async (e) => { if (await act('q', () => api.saveVehicle({ ...x, available: e.target.checked }), 'Disponibilitatea a fost actualizată')) reload(); }} /><span className="flex"><Button size="icon" variant="ghost" aria-label="Modifică" onClick={() => open(x)}><Pencil /></Button><Button size="icon" variant="ghost" aria-label="Șterge" onClick={() => del(x)}><Trash2 /></Button></span></Card>)}
    </div>
  );
}

export default function MyProvider({ tab, want }) {
  const { me } = useAgg(); const p = me?.provider?.active ? me.provider : null;
  const q = useLoad(() => (p ? api.getProvider(p.id) : Promise.resolve(null)), [p?.id]);
  const t = ['materiale', 'vehicule'].includes(tab) ? tab : 'firma';
  const intro = want === 'transportator' ? 'Îți înscrii firma și vehiculele, apoi trimiți oferte la cererile din zona ta.' : 'Îți înscrii firma, materialele și prețurile, apoi trimiți oferte la cererile din zona ta.';
  return (
    <AuthGate page intro={intro}>
      <div className="mx-auto max-w-4xl">
        <PageHeader title={p ? p.name : want === 'transportator' ? 'Devino transportator' : 'Devino furnizor'} sub={p ? null : intro} actions={p && <Button onClick={() => go('firma/' + p.id)}>Vezi pagina publică</Button>} />
        {p && <><div className="mb-4 flex flex-wrap items-center gap-2 text-[13px]">{p.is_supplier && <span className="inline-flex items-center gap-1.5"><Badge>Furnizor</Badge><Verified on={p.supplier_verified} /></span>}{p.is_transporter && <span className="inline-flex items-center gap-1.5"><Badge>Transportator</Badge><Verified on={p.transporter_verified} /></span>}</div>
          {p.verification_note && <Note tone="warn" className="mb-4">Mesaj de la administrator: {p.verification_note}</Note>}
          <Segmented aria-label="Firma mea" className="mb-5 max-sm:w-full" value={t} onChange={(v) => go(v === 'firma' ? 'firma-mea' : 'firma-mea/' + v)} options={[['firma', 'Firmă'], ...(p.is_supplier ? [['materiale', 'Materiale']] : []), ['vehicule', 'Vehicule']]} /></>}
        {me === undefined ? null : !p || t === 'firma' ? <ProviderForm key={(p?.id || 'nou') + want} want={want} /> : <Loaded q={q}>{(d) => (t === 'materiale' ? <Products d={d} reload={q.reload} /> : <Vehicles d={d} reload={q.reload} />)}</Loaded>}
      </div>
    </AuthGate>
  );
}
