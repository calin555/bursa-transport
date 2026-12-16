import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import { RECOMMENDED } from '../../src/data/partners';

describe('CargoBursa recomandă', () => {
  it('are cele 5 firme, fiecare cu link https oficial și descriere', () => {
    expect(RECOMMENDED.map((r) => r.name)).toEqual(['DKV Mobility', 'UTA Edenred', 'Eurowag', 'Shell Fleet Solutions', 'AS 24']);
    for (const r of RECOMMENDED) {
      expect(r.url).toMatch(/^https:\/\/www\.[a-z0-9-]+\.com\/$/);
      expect(r.desc.length).toBeGreaterThan(10);
      expect(fs.existsSync(`public/${r.logo}`)).toBe(true);
    }
  });
});
