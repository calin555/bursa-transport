// După o publicare nouă, numele fișierelor JS (cu hash) se schimbă. Un tab deschis de dinainte cere un fișier care
// nu mai există („Importing a module script failed”, „Failed to fetch dynamically imported module”) sau primește
// un fișier tăiat („Unexpected end of input”). Soluția: reîncărcăm pagina o singură dată (HTML-ul vine mereu
// din rețea, deci cu versiunea nouă). Paza din sessionStorage evită buclele dacă problema persistă.
const CHUNK = /Importing a module script failed|Failed to fetch dynamically imported module|error loading dynamically imported module|Unable to preload CSS|Unexpected end of input|ChunkLoadError|Loading chunk [\w-]+ failed/i;
const KEY = 'bt:chunk-reload';
const GAP = 60_000;

export const isChunkError = (err) => CHUNK.test(String(err?.message || err || ''));
export const canReload = (last, now = Date.now()) => !last || now - Number(last) > GAP;

// true dacă s-a pornit reîncărcarea (eroarea nu mai trebuie raportată / afișată)
export function reloadForChunkError(err) {
  if (typeof window === 'undefined' || !isChunkError(err)) return false;
  let last = null;
  try { last = sessionStorage.getItem(KEY); } catch { /* stocare blocată */ }
  if (!canReload(last)) return false;
  try { sessionStorage.setItem(KEY, String(Date.now())); } catch { /* stocare blocată: reîncărcăm oricum o dată */ }
  window.location.reload();
  return true;
}

export function installChunkReload() {
  // Vite emite acest eveniment când preîncărcarea unui modul dinamic eșuează
  window.addEventListener('vite:preloadError', (e) => { if (reloadForChunkError(e.payload || 'Failed to fetch dynamically imported module')) e.preventDefault(); });
}
