import { ArrowRight, Check } from 'lucide-react';
import { Button, Card } from '../../components/kit';
import { COUNTIES, slugify } from '../geo';
import { materialOf, secOf, SECTIONS } from '../materials';
import { BASE, go, imgOf, useAgg } from './common';
import { ROLE_KEYS, ROLES, rolesOf, saveRole } from '../roles';
import { RoleIcon } from './RoleUi';

const POINTS = {
  BUYER: ['Persoană fizică sau firmă', 'Totalul cu TVA și transport', 'Plătești direct furnizorului'],
  SUPPLIER: ['Firmă verificată la ANAF', 'Catalog, prețuri și stocuri', 'Cereri din raza ta'],
  CARRIER: ['Firmă verificată la ANAF', 'Basculante, camioane, autobetoniere', 'Curse din zona ta'],
  EQUIPMENT: ['Firmă verificată la ANAF', 'Excavatoare, buldozere, macarale', 'Lucrări din raza utilajelor'],
};
// cardul mare al unui rol: culoare + pictogramă + text (rolurile nu se disting doar prin culoare)
function RoleCard({ role }) {
  const { me, session } = useAgg(); const r = ROLES[role];
  const held = rolesOf(me).includes(role);
  const open = () => {
    if (role === 'BUYER' && !held) return go('cere-oferta');
    if (held) saveRole(role);
    go(held || me?.provider ? r.path : r.activate);
  };
  const label = role === 'BUYER' ? (held ? 'Deschide panoul' : r.cta) : held ? 'Deschide panoul' : me?.provider ? 'Adaugă rolul' : role === 'SUPPLIER' ? 'Înscrie firma' : role === 'EQUIPMENT' ? 'Înscrie utilajele' : 'Înscrie flota';
  return (
    <article className={`role-${role} relative flex flex-col overflow-hidden rounded-3xl border border-brand/25 bg-surface`} data-role-card={role}>
      <div className="h-1.5 bg-brand" aria-hidden />
      <div className="flex flex-1 flex-col gap-4 p-5 sm:p-6">
        <div className="flex items-center gap-3.5">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-brand text-white shadow-brand"><RoleIcon role={role} className="size-7" /></span>
          <div><p className="text-[11.5px] font-bold uppercase tracking-[.1em] text-brand-fg">{r.label}</p><h2 className="font-display text-[22px] font-semibold leading-tight sm:text-[24px]">{r.title}</h2></div>
        </div>
        <p className="text-[14px] leading-relaxed text-fg-2">{r.text}</p>
        <ul className="grid gap-1.5 text-[13px] text-fg-2">{POINTS[role].map((t) => <li key={t} className="flex items-center gap-2"><Check className="size-4 shrink-0 text-brand-fg" aria-hidden />{t}</li>)}</ul>
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
          <Button variant="primary" size="lg" className="flex-1 sm:flex-none" onClick={open}>{label}<ArrowRight /></Button>
          {role === 'BUYER' && held && <Button size="lg" onClick={() => go('cere-oferta')}>Solicită ofertă</Button>}
          {role !== 'BUYER' && !session?.loggedIn && <a href={'#/' + ({ SUPPLIER: 'cereri', CARRIER: 'harta/transportator', EQUIPMENT: 'harta/utilaje' })[role]} className="px-1 text-[13px] font-medium text-brand-fg hover:underline">{role === 'SUPPLIER' ? 'Vezi cererile' : 'Vezi pe hartă'}</a>}
        </div>
      </div>
    </article>
  );
}

function Tile({ slug, name, text, onClick }) {
  return (
    <button type="button" onClick={onClick} className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-surface text-left transition-shadow hover:shadow-pop">
      <img src={imgOf(slug)} alt="" width="640" height="420" loading="lazy" className="aspect-[3/2] w-full object-cover" />
      <span className="block px-3 pb-3 pt-2.5"><b className="block font-display text-[15px] font-semibold leading-tight group-hover:text-brand-fg">{name}</b><span className="mt-1 line-clamp-2 text-[12.5px] leading-snug text-muted">{text}</span></span>
    </button>
  );
}
const SEE = { agregate: ['balastiera', 'Vezi balastierele pe hartă'], beton: ['statie_betoane', 'Vezi stațiile de betoane pe hartă'], asfalt: ['statie_asfalt', 'Vezi stațiile de asfalt pe hartă'], transport: ['transportator', 'Vezi transportatorii pe hartă'], utilaje: ['utilaje', 'Vezi firmele cu utilaje pe hartă'], lucrari: ['utilaje', 'Vezi prestatorii pe hartă'] };

export default function Home() {
  const { meta } = useAgg();
  return (
    <div className="grid gap-12 sm:gap-16">
      <section aria-labelledby="home-title" className="grid gap-5">
        <div className="max-w-2xl">
          <h1 id="home-title" className="font-display text-[32px] font-semibold leading-[1.05] tracking-[-0.035em] sm:text-[48px]">Agregate livrate direct la tine</h1>
          <p className="mt-3 text-[15.5px] leading-relaxed text-muted">Cumpărători, furnizori, transportatori și firme cu utilaje, pe aceeași platformă. Alege ce vrei să faci.</p>
        </div>
        <div className="grid gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-4" data-testid="role-cards">
          {ROLE_KEYS.map((k) => <RoleCard key={k} role={k} />)}
        </div>
      </section>

      <nav aria-label="Secțiuni" className="-mt-6 grid grid-cols-2 gap-2.5 sm:-mt-9 sm:grid-cols-3 lg:grid-cols-6">
        {SECTIONS.map((s) => <a key={s.key} href={'#sec-' + s.key} onClick={(e) => { e.preventDefault(); document.getElementById('sec-' + s.key)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-2 pr-3 text-fg hover:border-brand"><img src={imgOf(s.img)} alt="" className="size-14 shrink-0 rounded-xl object-cover" /><span className="min-w-0"><b className="block font-display text-[15px] font-semibold leading-tight">{s.name}</b><span className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-muted">{s.sub}</span></span></a>)}
      </nav>

      {SECTIONS.map((s) => (
        <section key={s.key} id={'sec-' + s.key} className="scroll-mt-20">
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1"><h2 className="font-display text-[24px] font-semibold">{s.name}</h2><a href={'#/harta/' + SEE[s.key][0]} className="text-[13.5px] font-medium text-brand-fg hover:underline">{SEE[s.key][1]}</a></div>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-5">
            {s.key === 'transport' ? <><Tile slug="basculanta" name="Transport cu basculanta" text="Ai materialul, îți trebuie doar transportul." onClick={() => go('cere-oferta/s-agregate/transport')} /><Tile slug="autobetoniera" name="Transport cu autobetoniera" text="Pentru betonul comandat separat de la stație." onClick={() => go('cere-oferta/beton/transport')} /></>
              : <>{(meta?.categories || []).filter((c) => secOf(c) === s.key).map((c) => <Tile key={c.slug} slug={c.slug} name={c.name} text={c.description || materialOf(c.slug)?.short} onClick={() => go('cere-oferta/' + c.slug)} />)}{s.key === 'asfalt' && <Tile slug="finisor-asfalt" name="Asfaltare completă" text="Mixtură, transport, utilaje și manoperă, la un singur preț." onClick={() => go('cere-oferta/asfalt-la-cald/executie')} />}</>}
          </div>
        </section>
      ))}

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
