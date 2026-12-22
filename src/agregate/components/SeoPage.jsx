import { ArrowRight } from 'lucide-react';
import { Button, Card } from '../../components/kit';
import * as api from '../api';
import { crumbs, seoBlocks } from '../seo';
import { materialOf } from '../materials';
import { lei, UNIT_SHORT } from '../logic';
import { BASE, go, imgOf, useAgg, useLoad } from './common';
import QuantityCalc from './QuantityCalc';

// cifre reale din platformă; cât timp nu există furnizori în zonă, spunem asta deschis
function Market({ pg }) {
  const { meta } = useAgg();
  const q = useLoad(() => api.market({ category: pg.m, section: { asfaltare: 'asfalt', pompe: 'beton' }[pg.kind], lat: pg.lat, lng: pg.lng }), [pg.path]);
  const d = q.data; if (!d) return null;
  const nameOf = (s) => meta?.categories?.find((c) => c.slug === s)?.name || s;
  return (
    <Card className="p-5">
      <h2 className="font-display text-[17px] font-semibold">Acum pe platformă</h2>
      {d.suppliers + d.transporters + d.requests === 0
        ? <p className="mt-2 text-[14px] leading-relaxed text-muted">Încă nu avem furnizori înscriși pentru această zonă. Poți publica totuși cererea: furnizorii și transportatorii noi o văd în lista de cereri cât timp este activă.</p>
        : <dl className="mt-3 grid grid-cols-3 gap-3 text-center">{[[d.suppliers, 'furnizori'], [d.transporters, 'transportatori'], [d.requests, 'cereri deschise']].map(([n, t]) => <div key={t} className="flex flex-col-reverse rounded-xl bg-surface-2 py-3"><dt className="text-[12px] text-muted">{t}</dt><dd className="font-display text-[22px] font-semibold tnum">{n}</dd></div>)}</dl>}
      {d.prices.length > 0 && <><h3 className="mt-5 text-[13.5px] font-semibold">Prețuri publicate de furnizori, cu TVA, fără transport</h3><ul className="mt-2 grid gap-1.5 text-[13.5px]">{d.prices.map((p) => <li key={p.category + p.unit} className="flex justify-between gap-3 border-b border-line pb-1.5"><span>{nameOf(p.category)}</span><b className="tnum">{p.min === p.max ? lei(p.min) : `${lei(p.min)} – ${lei(p.max)}`} / {UNIT_SHORT[p.unit]}</b></li>)}</ul></>}
    </Card>
  );
}

export default function SeoPage({ pg }) {
  const cta = () => go('cere-oferta' + (pg.m ? '/' + pg.m : { transport: '/_/transport', asfaltare: '/asfalt-la-cald/executie', pompe: '/pompa-beton' }[pg.kind] || ''));
  return (
    <article className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0">
        <nav aria-label="Ești aici" className="mb-3 flex flex-wrap gap-1.5 text-[13px] text-muted">{crumbs(pg).slice(0, -1).map(([t, p]) => <span key={p}><a className="text-muted hover:text-fg hover:underline" href={BASE + p}>{t}</a> /</span>)}</nav>
        <h1 className="font-display text-[30px] font-semibold leading-tight tracking-[-0.03em] sm:text-[40px]">{pg.h1}</h1>
        <p className="mt-3 max-w-2xl text-[15.5px] leading-relaxed text-fg-2">{pg.desc}</p>
        <Button size="lg" variant="primary" className="mt-5 max-sm:w-full" onClick={cta}>{pg.kind === 'transport' ? 'Cere ofertă de transport' : 'Cere oferte gratuit'}<ArrowRight /></Button>
        <img src={imgOf(pg.m || { transport: 'basculanta', asfaltare: 'finisor-asfalt', pompe: 'pompa-beton' }[pg.kind] || 'sorturi-de-agregate')} alt="" width="640" height="420" className="mt-7 aspect-[16/7] w-full rounded-2xl object-cover" />
        <div className="mt-9 grid gap-9">
          {seoBlocks(pg).map((b) => (
            <section key={b.h}>
              <h2 className="font-display text-[21px] font-semibold">{b.h}</h2>
              {b.p && <p className="mt-2 max-w-2xl text-[14.5px] leading-relaxed text-fg-2">{b.p}</p>}
              {b.list && <ul className="mt-3 grid list-disc gap-1.5 pl-5 text-[14.5px] leading-relaxed text-fg-2 marker:text-brand">{b.list.map((x) => <li key={x}>{x}</li>)}</ul>}
              {b.table && <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-[13.5px]"><thead><tr className="border-b border-line-2 text-muted">{b.table.head.map((x) => <th key={x} className="py-2 pr-4 font-medium">{x}</th>)}</tr></thead><tbody>{b.table.rows.map((r) => <tr key={r[0]} className="border-b border-line">{r.map((x, i) => <td key={i} className={i ? 'whitespace-nowrap py-2.5 pr-4 tnum' : 'py-2.5 pr-4 font-medium'}>{x}</td>)}</tr>)}</tbody></table></div>}
              {b.links && <ul className={b.links.some(([t]) => t.length > 34) ? 'mt-3 grid gap-2 text-[14px]' : 'mt-3 flex flex-wrap gap-x-4 gap-y-2.5 text-[14px]'}>{b.links.map(([t, p]) => <li key={p}><a className="text-brand-fg hover:underline" href={BASE + p}>{t}</a></li>)}</ul>}
            </section>
          ))}
        </div>
      </div>
      <aside className="grid content-start gap-4 lg:sticky lg:top-24 lg:self-start"><Market pg={pg} />{pg.kind !== 'pompe' && pg.kind !== 'asfaltare' && materialOf(pg.m)?.section !== 'asfalt' && <QuantityCalc slug={pg.m} volumeOnly={materialOf(pg.m)?.section === 'beton'} />}</aside>
    </article>
  );
}
