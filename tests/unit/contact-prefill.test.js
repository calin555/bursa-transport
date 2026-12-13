import { describe, it, expect } from 'vitest';
import { pickContactDefaults, fillEmptyContacts, readLastContact, rememberContact, contactScope } from '../../src/data/contact-prefill.js';

const memStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

describe('precompletare contact – alegerea valorilor implicite', () => {
  it('formular nou: profilul firmei are prioritate', () => {
    const d = pickContactDefaults({ profile: { contactName: 'Ana Pop', phone: '0722000000' }, last: { contactName: 'Altul', phone: '0733000000' } });
    expect(d.contactName).toBe('Ana Pop'); expect(d.phone).toBe('0722000000');
    expect(d.sources).toEqual({ contactName: 'profile', phone: 'profile' });
  });
  it('câmp gol în profil → ultimele date salvate (localStorage); restul rămâne din profil', () => {
    const d = pickContactDefaults({ profile: { contactName: '', phone: '0722000000' }, last: { contactName: 'Coleg Ion', phone: '0733000000' }, previous: { contactName: 'Vechi', phone: '' } });
    expect(d).toMatchObject({ contactName: 'Coleg Ion', phone: '0722000000' });
    expect(d.sources.contactName).toBe('last');
  });
  it('fără profil și fără localStorage → contactul din ultimul anunț publicat', () => {
    const d = pickContactDefaults({ profile: { contactName: '', phone: '' }, last: {}, previous: { contactName: 'Achim Calin', phone: '0740000323' } });
    expect(d).toMatchObject({ contactName: 'Achim Calin', phone: '0740000323' });
  });
  it('nimic disponibil → gol', () => {
    expect(pickContactDefaults()).toMatchObject({ contactName: '', phone: '' });
  });
});

describe('precompletare contact – aplicarea în formular', () => {
  const defs = { contactName: 'Ana Pop', phone: '0722000000' };
  it('formular nou gol: se completează ambele câmpuri', () => {
    expect(fillEmptyContacts({ contactName: '', phone: '', fromCity: 'Cluj' }, defs)).toEqual({ contactName: 'Ana Pop', phone: '0722000000', fromCity: 'Cluj' });
  });
  it('profilul sosește după ce utilizatorul a scris: nu suprascrie ce a tastat și nu reumple ce a șters', () => {
    const typed = { contactName: 'Coleg', phone: '' };
    expect(fillEmptyContacts(typed, defs, { phone: true })).toEqual({ contactName: 'Coleg', phone: '' });
    expect(fillEmptyContacts({ contactName: 'Coleg', phone: '' }, defs, {})).toEqual({ contactName: 'Coleg', phone: '0722000000' });
  });
  it('editare: valorile salvate ale anunțului rămân; doar câmpurile goale se completează', () => {
    expect(fillEmptyContacts({ contactName: 'Contact Anunț', phone: '0711111111' }, defs)).toEqual({ contactName: 'Contact Anunț', phone: '0711111111' });
    expect(fillEmptyContacts({ contactName: 'Contact Anunț', phone: '' }, defs)).toEqual({ contactName: 'Contact Anunț', phone: '0722000000' });
  });
  it('întoarce același obiect dacă nu e nimic de completat', () => {
    const v = { contactName: 'X', phone: 'Y' };
    expect(fillEmptyContacts(v, defs)).toBe(v);
    const e = { contactName: '', phone: '' };
    expect(fillEmptyContacts(e, { contactName: '', phone: '' })).toBe(e);
  });
});

describe('precompletare contact – localStorage pe utilizator/firmă', () => {
  it('salvează și citește separat pe firmă; câmpurile goale nu șterg ce era salvat', () => {
    const st = memStorage();
    const a = contactScope({ companyId: 'firma-a', uid: 'u1' }), b = contactScope({ companyId: 'firma-b', uid: 'u2' });
    rememberContact(a, { contactName: ' Ana ', phone: '0722 000 000' }, st);
    expect(readLastContact(a, st)).toEqual({ contactName: 'Ana', phone: '0722 000 000' });
    expect(readLastContact(b, st)).toEqual({});
    rememberContact(a, { contactName: '', phone: '0733 111 111' }, st);
    expect(readLastContact(a, st)).toEqual({ contactName: 'Ana', phone: '0733 111 111' });
  });
  it('localStorage indisponibil sau corupt nu aruncă erori', () => {
    const bad = { getItem: () => '{nu e json', setItem: () => { throw new Error('blocat'); } };
    expect(readLastContact('x', bad)).toEqual({});
    expect(() => rememberContact('x', { phone: '1' }, bad)).not.toThrow();
    expect(readLastContact('', memStorage())).toEqual({});
  });
});
