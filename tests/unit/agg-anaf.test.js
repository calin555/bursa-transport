import { describe, expect, it } from 'vitest';
import { accountStatus, anafGate, cleanCui, officialRows } from '../../src/agregate/anaf';

describe('anafGate', () => {
  it('cere verificarea înainte de salvare', () => expect(anafGate(null).canSave).toBe(false));
  it('blochează CUI invalid, negăsit și radiat', () => {
    expect(anafGate({ status: 'invalid' }).canSave).toBe(false);
    expect(anafGate({ status: 'not_found' }).canSave).toBe(false);
    expect(anafGate({ status: 'found', state: 'radiata' }).canSave).toBe(false);
  });
  it('firma inactivă se salvează doar ca ciornă', () => expect(anafGate({ status: 'found', state: 'inactiva' })).toMatchObject({ canSave: true, draft: true }));
  it('ANAF indisponibil: ciornă', () => expect(anafGate({ ok: false, status: 'unavailable' })).toMatchObject({ canSave: true, draft: true }));
  it('firmă activă (plătitoare sau nu de TVA): salvare normală', () => expect(anafGate({ status: 'found', state: 'verificata', company: { vat_payer: false } })).toMatchObject({ canSave: true, draft: false }));
  it('fără flag nu blochează', () => expect(anafGate(null, false).canSave).toBe(true));
});

describe('accountStatus', () => {
  it('oferte doar cu ANAF + reprezentant verificați', () => {
    expect(accountStatus({ anaf_status: 'verificata', rep_status: 'verificat' }).canOffer).toBe(true);
    expect(accountStatus({ anaf_status: 'verificata', rep_status: 'in_asteptare' }).canOffer).toBe(false);
    expect(accountStatus({ anaf_status: 'inactiva', rep_status: 'verificat' }).missing[0]).toMatch(/inactivă fiscal/);
    expect(accountStatus({ anaf_status: 'verificata', rep_status: 'verificat' }, { suspended: true }).canOffer).toBe(false);
  });
  it('afișează statusurile cerute', () => {
    const labels = accountStatus({ anaf_status: 'verificata', rep_status: 'verificat' }, { suspended: true }).items.map((x) => x.label);
    expect(labels).toEqual(['Verificată ANAF', 'Reprezentant verificat', 'Cont suspendat']);
  });
});

describe('utilitare', () => {
  it('curăță prefixul RO și spațiile', () => expect(cleanCui(' ro 14399840')).toBe('14399840'));
  it('câmpurile lipsă apar „nespecificat”', () => expect(officialRows({ name: 'X SRL' })[4]).toEqual(['Cod CAEN', 'nespecificat']));
});
