import { describe, expect, it } from 'vitest';
import { roCuiValid, ibanValid, formatIban } from '../../src/data/ids';
import { extractFields } from '../../src/data/ocr';

describe('CUI RO (cifra de control)', () => {
  it('acceptă CUI-uri valide, cu sau fără RO', () => { expect(roCuiValid('14399840')).toBe(true); expect(roCuiValid('RO 14399840')).toBe(true); });
  it('respinge cifra de control greșită și formatul invalid', () => { expect(roCuiValid('14399841')).toBe(false); expect(roCuiValid('abc')).toBe(false); expect(roCuiValid('1')).toBe(false); });
});
describe('IBAN (mod 97)', () => {
  it('validează exemple oficiale', () => { expect(ibanValid('RO49AAAA1B31007593840000')).toBe(true); expect(ibanValid('DE89 3704 0044 0532 0130 00')).toBe(true); });
  it('respinge cifre de control greșite / lungime RO greșită', () => { expect(ibanValid('RO49AAAA1B31007593840001')).toBe(false); expect(ibanValid('RO49AAAA1B3100759384')).toBe(false); });
  it('formatează în grupe de 4', () => { expect(formatIban('ro49aaaa1b31007593840000')).toBe('RO49 AAAA 1B31 0075 9384 0000'); });
});
describe('OCR → câmpuri (precompletare)', () => {
  it('CMR: poliță, limită, valabilitate', () => {
    const f = extractFields('cmr', 'POLITA DE ASIGURARE CMR\nPolita nr: CMR-2026/7781\nLimita: 100.000 EUR\nValabila: 01.01.2026 - 31.12.2099');
    expect(f.policy).toBe('CMR-2026/7781'); expect(f.limit_eur).toBe('100000'); expect(f.valid_until).toBe('2099-12-31');
  });
  it('CI: nume din MRZ, doar ultimele cifre ale seriei', () => {
    const f = extractFields('representative', 'ROMANIA CARTE DE IDENTITATE SERIA XB NR 123456\nIDROUPOPESCU<<ION<<<<<<<<<<<<<');
    expect(f.full_name).toBe('POPESCU ION'); expect(f.document_series).toBe('XB ***456');
  });
});
