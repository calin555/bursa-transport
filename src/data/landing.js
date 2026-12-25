import { isExpired } from '../validation';
import { auctionEnded } from './auction-ui';

// Cursele afișate pe prima pagină: doar reale (fără demonstrative), active, neexpirate și cu rută completă; cele mai noi întâi.
// Aceleași reguli ca listele publice (filtrul implicit „ascunde expirate”), ca cifrele de pe prima pagină să se regăsească în liste.
export function realLoads(items) {
  return (items || [])
    .filter((l) => l.kind === 'load' && !l.demo && l.status === 'activ' && !isExpired(l) && !auctionEnded(l) && (l.fromCity || l.fromCountry) && (l.toCity || l.toCountry))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

// Camioanele libere numărate pe prima pagină: reale și neexpirate (ca în lista „Camioane libere”).
export function realTrucks(items) {
  return (items || []).filter((l) => l.kind === 'truck' && !l.demo && !l.visitorDemo && !isExpired(l) && (!l.status || l.status === 'activ'));
}
