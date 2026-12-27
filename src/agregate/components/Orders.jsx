import { useState } from 'react';
import { Check, MapPin, MessageSquare, Navigation, Phone, SearchX, Star } from 'lucide-react';
import { Button, Card, Field, Input, PageHeader, Textarea, cn } from '../../components/kit';
import { EmptyState, Stars } from '../../components/ui';
import { fmtDate, telHref } from '../../utils';
import * as api from '../api';
import { coverText, fmtNum, lei, num, ORDER_STATUS, orderSteps, qtyText, RECALC, UNIT_SHORT } from '../logic';
import { Back, F, go, Loaded, Note, Num, placeText, Rows, Status, Thumb, useAct, useAgg, useLoad, AnafBadge } from './common';
import { AuthGate } from './Account';
import Slots, { slotsOut } from './Slots';

const EVENT = { ...Object.fromEntries(Object.entries(ORDER_STATUS).map(([k, v]) => [k, v[0]])), cantitate: 'Cantitate cântărită', accepta_diferenta: 'Diferența a fost acceptată', plata_primita: 'Plata a fost încasată', document: 'Document adăugat', plan: 'Plan de livrare', cursa_livrata: 'Cursă livrată' };
const WHO = { client: 'clientul', provider: 'furnizorul', admin: 'administratorul' };
const DOCS = { bon_cantar: 'Bon de cântar', aviz: 'Aviz de însoțire a mărfii', factura: 'Factură', foto_livrare: 'Fotografie de la livrare' };
const at = (iso) => new Date(iso).toLocaleString('ro-RO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// cardurile de comenzi (folosite și în panourile de rol)
export function OrderList({ list }) {
  return <div className="grid gap-3 lg:grid-cols-2">{list.map((o) => <a key={o.id} href={'#/comanda/' + o.id} className="rounded-2xl border border-line bg-surface p-4 text-fg transition-shadow hover:shadow-pop"><div className="flex items-start justify-between gap-3"><div><b className="font-display text-[16.5px] font-semibold">{o.request.category_name}, {qtyText(o.request.qty, o.request.unit)}</b><p className="mt-1 text-[13px] text-muted">Comanda {o.number}, {placeText(o.request.county, o.request.locality)}</p></div><b className="shrink-0 tnum">{lei(o.total_ron)}</b></div><div className="mt-3 flex flex-wrap items-center gap-2 text-[13px]"><Status map={ORDER_STATUS} s={o.status} /><span className="text-muted">{o.role === 'client' ? o.provider : 'comandă primită'}: {coverText(o.covers)}</span>{o.role === 'client' && <AnafBadge small s={o.provider_anaf} />}{o.role === 'client' && ['livrat', 'finalizat'].includes(o.status) && !o.reviewed && <span className="font-semibold text-brand-fg">Lasă o recenzie</span>}</div></a>)}</div>;
}

export default function Orders() {
  const { session } = useAgg(); const q = useLoad(() => (session.loggedIn ? api.myOrders() : Promise.resolve([])), [session.uid]);
  return (
    <AuthGate page intro="Comenzile tale apar aici după ce intri în cont.">
      <PageHeader title="Comenzile mele" />
      <Loaded q={q}>{(l) => !l.length ? <Card><EmptyState title="Nu ai comenzi încă" action={<Button variant="primary" onClick={() => go('cere-oferta')}>Cere oferte</Button>}>O comandă apare aici după acceptarea unei oferte.</EmptyState></Card>
        : <OrderList list={l} />}
      </Loaded>
    </AuthGate>
  );
}

function Contact({ title, name, sub, phone, lat, lng, anaf }) {
  return <Card className="p-5"><h2 className="font-display text-[17px] font-semibold">{title}</h2><p className="mt-2 flex flex-wrap items-center gap-2 font-semibold">{name || 'nespecificat'}{anaf && <AnafBadge small s={anaf} />}</p>{sub.filter(Boolean).map((x) => <p key={x} className="mt-1 text-[13.5px] text-fg-2">{x}</p>)}<div className="mt-4 flex flex-wrap gap-2">{phone && phone.length > 5 && <Button as="a" href={telHref(phone)}><Phone />{phone}</Button>}{lat != null && <Button as="a" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`}><Navigation />Traseu</Button>}</div></Card>;
}

function Actions({ o, reload }) {
  const { dialog } = useAgg(); const [act, busy] = useAct();
  const [pin, setPin] = useState(''), [qty, setQty] = useState(o.qty_delivered ? fmtNum(o.qty_delivered).replace(/\./g, '') : '');
  const run = async (a, p, ok) => { if (await act(a, () => api.orderAction(o.id, a, p), ok)) reload(); };
  const ask = async (a, opts, ok) => { const reason = await dialog.prompt({ required: true, multiline: true, label: 'Motivul', ...opts }); if (reason) run(a, { reason }, ok); };
  const s = o.status, prov = o.role === 'provider', mat = o.flow === 'ridicare', job = o.flow === 'lucrare', way = s === 'in_transport' || s === 'in_executie' || (s === 'incarcare' && mat), unit = UNIT_SHORT[o.qty_unit] || '';
  const paid = o.payment?.status === 'incasata';
  return (
    <div className="grid gap-4">
      {o.pin && ['confirmata', 'incarcare', 'in_transport', 'in_executie'].includes(s) && <Card className="border-brand/40 bg-brand-soft p-5 text-center"><p className="text-[13.5px] font-medium text-fg-2">{job ? 'Codul tău PIN pentru lucrare' : 'Codul tău PIN pentru livrare'}</p><p className="my-2 font-mono text-[34px] font-semibold tracking-[.2em]" data-testid="pin">{o.pin}</p><p className="mx-auto max-w-sm text-[13px] leading-relaxed text-fg-2">{job ? 'Dă-l echipei doar după ce lucrarea este gata și ai verificat-o.' : o.deliveries.length > 1 ? 'Dă-l doar după ultima cursă, când ai primit toată cantitatea.' : 'Spune-l șoferului doar după ce marfa a ajuns și ai verificat-o. Codul confirmă livrarea.'}</p></Card>}
      {o.qty_over && !o.qty_over_ok && !['finalizat', 'anulat'].includes(s) && <Note tone="warn"><b>S-a cântărit mai mult decât toleranța acceptată.</b> Livrat: {fmtNum(o.qty_delivered)} {unit}, comandat: {fmtNum(o.qty_est)} {unit}. Acum totalul este plafonat la {lei(o.total_final_ron)}.{o.role === 'client' ? <span className="mt-3 block"><Button onClick={() => run('accepta_diferenta', {}, 'Ai acceptat cantitatea suplimentară')}>Accept să plătesc toată cantitatea</Button></span> : ' Clientul poate accepta diferența.'}</Note>}
      {prov && s === 'oferta_acceptata' && <Button size="lg" variant="primary" disabled={!!busy} onClick={() => run('confirma', {}, 'Comanda este confirmată')}>Confirmă comanda</Button>}
      {!prov && s === 'oferta_acceptata' && <Note>Așteptăm confirmarea de la {o.provider.name}.</Note>}
      {prov && s === 'confirmata' && job && <Button size="lg" variant="primary" disabled={!!busy} onClick={() => run('incepe', {}, 'Clientul a fost anunțat că ai început')}>Am început lucrarea</Button>}
      {prov && s === 'confirmata' && !job && <Button size="lg" variant="primary" disabled={!!busy} onClick={() => run('incarcare', {}, 'Clientul a fost anunțat că încarci')}>Am început încărcarea</Button>}
      {prov && ['incarcare', 'in_transport', 'in_executie', 'livrat'].includes(s) && !paid && o.terms.recalc_mode === 'real' && o.qty_est && <form className="flex items-end gap-2.5" onSubmit={(e) => { e.preventDefault(); run('cantitate', { qty: num(qty) }, 'Cantitatea a fost înregistrată'); }}><F label={`${o.request.section === 'beton' ? 'Cantitate livrată' : 'Cantitate de pe bonul de cântar'}${unit ? ', ' + unit : ''}`} className="flex-1"><Num value={qty} onChange={(e) => setQty(e.target.value)} /></F><Button type="submit" disabled={!!busy || !num(qty)}>Înregistrează</Button></form>}
      {prov && s === 'incarcare' && !mat && <Button size="lg" variant="primary" disabled={!!busy} onClick={() => run('transport', {}, 'Clientul a fost anunțat că ai plecat')}>Am plecat spre client</Button>}
      {prov && way && <form className="flex items-end gap-2.5" onSubmit={(e) => { e.preventDefault(); run('livrat_pin', { pin }, 'Livrarea este confirmată'); }}><Field label="PIN de la client" htmlFor="pin-in" className="flex-1"><Input id="pin-in" inputMode="numeric" autoComplete="off" maxLength={6} className="font-mono text-[18px] tracking-[.2em]" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} /></Field><Button type="submit" variant="success" disabled={!!busy || pin.length < 6}>{job ? 'Confirmă lucrarea' : 'Confirmă livrarea'}</Button></form>}
      {!prov && way && <Button size="lg" variant="success" disabled={!!busy} onClick={async () => { if (await dialog.confirm({ title: job ? 'Lucrarea este gata?' : 'Ai primit toată marfa?', message: job ? 'Confirmă doar după ce ai verificat lucrarea.' : 'Confirmă doar după ce ai verificat materialul și cantitatea.', confirmLabel: job ? 'Da, este gata' : 'Da, am primit', tone: 'success' })) run('livrat_client', {}, 'Ai confirmat'); }}>{job ? 'Lucrarea este gata' : 'Am primit marfa'}</Button>}
      {prov && !paid && ['confirmata', 'incarcare', 'in_transport', 'in_executie', 'livrat'].includes(s) && <Button disabled={!!busy} onClick={async () => { if (await dialog.confirm({ title: `Ai încasat ${lei(o.total_final_ron ?? o.total_est_ron)}?`, message: 'După confirmare, cantitatea și prețul nu se mai pot modifica.', confirmLabel: 'Da, am încasat' })) run('plata_primita', {}, 'Încasarea a fost înregistrată'); }}>Am încasat plata</Button>}
      {s === 'livrat' && !prov && <Button size="lg" variant="primary" disabled={!!busy} onClick={() => run('finalizeaza', {}, 'Comanda este finalizată')}>Totul este în regulă, finalizează</Button>}
      {s === 'livrat' && prov && (Date.now() - Date.parse(o.delivered_at) > 3 * 864e5 ? <Button onClick={() => run('finalizeaza', {}, 'Comanda este finalizată')}>Finalizează comanda</Button> : <p className="text-[13px] text-muted">Clientul finalizează comanda. Dacă nu o face în 3 zile de la livrare, o poți finaliza tu.</p>)}
      <div className="flex flex-wrap gap-2"><Button onClick={() => go(`mesaje/${o.request_id}/${o.provider_id}`)}><MessageSquare />Mesaje</Button>
        {['oferta_acceptata', 'confirmata'].includes(s) && <Button variant="ghost" onClick={() => ask('anuleaza', { title: 'Anulezi comanda?', message: prov ? 'Cererea clientului se redeschide pentru alte oferte.' : 'Cererea se închide. Poți publica alta oricând.', confirmLabel: 'Anulează comanda', cancelLabel: 'Păstrează' }, 'Comanda a fost anulată')}>Anulează comanda</Button>}
        {['confirmata', 'incarcare', 'in_transport', 'in_executie', 'livrat'].includes(s) && <Button variant="ghost" onClick={() => ask('disputa', { title: 'Deschizi o dispută?', message: 'Un administrator analizează comanda, documentele și mesajele. Până la decizie, comanda este blocată.', confirmLabel: 'Deschide disputa' }, 'Disputa a fost deschisă')}>Am o problemă</Button>}</div>
    </div>
  );
}

// curse programate: furnizorul stabilește planul și marchează fiecare cursă; clientul îl urmărește
function Deliveries({ o, reload }) {
  const { dialog } = useAgg(); const [act, busy] = useAct(), [edit, setEdit] = useState(null);
  const prov = o.role === 'provider', run = ['confirmata', 'incarcare', 'in_transport', 'in_executie'].includes(o.status), unit = UNIT_SHORT[o.qty_unit] || '', d = o.deliveries, plan = d.filter((x) => x.status === 'planificata');
  if (!o.covers.some((c) => c === 'material' || c === 'transport') || (!d.length && !(prov && run))) return null;
  const left = o.qty_est == null ? null : Math.max(0, Number(o.qty_est) - d.filter((x) => x.status !== 'planificata').reduce((a, x) => a + Number(x.qty_delivered ?? x.qty ?? 0), 0));
  const save = async () => { if (await act('plan', () => api.saveDeliveries(o.id, slotsOut(edit)), 'Planul de livrare a fost salvat')) { setEdit(null); reload(); } };
  const done = async (x) => { const v = await dialog.prompt({ title: 'Cât s-a livrat la această cursă?', label: `Cantitate${unit ? ', ' + unit : ''}`, defaultValue: x.qty ? fmtNum(x.qty) : '', inputMode: 'decimal', required: true, confirmLabel: 'Cursă livrată' }); if (v != null && await act(x.id, async () => { if (!(num(v) > 0)) throw new Error('Cantitate invalidă.'); await api.deliveryAction(x.id, 'livrat', num(v)); }, 'Cursa a fost înregistrată')) reload(); };
  return (
    <Card className="p-5"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-display text-[17px] font-semibold">Plan de livrare</h2>{prov && run && !edit && <Button size="sm" onClick={() => setEdit(plan.map((x) => ({ date: x.day, from: x.from || '', to: x.to || '', qty: x.qty ? String(x.qty).replace('.', ',') : '', vehicle: x.vehicle || '' })))}>{d.length ? 'Modifică planul' : 'Împarte pe curse'}</Button>}</div>
      {edit ? <div className="mt-3 grid gap-3"><Slots value={edit} onChange={setEdit} unit={unit} total={left} vehicle max={100} /><div className="flex gap-2"><Button variant="primary" disabled={!!busy || edit.some((x) => !x.date)} onClick={save}>Salvează planul</Button><Button onClick={() => setEdit(null)}>Renunță</Button></div></div>
        : d.length ? <ul className="mt-3 divide-y divide-line">{d.map((x) => <li key={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5 text-[13.5px]"><span className="min-w-0 flex-1"><b className="font-semibold">{fmtDate(x.day)}{x.from && `, ${x.from}${x.to ? '–' + x.to : ''}`}</b><span className="block text-muted">{x.qty_delivered != null ? `${fmtNum(x.qty_delivered)} ${unit} livrat` : x.qty ? `${fmtNum(x.qty)} ${unit}` : 'cantitate nespecificată'}{x.vehicle && `, ${x.vehicle}`}</span></span><Status map={{ planificata: ['Programată', 'neutral'], plecata: ['Pe drum', 'info'], livrata: ['Livrată', 'ok'] }} s={x.status} />{prov && run && x.status === 'planificata' && <Button size="sm" disabled={!!busy} onClick={async () => { if (await act(x.id, () => api.deliveryAction(x.id, 'pleaca'), 'Clientul a fost anunțat')) reload(); }}>A plecat</Button>}{prov && run && x.status === 'plecata' && <Button size="sm" variant="success" disabled={!!busy} onClick={() => done(x)}>S-a livrat</Button>}</li>)}</ul>
          : <p className="mt-2 text-[13.5px] text-muted">La comenzi mari, împarte cantitatea pe curse și intervale orare. Clientul vede planul imediat.</p>}
    </Card>
  );
}

function Review({ o, reload }) {
  const [n, setN] = useState(0), [c, setC] = useState(''); const [act, busy] = useAct();
  if (o.review) return <Card className="p-5"><h2 className="mb-2 font-display text-[17px] font-semibold">Recenzia</h2><Stars value={o.review.rating} /><p className="mt-1.5 text-[14px]">{o.review.comment || 'Fără comentariu'}</p></Card>;
  if (o.role !== 'client' || !['livrat', 'finalizat'].includes(o.status)) return null;
  return <Card className="p-5"><h2 className="font-display text-[17px] font-semibold">Cum a fost livrarea?</h2><div role="radiogroup" aria-label="Notă" className="mt-2 flex">{[1, 2, 3, 4, 5].map((i) => <button key={i} type="button" role="radio" aria-checked={n === i} aria-label={i === 1 ? 'o stea' : `${i} stele`} onClick={() => setN(i)} className="grid size-11 place-items-center text-amber-500"><Star className="size-7" fill={i <= n ? 'currentColor' : 'none'} /></button>)}</div><Field label="Comentariu (public)" htmlFor="rev" className="mt-2"><Textarea id="rev" value={c} maxLength={800} onChange={(e) => setC(e.target.value)} /></Field><Button variant="primary" className="mt-3" disabled={!n || !!busy} onClick={async () => { if (await act('r', () => api.addReview(o.id, n, c), 'Recenzia a fost publicată')) reload(); }}>Publică recenzia</Button></Card>;
}

function Docs({ o, reload }) {
  const [act, busy] = useAct(); const can = o.role !== 'admin' && !['oferta_acceptata', 'anulat'].includes(o.status);
  const kinds = o.role === 'provider' ? Object.keys(DOCS) : ['foto_livrare'];
  const add = async (kind, file) => { if (file && await act(kind, async () => { const p = await api.upload(file, { pdf: true }); await api.addOrderFile(o.id, kind, p, file.name.slice(0, 150)); }, 'Documentul a fost adăugat')) reload(); };
  if (!can && !o.files.length) return null;
  return <Card className="p-5"><h2 className="font-display text-[17px] font-semibold">Documente și fotografii</h2>{o.files.length > 0 && <ul className="mt-3 flex flex-wrap gap-3">{o.files.map((f) => <li key={f.path} className="w-20 text-center text-[11.5px] leading-tight text-muted"><Thumb path={f.path} label={DOCS[f.kind]} /><span className="mt-1 block">{DOCS[f.kind]}</span></li>)}</ul>}{can && <div className="mt-4 flex flex-wrap gap-2">{kinds.map((k) => <label key={k} className={cn('inline-flex h-10 cursor-pointer items-center rounded-[10px] border border-line-2 bg-surface px-3.5 text-[13.5px] font-semibold focus-within:border-brand hover:bg-surface-2', busy && 'pointer-events-none opacity-50')}>+ {DOCS[k]}<input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => { add(k, e.target.files[0]); e.target.value = ''; }} /></label>)}</div>}</Card>;
}

export function OrderDetail({ id }) {
  const { session } = useAgg(); const q = useLoad(() => (session.loggedIn ? api.getOrder(id) : Promise.resolve(null)), [id, session.uid]);
  if (session.loggedIn && !q.loading && !q.err && !q.data) return <Card><EmptyState icon={SearchX} title="Comanda nu există sau nu ai acces la ea" action={<Button onClick={() => go('comenzi')}>Comenzile mele</Button>} /></Card>;
  return (
    <AuthGate page>
      <Loaded q={q}>{(o) => {
        const t = o.terms, c = o.client_contact, pc = o.provider_contact, unit = UNIT_SHORT[o.qty_unit] || '';
        return (
          <>
            <Back to={o.role === 'admin' ? 'admin/comenzi' : 'comenzi'}>Comenzi</Back>
            <div className="mb-5 flex flex-wrap items-center gap-3"><h1 className="font-display text-[26px] font-semibold leading-tight">Comanda {o.number}: {o.request.category_name}, {qtyText(o.request.qty, o.request.unit)}</h1><Status map={ORDER_STATUS} s={o.status} /></div>
            {o.status === 'anulat' && <Note className="mb-4">Comanda a fost anulată de {WHO[o.cancelled_by] || 'administrator'}{o.cancel_reason ? `: ${o.cancel_reason}` : '.'}</Note>}
            {o.status === 'in_disputa' && <Note tone="bad" className="mb-4"><b>Comandă în dispută.</b> {o.dispute_reason} Un administrator va lua o decizie.</Note>}
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
              <div className="grid content-start gap-5">
                {o.status !== 'anulat' && <ol className="grid grid-cols-2 gap-x-3 gap-y-2.5 sm:grid-cols-4" aria-label="Stadiul comenzii">{orderSteps(o.status, o.flow, o.status_before).map((s) => <li key={s.label} aria-current={s.now ? 'step' : undefined} className={cn('flex items-center gap-1.5 border-t-[3px] pt-2 text-[12.5px]', s.done ? 'border-ok font-medium text-fg' : 'border-line-2 text-muted', s.now && 'border-brand font-semibold')}>{s.done && !s.now && <Check className="size-3.5 text-ok" aria-label="făcut" />}{s.label}</li>)}</ol>}
                {o.role !== 'admin' && !['anulat', 'in_disputa'].includes(o.status) && <Actions key={o.status} o={o} reload={q.reload} />}
                <Card className="p-5"><h2 className="mb-3 font-display text-[17px] font-semibold">Preț</h2>
                  <Rows className="sm:grid-cols-1" items={[t.material_unit_ron && ['Material', `${lei(t.material_unit_ron)} / ${UNIT_SHORT[t.price_unit]}`], t.transport_basis && ['Transport', lei(t.transport_ron)], Number(t.standby_ron) > 0 && ['Staționare inclusă', lei(t.standby_ron)], t.standby_rate_ron && ['Staționare suplimentară', `${lei(t.standby_rate_ron)} pe oră, peste ${t.standby_free_min ?? 0} min pe cursă`], Number(t.pump_ron) > 0 && ['Pompare', lei(t.pump_ron)], Number(t.equipment_ron) > 0 && ['Utilaje', lei(t.equipment_ron)], Number(t.labor_ron) > 0 && [!t.material_unit_ron && o.covers.includes('material') ? 'Execuție completă' : 'Manoperă', lei(t.labor_ron)], ['Include', coverText(o.covers)], o.qty_est && ['Comandat', `${fmtNum(o.qty_est)} ${unit}`], o.qty_delivered && ['Livrat', `${fmtNum(o.qty_delivered)} ${unit}`], ['Total acceptat', lei(o.total_est_ron)], ['Plată', `${o.payment?.name}, ${o.payment?.status === 'incasata' ? 'încasată' : o.payment?.status === 'anulata' ? 'anulată' : 'în așteptare'}`], o.role !== 'client' && Number(o.commission_ron) > 0 && ['Comision CargoBursa', lei(o.commission_ron)]]} />
                  <p className="mt-4 flex items-baseline justify-between"><span className="font-semibold">Total de plată</span><b className="font-display text-[25px] font-semibold tnum" data-testid="order-total">{lei(o.total_final_ron ?? o.total_est_ron)}</b></p><p className="mt-2 text-[13px] leading-relaxed text-muted">{RECALC(t)} Plata se face direct între părți.</p></Card>
                <Deliveries o={o} reload={q.reload} />
                <Docs o={o} reload={q.reload} /><Review o={o} reload={q.reload} />
              </div>
              <div className="grid content-start gap-4">
                {o.role !== 'client' && (c ? <Contact title={o.flow === 'ridicare' ? 'Client' : o.flow === 'lucrare' ? 'Lucrare la' : 'Livrare la'} name={o.client_company?.name || c.contact_name} sub={[o.client_company && `CUI ${o.client_company.cui}, ${c.contact_name}`, c.address, placeText(o.request.county, o.request.locality), c.pickup_address && `Încărcare: ${c.pickup_address}, ${o.request.pickup_locality}`]} phone={c.phone} lat={c.lat} lng={c.lng} /> : <Note>Datele de contact ale clientului nu se mai afișează după închiderea comenzii.</Note>)}
                {o.role !== 'provider' && <Contact title={o.flow === 'ridicare' ? 'Ridicare de la' : 'Furnizor'} name={o.provider.name} anaf={o.provider.anaf} sub={[pc.name, `CUI ${pc.cui || 'nespecificat'}`, pc.address, placeText(pc.county, pc.locality)]} phone={pc.phone} lat={o.flow === 'ridicare' ? pc.lat : null} lng={pc.lng} />}
                <Card className="p-5"><h2 className="mb-3 font-display text-[17px] font-semibold">Istoric</h2><ul className="grid gap-3 text-[13.5px]">{[...o.events].reverse().map((e, i) => <li key={i}><b className="font-semibold">{EVENT[e.event] || e.event}</b>{e.note && `: ${DOCS[e.note] || (e.event === 'cantitate' ? e.note.replace('.', ',') : e.note)}`}<span className="block text-[12.5px] text-muted">{at(e.at)}, de {WHO[e.by] || e.by}</span></li>)}</ul></Card>
                <p className="flex items-center gap-1.5 text-[13px] text-muted"><MapPin className="size-3.5" aria-hidden />{o.flow === 'lucrare' ? 'Începe' : 'Livrare estimată'} {fmtDate(t.delivery_date)}</p>
              </div>
            </div>
          </>
        );
      }}</Loaded>
    </AuthGate>
  );
}
