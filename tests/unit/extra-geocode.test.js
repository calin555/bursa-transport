import { beforeEach, describe, expect, it } from 'vitest';
import { _resetPlaceCache, lookupPlace, mapPhoton, rememberPlace, searchPlaces } from '../../src/data/extra/geocode';

const feat = (name, v, cc, lon, lat, extra = {}) => ({ geometry: { coordinates: [lon, lat] }, properties: { name, osm_value: v, countrycode: cc, ...extra } });

describe('geocode', () => {
  beforeEach(() => { _resetPlaceCache(); });
  it('filtrează, mapează și dedupe', () => {
    const r = mapPhoton({ features: [
      feat('Huedin', 'town', 'ro', 23.0512345678, 46.8678, { state: 'Cluj' }),
      feat('Huedin', 'town', 'ro', 23.05, 46.86, { state: 'Cluj' }),
      feat('Huedin', 'locality', 'ro', 23, 46),
      feat('X', 'village', 'romania', 1, 1),
      feat('Y', 'village', 'de', 'a', 1),
    ] });
    expect(r).toEqual([{ name: 'Huedin', country: 'RO', region: 'Cluj', lat: 46.8678, lon: 23.05123 }]);
  });
  it('searchPlaces cu fetch fals; sub 3 caractere nu face cerere', async () => {
    let url = '';
    const fetchFn = async (u) => { url = u; return { ok: true, json: async () => ({ features: [feat('Huedin', 'town', 'ro', 23, 46)] }) }; };
    expect(await searchPlaces('Hu', { fetchFn })).toEqual([]);
    expect(url).toBe('');
    expect((await searchPlaces('Huedin', { fetchFn }))).toHaveLength(1);
    expect(url).toContain('q=Huedin');
    await expect(searchPlaces('Huedin', { fetchFn: async () => ({ ok: false }) })).rejects.toThrow();
  });
  it('cache pe nume normalizat', () => {
    rememberPlace({ name: 'Huedin', country: 'RO', lat: 46.86, lon: 23.05 });
    expect(lookupPlace(' huedin ')).toMatchObject({ country: 'RO', lat: 46.86 });
    rememberPlace({ name: 'Bad', country: 'ROU', lat: 1, lon: 1 });
    expect(lookupPlace('Bad')).toBeNull();
    for (let i = 0; i < 250; i++) rememberPlace({ name: 'L' + i, country: 'RO', lat: 1, lon: 1 });
    expect(lookupPlace('L0')).toBeNull();
    expect(lookupPlace('L249')).not.toBeNull();
  });
});
