import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { visitorDemoLoads, withVisitorDemo, demoLast, isVisitorDemo } from '../../src/data/demo-visitor-loads.js';
import { addDays } from '../../src/utils.js';

const real = [
  { id: 'r1', kind: 'load', status: 'activ', source: 'platforma', fromCity: 'Cluj-Napoca', toCity: 'Arad' },
  { id: 'fb-1', kind: 'load', status: 'activ', source: 'facebook', fromCity: 'Oradea', toCity: 'Viena' },
  { id: 't1', kind: 'truck', source: 'facebook', locCity: 'Sibiu' },
];
const oldDemo = { id: 'db-demo', kind: 'load', demo: true, status: 'activ' };

describe('curse demonstrative doar pentru vizitatori', () => {
  it('sunt 8 curse realiste, toate marcate demonstrative, fără firmă sau contact', () => {
    const d = visitorDemoLoads('2026-12-13');
    expect(d.length).toBe(8);
    for (const l of d) {
      expect(l.demo).toBe(true);
      expect(l.visitorDemo).toBe(true);
      expect(isVisitorDemo(l)).toBe(true);
      expect(l.readOnly).toBe(true);
      expect(l.shipperId).toBeNull();
      expect(l.phone).toBe('');
      expect(l.shipperVerified).toBe(false);
      expect(l.fromCity && l.toCity).toBeTruthy();
    }
    expect(d.map((l) => l.fromCity + ' → ' + l.toCity)).toContain('Cluj-Napoca → Milano');
  });

  it('datele nu expiră niciodată (calculate față de ziua curentă)', () => {
    for (const today of ['2026-12-13', '2027-06-30', '2029-01-01']) {
      for (const l of visitorDemoLoads(today)) {
        expect(l.loadDate >= today).toBe(true);
        expect(l.bidDeadline.slice(0, 10) >= today).toBe(true);
        expect(l.bidDeadline.slice(0, 10) <= l.loadDate).toBe(true);
      }
    }
    expect(visitorDemoLoads('2026-12-31')[0].loadDate).toBe(addDays(2, new Date('2026-12-31T12:00:00')));
  });

  it('vizitatorul neautentificat vede cursele reale întâi, apoi cele demonstrative', () => {
    const out = withVisitorDemo([...real, oldDemo], { loggedIn: false }, visitorDemoLoads('2026-12-13'));
    expect(out.slice(0, 3).map((l) => l.id)).toEqual(['r1', 'fb-1', 't1']);
    expect(out.slice(3).every((l) => l.demo)).toBe(true);
    expect(out.filter((l) => l.visitorDemo).length).toBe(8);
    expect(out.some((l) => l.id === 'db-demo')).toBe(false);
  });

  it('utilizatorul autentificat (orice rol) vede doar cursele reale și cele de pe Facebook, zero demonstrative', () => {
    for (const session of [{ loggedIn: true }, { loggedIn: true, role: 'carrier' }, { loggedIn: true, isAdmin: true }, { loggedIn: true, isTest: true }]) {
      const out = withVisitorDemo([...real, oldDemo], session, visitorDemoLoads('2026-12-13'));
      expect(out.map((l) => l.id)).toEqual(['r1', 'fb-1', 't1']);
      expect(out.filter((l) => l.demo || l.visitorDemo).length).toBe(0);
    }
  });

  it('în listă, după sortare, demonstrativele rămân la final', () => {
    const d = visitorDemoLoads('2026-12-13');
    expect(demoLast([d[0], real[0], d[1], real[1]]).map((l) => l.id)).toEqual(['r1', 'fb-1', d[0].id, d[1].id]);
  });

  it('marcajul afișat este „Date demonstrative”, același ca în subsol', () => {
    const card = fs.readFileSync(new URL('../../src/components/ListingCard.jsx', import.meta.url), 'utf8');
    const preview = fs.readFileSync(new URL('../../src/components/DemoLoadPreview.jsx', import.meta.url), 'utf8');
    expect(card).toContain('{l.demo && <span className="badge demo"');
    expect(card).toContain('Date demonstrative</span>');
    expect(preview).toContain('<DemoBadge />');
    expect(preview).toContain('Creează cont gratuit');
  });
});
