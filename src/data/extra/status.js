// CargoExtra – statusuri de colet/comandă, tranziții permise, acțiuni disponibile (oglinda RPC-urilor din cargoextra_mvp).

export const PARCEL_STATUS = {
  publicat: { label: 'Publicat', tone: 'info' },
  oferta_primita: { label: 'Ofertă primită', tone: 'warn' },
  rezervat: { label: 'Rezervat', tone: 'info' },
  livrat: { label: 'Livrat', tone: 'ok' },
  anulat: { label: 'Anulat', tone: 'muted' },
  ascuns: { label: 'Ascuns de moderator', tone: 'muted' },
};
export const ORDER_STATUS = {
  rezervat: { label: 'Rezervat', tone: 'info', step: 1 },
  confirmat: { label: 'Confirmat', tone: 'info', step: 2 },
  asteapta_preluarea: { label: 'Așteaptă preluarea', tone: 'warn', step: 3 },
  preluat: { label: 'Preluat', tone: 'info', step: 4 },
  in_tranzit: { label: 'În tranzit', tone: 'info', step: 5 },
  aproape_destinatie: { label: 'Aproape de destinație', tone: 'info', step: 6 },
  asteapta_predarea: { label: 'Așteaptă predarea', tone: 'warn', step: 7 },
  livrat: { label: 'Livrat', tone: 'ok', step: 8 },
  anulat: { label: 'Anulat', tone: 'muted', step: 0 },
  incident: { label: 'Incident raportat', tone: 'danger', step: 0 },
};
export const OFFER_STATUS = {
  activa: 'Activă', contraoferta: 'Contraofertă', acceptata: 'Acceptată', refuzata: 'Refuzată', retrasa: 'Retrasă', expirata: 'Expirată',
};
export const parcelStatusLabel = (s) => PARCEL_STATUS[s]?.label || 'nespecificat';
export const orderStatusLabel = (s) => ORDER_STATUS[s]?.label || 'nespecificat';
export const TIMELINE = Object.entries(ORDER_STATUS).filter(([, v]) => v.step > 0).sort((a, b) => a[1].step - b[1].step).map(([k]) => k);

// tranziții pe care șoferul le face manual (fără PIN)
export const DRIVER_ADVANCE = {
  confirmat: ['asteapta_preluarea'],
  preluat: ['in_tranzit'],
  in_tranzit: ['aproape_destinatie', 'asteapta_predarea'],
  aproape_destinatie: ['asteapta_predarea'],
};
export const PICKUP_FROM = ['confirmat', 'asteapta_preluarea'];
export const DELIVERY_FROM = ['preluat', 'in_tranzit', 'aproape_destinatie', 'asteapta_predarea'];
export const CANCELLABLE = ['rezervat', 'confirmat', 'asteapta_preluarea'];
export const ACTIVE = ['rezervat', 'confirmat', 'asteapta_preluarea', 'preluat', 'in_tranzit', 'aproape_destinatie', 'asteapta_predarea'];

/** Acțiunile disponibile pe o comandă pentru rolul dat ('sofer' | 'client'). */
export function orderActions(o, role) {
  if (!o) return [];
  const a = [];
  const mineConfirmed = role === 'sofer' ? o.confirmedByDriver : o.confirmedBySender;
  if (o.status === 'rezervat' && !mineConfirmed) a.push('confirma');
  if (role === 'sofer') {
    for (const s of DRIVER_ADVANCE[o.status] || []) a.push('status:' + s);
    if (PICKUP_FROM.includes(o.status)) a.push('preluare');
    if (DELIVERY_FROM.includes(o.status)) a.push('livrare');
  }
  if (CANCELLABLE.includes(o.status)) a.push('anuleaza');
  if (ACTIVE.includes(o.status) || o.status === 'livrat') a.push('incident');
  if (o.status === 'livrat' && !o.myRating) a.push('evalueaza');
  return a;
}

/** Cine poate răspunde la o ofertă: partea care NU a făcut ultima propunere. role: 'sofer' | 'client' */
export function offerActions(offer, role) {
  if (!offer || !['activa', 'contraoferta'].includes(offer.status)) return [];
  const lastBy = offer.status === 'contraoferta' ? offer.counteredBy : offer.direction === 'sofer_oferta' ? 'sofer' : 'client';
  return lastBy === role ? ['retrage'] : ['accepta', 'contraoferta', 'refuza'];
}
export const offerPrice = (o) => (o?.status === 'contraoferta' && o.counterPriceEur ? +o.counterPriceEur : +o?.priceEur || 0);

// politica de anulare (afișată în comandă; aplicată pe server)
export const CANCEL_POLICY = 'Comanda se poate anula de oricare parte până la preluarea coletului, cu motiv. După preluare, problemele se rezolvă prin raportarea unui incident.';
