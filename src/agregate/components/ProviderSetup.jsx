import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Card, Checkbox, Input, PageHeader, Segmented, Select, Textarea } from '../../components/kit';
import { EmptyState } from '../../components/ui';
import * as api from '../api';
import { inclText, isMachine, VEHICLES } from '../materials';
import { rolesOf } from '../roles';
import Machines from './Machines';
import { BASIS, fmtNum, KINDS, lei, num, SERVICES, sortLabel, STOCK, UNIT_SHORT } from '../logic';
import { AnafBadge, CountySelect, F, Files, go, Loaded, Note, Num, placeText, PlacePicker, Rows, Thumb, useAct, useAgg, useLoad, Verified } from './common';
import { ACCESS_ROLES, accountStatus, anafGate, cleanCui, officialRows, REP_ROLES } from '../anaf';
import { AuthGate } from './Account';

export function ProviderForm({ want }) {
  const { me, reload } = useAgg();
  const p = me?.provider, c = me?.company, locked = !!c?.cui, [act, busy] = useAct();
  const [f, setF] = useState(() => ({ is_supplier: !!p?.is_supplier || want === 'furnizor', is_transporter: !!p?.is_transporter || want === 'transportator', own_transport: !!p?.own_transport, supplier_kinds: p?.supplier_kinds || [], services: p?.services?.length ? p.services : want === 'utilaje' ? ['utilaje'] : [],  name: (locked && c.name) || p?.name || '', cui: (locked && c.cui) || p?.cui || '', reg_com: p?.reg_com || '', place: p?.active ? { county: p.county, locality: p.locality, lat: p.lat, lng: p.lng, exact: true } : {}, address: p?.address || '', radius_km: String(p?.radius_km ?? 50), schedule: p?.schedule || '', description: p?.description || '', phone: p?.phone || c?.phone || '', contact_name: p?.contact_name || c?.contact || '', photos: p?.photos || [], certificates: p?.certificates || '', docs: p?.docs || [], rep_role: p?.rep_role || '', rep_docs: p?.rep_docs || [], terms: !!me?.member }));
  const required = !!me?.verification?.anaf_required && !me?.is_admin;   // administratorul are toate funcțiile
  // rezultatul verificării ANAF (pornim de la cel salvat pe server, dacă e pentru același CUI)
  const [ax, setAx] = useState(() => (p?.anaf_data && p.anaf_status !== 'in_asteptare' ? { ok: true, status: 'found', state: p.anaf_status, company: p.anaf_data, checked_at: p.anaf_checked_at, cui: p.cui } : null));
  const [access, setAccess] = useState(null);
  const gate = anafGate(ax && ax.cui && ax.cui !== cleanCui(f.cui) ? null : ax, required), official = ax?.status === 'found' && ax.cui === cleanCui(f.cui);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const chk = (k) => (e) => setF({ ...f, [k]: e.target.checked });
  // datele firmei din ANAF, prin aceeași funcție ca la înregistrarea pe platformă
  const setCui = (e) => { setF({ ...f, cui: e.target.value }); setAx(null); setAccess(null); };   // CUI schimbat: verificarea anterioară nu mai contează
  const check = async () => {
    const c = cleanCui(f.cui);
    if (!api.roCuiValid(c)) { setAx({ ok: false, status: 'invalid', reason: 'CUI invalid: verifică cifrele (cifra de control nu se potrivește).', cui: c }); return; }
    setAx({ status: 'loading', cui: c });
    const r = await api.anafVerify(c);
    setAx({ ...r, cui: c });
    if (r?.status === 'found' && r.company) setF((o) => ({ ...o, name: locked ? o.name : r.company.name || o.name, reg_com: r.company.reg_com || o.reg_com }));
  };
  const save = (e) => { e.preventDefault(); act('p', async () => {
    if (!gate.canSave) throw new Error(gate.message);
    if (f.place.lat == null || !f.place.locality) throw new Error('Alege localitatea și punctul pe hartă.');
    if (!me?.member) await api.saveMember({ terms: f.terms, contact_name: f.contact_name, phone: f.phone });
    const { place, terms: _t, ...rest } = f;
    try { await api.saveProvider({ ...rest, radius_km: num(f.radius_km), county: place.county, locality: place.locality, lat: place.lat, lng: place.lng }); }
    catch (err) { if (/Solicită acces/.test(err.message)) setAccess({ role: 'angajat', docs: [], message: '' }); throw err; }
    await reload(); go(p ? 'firma-mea' : f.is_supplier && f.supplier_kinds.some((k) => /^statie/.test(k)) ? 'firma-mea/statii' : f.is_supplier ? 'firma-mea/materiale' : f.is_transporter ? 'firma-mea/vehicule' : 'firma-mea/utilaje');
  }, gate.draft ? 'Datele au fost salvate ca ciornă. Contul se activează după confirmarea ANAF.' : p ? 'Datele firmei au fost salvate' : 'Firma este înscrisă. Adaugă acum ce oferi.'); };
  const sendAccess = () => act('a', async () => { await api.requestAccess({ cui: cleanCui(f.cui), role: access.role, docs: access.docs, message: access.message }); setAccess(null); await reload(); }, 'Cererea de acces a fost trimisă. Te anunțăm după verificare.');
  const ar = me?.access_request;
  return (
    <form className="grid gap-4" onSubmit={save} noValidate>
      <Card className="grid gap-4 p-5"><h2 className="font-display text-[18px] font-semibold">Ce oferi</h2>
        <div className="grid gap-3"><Checkbox checked={f.is_supplier} onChange={chk('is_supplier')} label="Vând materiale (furnizor)" />
          {f.is_supplier && <div className="ml-6 grid gap-3 border-l-2 border-line-2 pl-4"><div className="flex flex-wrap gap-x-6 gap-y-2">{Object.entries(KINDS).map(([k, t]) => <Checkbox key={k} checked={f.supplier_kinds.includes(k)} onChange={(e) => setF({ ...f, supplier_kinds: e.target.checked ? [...f.supplier_kinds, k] : f.supplier_kinds.filter((x) => x !== k) })} label={t} />)}</div><Checkbox checked={f.own_transport} onChange={chk('own_transport')} label="Am transport propriu pentru livrări" /></div>}
          <Checkbox checked={f.is_transporter} onChange={chk('is_transporter')} label="Fac transport cu basculante sau autobetoniere (transportator)" />
          <div className="border-t border-line pt-3"><p className="mb-2.5 text-[12.5px] font-medium text-fg-2">Dețin utilaje (rolul „Utilaje și servicii”)</p><div className="flex flex-wrap gap-x-6 gap-y-2">{Object.entries(SERVICES).map(([k, t]) => <Checkbox key={k} checked={f.services.includes(k)} onChange={(e) => setF({ ...f, services: e.target.checked ? [...f.services, k] : f.services.filter((x) => x !== k) })} label={t} />)}</div></div></div></Card>
      <Card className="grid gap-4 p-5"><h2 className="font-display text-[18px] font-semibold">Firma</h2>
        {locked && <Note>Datele de identificare sunt cele din contul tău CargoBursa.</Note>}
        <div className="grid gap-4 sm:grid-cols-2"><F label="CUI" required hint="Cu sau fără prefixul RO."><Input value={f.cui} disabled={locked} maxLength={14} onChange={setCui} /></F>
          <div className="flex items-end"><Button type="button" variant={official ? 'default' : 'primary'} className="w-full sm:w-auto" disabled={ax?.status === 'loading' || !f.cui.trim()} onClick={check}>{ax?.status === 'loading' ? 'Verific la ANAF…' : 'Verifică firma la ANAF'}</Button></div>
          <F label="Denumire firmă" required hint={official ? 'Preluată din ANAF, needitabilă.' : undefined}><Input value={f.name} disabled={locked || official} maxLength={160} onChange={set('name')} /></F><F label="Nr. registrul comerțului" hint={official ? 'Preluat din ANAF, needitabil.' : undefined}><Input value={f.reg_com} disabled={official} maxLength={40} onChange={set('reg_com')} /></F><F label="Persoană de contact"><Input value={f.contact_name} maxLength={120} onChange={set('contact_name')} /></F><F label="Telefon" required hint="Clientul îl vede după ce îți acceptă oferta."><Input type="tel" value={f.phone} maxLength={25} onChange={set('phone')} /></F></div>
        {gate.message && <Note tone={gate.tone === 'bad' ? 'bad' : gate.tone === 'warn' ? 'warn' : 'info'} data-testid="anaf-gate">{gate.message}</Note>}
        {official && ax.company && <div className="rounded-xl border border-line-2 p-4" data-testid="anaf-official"><div className="mb-3 flex flex-wrap items-center gap-2"><AnafBadge s={ax.state} /><span className="text-[12.5px] text-muted">Date oficiale ANAF{ax.checked_at ? `, verificate la ${new Date(ax.checked_at).toLocaleString('ro-RO')}` : ''}. Nu se pot modifica.</span></div><Rows items={officialRows(ax.company)} /></div>}
        {access && <div className="grid gap-3 rounded-xl border border-info/30 bg-info-soft p-4" data-testid="anaf-access"><p className="text-[13.5px] text-fg-2"><b>Firma este deja înscrisă.</b> Nu se creează o firmă duplicată: cere acces la contul ei. Administratorul platformei verifică documentele.</p>
          <F label="Calitatea ta"><Select value={access.role} onChange={(e) => setAccess({ ...access, role: e.target.value })}>{Object.entries(ACCESS_ROLES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></F>
          <Files label="Documente (delegație, împuternicire)" value={access.docs} onChange={(docs) => setAccess((o) => ({ ...o, docs }))} max={5} pdf />
          <F label="Mesaj (opțional)"><Textarea value={access.message} maxLength={500} onChange={(e) => setAccess({ ...access, message: e.target.value })} /></F>
          <Button type="button" variant="primary" className="sm:justify-self-start" disabled={!!busy} onClick={sendAccess}>Trimite cererea de acces</Button></div>}
        {ar && <Note tone={ar.status === 'respins' ? 'bad' : 'info'}>Cererea ta de acces la {ar.provider} {ar.status === 'respins' ? `a fost respinsă${ar.note ? `: ${ar.note}` : '.'}` : 'așteaptă aprobarea administratorului.'}</Note>}</Card>
      <Card className="grid gap-4 p-5"><h2 className="font-display text-[18px] font-semibold">{f.is_supplier ? 'Sediul sau punctul de încărcare' : 'De unde pleci'}</h2>{f.supplier_kinds.some((k) => /^statie/.test(k)) && <p className="-mt-2 text-[13px] text-muted">Stațiile le adaugi separat, după salvare, fiecare cu locația ei.</p>}
        <PlacePicker value={f.place} onChange={(place) => setF((o) => ({ ...o, place }))} />
        <div className="grid gap-4 sm:grid-cols-2"><F label="Adresă" hint="Apare pe pagina publică a firmei."><Input value={f.address} maxLength={200} onChange={set('address')} /></F><F label="Rază de livrare, km"><Num value={f.radius_km} onChange={set('radius_km')} /></F></div></Card>
      <Card className="grid gap-4 p-5"><h2 className="font-display text-[18px] font-semibold">Reprezentantul firmei</h2>
        <p className="-mt-2 text-[13px] text-muted">Existența firmei la ANAF nu arată că tu o poți reprezenta. Încarcă un document care o dovedește (certificat constatator, act constitutiv sau împuternicire). Documentele le vede doar administratorul platformei.</p>
        {p && <div className="flex flex-wrap gap-2">{accountStatus(p).items.filter((x) => x.key === 'rep').map((x) => <Badge key={x.key} tone={x.tone}>{x.label}</Badge>)}{p.rep_note && <span className="text-[13px] text-muted">{p.rep_note}</span>}</div>}
        <div className="grid gap-4 sm:grid-cols-2"><F label="Calitatea în care reprezinți firma"><Select value={f.rep_role} onChange={set('rep_role')}><option value="">Alege</option>{Object.entries(REP_ROLES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></F></div>
        <Files label="Documente de reprezentare (PDF sau fotografii)" value={f.rep_docs} onChange={(rep_docs) => setF((o) => ({ ...o, rep_docs }))} max={5} pdf /></Card>
      <Card className="grid gap-4 p-5"><h2 className="font-display text-[18px] font-semibold">Prezentare</h2>
        <F label="Program de lucru"><Input value={f.schedule} maxLength={200} onChange={set('schedule')} placeholder="ex. luni–vineri 7–17, sâmbătă 7–13" /></F><F label="Descriere"><Textarea value={f.description} maxLength={1500} onChange={set('description')} /></F><Files label="Fotografii (publice)" pub max={8} value={f.photos} onChange={(photos) => setF((o) => ({ ...o, photos }))} /></Card>
      <Card className="grid gap-4 p-5"><h2 className="font-display text-[18px] font-semibold">Certificări și documente</h2>
        <p className="-mt-2 text-[13px] text-muted">Opțional, dar recomandat: certificate de conformitate, ISO, licența de transport, autorizații. Le verificăm la aprobarea firmei, iar clienții autentificați le pot deschide de pe pagina firmei.</p>
        <F label="Certificări"><Textarea value={f.certificates} maxLength={1000} onChange={set('certificates')} placeholder="ex. certificat de conformitate nr. …, ISO 9001, licență de transport marfă nr. …" /></F>
        <Files label="Documente (PDF sau fotografii)" value={f.docs} onChange={(docs) => setF((o) => ({ ...o, docs }))} max={8} pdf /></Card>
      {!me?.member && <Checkbox checked={f.terms} onChange={chk('terms')} label={<>Sunt de acord cu <a className="underline" href={`${import.meta.env.BASE_URL}#/termeni`} target="_blank" rel="noreferrer">termenii</a> și am citit <a className="underline" href={`${import.meta.env.BASE_URL}#/confidentialitate`} target="_blank" rel="noreferrer">politica de confidențialitate</a>.</>} />}
      <Button type="submit" size="lg" variant="primary" className="sm:justify-self-start" disabled={!!busy || !gate.canSave}>{busy ? 'Se salvează…' : gate.draft ? 'Salvează ca ciornă' : p ? 'Salvează' : 'Înscrie firma'}</Button>
    </form>
  );
}

const SELLS = { agregate: ['balastiera', 'cariera', 'depozit'], beton: ['statie_betoane'], asfalt: ['statie_asfalt'] };
export function Products({ d, reload }) {
  const { me, meta, dialog } = useAgg(); const [act, busy] = useAct(); const [f, setF] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => { e.preventDefault(); if (await act('s', () => api.saveProduct({ ...f, price_ron: num(f.price_ron), stock_qty: num(f.stock_qty), vat_included: f.vat === '1' }), 'Materialul a fost salvat')) { setF(null); reload(); } };
  const open = (x) => setF(x ? { ...x, price_ron: String(x.price_ron ?? '').replace('.', ','), stock_qty: String(x.stock_qty ?? '').replace('.', ','), vat: x.vat_included ? '1' : '0', granulation: x.granulation || '' } : { category: '', granulation: '', price_ron: '', unit: 't', vat: '1', stock: 'in_stoc', stock_qty: '' });
  const quick = async (x, stock) => { if (await act('q', () => api.saveProduct({ ...x, stock }), 'Stocul a fost actualizat')) reload(); };
  const del = async (x) => { if (await dialog.confirm({ title: 'Ștergi materialul?', message: 'Dispare din pagina firmei tale.', confirmLabel: 'Șterge', tone: 'danger' }) && await act('d', () => api.deleteItem('produs', x.id), 'Materialul a fost șters')) reload(); };
  const name = (s) => meta?.categories?.find((c) => c.slug === s)?.name || s, cats = (meta?.categories || []).filter((c) => SELLS[c.section]?.some((k) => me.provider.supplier_kinds.includes(k))), sec = cats.find((c) => c.slug === f?.category)?.section;
  return (
    <div className="grid gap-3">
      {!f && <Button variant="primary" className="sm:justify-self-start" onClick={() => open(null)}><Plus />Adaugă material</Button>}
      {f && <Card as="form" className="grid gap-4 p-5" onSubmit={save}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4"><F label="Material" required><Select required value={f.category} onChange={(e) => { const c = cats.find((x) => x.slug === e.target.value); setF({ ...f, category: e.target.value, granulation: '', unit: c?.section === 'beton' ? 'm3' : 't' }); }}><option value="">Alege</option>{cats.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</Select></F><F label={sortLabel(sec)}><Select value={f.granulation} onChange={set('granulation')}><option value="">nespecificat</option>{(meta?.granulations || []).filter((g) => g.category === f.category || (sec === 'agregate' && !g.category)).map((g) => <option key={g.label}>{g.label}</option>)}</Select></F><F label="Preț orientativ, lei"><Num value={f.price_ron} onChange={set('price_ron')} /></F><F label="Pentru"><Select value={f.unit} onChange={set('unit')}><option value="t">o tonă</option><option value="m3">un metru cub</option></Select></F><F label="TVA"><Select value={f.vat} onChange={set('vat')}><option value="1">TVA inclus</option><option value="0">fără TVA</option></Select></F><F label="Stoc"><Select value={f.stock} onChange={set('stock')}>{Object.entries(STOCK).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></F><F label={`Cantitate, ${UNIT_SHORT[f.unit]}`}><Num value={f.stock_qty} onChange={set('stock_qty')} /></F></div>
        <div className="flex gap-2"><Button type="submit" variant="primary" disabled={!!busy}>Salvează</Button><Button onClick={() => setF(null)}>Renunță</Button></div></Card>}
      {!d.products.length && !f && <Card><EmptyState title="Catalogul este gol">Adaugă materialele cu preț și stoc. Clienții le văd pe pagina firmei.</EmptyState></Card>}
      {d.products.map((x) => <Card key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4"><div className="min-w-0 flex-1 basis-44"><b className="font-semibold">{name(x.category)}</b><span className="block text-[13px] text-muted">{x.granulation || 'sortiment nespecificat'}</span></div><b className="tnum">{x.price_ron ? `${lei(x.price_ron)} / ${UNIT_SHORT[x.unit]}` : 'preț la cerere'}{x.price_ron && <span className="block text-right text-[12px] font-normal text-muted">{x.vat_included ? 'cu TVA' : 'fără TVA'}</span>}</b><Select aria-label={`Stoc ${name(x.category)}`} className="w-36" value={x.stock} onChange={(e) => quick(x, e.target.value)}>{Object.entries(STOCK).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select><span className="flex"><Button size="icon" variant="ghost" aria-label="Modifică" onClick={() => open(x)}><Pencil /></Button><Button size="icon" variant="ghost" aria-label="Șterge" onClick={() => del(x)}><Trash2 /></Button></span></Card>)}
    </div>
  );
}
export const vehText = (x) => [x.payload_t && `${fmtNum(x.payload_t)} t`, x.volume_m3 && `${fmtNum(x.volume_m3)} m³`, x.boom_m && `braț ${fmtNum(x.boom_m)} m`].filter(Boolean).map((t) => t + ', ').join('');
const MACHINE_KINDS = Object.entries(VEHICLES).filter(([, v]) => v.machine);
// utilajele înscrise în flotă înainte de rolul separat: rămân neschimbate și se văd în „Utilajele mele”
function MovedMachines({ list, held, plant, onMove, busy }) {
  return (
    <Note tone="info" data-testid="moved-machines">
      <b className="font-semibold">Ai {list.length === 1 ? 'un utilaj înscris' : `${list.length} utilaje înscrise`} aici</b> ({[...new Set(list.map((x) => VEHICLES[x.kind].label))].join(', ')}). Utilajele au acum rolul lor, „Utilaje și servicii”, cu formular pe tipul utilajului și cereri separate. Datele lor rămân neschimbate.
      <span className="mt-2 block"><Button size="sm" variant="primary" disabled={busy} onClick={onMove}>{held || plant ? 'Deschide utilajele' : 'Mută-le la Utilaje și servicii'}</Button></span>
    </Note>
  );
}
const PL = { beton: 'Stație de betoane', asfalt: 'Stație de asfalt' };
export function Plants({ d, reload }) {
  const { me, dialog } = useAgg(), kinds = [['beton', 'statie_betoane'], ['asfalt', 'statie_asfalt']].filter(([, k]) => me.provider.supplier_kinds.includes(k)).map(([k]) => k); const [act, busy] = useAct(), [f, setF] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value }), c = (v) => String(v ?? '').replace('.', ',');
  const open = (x) => { setF(x ? { ...x, place: { county: x.county, locality: x.locality, lat: x.lat, lng: x.lng, exact: true }, capacity: c(x.capacity), radius_km: c(x.radius_km), min_order: c(x.min_order), mixers: c(x.mixers), pumps: c(x.pumps), max_minutes: c(x.max_minutes), address: x.address || '', schedule: x.schedule || '', certificates: x.certificates || '' } : { kind: kinds[0], name: '', place: {}, address: '', capacity: '', radius_km: '40', min_order: '', mixers: '', pumps: '', own_transport: true, max_minutes: '', schedule: '', certificates: '', docs: [] }); };
  const save = async (e) => { e.preventDefault(); if (await act('s', async () => {
    const { place, ...x } = f; if (place.lat == null || !place.locality) throw new Error('Alege localitatea și punctul stației pe hartă.');
    for (const k of ['capacity', 'radius_km', 'min_order', 'mixers', 'pumps', 'max_minutes']) x[k] = num(f[k]);
    await api.savePlant({ ...x, county: place.county, locality: place.locality, lat: place.lat, lng: place.lng });
  }, 'Stația a fost salvată')) { setF(null); reload(); } };
  const del = async (x) => { if (await dialog.confirm({ title: `Ștergi „${x.name}”?`, message: 'Dispare de pe hartă și nu mai primești cereri pentru ea.', confirmLabel: 'Șterge', tone: 'danger' }) && await act('d', () => api.deleteItem('statie', x.id), 'Stația a fost ștearsă')) reload(); };
  const b = f?.kind === 'beton';
  return (
    <div className="grid gap-3">
      {!f && <Button variant="primary" className="sm:justify-self-start" onClick={() => open(null)}><Plus />Adaugă stație</Button>}
      {f && <Card as="form" className="grid gap-4 p-5" onSubmit={save} noValidate>
        <div className="grid gap-3 sm:grid-cols-2">{kinds.length > 1 && <F label="Tip"><Select value={f.kind} onChange={set('kind')}>{kinds.map((k) => <option key={k} value={k}>{PL[k]}</option>)}</Select></F>}<F label="Numele stației" required><Input value={f.name} maxLength={120} onChange={set('name')} placeholder="ex. Stația Huedin" /></F></div>
        <PlacePicker value={f.place} onChange={(place) => setF((o) => ({ ...o, place }))} />
        <F label="Adresă"><Input value={f.address} maxLength={200} onChange={set('address')} /></F>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3"><F label={b ? 'Capacitate, m³ pe oră' : 'Capacitate, tone pe oră'}><Num value={f.capacity} onChange={set('capacity')} /></F><F label="Rază de livrare, km"><Num value={f.radius_km} onChange={set('radius_km')} /></F><F label={b ? 'Comandă minimă, m³' : 'Comandă minimă, tone'}><Num value={f.min_order} onChange={set('min_order')} /></F>{b && <><F label="Autobetoniere"><Num value={f.mixers} onChange={set('mixers')} /></F><F label="Pompe de beton"><Num value={f.pumps} onChange={set('pumps')} /></F></>}<F label="Timp maxim de transport, min" hint="Peste el, oferta cere condiții tehnologice."><Num value={f.max_minutes} onChange={set('max_minutes')} /></F></div>
        <Checkbox checked={!!f.own_transport} onChange={(e) => setF({ ...f, own_transport: e.target.checked })} label="Stația are transport disponibil" />
        <F label={b ? 'Program de funcționare' : 'Program de producție'}><Input value={f.schedule} maxLength={200} onChange={set('schedule')} placeholder="ex. luni–sâmbătă 6–18" /></F>
        <F label="Certificări"><Textarea value={f.certificates} maxLength={1000} onChange={set('certificates')} placeholder="ex. certificatul de conformitate și numărul lui" /></F>
        <Files label="Documente de conformitate" value={f.docs} onChange={(docs) => setF((o) => ({ ...o, docs }))} max={8} pdf />
        <div className="flex gap-2"><Button type="submit" variant="primary" disabled={!!busy}>Salvează stația</Button><Button onClick={() => setF(null)}>Renunță</Button></div></Card>}
      {!d.plants.length && !f && <Card><EmptyState title="Nicio stație înscrisă">Adaugă stația cu locația, capacitatea și raza ei. Clienții o văd pe hartă.</EmptyState></Card>}
      {!f && d.plants.map((x) => <Card key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4"><div className="min-w-0 flex-1 basis-60"><b className="font-semibold">{x.name}</b><span className="block text-[13px] text-muted">{PL[x.kind]}, {placeText(x.county, x.locality)}, rază {x.radius_km} km{x.capacity ? `, ${fmtNum(x.capacity)} ${x.kind === 'beton' ? 'm³' : 't'} pe oră` : ''}</span></div><span className="flex"><Button size="icon" variant="ghost" aria-label="Modifică" onClick={() => open(x)}><Pencil /></Button><Button size="icon" variant="ghost" aria-label="Șterge" onClick={() => del(x)}><Trash2 /></Button></span></Card>)}
    </div>
  );
}
// flota de transport; utilajele au panoul lor (Machines). Utilajele înscrise aici înainte rămân neschimbate și se pot muta.
export function Vehicles({ d, reload }) {
  const { dialog, me, reload: reloadMe } = useAgg(); const [act, busy] = useAct(); const [f, setF] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value }); const c = (v) => String(v ?? '').replace('.', ','), k = VEHICLES[f?.kind] || {};
  const open = (x) => setF(x ? { ...x, payload_t: c(x.payload_t), volume_m3: c(x.volume_m3), boom_m: c(x.boom_m), rate_ron: c(x.rate_ron), label: x.label || '', photos: x.photos || [], operator_included: !!x.operator_included, fuel_included: !!x.fuel_included } : { kind: 'camion_8x4', label: '', payload_t: '', volume_m3: '', boom_m: '', county: me.provider.county, locality: me.provider.locality, rate_ron: '', rate_basis: 'cursa', available: true, photos: [], operator_included: false, fuel_included: false });
  const save = async (e) => { e.preventDefault(); if (await act('s', () => api.saveVehicle({ ...f, payload_t: num(f.payload_t), volume_m3: num(f.volume_m3), boom_m: num(f.boom_m), rate_ron: num(f.rate_ron) }), 'Vehiculul a fost salvat')) { setF(null); reload(); } };
  const trucks = d.vehicles.filter((x) => !isMachine(x.kind)), machines = d.vehicles.filter((x) => isMachine(x.kind));
  const held = rolesOf(me).includes('EQUIPMENT'), plant = me.provider.supplier_kinds.some((x) => /^statie/.test(x));
  // rolul „Utilaje și servicii” se adaugă aceleiași firme; utilajele nu se modifică, doar apar în panoul lor
  const ensure = async () => { if (held || plant) return true; if (!(await dialog.confirm({ title: 'Adaugi rolul „Utilaje și servicii”?', message: `Firma ${me.provider.name} primește și rolul de prestator cu utilaje, cu aceeași verificare ANAF. Utilajele își păstrează toate datele.`, confirmLabel: 'Adaugă rolul' }))) return false; await api.addRole('EQUIPMENT'); await reloadMe(); return true; };
  const moveAll = () => act('m', async () => { if (await ensure()) go(held || !plant ? 'utilaje/utilaje' : 'firma-mea/utilaje'); });
  const reclass = (x, kind) => kind && act('r', async () => { if (!(await ensure())) return; await api.saveVehicle({ ...x, kind, specs: {} }); reload(); }, 'Vehiculul a fost mutat la utilaje, cu toate datele lui.');
  const del = async (x) => { if (await dialog.confirm({ title: 'Ștergi vehiculul?', confirmLabel: 'Șterge', tone: 'danger' }) && await act('d', () => api.deleteItem('vehicul', x.id), 'Vehiculul a fost șters')) reload(); };
  return (
    <div className="grid gap-3">
      {machines.length > 0 && <MovedMachines list={machines} held={held} plant={plant} onMove={moveAll} busy={busy === 'm'} />}
      {!f && <Button variant="primary" className="sm:justify-self-start" onClick={() => open(null)}><Plus />Adaugă vehicul</Button>}
      {f && <Card as="form" className="grid gap-4 p-5" onSubmit={save}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4"><F label="Tip" className="col-span-2"><Select value={f.kind} onChange={set('kind')}>{Object.entries(VEHICLES).filter(([, v]) => !v.machine).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></F><F label="Denumire" className="col-span-2"><Input value={f.label} maxLength={80} onChange={set('label')} placeholder="ex. MAN alb" /></F>{!k.machine && !k.volume && <F label="Sarcină utilă, t" required hint="Din certificatul de înmatriculare."><Num value={f.payload_t} onChange={set('payload_t')} /></F>}{!k.machine && <F label={k.volume || 'Volum benă, m³'} required={!!k.volume}><Num value={f.volume_m3} onChange={set('volume_m3')} /></F>}{k.boom && <F label="Lungime braț, m" required><Num value={f.boom_m} onChange={set('boom_m')} /></F>}<F label="Județ"><CountySelect value={f.county} onChange={(county) => setF({ ...f, county })} /></F><F label="Localitate"><Input value={f.locality} maxLength={80} onChange={set('locality')} /></F><F label="Tarif orientativ, lei"><Num value={f.rate_ron} onChange={set('rate_ron')} /></F><F label="Tarifare"><Select value={f.rate_basis} onChange={set('rate_basis')}>{Object.entries(BASIS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></F></div>
        <div className="flex flex-wrap gap-x-6 gap-y-2"><Checkbox checked={f.operator_included} onChange={(e) => setF({ ...f, operator_included: e.target.checked })} label={k.machine ? 'Operator inclus în tarif' : 'Șofer inclus în tarif'} /><Checkbox checked={f.fuel_included} onChange={(e) => setF({ ...f, fuel_included: e.target.checked })} label="Motorină inclusă în tarif" /></div>
        <Files label="Fotografii (opțional, apar pe pagina firmei)" value={f.photos} onChange={(photos) => setF((o) => ({ ...o, photos }))} max={6} pub />
        <div className="flex gap-2"><Button type="submit" variant="primary" disabled={!!busy}>Salvează</Button><Button onClick={() => setF(null)}>Renunță</Button></div></Card>}
      {!trucks.length && !f && <Card><EmptyState title="Niciun vehicul">Adaugă basculantele, camioanele sau autobetonierele cu care lucrezi.</EmptyState></Card>}
      {trucks.map((x) => <Card key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4"><div className="min-w-0 flex-1 basis-52"><b className="font-semibold">{x.label || VEHICLES[x.kind].label}</b><span className="block text-[13px] text-muted">{x.label && VEHICLES[x.kind].label + ', '}{vehText(x)}{placeText(x.county, x.locality)}{inclText(x, VEHICLES[x.kind])}</span>{x.photos?.length > 0 && <span className="mt-2 flex flex-wrap gap-2">{x.photos.map((y) => <Thumb key={y} path={y} pub label="Fotografie utilaj" />)}</span>}</div><b className="tnum">{x.rate_ron ? `${lei(x.rate_ron)} ${BASIS[x.rate_basis]}` : 'tarif la cerere'}</b><Checkbox checked={x.available} label="Disponibil" onChange={async (e) => { if (await act('q', () => api.saveVehicle({ ...x, available: e.target.checked }), 'Disponibilitatea a fost actualizată')) reload(); }} />{x.kind === 'alt' && <Select aria-label="Reclasifică drept utilaj" className="h-9 w-auto text-[13px]" value="" disabled={!!busy} onChange={(e) => reclass(x, e.target.value)}><option value="">E utilaj? Mută la…</option>{MACHINE_KINDS.map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>}<span className="flex"><Button size="icon" variant="ghost" aria-label="Modifică" onClick={() => open(x)}><Pencil /></Button><Button size="icon" variant="ghost" aria-label="Șterge" onClick={() => del(x)}><Trash2 /></Button></span></Card>)}
    </div>
  );
}

// statusurile contului firmei: ANAF, reprezentant, e-mail, telefon, suspendare; ce lipsește pentru a trimite oferte
export function AccountState({ p }) {
  const { me } = useAgg(); const required = !!me?.verification?.anaf_required && !me?.is_admin;
  const st = accountStatus(p, { required, suspended: !!me?.member?.suspended, verification: me?.verification });
  return (
    <div className="mb-4 grid gap-2" data-testid="account-state">
      <div className="flex flex-wrap gap-2">{st.items.map((x) => (x.key === 'anaf' ? <AnafBadge key={x.key} s={p.anaf_status} /> : <Badge key={x.key} tone={x.tone}>{x.label}</Badge>))}</div>
      {required && !st.canOffer && <Note tone="warn">Nu poți trimite încă oferte: {st.missing.join('; ')}.</Note>}
    </div>
  );
}

export default function MyProvider({ tab, want }) {
  const { me } = useAgg(); const p = me?.provider?.active ? me.provider : null;
  const q = useLoad(() => (p ? api.getProvider(p.id) : Promise.resolve(null)), [p?.id]);
  const plant = p?.supplier_kinds.some((k) => /^statie/.test(k)), mach = !!p && (p.services.length > 0 || plant), t = ['materiale', 'vehicule'].includes(tab) || (tab === 'statii' && plant) || (tab === 'utilaje' && mach) ? tab : 'firma';
  const intro = want === 'transportator' ? 'Îți înscrii firma și vehiculele, apoi trimiți oferte la cererile de transport din zona ta.' : want === 'utilaje' ? 'Îți înscrii firma și utilajele, apoi primești cererile de închiriere și de lucrări din raza lor de lucru.' : 'Îți înscrii firma, materialele și prețurile, apoi trimiți oferte la cererile din zona ta.';
  return (
    <AuthGate page intro={intro}>
      <div className="mx-auto max-w-4xl">
        <PageHeader title={p ? p.name : want === 'transportator' ? 'Devino transportator' : want === 'utilaje' ? 'Înscrie utilajele' : 'Devino furnizor'} sub={p ? null : intro} actions={p && <Button onClick={() => go('firma/' + p.id)}>Vezi pagina publică</Button>} />
        {p && <><div className="mb-4 flex flex-wrap items-center gap-2 text-[13px]">{p.is_supplier && <span className="inline-flex items-center gap-1.5"><Badge>Furnizor</Badge><Verified on={p.supplier_verified} /></span>}{p.is_transporter && <span className="inline-flex items-center gap-1.5"><Badge>Transportator</Badge><Verified on={p.transporter_verified} /></span>}{p.services.length > 0 && <span className="inline-flex items-center gap-1.5"><Badge>Utilaje și servicii</Badge><Verified on={p.services_verified} /></span>}</div>
          <AccountState p={p} />
          {p.verification_note && <Note tone="warn" className="mb-4">Mesaj de la administrator: {p.verification_note}</Note>}
          <Segmented aria-label="Firma mea" className="mb-5 max-w-full overflow-x-auto max-sm:w-full" value={t} onChange={(v) => go(v === 'firma' ? 'firma-mea' : 'firma-mea/' + v)} options={[['firma', 'Firmă'], ...(plant ? [['statii', 'Stații']] : []), ...(p.is_supplier ? [['materiale', 'Materiale']] : []), ...(p.is_transporter || p.own_transport || plant || !mach ? [['vehicule', 'Vehicule']] : []), ...(mach ? [['utilaje', 'Utilaje']] : [])]} /></>}
        {me === undefined ? null : !p || t === 'firma' ? <ProviderForm key={(p?.id || 'nou') + want} want={want} /> : <Loaded q={q}>{(d) => (t === 'statii' ? <Plants d={d} reload={q.reload} /> : t === 'materiale' ? <Products d={d} reload={q.reload} /> : t === 'utilaje' ? <Machines d={d} reload={q.reload} /> : <Vehicles d={d} reload={q.reload} />)}</Loaded>}
      </div>
    </AuthGate>
  );
}
