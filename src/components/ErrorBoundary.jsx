import { Component } from 'react';
import { reportError } from '../data/monitoring';

// Ecran de eroare prietenos în locul unei pagini albe; eroarea se trimite în jurnalul de erori.
export default class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  componentDidCatch(err, info) { reportError(err, info); }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="card narrow error-page" role="alert" data-testid="error-page">
        <h1>A apărut o eroare</h1>
        <p>Ne pare rău, pagina nu s-a putut afișa. Am înregistrat problema automat.</p>
        <div className="btns">
          <button className="btn primary" onClick={() => { this.setState({ err: null }); location.reload(); }}>Reîncarcă pagina</button>
          <button className="btn" onClick={() => { this.setState({ err: null }); location.hash = '#/panou'; }}>Mergi la panou</button>
        </div>
      </div>
    );
  }
}
