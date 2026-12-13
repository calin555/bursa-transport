// Remedierile din auditul din 6 decembrie 2026: linkuri sigure și feed fără date personale.
import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import { safeSourceUrl, isValidSourceUrl } from '../../src/utils';
import { maskContacts, publicFeedEntry } from '../../src/parser/privacy';
import { parseFeed } from '../../src/data/feed';

describe('safeSourceUrl (C-1)', () => {
  it('acceptă doar postări Facebook https', () => {
    expect(safeSourceUrl('https://www.facebook.com/groups/1/posts/2/')).toBe('https://www.facebook.com/groups/1/posts/2/');
    expect(safeSourceUrl(' https://m.facebook.com/story.php?id=1 ')).toBe('https://m.facebook.com/story.php?id=1');
    expect(safeSourceUrl('https://fb.com/x')).toBe('https://fb.com/x');
  });
  it('respinge javascript:, data:, http: și domenii care doar seamănă', () => {
    for (const u of ['javascript:alert(1)', ' JavaScript:alert(1)', 'javascript://www.facebook.com/%0aalert(1)', 'data:text/html,<script>',
      'http://www.facebook.com/x', 'https://facebook.com.evil.ro/x', 'https://evilfacebook.com/x', '//www.facebook.com/x', '', null, undefined]) {
      expect(safeSourceUrl(u)).toBe('');
    }
  });
  it('validarea din formularul de import: gol sau Facebook', () => {
    expect(isValidSourceUrl('')).toBe(true);
    expect(isValidSourceUrl('https://www.facebook.com/x')).toBe(true);
    expect(isValidSourceUrl('javascript:alert(1)')).toBe(false);
  });
});

describe('feed public fără date personale (R-1)', () => {
  it('maskContacts ascunde telefoane, emailuri și linkuri de chat, dar nu datele și prețurile', () => {
    expect(maskContacts('Sunați la 0722 123 456 sau +40 (722) 123-457')).toBe('Sunați la [contact ascuns] sau [contact ascuns]');
    expect(maskContacts('Scrie pe ion.pop@firma.ro sau wa.me/40722123456')).toBe('Scrie pe [contact ascuns] sau [contact ascuns]');
    expect(maskContacts('Încărcare 06.12.2026-07.12.2026, 24 t, 1.570 EUR, CUI 14399840')).toBe('Încărcare 06.12.2026-07.12.2026, 24 t, 1.570 EUR, CUI 14399840');
  });
  it('publicFeedEntry scoate telefonul, persoana de contact și autorul; păstrează doar linkuri Facebook', () => {
    const e = publicFeedEntry({ id: 'fb-1', type: 'load', phone: '0722123456', contactName: 'Ion', author: 'Ion Pop',
      text: 'tel 0722 123 456', notes: 'sunați 0722123456', postUrl: 'javascript:alert(1)', groupUrl: 'https://www.facebook.com/groups/1' });
    expect(e).not.toHaveProperty('phone'); expect(e).not.toHaveProperty('contactName'); expect(e).not.toHaveProperty('author');
    expect(e.text).toBe('tel [contact ascuns]'); expect(e.notes).toBe('sunați [contact ascuns]');
    expect(e.postUrl).toBe(''); expect(e.groupUrl).toBe('https://www.facebook.com/groups/1');
  });
  it('fișierul publicat nu conține date de contact', () => {
    const raw = JSON.parse(fs.readFileSync('public/data/facebook-posts.json', 'utf8'));
    for (const e of raw) {
      expect(e.phone).toBeFalsy(); expect(e.contactName).toBeFalsy(); expect(e.author).toBeFalsy();
      expect(maskContacts(e.text)).toBe(e.text);
      expect(e.postUrl === '' || safeSourceUrl(e.postUrl) === e.postUrl).toBe(true);
    }
  });
  it('și un feed vechi, cu telefoane, se afișează fără ele', () => {
    const [l] = parseFeed([{ id: 'fb-2', type: 'truck', phone: '0722123456', contactName: 'Ana', locCity: 'Cluj-Napoca', locCountry: 'RO', text: 'Camion liber din Cluj, 0722 123 456', postUrl: 'data:x' }]);
    expect(l.phone).toBeFalsy(); expect(l.contactName).toBeFalsy(); expect(l.sourceText).toBe('Camion liber din Cluj, [contact ascuns]'); expect(l.sourceUrl).toBe('');
  });
});
