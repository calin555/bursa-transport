/** Texte de notificare pentru licitații. Sursa de adevăr în producție e SQL (private.notify_*), ținut aici în oglindă pentru teste. */
export function moneyEur(n) {
  if (n == null || n === '') return '—';
  const x = Number(n);
  if (!Number.isFinite(x)) return '—';
  if (Number.isInteger(x) || Math.abs(x - Math.trunc(x)) < 1e-9) return `${Math.trunc(x)} €`;
  return `${String(x.toFixed(2)).replace('.', ',')} €`;
}

export function routeLabel(fromCity, toCity) {
  return `${fromCity || '?'} → ${toCity || '?'}`;
}

export function closeBestBody(route, price) {
  return `Licitația pentru ${route} s-a încheiat. Ai cea mai bună ofertă (${moneyEur(price)}). Aștepți alegerea expeditorului.`;
}

export function closeOtherBody(route, price, place, total) {
  return `Licitația pentru ${route} s-a încheiat. Oferta ta: ${moneyEur(price)} (locul ${place} din ${total}). Expeditorul alege oferta.`;
}

export function closeShipperBody(route, total) {
  return `Licitația pentru ${route} s-a încheiat cu ${total} oferte. Alege oferta câștigătoare.`;
}

export function closeEmptyBody(route) {
  return `Licitația pentru ${route} s-a încheiat fără oferte.`;
}

export function outbidBody(route, best, yours, { sealed = false } = {}) {
  if (sealed) return `Ai fost depășit la licitația ${route}. A fost depusă o ofertă mai bună decât a ta (${moneyEur(yours)}).`;
  return `Ai fost depășit la licitația ${route}: cea mai bună ofertă e acum ${moneyEur(best)} (a ta: ${moneyEur(yours)}).`;
}

export function wonBody(route, price) {
  return `Expeditorul a ales oferta ta de ${moneyEur(price)} la licitația ${route}.`;
}

export function lostBody(route, price) {
  return `Licitația pentru ${route} s-a atribuit. Oferta ta de ${moneyEur(price)} nu a fost aleasă.`;
}

export function reminderBody(route) {
  return `Licitația pentru ${route} s-a încheiat ieri și încă nu ai ales o ofertă. Alege oferta câștigătoare.`;
}

export function loadLink(id) {
  return `#/incarcare/${id}`;
}
