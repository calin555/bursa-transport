import { useState } from 'react';
import { Compass } from 'lucide-react';

const BASE = import.meta.env.BASE_URL;
const home = (hash = '#/panou') => { location.href = location.origin + BASE + hash; };

export function NotFound() {
  return (
    <div className="card narrow error-page" data-testid="not-found">
      <Compass className="ico-xl" aria-hidden />
      <h1>Pagina nu există</h1>
      <p>Linkul poate fi greșit sau pagina a fost mutată. Anunțurile expirate sau șterse nu mai sunt disponibile.</p>
      <div className="btns">
        <button className="btn primary" onClick={() => home('#/panou')}>Mergi la panou</button>
        <button className="btn" onClick={() => home('#/incarcaturi')}>Vezi licitațiile</button>
      </div>
    </div>
  );
}

// Informare despre stocare: site-ul folosește doar stocare strict necesară (sesiune, preferințe), fără cookie-uri
// de urmărire sau publicitate, deci nu e nevoie de consimțământ – doar de informare (ePrivacy art. 5(3)).
const KEY = 'bt:storage-notice';
export function StorageNotice() {
  const [seen, setSeen] = useState(() => { try { return localStorage.getItem(KEY) === '1'; } catch { return true; } });
  if (seen) return null;
  const ok = () => { try { localStorage.setItem(KEY, '1'); } catch { /* mod privat */ } setSeen(true); };
  return (
    <div className="storage-notice" role="region" aria-label="Informare stocare" data-testid="storage-notice">
      <p>Folosim doar stocare strict necesară în browser (autentificare, preferințe). <b>Nu folosim cookie-uri de urmărire sau publicitate.</b>{' '}
        <a href={BASE + '#/confidentialitate'}>Detalii</a></p>
      <button className="btn small primary" onClick={ok}>Am înțeles</button>
    </div>
  );
}
