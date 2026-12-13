// Permisiuni pe client (oglindesc regulile serverului – serverul rămâne sursa de adevăr, vezi supabase/migrations).
// Publicarea (încărcări ȘI camioane libere) este deschisă TUTUROR firmelor active, indiferent de tip, și administratorilor.
// Tipul firmei (transportator / expeditor / casă de expediții) este doar o etichetă; singura limită de tip rămâne la licitare / rezervare.

export const TYPE_LABELS = { carrier: 'Transportator', shipper: 'Expeditor', both: 'Casă de expediții', forwarder: 'Casă de expediții' };

/** Eticheta tipului firmei (sau „Admin" pentru administratori). */
export function companyTypeLabel(type, isAdmin = false) {
  if (isAdmin) return 'Admin';
  return TYPE_LABELS[type] || '';
}

/** Transportatorii și casele de expediții pot licita; administratorii (cu firmă) pot licita la orice încărcare străină. */
export function typeCanBid(type, isAdmin = false) {
  return !!isAdmin || type === 'carrier' || type === 'both' || type === 'forwarder';
}

/** Capabilitățile unei sesiuni, calculate din tipul firmei și rolul de administrator. */
export function capabilities({ companyId = null, type = null, isAdmin = false, blocked = false } = {}) {
  const hasCompany = !!companyId;
  return {
    canPublishLoad: hasCompany && !blocked,
    canPublishTruck: hasCompany && !blocked,
    canBid: hasCompany && !blocked && typeCanBid(type, isAdmin),
  };
}

/** Poate sesiunea să publice „kind" ('load' | 'truck')? Fără restricție pe tipul firmei. */
export function canPublish(session, kind) {
  if (!session || !session.loggedIn || !session.companyId || session.blocked) return false;
  return kind === 'load' || kind === 'truck';
}

/** Poate sesiunea să liciteze / rezerve la încărcarea dată? Niciodată la propria încărcare. */
export function canBidOnLoad(session, load) {
  if (!session || !session.canBid || !session.companyId) return false;
  return !(load && load.shipperId && load.shipperId === session.companyId);
}

/** Firma sesiunii e proprietara încărcării (indiferent de tipul firmei). */
export function isLoadOwner(session, load) {
  return !!(session && session.companyId && load && load.shipperId === session.companyId);
}

