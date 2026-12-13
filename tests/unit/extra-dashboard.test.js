import { describe, it, expect, vi } from 'vitest';
vi.mock('../../src/data/api', () => ({ extraUserRating: async () => null }));
const { incomeBuckets } = await import('../../src/components/extra/ExtraDashboard.jsx');

describe('venituri șofer', () => {
  it('însumează doar comenzile livrate ale șoferului, pe zi/săptămână/lună', () => {
    const now = new Date('2027-02-01T12:00:00Z');
    const o = (h, net, extra = {}) => ({ driverUser: 'u', status: 'livrat', deliveredAt: new Date(+now - h * 3600e3).toISOString(), netEur: net, ...extra });
    const r = incomeBuckets([o(2, 10), o(48, 20), o(24 * 20, 30), o(24 * 40, 40), o(1, 99, { status: 'anulat' }), o(1, 77, { driverUser: 'x' })], 'u', now);
    expect(r).toEqual({ day: 10, week: 30, month: 60, total: 100, count: 4 });
  });
});
