import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import ListingFields from '../../src/components/ListingFields.jsx';
import { EMPTY_LOAD, EMPTY_TRUCK } from '../../src/validation.js';

describe('formulare: chip-uri tip vehicul + cod poștal', () => {
  it('încărcare: 8 chip-uri aria-pressed, selecția multiplă marcată, două câmpuri cod poștal', () => {
    const html = renderToStaticMarkup(<ListingFields kind="load" values={{ ...EMPTY_LOAD, vehicleType: 'prelata', vehicleTypes: ['prelata', 'duba'] }} onChange={() => {}} />);
    expect((html.match(/class="chip-toggle/g) || []).length).toBe(8);
    expect((html.match(/aria-pressed="true"/g) || []).length).toBe(2);
    expect(html).not.toMatch(/<select[^>]*>\s*<option value="">— alege —/);
    expect(html).toContain('2 tipuri selectate');
    expect((html.match(/autoComplete="postal-code"|autocomplete="postal-code"/gi) || []).length).toBe(2);
    expect(html).toContain('maxLength="16"');
  });
  it('anunț vechi cu un singur vehicleType: chip-ul lui apare selectat', () => {
    const html = renderToStaticMarkup(<ListingFields kind="load" values={{ ...EMPTY_LOAD, vehicleType: 'frigorific' }} onChange={() => {}} />);
    expect((html.match(/aria-pressed="true"/g) || []).length).toBe(1);
    expect(html).toContain('1 tip selectat');
  });
  it('fără selecție: indiciul „Poți selecta mai multe tipuri”; eroare afișată', () => {
    const html = renderToStaticMarkup(<ListingFields kind="truck" values={{ ...EMPTY_TRUCK }} errors={{ vehicleType: 'Alege cel puțin un tip de vehicul' }} onChange={() => {}} />);
    expect(html).toContain('Poți selecta mai multe tipuri');
    expect(html).toContain('Alege cel puțin un tip de vehicul');
    expect((html.match(/autocomplete="postal-code"/gi) || []).length).toBe(2);
  });
});
