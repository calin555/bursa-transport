import { ExternalLink, ThumbsUp } from 'lucide-react';
import { RECOMMENDED } from '../data/partners';

// Secțiunea „CargoBursa recomandă” (panou + prima pagină). Linkurile deschid site-ul oficial într-un tab nou.
export default function Recommended() {
  return (
    <div className="card reco" data-testid="recommended">
      <div className="card-head"><ThumbsUp className="ico" aria-hidden /><h2>CargoBursa recomandă</h2><span className="sub">carduri de combustibil și taxe de drum</span></div>
      <div className="reco-grid">
        {RECOMMENDED.map((r) => (
          <a key={r.id} className="reco-item" href={r.url} target="_blank" rel="noopener noreferrer">
            {r.logo
              ? <span className="reco-logo"><img src={`${import.meta.env.BASE_URL}${r.logo}`} alt={`Logo ${r.name}`} loading="lazy" /></span>
              : <span className="reco-mark" style={{ background: r.color }} aria-hidden>{r.short}</span>}
            <span className="reco-txt"><b>{r.name}</b><span className="muted small">{r.desc}</span></span>
            <ExternalLink className="ico-sm reco-ext" aria-hidden />
          </a>
        ))}
      </div>
      <p className="hint" style={{ margin: '8px 0 0' }}>Recomandare CargoBursa. Nu suntem parteneri cu aceste firme și nu primim comision.</p>
    </div>
  );
}
