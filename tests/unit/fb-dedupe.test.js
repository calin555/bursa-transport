import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { dedupeFeed, isDuplicate, textFingerprint } from '../../src/parser/dedupe.js';
import { parseFeed } from '../../src/data/feed.js';
import { runImport } from '../../scripts/import-facebook.mjs';

const boat = 'Caut transport Olanda – România (județul Gorj) pentru o barcă gonflabilă dezumflată, podina din aluminiu, vâsle și un motor mic de barcă.';
const load = (o) => ({ type: 'load', fromCountry: 'NL', toCity: 'Târgu Jiu', toCountry: 'RO', text: boat, postedAt: '2026-12-12T18:29:00+02:00', ...o });

describe('deduplicare anunțuri Facebook între grupuri', () => {
  it('aceeași cursă postată în 2 grupuri de același autor se reduce la una', () => {
    const r = dedupeFeed([
      load({ id: 'a', groupName: 'G1', author: 'Ion Pop', text: 'Text diferit despre barca din Olanda spre Gorj, varianta unu, detalii.' }),
      load({ id: 'b', groupName: 'G2', author: 'ion  pop', text: 'Altă formulare pentru aceeași barcă, varianta doi, cu alte cuvinte.' }),
    ]);
    expect(r.kept.map((e) => e.id)).toHaveLength(1);
  });

  it('aceeași cursă cu același telefon în 2 grupuri se reduce la una', () => {
    const r = dedupeFeed([
      load({ id: 'a', text: 'Caut transport barca Olanda Gorj, sunați la 0742 111 222 pentru detalii.' , phone: '0742111222' }),
      load({ id: 'b', text: 'Transport necesar pentru barcă din Olanda în Gorj. Contact +40 742 111 222.' }),
    ]);
    expect(r.kept).toHaveLength(1);
  });

  it('text identic (inclusiv „shared from group” și diacritice/emoji diferite) = duplicat', () => {
    expect(textFingerprint('(shared from group "X") Caut transport Olanda – România! ✅')).toBe(textFingerprint('Caut transport Olanda - Romania'));
    const r = dedupeFeed([load({ id: 'a' }), load({ id: 'b', text: '(shared from group "Bursa de Transport") ' + boat, groupName: 'alt grup' })]);
    expect(r.kept).toHaveLength(1);
  });

  it('varianta română e păstrată în locul celei traduse automat în engleză', () => {
    const ro = load({ id: 'ro', author: 'Ana', text: 'Caut transport pentru mobilă din Cluj spre Viena, marfă paletizată.' , fromCountry: 'RO', fromCity: 'Cluj-Napoca', toCity: 'Viena', toCountry: 'AT' });
    const en = load({ id: 'en', author: 'Ana', autoTranslated: true, text: 'Looking for transport for furniture from Cluj to Vienna, palletized goods.', fromCountry: 'RO', fromCity: 'Cluj-Napoca', toCity: 'Viena', toCountry: 'AT', postedAt: '2026-12-12T20:00:00+02:00' });
    expect(dedupeFeed([en, ro]).kept.map((e) => e.id)).toEqual(['ro']);
    const enMarked = { ...en, autoTranslated: false, text: '(Auto-translated by Facebook) ' + en.text };
    expect(dedupeFeed([enMarked, ro]).kept.map((e) => e.id)).toEqual(['ro']);
  });

  it('același autor/telefon cu două rute DIFERITE păstrează ambele', () => {
    const a = load({ id: 'a', author: 'Ion', phone: '0742111222', fromCity: 'Cluj-Napoca', fromCountry: 'RO', toCity: 'Milano', toCountry: 'IT', text: 'Caut transport pentru mobilă din Cluj spre Milano, 0742 111 222' });
    const b = load({ id: 'b', author: 'Ion', phone: '0742111222', fromCity: 'Cluj-Napoca', fromCountry: 'RO', toCity: 'Viena', toCountry: 'AT', text: 'Caut transport pentru mobilă din Cluj spre Viena, 0742 111 222' });
    expect(dedupeFeed([a, b]).kept.map((e) => e.id)).toEqual(['a', 'b']);
  });

  it('același autor și aceeași rută, dar la peste 7 zile distanță, nu e duplicat', () => {
    const a = load({ id: 'a', author: 'Ion', text: 'Prima cursă, barcă spre Gorj, detalii diferite aici pentru test.' });
    const b = load({ id: 'b', author: 'Ion', text: 'A doua cursă, barcă spre Gorj, altă descriere pentru test aici.', postedAt: '2026-12-25T18:29:00+02:00' });
    expect(isDuplicate(a, b)).toBe(false);
  });

  it('autorul anonim nu unește anunțuri diferite', () => {
    const a = load({ id: 'a', author: 'Anonymous participant', text: 'Caut transport pentru o canapea din Olanda spre Târgu Jiu.' });
    const b = load({ id: 'b', author: 'Anonymous participant', text: 'Caut transport pentru un frigider din Olanda spre Târgu Jiu.' });
    expect(dedupeFeed([a, b]).kept).toHaveLength(2);
  });

  it('feed-ul afișat în site elimină duplicatele deja existente', () => {
    const e = (id, text) => ({ id, type: 'load', fromCountry: 'NL', toCity: 'Târgu Jiu', toCountry: 'RO', text, postedAt: '2026-12-12T18:29:00+02:00' });
    expect(parseFeed([e('a', boat), e('b', boat)]).map((l) => l.id)).toEqual(['a']);
  });

  it('re-importul curăță duplicatele deja salvate în facebook-posts.json', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fbdedupe-'));
    const raw = path.join(dir, 'raw.json');
    fs.writeFileSync(raw, JSON.stringify([{ postUrl: 'https://www.facebook.com/groups/1/posts/9/', text: 'postare fără legătură cu transportul de marfă aici', postedAt: new Date().toISOString() }]));
    const recent = new Date(Date.now() - 3600e3).toISOString();
    const out = path.join(dir, 'feed.json');
    const row = (id, group) => ({ id, type: 'load', groupName: group, fromCountry: 'NL', toCity: 'Târgu Jiu', toCountry: 'RO', text: boat, postedAt: recent });
    fs.writeFileSync(out, JSON.stringify([row('fb-a', 'G1'), row('fb-b', 'G2'), row('fb-c', 'G3')]));
    runImport([raw, '--out', out, '--no-commit']);
    const res = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(res.map((e) => e.id)).toEqual(['fb-a']);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  it('alegerea copiei păstrate e stabilă între importuri (text brut cu telefon vs text public mascat, copie „shared”)', () => {
    const pub = load({ id: 'fb-pub', text: boat + ' Contact: [contact ascuns]', postedAt: '2026-12-12T21:01:00+02:00' });
    const rawShared = load({ id: 'fb-raw', text: '(shared from group "Bursa de Transport")\n' + boat + ' Contact: 0756 941 711', postedAt: '2026-12-13T05:54:00+02:00' });
    expect(dedupeFeed([pub, rawShared]).kept.map((e) => e.id)).toEqual(['fb-pub']);
    expect(dedupeFeed([rawShared, pub]).kept.map((e) => e.id)).toEqual(['fb-pub']);
    const x = load({ id: 'fb-x', text: boat + ' Contact: [contact ascuns]', postedAt: '2026-12-12T11:46:00+02:00' });
    const y = load({ id: 'fb-y', text: boat + ' Contact: 0720 585 705', postedAt: '2026-12-12T11:49:00+02:00' });
    expect(dedupeFeed([x, y]).kept.map((e) => e.id)).toEqual(['fb-y']);
    expect(dedupeFeed([y, x]).kept.map((e) => e.id)).toEqual(['fb-y']);
  });
});
