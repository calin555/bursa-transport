import { ArrowRight, Factory, Truck } from 'lucide-react';
import { Button, Card } from '../../components/kit';
import { COUNTIES, slugify } from '../geo';
import { materialOf } from '../materials';
import { BASE, go, imgOf, useAgg } from './common';

export function MaterialGrid({ onPick }) {
  const { meta } = useAgg();
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-5">
      {(meta?.categories || []).map((c) => (
        <button key={c.slug} type="button" onClick={() => onPick(c.slug)} className="group overflow-hidden rounded-2xl border border-line bg-surface text-left transition-shadow hover:shadow-pop">
          <img src={imgOf(materialOf(c.slug) ? c.slug : 'alte-materiale')} alt="" width="640" height="420" loading="lazy" className="aspect-[3/2] w-full object-cover" />
          <span className="block px-3 pb-3 pt-2.5"><b className="block font-display text-[15px] font-semibold leading-tight group-hover:text-brand-fg">{c.name}</b><span className="mt-1 line-clamp-2 text-[12.5px] leading-snug text-muted">{c.description || materialOf(c.slug)?.short}</span></span>
        </button>
      ))}
    </div>
  );
}

export default function Home() {
  const { me } = useAgg();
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

      <section>
        <h2 className="mb-5 font-display text-[24px] font-semibold">Ce material cauți?</h2>
        <MaterialGrid onPick={(slug) => go('cere-oferta/' + slug)} />
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        {[[Factory, 'Ai balastieră, carieră sau depozit?', 'Primești cererile din raza ta de livrare și îți ții prețurile și stocurile la zi în pagina firmei.', p?.is_supplier ? 'Pagina firmei mele' : 'Devino furnizor', p?.is_supplier ? 'firma-mea' : 'devino-furnizor'],
          [Truck, 'Ai basculantă sau camion?', 'Îți înscrii vehiculele și ofertezi transportul la cursă, kilometru, tonă sau oră.', p?.is_transporter ? 'Vehiculele mele' : 'Devino transportator', p?.is_transporter ? 'firma-mea/vehicule' : 'devino-transportator']].map(([I, t, d, b, to]) => (
          <Card key={to} className="flex flex-col items-start gap-3 p-6 sm:p-7"><I className="size-7 text-brand" aria-hidden /><h2 className="font-display text-[20px] font-semibold">{t}</h2><p className="text-[14px] leading-relaxed text-muted">{d}</p><Button variant="dark" className="mt-1" onClick={() => go(to)}>{b}</Button></Card>
        ))}
      </section>

      <section className="grid gap-6 lg:grid-cols-[1fr_2fr]">
        <div><h2 className="font-display text-[24px] font-semibold">Cum funcționează</h2><p className="mt-3 text-[14px] leading-relaxed text-muted">Publicarea cererii este gratuită. Plătești direct furnizorului sau transportatorului ales; CargoBursa nu încasează banii.</p></div>
        <ol className="grid gap-5 sm:grid-cols-3">
          {[['Publici cererea', 'Alegi materialul, cantitatea și locul. Fără buget obligatoriu.'], ['Compari ofertele', 'Vezi totalul cu transport, distanța, termenul și recenziile.'], ['Confirmi livrarea', 'Dai codul PIN șoferului când marfa a ajuns și e în regulă.']].map(([t, d], i) => (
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
