import { Component } from 'react';
import { TriangleAlert } from 'lucide-react';
import { reportError } from '../data/monitoring';
import { isChunkError } from '../data/chunk-reload';
import { Button, Card } from './kit';

// Ecran de eroare prietenos în locul unei pagini albe; eroarea se trimite în jurnalul de erori.
export default class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  componentDidCatch(err, info) { reportError(err, info); }
  render() {
    if (!this.state.err) return this.props.children;
    // fișier vechi după o publicare: pagina se reîncarcă singură (din reportError), fără ecran de eroare
    if (isChunkError(this.state.err)) return <div className="grid min-h-[60vh] place-items-center p-4 text-[14px] text-muted" role="status">Se încarcă versiunea nouă…</div>;
    return (
      <div className="grid min-h-[60vh] place-items-center p-4">
        <Card as="div" className="narrow error-page mx-auto w-full max-w-md rounded-3xl p-8 text-center shadow-pop" role="alert" data-testid="error-page">
          <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-bad-soft text-bad"><TriangleAlert className="size-6" aria-hidden /></div>
          <h1 className="mt-5 font-display text-[24px] font-semibold tracking-[-0.03em]">A apărut o eroare</h1>
          <p className="mt-2 text-[14px] leading-relaxed text-muted">Ne pare rău, pagina nu s-a putut afișa. Am înregistrat problema automat.</p>
          <div className="btns mt-6 flex flex-wrap justify-center gap-2.5">
            <Button variant="primary" onClick={() => { this.setState({ err: null }); location.reload(); }}>Reîncarcă pagina</Button>
            <Button onClick={() => { this.setState({ err: null }); location.hash = '#/panou'; }}>Mergi la panou</Button>
          </div>
        </Card>
      </div>
    );
  }
}
