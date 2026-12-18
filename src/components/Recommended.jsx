import { RECOMMENDED } from '../data/partners';
import { Card, cn } from './kit';

// Secțiunea „CargoBursa recomandă” (panou + prima pagină): perete de logo-uri. Linkurile deschid site-ul oficial într-un tab nou.
export default function Recommended() {
  return (
    <Card className="reco mt-6 p-5 sm:p-6" data-testid="recommended">
      <div className="text-center">
        <h2 className="font-display text-[18px] font-semibold text-fg sm:text-[20px]">CargoBursa recomandă</h2>
        <p className="mt-1 text-[12.5px] text-muted sm:text-[13.5px]">Carduri de combustibil și taxe de drum folosite de transportatori</p>
      </div>
      <div className="reco-grid mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-5">
        {RECOMMENDED.map((r, i) => (
          <a key={r.id} className={cn('reco-item grid place-items-center gap-2 rounded-xl border border-line bg-white px-3 py-4 transition-[border-color,box-shadow,transform] hover:-translate-y-0.5 hover:border-brand/50 hover:shadow-pop', i === RECOMMENDED.length - 1 && RECOMMENDED.length % 2 === 1 && 'col-span-2 sm:col-span-1')} href={r.url} target="_blank" rel="noopener noreferrer" title={r.desc}>
            <span className="reco-logo grid h-10 place-items-center">
              {r.logo
                ? <img className="max-h-10 w-auto max-w-[110px] object-contain" src={`${import.meta.env.BASE_URL}${r.logo}`} alt={`Logo ${r.name}`} loading="lazy" />
                : <span className="grid h-10 place-items-center rounded-lg px-3 font-display text-[16px] font-bold text-white" style={{ background: r.color }} aria-hidden>{r.short}</span>}
            </span>
            <span className="text-[11.5px] font-medium text-slate-500">{r.name}</span>
          </a>
        ))}
      </div>
      <p className="hint mt-4 text-center text-[11.5px] text-faint">Recomandare CargoBursa. Nu suntem parteneri cu aceste firme și nu primim comision.</p>
    </Card>
  );
}
