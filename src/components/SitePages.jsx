import { useEffect, useState } from 'react';
import { Compass } from 'lucide-react';
import { Button } from './kit';
import { ANALYTICS_PREFERENCE, analyticsEnabled, applyAnalyticsConsent, getAnalyticsConsent } from '../data/analytics';

const BASE = import.meta.env.BASE_URL;
const home = (hash = '#/panou') => { location.href = location.origin + BASE + hash; };

export function NotFound() {
  return (
    <div className="mx-auto grid max-w-xl place-items-center px-4 py-16 text-center animate-fade-up" data-testid="not-found">
      <div className="font-display text-[96px] font-bold leading-none tracking-[-0.06em] text-brand/90 sm:text-[140px]">404</div>
      <span className="mt-4 grid size-12 place-items-center rounded-xl border border-line bg-surface text-muted"><Compass className="size-6" aria-hidden /></span>
      <h1 className="mt-5 font-display text-[26px] font-semibold tracking-[-0.02em] sm:text-[30px]">Pagina nu există</h1>
      <p className="mt-2 max-w-md text-[14.5px] text-muted">Linkul poate fi greșit sau pagina a fost mutată. Anunțurile expirate sau șterse nu mai sunt disponibile.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2.5">
        <Button variant="primary" onClick={() => home('#/panou')}>Mergi la panou</Button>
        <Button onClick={() => home('#/incarcaturi')}>Vezi licitațiile</Button>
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
    <div className="storage-notice fixed inset-x-3 bottom-[88px] z-40 mx-auto flex max-w-3xl flex-wrap items-center gap-3 rounded-2xl border border-line-2 bg-surface/95 px-4 py-3 text-[13px] text-fg-2 shadow-pop backdrop-blur lg:bottom-4" role="region" aria-label="Informare stocare" data-testid="storage-notice">
      <p className="min-w-[200px] flex-1">Folosim doar stocare strict necesară în browser (autentificare, preferințe). <b className="text-fg">Nu folosim cookie-uri de urmărire sau publicitate.</b>{' '}
        <a className="font-medium text-brand-fg underline underline-offset-2" href={BASE + '#/confidentialitate'}>Detalii</a></p>
      <Button size="sm" variant="primary" onClick={ok}>Am înțeles</Button>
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
    <div className="storage-notice analytics-notice fixed inset-x-3 bottom-[88px] z-40 mx-auto flex max-w-3xl flex-wrap items-center gap-3 rounded-2xl border border-line-2 bg-surface/95 px-4 py-3 text-[13px] text-fg-2 shadow-pop backdrop-blur lg:bottom-4" role="region" aria-label="Preferințe cookie" data-testid="storage-notice">
      <p className="min-w-[200px] flex-1">Cu acordul tău, folosim Google Analytics ca să măsurăm vizitele. Altfel, doar stocare necesară.{' '}
        <a className="font-medium text-brand-fg underline underline-offset-2" href={BASE + '#/confidentialitate'}>Detalii</a></p>
      <div className="flex gap-2">
        <Button size="sm" onClick={() => choose('denied')}>Doar necesare</Button>
        <Button size="sm" variant="primary" onClick={() => choose('granted')}>Acceptă analiza</Button>
      </div>
    </div>
  );
}
