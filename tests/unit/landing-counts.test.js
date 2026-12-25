import { describe, it, expect } from 'vitest';
import { realLoads, realTrucks } from '../../src/data/landing';
import { addDays, todayISO } from '../../src/utils';

const today = todayISO();
const past = addDays(-3, new Date(today + 'T12:00:00'));
const future = addDays(3, new Date(today + 'T12:00:00'));
const load = (o) => ({ kind: 'load', status: 'activ', fromCity: 'Cluj', toCity: 'Arad', loadDate: future, bidMode: 'contact', source: 'facebook', ...o });

describe('cifrele de pe prima pagină = listele publice', () => {
  it('nu numără mărfurile expirate, demonstrative sau licitațiile încheiate', () => {
    const items = [
      load({ id: 'ok' }),
      load({ id: 'exp', loadDate: past }),
      load({ id: 'demo', demo: true }),
      load({ id: 'ended', bidMode: 'licitatie', source: 'platforma', bidDeadline: new Date(Date.now() - 36e5).toISOString() }),
      load({ id: 'open', bidMode: 'licitatie', source: 'platforma', bidDeadline: new Date(Date.now() + 36e5).toISOString() }),
    ];
    expect(realLoads(items).map((l) => l.id).sort()).toEqual(['ok', 'open']);
  });
  it('nu numără camioanele expirate sau demonstrative', () => {
    const items = [
      { id: 't1', kind: 'truck', availDate: future },
      { id: 't2', kind: 'truck', availDate: past },
      { id: 't3', kind: 'truck', availDate: future, demo: true },
      { id: 't4', kind: 'truck', availDate: future, visitorDemo: true },
    ];
    expect(realTrucks(items).map((t) => t.id)).toEqual(['t1']);
  });
});
