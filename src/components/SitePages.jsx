import { useEffect, useState } from 'react';
import { Compass } from 'lucide-react';
import { ANALYTICS_PREFERENCE, analyticsEnabled, applyAnalyticsConsent, getAnalyticsConsent } from '../data/analytics';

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

const KEY = 'bt:storage-notice';
export function StorageNotice({ settingsOpen, closeSettings }) {
  if (analyticsEnabled) return <AnalyticsNotice settingsOpen={settingsOpen} closeSettings={closeSettings} />;
  return <EssentialStorageNotice />;
}

function EssentialStorageNotice() {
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

function AnalyticsNotice({ settingsOpen, closeSettings }) {
  const [consent, setConsent] = useState(getAnalyticsConsent);
  useEffect(() => { applyAnalyticsConsent(consent); }, [consent]);
  useEffect(() => {
    const onStorage = (event) => {
      if (event.key === ANALYTICS_PREFERENCE || event.key === null) setConsent(getAnalyticsConsent());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  if (consent !== null && !settingsOpen) return null;
  const choose = (value) => {
    try { localStorage.setItem(ANALYTICS_PREFERENCE, value); } catch { /* preferința rămâne pentru pagina curentă */ }
    setConsent(value);
    closeSettings();
  };
  return (
    <div className="storage-notice analytics-notice" role="region" aria-label="Preferințe cookie" data-testid="storage-notice">
      <p>Folosim stocare necesară pentru funcționarea site-ului. Cu acordul tău, folosim Google Analytics pentru a măsura vizitele.{' '}
        <a href={BASE + '#/confidentialitate'}>Detalii</a></p>
      <div className="btns">
        <button className="btn small" onClick={() => choose('denied')}>Doar necesare</button>
        <button className="btn small" onClick={() => choose('granted')}>Acceptă analiza</button>
      </div>
    </div>
  );
}
