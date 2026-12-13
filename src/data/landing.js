import { isExpired } from '../validation';

// Cursele afișate pe prima pagină: doar reale (fără demonstrative), active, neexpirate și cu rută completă; cele mai noi întâi.
export function realLoads(items) {
  return (items || [])
    .filter((l) => l.kind === 'load' && !l.demo && l.status === 'activ' && !isExpired(l) && (l.fromCity || l.fromCountry) && (l.toCity || l.toCountry))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}
