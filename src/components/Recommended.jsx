import { ExternalLink, ThumbsUp } from 'lucide-react';
import { RECOMMENDED } from '../data/partners';
import { Card, CardHeader } from './kit';

// Secțiunea „CargoBursa recomandă” (panou + prima pagină). Linkurile deschid site-ul oficial într-un tab nou.
export default function Recommended() {
  return (
    <Card className="reco mt-6" data-testid="recommended">
      <CardHeader icon={ThumbsUp} title="CargoBursa recomandă" sub="carduri de combustibil și taxe de drum" />
      <div className="reco-grid grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {RECOMMENDED.map((r) => (
          <a key={r.id} className="reco-item group relative flex flex-col gap-3 rounded-xl border border-line bg-bg-2/50 p-4 transition-[border-color,transform,box-shadow] hover:-translate-y-0.5 hover:border-brand/50 hover:shadow-pop" href={r.url} target="_blank" rel="noopener noreferrer">
            {r.logo
              ? <span className="reco-logo grid h-14 w-[104px] place-items-center rounded-lg bg-white px-3"><img className="max-h-9 w-auto max-w-[80px] object-contain" src={`${import.meta.env.BASE_URL}${r.logo}`} alt={`Logo ${r.name}`} loading="lazy" /></span>
              : <span className="reco-mark grid h-14 place-items-center rounded-lg font-display text-[18px] font-bold text-white" style={{ background: r.color }} aria-hidden>{r.short}</span>}
            <span className="reco-txt grid min-w-0 gap-1"><b className="text-[14px] font-semibold">{r.name}</b><span className="text-[12.5px] leading-snug text-muted">{r.desc}</span></span>
            <ExternalLink className="reco-ext absolute right-3 top-3 size-3.5 text-faint transition-colors group-hover:text-brand" aria-hidden />
          </a>
        ))}
      </div>
      <p className="hint border-t border-line px-5 py-3 text-[12px] text-muted">Recomandare CargoBursa. Nu suntem parteneri cu aceste firme și nu primim comision.</p>
    </Card>
  );
}
