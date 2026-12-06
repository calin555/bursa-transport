import { describe, expect, it } from 'vitest';
import { checkDigit, parseMrz, parseMrzName, isExpired, fmtRoDate, expiredMessage, todayIso } from '../../src/data/mrz';
import { extractFields } from '../../src/data/ocr';

// ---- fixture-uri SINTETICE (date inventate; nu provin din niciun act real) ----
const pad = (s, n) => (s + '<'.repeat(n)).slice(0, n);
const cd = (s) => String(checkDigit(s));
function td2({ name = 'POPESCU<<ION<MARIAN', doc = 'XB123456<', dob = '900101', exp = '301231', opt = '0000000', type = 'IDROU' } = {}) {
  const l1 = pad(type + name, 36);
  const a = doc.padEnd(9, '<'), b = opt.padEnd(7, '<');
  const body = a + cd(a) + 'ROU' + dob + cd(dob) + 'M' + exp + cd(exp) + b;
  const l2 = body + cd(a + cd(a) + dob + cd(dob) + exp + cd(exp) + b);
  return [l1, l2];
}
function td3({ name = 'ERIKSSON<<ANNA<MARIA', doc = 'L898902C3', dob = '740812', exp = '300412' } = {}) {
  const l1 = pad('P<UTO' + name, 44);
  const opt = 'ZE184226B<<<<<';
  const body = doc + cd(doc) + 'UTO' + dob + cd(dob) + 'F' + exp + cd(exp) + opt + cd(opt);
  const l2 = body + cd(doc + cd(doc) + dob + cd(dob) + exp + cd(exp) + opt + cd(opt));
  return [l1, l2];
}
function td1({ name = 'MUSTERMANN<<ERIKA', doc = 'T22000129', dob = '640812', exp = '271231' } = {}) {
  const o1 = 'I<UTO' + doc + cd(doc) + '<'.repeat(15);
  const o2a = dob + cd(dob) + 'F' + exp + cd(exp) + 'UTO' + '<'.repeat(11);
  const comp = cd(o1.slice(5, 30) + o2a.slice(0, 7) + o2a.slice(8, 15) + o2a.slice(18, 29));
  return [o1, o2a + comp, pad(name, 30)];
}

describe('cifra de control ICAO 9303', () => {
  it('exemplul oficial din ICAO (L898902C3 → 6, 740812 → 2, 120415 → 9)', () => {
    expect(checkDigit('L898902C3')).toBe(6); expect(checkDigit('740812')).toBe(2); expect(checkDigit('120415')).toBe(9);
  });
  it('litere = 10..35, „<” = 0', () => { expect(checkDigit('<<<')).toBe(0); expect(checkDigit('A')).toBe(0); expect(checkDigit('B')).toBe(7); });
});
describe('nume din MRZ', () => {
  it('separă numele de prenume și curăță umplutura', () => {
    expect(parseMrzName('ACHIM<<CALIN<<<<<<<<<<<<<<<<<<<<<<<').fullName).toBe('ACHIM CALIN');
    expect(parseMrzName('POPESCU<IONESCU<<ION<MARIAN<<<<').fullName).toBe('POPESCU IONESCU ION MARIAN');
  });
  it('umplutura citită greșit de OCR ca K/L/C la coadă nu intră în nume', () => {
    expect(parseMrzName('ACHIM<<CALINKKKKKKKKKKKKKKKKKKKKK').fullName).toBe('ACHIM CALIN');
    expect(parseMrzName('ACHIM<<CALIN<KLKLKLKLKLKLKLKLKL').fullName).toBe('ACHIM CALIN');
  });
});
describe('parseMrz', () => {
  it('TD2 (carte de identitate RO): nume, tip CI, expirare, toate cifrele de control', () => {
    const r = parseMrz(td2().join('\n'));
    expect(r.format).toBe('TD2'); expect(r.confident).toBe(true); expect(r.checks).toEqual({ expiry: true, birth: true, number: true, composite: true });
    expect(r.fullName).toBe('POPESCU ION MARIAN'); expect(r.documentType).toBe('Carte de identitate'); expect(r.expiry).toBe('2030-12-31');
  });
  it('TD3 (pașaport)', () => {
    const r = parseMrz(td3().join('\n'));
    expect(r.format).toBe('TD3'); expect(r.confident).toBe(true); expect(r.documentType).toBe('Pașaport'); expect(r.fullName).toBe('ERIKSSON ANNA MARIA'); expect(r.expiry).toBe('2030-04-12');
  });
  it('TD1 (3×30)', () => {
    const r = parseMrz(td1().join('\n'));
    expect(r.format).toBe('TD1'); expect(r.confident).toBe(true); expect(r.fullName).toBe('MUSTERMANN ERIKA'); expect(r.expiry).toBe('2027-12-31'); expect(r.documentType).toBe('Carte de identitate');
  });
  it('tolerează spații, litere mici, text în jur și confuzii O/0, I/1 în câmpurile numerice', () => {
    const [l1, l2] = td2({ exp: '300101', dob: '800101', opt: '0000000' });
    const noisy = 'ROMANIA CARTE DE IDENTITATE\n' + l1.toLowerCase().replace(/(.{6})/g, '$1 ') + '\n' + l2.slice(0, 13) + l2.slice(13).replace(/0/g, 'O').replace(/1/g, 'I') + '\nSex M';
    const r = parseMrz(noisy);
    expect(r && r.confident).toBe(true); expect(r.expiry).toBe('2030-01-01');
  });
  it('cifră de control greșită la data expirării → nu e „încrezător” (cade pe textul vizual)', () => {
    const [l1, l2] = td2();
    const bad = l2.slice(0, 27) + String((Number(l2[27]) + 1) % 10) + l2.slice(28);
    const r = parseMrz(l1 + '\n' + bad);
    expect(r.checks.expiry).toBe(false); expect(r.confident).toBe(false);
  });
  it('fără MRZ → null', () => { expect(parseMrz('ROMANIA\nCARTE DE IDENTITATE\nSERIA XB NR 123456')).toBeNull(); expect(parseMrz('')).toBeNull(); });
  it('nu expune numărul actului / CNP-ul (câmp opțional)', () => {
    const r = parseMrz(td2({ opt: '1234567' }).join('\n'));
    expect(JSON.stringify(r)).not.toMatch(/1234567|XB123456/);
  });
});
describe('extractFields din MRZ valid', () => {
  it('prioritate MRZ + diacritice din zona vizuală', () => {
    const f = extractFields('representative', 'ROMANIA\nPrenume/Prenom/First name\nCĂLIN\n' + td2({ name: 'ACHIM<<CALIN', exp: '261120', doc: 'CJ000000<' }).join('\n'));
    expect(f.full_name).toBe('ACHIM CĂLIN'); expect(f.document_type).toBe('Carte de identitate'); expect(f.valid_until).toBe('2026-11-20');
  });
  it('MRZ ignoră datele vizuale contradictorii', () => {
    const f = extractFields('representative', 'Valabilitate 06.12.16-20.11.2022\n' + td2({ exp: '301231' }).join('\n'));
    expect(f.valid_until).toBe('2030-12-31');
  });
  it('fără MRZ: tip și expirare din text, chiar dacă actul e expirat', () => {
    const f = extractFields('representative', 'ROMANIA CARTE DE IDENTITATE\nValabilitate 06.12.16-20.11.2026');
    expect(f.document_type).toBe('Carte de identitate'); expect(f.valid_until).toBe('2026-11-20');
  });
  it('fără MRZ: nume din etichete vizuale', () => {
    const f = extractFields('representative', 'ACHIM\nNume/Nom/Last name\nCĂLIN\nPrenume/Prenom/First name');
    expect(f.full_name).toBe('ACHIM CĂLIN');
  });
});
describe('expirare', () => {
  it('înainte de azi = expirat; azi = încă valabil', () => {
    expect(isExpired('2026-11-20', '2026-12-06')).toBe(true);
    expect(isExpired('2026-12-05', '2026-12-06')).toBe(true);
    expect(isExpired('2026-12-06', '2026-12-06')).toBe(false);
    expect(isExpired('2030-01-01', '2026-12-06')).toBe(false);
    expect(isExpired('', '2026-12-06')).toBe(false);
  });
  it('mesaj clar în română', () => { expect(expiredMessage('2026-11-20')).toBe('Actul a expirat la 20.11.2026. Încarcă un act valabil.'); expect(fmtRoDate('2026-01-05')).toBe('05.01.2026'); });
  it('todayIso are formatul AAAA-LL-ZZ', () => { expect(todayIso(new Date(2026, 11, 6))).toBe('2026-12-06'); });
});

describe('citire ancorată (OCR a pierdut primele caractere ale rândurilor)', () => {
  it('TD2 cu primele 2–3 caractere lipsă din ambele rânduri → nume + expirare din cifrele de control', () => {
    const [l1, l2] = td2({ name: 'IONESCU<<MARIA', exp: '281015' });
    const r = parseMrz('zgomot\n' + l1.slice(1) + '\n' + l2.slice(3));
    expect(r.confident).toBe(true); expect(r.fullName).toBe('IONESCU MARIA'); expect(r.expiry).toBe('2028-10-15'); expect(r.documentType).toBe('Carte de identitate');
  });
  it('umplutura citită ca KLKL și litere în plus nu strică numele', () => {
    expect(parseMrzName('ACHIM<<CALINS<LLCLCLLLLLLLLLLLKLK').surname).toBe('ACHIM');
  });
  it('fără cifre de control valide la data expirării → nu se folosește', () => {
    const [l1, l2] = td2();
    const r = parseMrz(l1.slice(1) + '\n' + l2.slice(0, 27 - 0).slice(3) + String((Number(l2[27]) + 3) % 10) + l2.slice(28));
    expect(r?.confident).not.toBe(true);
  });
});

describe('TD1 citit de pe o poză de telefon (rânduri cu caractere lipsă / în plus)', () => {
  // text OCR real obținut pe o poză sintetică înclinată și ușor neclară a unui buletin nou (date inventate)
  const phone = [
    'ROMANIA - CARTE DE IDENTITATE / IDENTITY CARD', 'STEFANESCU', 'ANDREI-SERBAN', '15.03.1988', 'ci 10.05.2022 - 10.05.2032',
    'TDROUXR12 34567 Q<<<<<<<<<<<< <<“', '8803 159M3205 105ROU<<<<<<<<<<<8', 'STE FANESCU<<ANDREI<SERBAN<****',
  ].join('\n');
  it('găsește numele și expirarea prin rândul 2 (cifre de control naștere + expirare)', () => {
    const r = parseMrz(phone);
    expect(r.confident).toBe(true);
    expect(r.format).toBe('TD1');
    expect(r.fullName).toBe('STEFANESCU ANDREI SERBAN');
    expect(r.expiry).toBe('2032-05-10');
    expect(r.documentType).toBe('Carte de identitate');
  });
  it('extractFields precompletează numele cu diacriticele din zona vizuală', () => {
    const f = extractFields('representative', phone.replace('STEFANESCU\n', 'ȘTEFĂNESCU\n'));
    expect(f.mrz).toBe('ok');
    expect(f.full_name).toBe('ȘTEFĂNESCU ANDREI SERBAN');
    expect(f.valid_until).toBe('2032-05-10');
  });
  it('cifră de control greșită la expirare → nu e „sigur” (nu inventăm date)', () => {
    const bad = phone.replace('3205 105ROU', '3205 195ROU');
    expect(parseMrz(bad)?.confident).not.toBe(true);
  });
});
