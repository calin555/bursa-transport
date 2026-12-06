import { describe, it, expect } from 'vitest';
import { shown, operatorComplete, operatorRows, mailtoHref, telHref, CONTACT_EMAIL, MISSING } from '../../src/data/site-info.js';

describe('date operator și contact', () => {
  it('câmpurile lipsă se afișează „nespecificat”', () => {
    expect(shown(null)).toBe(MISSING);
    expect(shown('   ')).toBe(MISSING);
    expect(shown(' Firma SRL ')).toBe('Firma SRL');
    expect(operatorRows({ name: 'Firma SRL' }).map((r) => r[1])).toEqual(['Firma SRL', MISSING, MISSING, MISSING]);
  });
  it('operatorComplete cere toate cele 4 câmpuri', () => {
    expect(operatorComplete({ name: 'A', cui: '1', regCom: 'J1/1/2026' })).toBe(false);
    expect(operatorComplete({ name: 'A', cui: '1', regCom: 'J1/1/2026', address: 'Cluj' })).toBe(true);
  });
  it('mailto: doar adrese valide, subiect codificat', () => {
    expect(mailtoHref(CONTACT_EMAIL)).toBe('mailto:contact@cargobursa.ro');
    expect(mailtoHref('a@b.ro', 'Cerere GDPR & date')).toBe('mailto:a@b.ro?subject=Cerere%20GDPR%20%26%20date');
    expect(mailtoHref('a@b.ro?bcc=x@y.ro')).toBeNull();
    expect(mailtoHref('javascript:alert(1)')).toBeNull();
  });
  it('tel: format internațional, doar numere valide', () => {
    expect(telHref('0733 804 323')).toBe('tel:+40733804323');
    expect(telHref('+40 733 804 323')).toBe('tel:+40733804323');
    expect(telHref('0733')).toBeNull();
    expect(telHref(null)).toBeNull();
  });
});
