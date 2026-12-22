import { ArrowRight, Factory, Truck } from 'lucide-react';
import { Button, Card, cn } from '../../components/kit';
import { COUNTIES, slugify } from '../geo';
import { materialOf, SECTIONS } from '../materials';
import { BASE, go, imgOf, useAgg } from './common';

function Tile({ slug, name, text, onClick }) {
  return (
    <button type="button" onClick={onClick} className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-surface text-left transition-shadow hover:shadow-pop">
      <img src={imgOf(slug)} alt="" width="640" height="420" loading="lazy" className="aspect-[3/2] w-full object-cover" />
      <span className="block px-3 pb-3 pt-2.5"><b className="block font-display text-[15px] font-semibold leading-tight group-hover:text-brand-fg">{name}</b><span className="mt-1 line-clamp-2 text-[12.5px] leading-snug text-muted">{text}</span></span>
    </button>
  );
}
const SEE = { agregate: ['balastiera', 'Vezi balastierele pe hartă'], beton: ['statie_betoane', 'Vezi stațiile de betoane pe hartă'], asfalt: ['statie_asfalt', 'Vezi stațiile de asfalt pe hartă'], transport: ['transportator', 'Vezi transportatorii pe hartă'], utilaje: ['utilaje', 'Vezi firmele pe hartă'] };

export default function Home() {
  const { me, meta } = useAgg();
  const p = me?.provider;
  return (
    <div className="grid gap-12 sm:gap-16">
      <section className="relative overflow-hidden rounded-3xl bg-midnight text-white">
        <img src={imgOf('balast')} alt="" className="absolute inset-y-0 right-0 h-full w-full object-cover opacity-30 md:w-3/5 md:opacity-90" />
        <div className="absolute inset-0 bg-gradient-to-t from-midnight via-midnight/80 to-midnight/40 md:bg-gradient-to-r md:from-midnight md:from-40% md:via-midnight/85 md:via-60% md:to-midnight/10" aria-hidden />
        <div className="relative max-w-2xl px-5 pb-7 pt-16 sm:px-10 sm:pb-12 sm:pt-24">
          <h1 className="font-display text-[36px] font-semibold leading-[1.05] tracking-[-0.035em] text-white sm:text-[54px]">Agregate livrate direct la tine</h1>
          <p className="mt-4 max-w-lg text-[16px] leading-relaxed text-white/80">Compară prețurile furnizorilor și transportatorilor din zona ta.</p>
          <div className="mt-7 grid gap-2.5 sm:flex sm:flex-wrap">
            <Button size="lg" variant="primary" onClick={() => go('cere-oferta')}>Solicită ofertă de agregate<ArrowRight /></Button>
            <Button size="lg" className="border-white/20 bg-white/10 text-white hover:border-white/40 hover:bg-white/20" onClick={() => go('cereri')}>Vezi cererile disponibile</Button>
          </div>
          {!p && <div className="mt-3 grid grid-cols-2 gap-2.5 sm:flex">{[['devino-furnizor', 'Devino furnizor'], ['devino-transportator', 'Devino transportator']].map(([k, t]) => <Button key={k} variant="ghost" className="px-3 text-white/85 hover:bg-white/10 hover:text-white max-sm:text-[13px]" onClick={() => go(k)}>{t}</Button>)}</div>}
        </div>
      </section>

      <nav aria-label="Secțiuni" className="-mt-6 grid grid-cols-2 gap-2.5 sm:-mt-9 sm:grid-cols-3 lg:grid-cols-5">
        {SECTIONS.map((s, i) => <a key={s.key} href={'#sec-' + s.key} onClick={(e) => { e.preventDefault(); document.getElementById('sec-' + s.key)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} className={cn('flex items-center gap-3 rounded-2xl border border-line bg-surface p-2 pr-3 text-fg hover:border-brand', i === 0 && 'max-sm:col-span-2')}><img src={imgOf(s.img)} alt="" className="size-14 shrink-0 rounded-xl object-cover" /><span className="min-w-0"><b className="block font-display text-[15px] font-semibold leading-tight">{s.name}</b><span className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-muted">{s.sub}</span></span></a>)}
      </nav>

      {SECTIONS.map((s) => (
        <section key={s.key} id={'sec-' + s.key} className="scroll-mt-20">
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1"><h2 className="font-display text-[24px] font-semibold">{s.name}</h2><a href={'#/harta/' + SEE[s.key][0]} className="text-[13.5px] font-medium text-brand-fg hover:underline">{SEE[s.key][1]}</a></div>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-5">
            {s.key === 'transport' ? <><Tile slug="basculanta" name="Transport cu basculanta" text="Ai materialul, îți trebuie doar transportul." onClick={() => go('cere-oferta/s-agregate/transport')} /><Tile slug="autobetoniera" name="Transport cu autobetoniera" text="Pentru betonul comandat separat de la stație." onClick={() => go('cere-oferta/beton/transport')} /></>
              : <>{(meta?.categories || []).filter((c) => c.section === s.key).map((c) => <Tile key={c.slug} slug={c.slug} name={c.name} text={c.description || materialOf(c.slug)?.short} onClick={() => go('cere-oferta/' + c.slug)} />)}{s.key === 'asfalt' && <Tile slug="finisor-asfalt" name="Asfaltare completă" text="Mixtură, transport, utilaje și manoperă, la un singur preț." onClick={() => go('cere-oferta/asfalt-la-cald/executie')} />}</>}
          </div>
        </section>
      ))}

      <section className="grid gap-4 md:grid-cols-2">
        {[[Factory, 'Ai balastieră, carieră sau stație?', 'Înscrii balastiera, stația de betoane sau de asfalt, îți ții prețurile la zi și primești cererile din zonă.', p?.is_supplier ? 'Pagina firmei mele' : 'Devino furnizor', p?.is_supplier ? 'firma-mea' : 'devino-furnizor'],
          [Truck, 'Ai camioane, pompe sau utilaje?', 'Îți înscrii vehiculele și utilajele, apoi ofertezi transport, pompare, asfaltare sau închiriere.', p?.is_transporter ? 'Vehiculele mele' : 'Devino transportator', p?.is_transporter ? 'firma-mea/vehicule' : 'devino-transportator']].map(([I, t, d, b, to]) => (
          <Card key={to} className="flex flex-col items-start gap-3 p-6 sm:p-7"><I className="size-7 text-brand" aria-hidden /><h2 className="font-display text-[20px] font-semibold">{t}</h2><p className="text-[14px] leading-relaxed text-muted">{d}</p><Button variant="dark" className="mt-1" onClick={() => go(to)}>{b}</Button></Card>
        ))}
      </section>

      <section className="grid gap-6 lg:grid-cols-[1fr_2fr]">
        <div><h2 className="font-display text-[24px] font-semibold">Cum funcționează</h2><p className="mt-3 text-[14px] leading-relaxed text-muted">Publicarea cererii este gratuită. Plătești direct furnizorului sau transportatorului ales; CargoBursa nu încasează banii.</p></div>
        <ol className="grid gap-5 sm:grid-cols-3">
          {[['Publici cererea', 'Alegi materialul sau lucrarea, cantitatea și locul. Fără buget obligatoriu.'], ['Compari ofertele', 'Vezi totalul cu TVA, transport și servicii, distanța, termenul și recenziile.'], ['Confirmi livrarea', 'Dai codul PIN șoferului când marfa a ajuns și e în regulă.']].map(([t, d], i) => (
            <li key={t} className="border-t-2 border-brand pt-3"><b className="font-display text-[16px] font-semibold">{i + 1}. {t}</b><p className="mt-1 text-[13.5px] leading-relaxed text-muted">{d}</p></li>
          ))}
        </ol>
      </section>

      <nav aria-label="Livrare pe județe" className="border-t border-line pt-6 text-[13px]">
        <h2 className="mb-3 font-display text-[16px] font-semibold">Livrare pe județe</h2>
        <div className="flex flex-wrap gap-x-4 gap-y-2.5">{COUNTIES.map((c) => <a key={c.code} className="text-muted hover:text-fg hover:underline" href={`${BASE}livrare/${c.code === 'B' ? 'bucuresti' : 'judetul-' + slugify(c.name)}/`}>{c.name}</a>)}</div>
      </nav>
    </div>
  );
}
