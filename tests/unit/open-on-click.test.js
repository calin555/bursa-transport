import { describe, expect, it, vi } from 'vitest';
import { openOnClick } from '../../src/utils';

const row = {};
const ev = (over = {}) => ({ currentTarget: row, target: row, key: 'Enter', defaultPrevented: false, preventDefault: vi.fn(), ...over });
const child = (sel) => ({ closest: (q) => (q.split(',').map((s) => s.trim()).includes(sel) ? {} : null) });

describe('openOnClick – deschiderea anunțurilor din rânduri/carduri', () => {
  it('clic simplu pe rând deschide', () => {
    const open = vi.fn();
    openOnClick(open).onClick(ev({ target: child('td') }));
    expect(open).toHaveBeenCalledTimes(1);
  });
  it('clic pe link sau câmp din rând NU deschide', () => {
    const open = vi.fn();
    const p = openOnClick(open);
    p.onClick(ev({ target: child('a') }));
    p.onClick(ev({ target: child('input') }));
    p.onClick(ev({ defaultPrevented: true, target: child('td') }));
    expect(open).not.toHaveBeenCalled();
  });
  it('Enter / Space pe rând deschide, cu preventDefault (fără derulare)', () => {
    const open = vi.fn();
    const e1 = ev(); const e2 = ev({ key: ' ' });
    openOnClick(open).onKeyDown(e1);
    openOnClick(open).onKeyDown(e2);
    expect(open).toHaveBeenCalledTimes(2);
    expect(e1.preventDefault).toHaveBeenCalled();
  });
  it('Enter venit de la un buton din interior (ex. steluța de favorite) NU deschide', () => {
    const open = vi.fn();
    openOnClick(open).onKeyDown(ev({ target: child('button') }));
    expect(open).not.toHaveBeenCalled();
  });
  it('alte taste nu deschid', () => {
    const open = vi.fn();
    openOnClick(open).onKeyDown(ev({ key: 'Tab' }));
    expect(open).not.toHaveBeenCalled();
  });
  it('selecția de text în rând (copiere) NU deschide', () => {
    const open = vi.fn();
    const node = {};
    vi.stubGlobal('window', { getSelection: () => ({ isCollapsed: false, anchorNode: node, toString: () => 'Timișoara' }) });
    openOnClick(open).onClick(ev({ target: child('td'), currentTarget: { contains: (n) => n === node } }));
    vi.unstubAllGlobals();
    expect(open).not.toHaveBeenCalled();
  });
});
