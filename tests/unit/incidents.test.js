import { describe, it, expect } from 'vitest';
import {
  outstanding, overdueDays, deadlineInfo, roleOf, allowedActions, adminTargets, filterIncidents, kindsFor, isPaymentKind,
  paymentNotice, dossierSummary, crc32, zipStore, safeZipName, paymentStats, statusLabel, trustLabel, STATUS_ORDER,
} from '../../src/data/incidents.js';

const now = new Date('2026-12-13T12:00:00');
const inc = (o = {}) => ({
  id: 'i1', ref: 'INC-2026-000001', kind: 'neplata', status: 'asteapta_raspuns', reporterId: 'c1', respondentId: 'e1',
  reporterCui: 'RO1602', respondentCui: 'RO1601', submittedAt: '2026-12-01T10:00:00Z', amount: 6000, amountPaid: 0,
  invoiceNumber: 'F-100', invoiceDate: '2026-09-01', dueDate: '2026-10-04', loadId: 'l1', description: 'Factura nu a fost plătită.', ...o,
});

describe('calcule', () => {
  it('suma restantă', () => {
    expect(outstanding(6000, 1500)).toBe(4500);
    expect(outstanding(100, 200)).toBe(0);
    expect(outstanding(null)).toBe(null);
  });
  it('zile de întârziere: față de scadență, până la rezolvare, 0 dacă e achitat', () => {
    expect(overdueDays('2026-10-04', { now })).toBe(70);
    expect(overdueDays('2026-12-20', { now })).toBe(0);
    expect(overdueDays('2026-10-04', { now, resolvedAt: '2026-10-14T09:00:00' })).toBe(10);
    expect(overdueDays('2026-10-04', { now, amount: 100, paid: 100 })).toBe(0);
    expect(overdueDays(null, { now })).toBe(0);
  });
  it('termenul de răspuns', () => {
    expect(deadlineInfo('2026-12-16T12:00:00', now)).toMatchObject({ expired: false, label: '3 zile' });
    expect(deadlineInfo('2026-12-13T17:00:00', now).label).toBe('5 h');
    expect(deadlineInfo('2026-12-13T11:00:00', now).expired).toBe(true);
  });
});

describe('roluri și acțiuni', () => {
  it('firma reclamată nu are rol înainte de trimitere', () => {
    expect(roleOf(inc({ submittedAt: null }), 'e1')).toBe(null);
    expect(roleOf(inc(), 'e1')).toBe('reclamat');
    expect(roleOf(inc(), 'c1')).toBe('raportor');
    expect(roleOf(inc(), 'x')).toBe(null);
  });
  it('plățile le raportează doar transportatorul', () => {
    expect(kindsFor('shipper').some(isPaymentKind)).toBe(false);
    expect(kindsFor('carrier')).toContain('neplata');
  });
  it('acțiuni pe rol', () => {
    const r = allowedActions(inc(), 'reclamat', { now });
    expect(r.has('respond')).toBe(true);
    expect(r.has('notice')).toBe(false);
    const p = allowedActions(inc(), 'raportor', { now });
    expect(p.has('notice') && p.has('close_resolved') && !p.has('respond')).toBe(true);
    expect(allowedActions(inc({ submittedAt: null, status: 'raportat' }), 'raportor', { now }).has('submit')).toBe(true);
    expect(allowedActions(inc(), null, { now }).size).toBe(0);
  });
  it('contestarea deciziei: doar în termen și o singură dată', () => {
    const c = inc({ status: 'confirmat', decision: 'confirmat', appealUntil: '2026-12-18T00:00:00Z' });
    expect(allowedActions(c, 'reclamat', { now }).has('appeal')).toBe(true);
    expect(allowedActions({ ...c, appealedAt: '2026-12-12' }, 'reclamat', { now }).has('appeal')).toBe(false);
    expect(allowedActions({ ...c, appealUntil: '2026-12-01' }, 'reclamat', { now }).has('appeal')).toBe(false);
  });
  it('„În recuperare” doar după confirmare', () => {
    expect(adminTargets(inc())).not.toContain('in_recuperare');
    expect(adminTargets(inc({ status: 'confirmat', confirmedAt: '2026-12-10' }))).toContain('in_recuperare');
    expect(adminTargets(inc({ submittedAt: null }))).toEqual([]);
  });
  it('etichete', () => {
    expect(STATUS_ORDER).toHaveLength(9);
    expect(statusLabel('in_mediere')).toBe('În mediere');
    expect(statusLabel('xyz')).toBe('nespecificat');
    expect(trustLabel('insuficient')).toBe('Istoric insuficient');
  });
});

describe('filtre administrator', () => {
  const list = [
    inc(),
    inc({ id: 'i2', kind: 'marfa_lipsa', amount: null, respondentCui: 'RO999', status: 'contestat', submittedAt: '2026-12-12T10:00:00Z' }),
    inc({ id: 'i3', amount: 900, respondentCui: '1601', status: 'confirmat' }),
  ];
  it('CUI (cu sau fără RO), valoare, vechime, tip, stare', () => {
    expect(filterIncidents(list, { cui: '1601' }, now).map((i) => i.id)).toEqual(['i1', 'i3']);
    expect(filterIncidents(list, { cui: 'ro999' }, now).map((i) => i.id)).toEqual(['i2']);
    expect(filterIncidents(list, { minValue: 1000 }, now).map((i) => i.id)).toEqual(['i1']);
    expect(filterIncidents(list, { maxValue: 1000 }, now).map((i) => i.id)).toEqual(['i3']);
    expect(filterIncidents(list, { minAgeDays: 7 }, now).map((i) => i.id)).toEqual(['i1', 'i3']);
    expect(filterIncidents(list, { kind: 'marfa_lipsa' }, now).map((i) => i.id)).toEqual(['i2']);
    expect(filterIncidents(list, { status: 'confirmat' }, now).map((i) => i.id)).toEqual(['i3']);
    expect(filterIncidents(list, { category: 'plata' }, now)).toHaveLength(2);
  });
  it('statistici de plată', () => {
    const s = paymentStats(list, now);
    expect(s.total).toBe(2);
    expect(s.outstanding).toBe(6900);
    expect(s.avgOverdue).toBe(70);
  });
});

describe('notificare de plată și dosar', () => {
  it('notificarea conține datele facturii, restul și „nespecificat” pentru lipsuri', () => {
    const n = paymentNotice(inc({ amountPaid: 1000 }), { creditor: { name: 'C1 SRL', cui: 'RO1602' }, debtor: { name: 'E SRL' }, route: 'Huedin → Linz', now });
    expect(n.title).toBe('NOTIFICARE DE PLATĂ');
    expect(n.to).toContain('CUI: nespecificat');
    expect(n.rows).toContainEqual(['Zile de întârziere', '70']);
    expect(n.rows.find((r) => r[0] === 'Rest de plată')[1]).toMatch(/5\.000,00 €/);
    expect(n.paragraphs[0]).toMatch(/de 70 de zile|de 70 zile/);
  });
  it('rezumatul dosarului', () => {
    const t = dossierSummary({
      inc: inc(), reporter: { name: 'C1' }, respondent: { name: 'E' }, load: { route: 'Huedin → Linz', price: 1000 },
      docs: [{ kind: 'factura', name: 'F-100.pdf', createdAt: '2026-12-01', sha256: 'ab' }],
      events: [{ at: '2026-12-01T10:00:00Z', role: 'raportor', event: 'trimis', fromStatus: 'raportat', toStatus: 'asteapta_raspuns' }],
      messages: [{ createdAt: '2026-12-02T10:00:00Z', author: 'E', audience: 'toti', body: 'Contestăm.' }], now,
    });
    expect(t).toMatch(/DOSAR INCIDENT INC-2026-000001/);
    expect(t).toMatch(/CUI RO1601/);
    expect(t).toMatch(/\[Factură\] F-100\.pdf/);
    expect(t).toMatch(/Așteaptă răspuns/);
    expect(t).toMatch(/Livrat la: nespecificat/);
  });
});

describe('ZIP', () => {
  it('CRC-32 standard', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });
  it('nume sigure și unice', () => {
    const used = new Set();
    expect(safeZipName('../../etc/passwd', used)).toBe('_.._etc_passwd');
    expect(safeZipName('a.pdf', used)).toBe('a.pdf');
    expect(safeZipName('a.pdf', used)).toBe('a-2.pdf');
  });
  it('arhivă validă: semnături, număr de intrări, conținut necomprimat', () => {
    const z = zipStore([{ name: 'dosar.txt', data: 'Bună ziua – ș ț' }, { name: 'b.bin', data: new Uint8Array([1, 2, 3]) }], now);
    const dv = new DataView(z.buffer);
    expect(dv.getUint32(0, true)).toBe(0x04034b50);
    const eocd = z.length - 22;
    expect(dv.getUint32(eocd, true)).toBe(0x06054b50);
    expect(dv.getUint16(eocd + 10, true)).toBe(2);
    const cdOffset = dv.getUint32(eocd + 16, true);
    expect(dv.getUint32(cdOffset, true)).toBe(0x02014b50);
    const txt = new TextEncoder().encode('Bună ziua – ș ț');
    expect(dv.getUint32(14, true)).toBe(crc32(txt));
    expect(new TextDecoder().decode(z.slice(30 + 9, 30 + 9 + txt.length))).toBe('Bună ziua – ș ț');
  });
});
