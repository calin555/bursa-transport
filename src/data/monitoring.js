// Monitorizare erori: implicit în baza proprie (RPC log_client_error, plafonat pe server, fără date personale în URL).
// Opțional Sentry: setează VITE_SENTRY_LOADER_URL (Sentry → Project Settings → Loader Script) la build; altfel e oprit.
import { logClientError } from './api-remote';
import { installChunkReload, reloadForChunkError } from './chunk-reload';

const IGNORE = /ResizeObserver loop|Script error\.?$|Load failed|NetworkError|Failed to fetch|AbortError/i;
export function reportError(err, info) {
  const msg = err?.message || String(err || '');
  if (!msg || IGNORE.test(msg)) return;
  if (reloadForChunkError(err)) return;   // versiune nouă publicată: reîncărcăm în loc să raportăm
  logClientError(msg, (err?.stack || '') + (info?.componentStack ? '\n' + info.componentStack : ''));
}

export function initMonitoring() {
  installChunkReload();
  window.addEventListener('error', (e) => reportError(e.error || e.message));
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason));
  const loader = import.meta.env.VITE_SENTRY_LOADER_URL;
  if (loader && /^https:\/\/js\.sentry-cdn\.com\/[a-z0-9]+\.min\.js$/i.test(loader)) {
    const s = document.createElement('script');
    s.src = loader; s.crossOrigin = 'anonymous'; s.async = true;
    document.head.appendChild(s);
  }
}
