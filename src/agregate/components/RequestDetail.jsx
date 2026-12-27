import { useState } from 'react';
import { MessageSquare, SearchX } from 'lucide-react';
import { Badge, Button, Card, Checkbox, Segmented, cn } from '../../components/kit';
import { EmptyState, Stars } from '../../components/ui';
import { fmtDate } from '../../utils';
import * as api from '../api';
import { BASIS, coverText, fmtNum, kmText, lei, missing, MODES, OFFER_STATUS, paymentAllowed, qtyText, RECALC, REQ_STATUS, sortLabel, sortOffers, UNIT_SHORT, VAT } from '../logic';
import { Back, go, imgOf, Loaded, Note, placeText, Rows, Status, Thumb, useAct, useAgg, useLoad, Verified, AnafBadge } from './common';
import OfferForm from './OfferForm';
import { specRows } from './Specs';

function OfferLines({ o }) {
  return <Rows items={[
    o.material_unit_ron && ['Material', `${lei(o.material_unit_ron)} / ${UNIT_SHORT[o.price_unit]} × ${fmtNum(o.qty)} = ${lei(o.material_ron)}`],
    o.transport_basis && ['Transport', `${lei(o.transport_rate_ron)} ${BASIS[o.transport_basis]} × ${fmtNum(o.transport_units)} = ${lei(o.transport_ron)}`],
    Number(o.standby_ron) > 0 && ['Staționare inclusă', lei(o.standby_ron)], Number(o.pump_ron) > 0 && ['Pompare', lei(o.pump_ron)], Number(o.equipment_ron) > 0 && ['Utilaje', lei(o.equipment_ron)], Number(o.labor_ron) > 0 && [!o.material_unit_ron && o.covers.includes('material') ? 'Execuție completă' : 'Manoperă', lei(o.labor_ron)],
    ['TVA', o.vat_mode === 'neplatitor' ? VAT.neplatitor : `${VAT[o.vat_mode]} (${fmtNum(o.vat_rate)}%)`], o.trips && ['Număr de curse', o.trips], o.travel_min && ['Timp de transport confirmat', `circa ${o.travel_min} min`], ['Livrare', fmtDate(o.delivery_date)], ['Valabilă până la', fmtDate(o.valid_until)],
    o.origin && ['Proveniență', o.origin], o.qty_available != null && ['Disponibil', `${fmtNum(o.qty_available)} ${UNIT_SHORT[o.price_unit] || ''}`]]} />;
}

// costuri care pot apărea după acceptare, afișate înainte de ea
const Extra = ({ o }) => (o.standby_rate_ron ? <p className="text-[13.5px] text-fg-2">Staționare peste {o.standby_free_min ?? 0} minute gratuite pe cursă: {lei(o.standby_rate_ron)} pe oră, în afara totalului.</p> : null);
function Accept({ r, o, onClose }) {
  const { meta, reload } = useAgg();
  const [act, busy] = useAct();
  const pays = (meta?.payments || []).map((m) => ({ ...m, no: paymentAllowed(m, r.client_kind, o.total_ron) }));
  const [pay, setPay] = useState(pays.find((m) => !m.no)?.code || '');
  const [ok, setOk] = useState(false);
  const go2 = () => act('acc', async () => { const id = await api.acceptOffer(o.id, pay, o.total_ron); await reload(); go('comanda/' + id); }, 'Ofertă acceptată. Furnizorul a fost anunțat.');
  return (
    <div className="mt-4 grid gap-4 rounded-xl border border-brand/40 bg-surface-2 p-4">
      <fieldset className="grid gap-2"><legend className="mb-2 text-[14px] font-semibold">Cum plătești? Plata merge direct la {o.provider.name}.</legend>
        {pays.map((m) => <label key={m.code} className={cn('flex min-h-12 items-center gap-3 rounded-xl border border-line-2 bg-surface px-3.5 py-2.5 text-[14px]', m.no ? 'opacity-60' : 'cursor-pointer')}><input type="radio" name="pay" className="size-4 accent-[var(--brand)]" disabled={!!m.no} checked={pay === m.code} onChange={() => setPay(m.code)} /><span><b className="font-semibold">{m.name}</b><span className="block text-[12.5px] text-muted">{m.no ? `Indisponibil: ${m.no}` : m.note}</span></span></label>)}
      </fieldset>
      <Extra o={o} />
      <Checkbox checked={ok} onChange={(e) => setOk(e.target.checked)} label={`Accept condițiile ofertei. ${RECALC(o)}`} />
      <p className="text-[13px] text-muted">După acceptare, adresa și telefonul tău devin vizibile pentru {o.provider.name}. {missing(r.open_needs, o.covers).length ? `Cererea rămâne deschisă pentru: ${coverText(missing(r.open_needs, o.covers))}.` : 'Celelalte oferte se închid.'}</p>
      <div className="flex flex-wrap gap-2.5"><Button variant="primary" size="lg" className="max-sm:flex-1" disabled={!ok || !pay || !!busy} onClick={go2} data-testid="confirm-accept">Acceptă, {lei(o.total_ron)}</Button><Button size="lg" onClick={onClose}>Renunță</Button></div>
    </div>
  );
}

function Offers({ r, q }) {
  const [sort, setSort] = useState('total'), [open, setOpen] = useState(null), [acc, setAcc] = useState(null);
  const { dialog } = useAgg(); const [act] = useAct();
  const live = ['publicata', 'oferte_primite'].includes(r.status);
  const whole = (o) => !missing(r.open_needs, o.covers).length;     // „cel mai mic total” compară doar ofertele care acoperă tot ce mai lipsește
  const list = sortOffers(r.offers, sort).sort((a, b) => (live ? !whole(a) - !whole(b) : 0));     // întâi ofertele complete, apoi cele parțiale
  const best = Math.min(...r.offers.filter((o) => o.status === 'activa' && !o.expired && whole(o)).map((o) => Number(o.total_ron)));
  const reject = async (o) => { if (await dialog.confirm({ title: `Respingi oferta de la ${o.provider.name}?`, message: 'Ofertantul nu o mai poate modifica.', confirmLabel: 'Respinge oferta', tone: 'danger' }) && await act('r', () => api.closeOffer(o.id), 'Oferta a fost respinsă')) q.reload(); };
  if (!list.length) return <Card><EmptyState title="Încă nu ai primit oferte">{live ? 'I-am anunțat pe furnizorii și transportatorii din apropiere. Primești o notificare la fiecare ofertă.' : 'Cererea s-a închis fără oferte.'}</EmptyState></Card>;
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-[20px] font-semibold">{list.length === 1 ? 'O ofertă' : `${list.length} oferte`}</h2>
        {list.length > 1 && <Segmented aria-label="Ordonează ofertele" size="sm" value={sort} onChange={setSort} options={[['total', 'Preț'], ['distanta', 'Distanță'], ['termen', 'Termen'], ['calificativ', 'Recenzii']]} />}</div>
      <div className="grid gap-3">
        {list.map((o) => {
          const act1 = live && o.status === 'activa';
          return (
            <Card key={o.id} className={cn('p-4 sm:p-5', (o.expired || !['activa', 'acceptata'].includes(o.status)) && 'opacity-65')} data-testid="offer">
              <div className="flex flex-wrap items-start justify-between gap-x-5 gap-y-3">
                <div className="min-w-0"><a href={'#/firma/' + o.provider.id} className="font-display text-[17px] font-semibold text-fg hover:text-brand-fg">{o.provider.name}</a><div className="mt-1.5 flex flex-wrap items-center gap-2"><AnafBadge small s={o.provider.anaf} /><Verified small on={o.provider.verified} /><Stars small value={o.provider.rating.avg} count={o.provider.rating.count} />{o.status !== 'activa' && <Status map={OFFER_STATUS} s={o.status} />}{o.expired && <Badge size="sm">Expirată</Badge>}</div></div>
                <div className="text-right max-sm:flex max-sm:w-full max-sm:items-baseline max-sm:justify-between"><b className="font-display text-[24px] font-semibold leading-none tnum">{lei(o.total_ron)}</b><span className={cn('block text-[12.5px]', list.length > 1 && whole(o) && Number(o.total_ron) === best && act1 ? 'font-semibold text-ok' : 'text-muted')}>{list.length > 1 && whole(o) && Number(o.total_ron) === best && act1 ? 'cel mai mic total' : 'total de plată, cu TVA'}</span></div>
              </div>
              <p className="mt-3 text-[13.5px]"><span className="text-muted">Include: </span>{coverText(o.covers)}.{act1 && !whole(o) && <span className="text-warn"> Nu include: {coverText(missing(r.open_needs, o.covers))}.</span>}</p>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-[13px]"><div><dt className="text-muted">Distanță</dt><dd className="font-semibold">{kmText(o.distance_km)}</dd></div><div><dt className="text-muted">Livrare</dt><dd className="font-semibold">{fmtDate(o.delivery_date)}</dd></div><div><dt className="text-muted">Livrări finalizate</dt><dd className="font-semibold">{o.provider.done}</dd></div></dl>
              {open === o.id && <div className="mt-4 grid gap-3 border-t border-line pt-4"><OfferLines o={o} /><p className="text-[13.5px] text-fg-2">{RECALC(o)}</p><Extra o={o} />{o.tech_notes && <p className="text-[13.5px] text-fg-2"><b>Condiții tehnologice:</b> {o.tech_notes}</p>}{o.notes && <p className="whitespace-pre-line text-[14px] text-fg-2">{o.notes}</p>}{o.docs.length > 0 && <div className="flex flex-wrap gap-2">{o.docs.map((p) => <Thumb key={p} path={p} label="Document de calitate" />)}</div>}</div>}
              {acc === o.id ? <Accept r={r} o={o} onClose={() => setAcc(null)} /> : (
                <div className="mt-4 flex flex-wrap gap-2">
                  {act1 && !o.expired && <Button variant="primary" onClick={() => setAcc(o.id)}>Alege oferta</Button>}
                  <Button onClick={() => setOpen(open === o.id ? null : o.id)} aria-expanded={open === o.id}>{open === o.id ? 'Ascunde detaliile' : 'Detalii'}</Button>
                  <Button onClick={() => go(`mesaje/${r.id}/${o.provider.id}`)}><MessageSquare />Negociază</Button>
                  {act1 && <Button variant="ghost" onClick={() => reject(o)}>Respinge</Button>}
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </section>
  );
}

export default function RequestDetail({ id }) {
  const { session, me } = useAgg();
  const [asAdmin, setAsAdmin] = useState(false);   // administratorul cu firmă: vede implicit ca ofertant, la cerere ca administrator
  const q = useLoad(() => api.getRequest(id, asAdmin ? 'admin' : null), [id, session.uid, me?.provider?.id, asAdmin]);
  const [edit, setEdit] = useState(false); const [act] = useAct();
  if (!q.loading && !q.err && !q.data) return <Card><EmptyState icon={SearchX} title="Cererea nu există" action={<Button onClick={() => go('cereri')}>Vezi cererile disponibile</Button>} /></Card>;
  return (
    <Loaded q={q}>{(r) => {
      const live = ['publicata', 'oferte_primite'].includes(r.status), mine = r.role === 'client' || r.role === 'admin', o = r.my_offer;
      return (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2"><Back to={mine && r.role === 'client' ? 'cont/cereri' : 'cereri'}>{r.role === 'client' ? 'Cererile mele' : 'Toate cererile'}</Back>
            {(r.can_admin || r.can_provider) && <Button size="sm" variant="ghost" className="mb-3" onClick={() => setAsAdmin(!!r.can_admin)}>{r.can_admin ? 'Vezi ca administrator' : 'Vezi ca ofertant'}</Button>}</div>
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
            <Card className="overflow-hidden lg:sticky lg:top-24 lg:self-start">
              <img src={imgOf(r.category)} alt="" className="h-32 w-full object-cover sm:h-40" />
              <div className="p-5">
                <div className="mb-2 flex flex-wrap gap-2"><Status map={REQ_STATUS} s={r.status} />{r.urgent && <Badge tone="bad">Urgent</Badge>}</div>
                <h1 className="font-display text-[23px] font-semibold leading-tight">{r.category_name}{r.granulation && r.section !== 'agregate' ? ` ${r.granulation}` : ''}, {qtyText(r.qty, r.unit)}</h1>
                <p className="mb-4 mt-1 text-[14px] text-muted">{placeText(r.county, r.locality)}{r.distance_km != null && `, la ${kmText(r.distance_km)} de tine`}</p>
                <Rows className="sm:grid-cols-1" items={[['Variantă', r.mode === 'utilaje' ? (r.specs?.service === 'lucrare' ? 'Executare lucrare' : 'Închiriere utilaj') : MODES[r.mode]], r.section !== 'utilaje' && [sortLabel(r.section), r.granulation || 'nespecificat'], ...specRows(r), r.pickup_locality && ['Încărcare din', placeText(r.pickup_county, r.pickup_locality)], r.slots.length < 2 && [['executie', 'utilaje'].includes(r.mode) ? 'Data dorită' : 'Livrare dorită', fmtDate(r.delivery_date) + (r.time_from ? `, ${r.time_from}${r.time_to ? '–' + r.time_to : ''}` : '')], ['Acces', r.truck_access === 'mare' ? 'Camion mare' : 'Doar camion mic'], r.unload_conditions && ['Descărcare', r.unload_conditions], ['Client', r.client_kind === 'pj' ? 'Firmă' : 'Persoană fizică'], mine && r.private && ['Adresă (privată)', r.private.address]]} />
                {r.slots.length > 1 && <div className="mt-4"><b className="text-[13.5px]">Program cerut</b><ul className="mt-1.5 grid gap-1 text-[13.5px] text-fg-2">{r.slots.map((x, i) => <li key={i} className="flex justify-between gap-3"><span>{fmtDate(x.date)}{x.from && `, ${x.from}${x.to ? '–' + x.to : ''}`}</span><span className="tnum">{x.qty ? qtyText(x.qty, r.unit) : ''}</span></li>)}</ul></div>}
                {r.notes && <p className="mt-4 whitespace-pre-line text-[14px] leading-relaxed text-fg-2">{r.notes}</p>}
                {(r.private?.photos || r.photos || []).length > 0 && <div className="mt-4 flex flex-wrap gap-2">{(r.private?.photos || r.photos).map((p) => <Thumb key={p} path={p} label="Fotografie de la client" />)}</div>}
              </div>
            </Card>
            <div className="grid content-start gap-4">
              {(r.orders || []).map((x) => <Note key={x.id} tone="ok" className="flex flex-wrap items-center justify-between gap-3"><span>Comanda {x.number}{x.provider && `, ${x.provider}`}: {coverText(x.covers)}.</span><Button variant="primary" onClick={() => go('comanda/' + x.id)}>Deschide comanda</Button></Note>)}
              {mine && live && r.orders?.length > 0 && <Note tone="warn">Mai ai nevoie de: <b>{coverText(r.open_needs)}</b>. Alege o ofertă și pentru partea aceasta.</Note>}
              {mine && <Offers r={r} q={q} />}
              {r.role === 'provider' && !r.eligible && live && <Note tone="warn">Clientul caută: {coverText(r.open_needs)}. Rolurile firmei tale nu acoperă această cerere. <a className="font-semibold underline" href="#/firma-mea">Schimbă rolurile</a></Note>}
              {r.role === 'provider' && r.eligible && o && !edit && (
                <Card className="p-5"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="font-display text-[19px] font-semibold">Oferta ta</h2><Status map={OFFER_STATUS} s={o.status} /></div><p className="font-display text-[26px] font-semibold tnum">{lei(o.total_ron)}</p><p className="mb-4 text-[13.5px] text-muted">Include: {coverText(o.covers)}</p><OfferLines o={o} />
                  <div className="mt-5 flex flex-wrap gap-2">{live && ['activa', 'retrasa', 'neacceptata'].includes(o.status) && <Button variant="primary" onClick={() => setEdit(true)}>Modifică oferta</Button>}<Button onClick={() => go(`mesaje/${r.id}/${o.provider_id}`)}><MessageSquare />Mesaje</Button>{o.status === 'activa' && <Button variant="ghost" onClick={async () => { if (await act('w', () => api.closeOffer(o.id), 'Oferta a fost retrasă')) q.reload(); }}>Retrage</Button>}</div></Card>
              )}
              {r.role === 'provider' && r.eligible && live && (!o || edit) && <><OfferForm r={r} offer={o} onDone={() => { setEdit(false); q.reload(); }} />{!o && <Button onClick={() => go(`mesaje/${r.id}/${me.provider.id}`)}><MessageSquare />Întreabă clientul înainte să ofertezi</Button>}</>}
              {r.role === 'public' && live && <Card className="p-6"><h2 className="font-display text-[19px] font-semibold">Poți livra?</h2><p className="mt-2 text-[14px] leading-relaxed text-muted">{r.offers_count ? `Clientul are deja ${r.offers_count === 1 ? 'o ofertă' : r.offers_count + ' oferte'}. ` : ''}Activează rolul de furnizor sau transportator și trimite prețul tău. Contul CargoBursa existent este suficient.</p><div className="mt-4 flex flex-wrap gap-2.5"><Button variant="primary" onClick={() => go('devino-furnizor')}>Devino furnizor</Button><Button onClick={() => go('devino-transportator')}>Devino transportator</Button></div></Card>}
              {!live && !mine && !r.orders?.length && <Note>Cererea nu mai primește oferte.</Note>}
            </div>
          </div>
        </>
      );
    }}</Loaded>
  );
}
