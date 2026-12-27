import { describe, expect, it } from 'vitest';
import { canReload, isChunkError } from '../../src/data/chunk-reload';

describe('reîncărcare după publicare', () => {
  it('recunoaște erorile de fișier vechi sau tăiat', () => {
    expect(isChunkError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isChunkError(new TypeError('Failed to fetch dynamically imported module: https://cargobursa.ro/assets/x.js'))).toBe(true);
    expect(isChunkError(new SyntaxError('Unexpected end of input'))).toBe(true);
    expect(isChunkError('Nu ai drept pentru această operație')).toBe(false);
    expect(isChunkError(null)).toBe(false);
  });
  it('cel mult o reîncărcare pe minut', () => {
    expect(canReload(null, 1000)).toBe(true);
    expect(canReload('1000', 30000)).toBe(false);
    expect(canReload('1000', 70000)).toBe(true);
  });
});
