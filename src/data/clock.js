// Ceas sincronizat cu serverul: cronometrele licitațiilor folosesc ora serverului (rpc server_now), nu ceasul
// dispozitivului – un telefon cu ora greșită nu vede licitația deschisă/închisă greșit. Termenul e oricum validat pe server.
let offsetMs = 0;
let synced = false;
// offset = ora serverului − mijlocul intervalului cerere/răspuns (compensează latența, ca la NTP)
export function computeOffset(serverIso, sentAt, receivedAt) {
  const server = Date.parse(serverIso);
  if (!Number.isFinite(server) || !(receivedAt >= sentAt)) return 0;
  return Math.round(server - (sentAt + receivedAt) / 2);
}
export function setOffset(ms) { offsetMs = Number.isFinite(ms) ? ms : 0; synced = true; }
export const getOffset = () => offsetMs;
export const isSynced = () => synced;
export const serverNow = () => Date.now() + offsetMs;
// fetchServerNow: () => Promise<string ISO>; mai multe probe, o păstrăm pe cea cu latența cea mai mică
export async function syncClock(fetchServerNow, samples = 3) {
  let best = null;
  for (let i = 0; i < samples; i++) {
    try {
      const t0 = Date.now(); const iso = await fetchServerNow(); const t1 = Date.now();
      if (!best || t1 - t0 < best.rtt) best = { rtt: t1 - t0, off: computeOffset(iso, t0, t1) };
    } catch { /* rețea */ }
  }
  if (best) setOffset(best.off);
  return best;
}
