import { describe, expect, it } from 'vitest';
import { listingRoutes } from '../../src/data/map-routes.js';

describe('listingRoutes', () => {
  it('construiește rute pentru încărcături și camioane cu coordonate cunoscute', () => {
    const r = listingRoutes([
      { id: 'a', kind: 'load', fromCity: 'Cluj-Napoca', fromCountry: 'RO', toCity: 'Stuttgart', toCountry: 'DE' },
      { id: 'b', kind: 'truck', locCity: 'Arad', locCountry: 'RO', destCity: 'Verona', destCountry: 'IT' },
    ]);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ id: 'a', kind: 'load', fromLabel: 'Cluj-Napoca', toLabel: 'Stuttgart' });
    expect(r[1]).toMatchObject({ id: 'b', kind: 'truck', fromLabel: 'Arad', toLabel: 'Verona' });
  });
  it('ignoră anunțurile fără coordonate sau cu capete identice și respectă limita', () => {
    const same = { id: 'x', kind: 'load', fromCity: 'Arad', fromCountry: 'RO', toCity: 'Arad', toCountry: 'RO' };
    const none = { id: 'y', kind: 'load', fromCity: 'Nicăieri', fromCountry: '', toCity: '', toCountry: '' };
    const ok = { id: 'z', kind: 'load', fromCity: 'Arad', fromCountry: 'RO', toCity: 'Verona', toCountry: 'IT' };
    expect(listingRoutes([same, none, ok, ok, ok], 2).map((x) => x.id)).toEqual(['z', 'z']);
  });
  it('folosește centrul țării fără etichetă pentru orașe necunoscute', () => {
    const [r] = listingRoutes([{ id: 'c', kind: 'load', fromCity: 'Sat X', fromCountry: 'RO', toCity: 'Berlin', toCountry: 'DE' }]);
    expect(r.fromLabel).toBeNull();
    expect(r.toLabel).toBe('Berlin');
  });
});
