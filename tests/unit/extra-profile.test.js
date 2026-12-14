import { describe, expect, it } from 'vitest';
import { estimateDurationMin, fmtDuration } from '../../src/data/extra/geometry';
import { DATE_PRESETS, LANGUAGES, SIZE_PRESETS, addDays, datePreset, defaultDeliverBy, firstStepOfErrors, sizePresetOf, isParcelExpired, languageLabel, validateRepost } from '../../src/data/extra/constants';

describe('estimateDurationMin', () => {
  it('70 km/h fără pauză sub 4,5 h', () => {
    expect(estimateDurationMin(70)).toBe(60);
    expect(estimateDurationMin(0)).toBe(0);
  });
  it('adaugă 45 min la fiecare 4,5 h complete', () => {
    expect(estimateDurationMin(315)).toBe(270 + 45); // exact 4,5 h
    expect(estimateDurationMin(734)).toBe(Math.round((734 / 70) * 60) + 2 * 45);
    expect(estimateDurationMin(700)).toBe(600 + 2 * 45);
  });
  it('null pentru valori invalide', () => {
    for (const v of [null, undefined, '', 'abc', -5, NaN, Infinity]) expect(estimateDurationMin(v)).toBeNull();
  });
});

describe('fmtDuration', () => {
  it('formatează ore și minute', () => {
    expect(fmtDuration(598)).toBe('~9 h 58 min');
    expect(fmtDuration(45)).toBe('~45 min');
    expect(fmtDuration(60)).toBe('~1 h 0 min');
  });
  it('nespecificat pentru invalid', () => { expect(fmtDuration(null)).toBe('nespecificat'); });
});

describe('limbi', () => {
  it('23 de coduri unice cu etichetă', () => {
    expect(new Set(LANGUAGES.map((l) => l[0])).size).toBe(23);
    expect(languageLabel('ro')).toBe('Română');
    expect(languageLabel('xx')).toBe('nespecificat');
  });
});

describe('repostare', () => {
  const today = '2026-12-14';
  it('validează datele', () => {
    expect(validateRepost('2026-12-15', '2026-12-20', today)).toBeNull();
    expect(validateRepost('', '2026-12-20', today)).toMatch(/ambele/);
    expect(validateRepost('2026-12-01', '2026-12-20', today)).toMatch(/trecut/);
    expect(validateRepost('2026-12-20', '2026-12-15', today)).toMatch(/înainte/);
  });
  it('detectează cererea expirată', () => {
    expect(isParcelExpired({ status: 'publicat', deliverBy: '2026-12-10' }, today)).toBe(true);
    expect(isParcelExpired({ status: 'publicat', deliverBy: '2026-12-14' }, today)).toBe(false);
    expect(isParcelExpired({ status: 'rezervat', deliverBy: '2026-12-10' }, today)).toBe(false);
  });
});

describe('asistent colet', () => {
  it('date prestabilite', () => {
    expect(datePreset('asap', '2026-12-14')).toBe('2026-12-14');
    expect(datePreset('maine', '2026-12-31')).toBe('2027-01-01');
    expect(datePreset('alta', '2026-12-14')).toBeNull();
    expect(addDays('2026-12-14', 7)).toBe('2026-12-21');
    expect(defaultDeliverBy('2026-12-14')).toBe('2026-12-21');
    expect(defaultDeliverBy('')).toBe('');
    expect(DATE_PRESETS).toHaveLength(3);
  });
  it('dimensiuni prestabilite', () => {
    expect(sizePresetOf({ lengthCm: '60', widthCm: 40, heightCm: '40' }).id).toBe('mediu');
    expect(sizePresetOf({ lengthCm: '61', widthCm: 40, heightCm: 40 })).toBeNull();
    expect(sizePresetOf({ lengthCm: '', widthCm: '', heightCm: '' })).toBeNull();
    expect(SIZE_PRESETS.map((x) => x.id)).toEqual(['plic', 'mic', 'mediu', 'mare']);
  });
  it('pasul cu erori', () => {
    expect(firstStepOfErrors({ toCity: 'x', weightKg: 'y' })).toBe(1);
    expect(firstStepOfErrors({ weightKg: 'y' })).toBe(2);
  });
});
