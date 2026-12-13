import { describe, it, expect, vi } from 'vitest';
// CI rulează pe Node 20 (fără WebSocket nativ): nu încărcăm clientul Supabase doar pentru getCurrentUserId
vi.mock('../../src/data/api.js', () => ({ getCurrentUserId: () => null }));
import { renderToStaticMarkup } from 'react-dom/server';
import { Badges, AuctionButton } from '../../src/components/ListingCard.jsx';
import ListingCard from '../../src/components/ListingCard.jsx';
import { isAuctionLoad, auctionEnded, auctionActionLabel } from '../../src/data/auction-ui.js';

const future = new Date(Date.now() + 20 * 3600e3).toISOString();
const past = new Date(Date.now() - 3600e3).toISOString();
const soon = new Date(Date.now() + 3 * 86400e3).toISOString().slice(0, 10);
const auction = (o = {}) => ({ id: 'a1', kind: 'load', source: 'platforma', bidMode: 'licitatie', status: 'activ', bidDeadline: future, loadDate: soon, fromCity: 'Zabrze', toCity: 'Huedin', ownerId: 'owner-1', shipperId: 'co-1', ...o });
const fb = (o = {}) => ({ id: 'f1', kind: 'load', source: 'facebook', bidMode: 'contact', status: 'activ', fromCity: 'Suceava', toCity: 'Botoșani', ...o });
const owner = { loggedIn: true, uid: 'owner-1', companyId: 'co-1' };
const carrier = { loggedIn: true, uid: 'carrier-9', companyId: 'co-9', canBid: true };

describe('licitație vizibilă – detectare', () => {
  it('licitație = încărcare platformă cu licitatie / licitatie_fix', () => {
    expect(isAuctionLoad(auction())).toBe(true);
    expect(isAuctionLoad(auction({ bidMode: 'licitatie_fix' }))).toBe(true);
  });
  it('nu sunt licitații: Facebook, doar contact, doar Rezervă acum (fix), camioane', () => {
    expect(isAuctionLoad(fb())).toBe(false);
    expect(isAuctionLoad(auction({ bidMode: 'contact' }))).toBe(false);
    expect(isAuctionLoad(auction({ bidMode: 'fix' }))).toBe(false);
    expect(isAuctionLoad({ kind: 'truck', bidMode: 'licitatie' })).toBe(false);
  });
  it('încheiată: termen trecut sau status schimbat', () => {
    expect(auctionEnded(auction())).toBe(false);
    expect(auctionEnded(auction({ bidDeadline: past }))).toBe(true);
    expect(auctionEnded(auction({ status: 'atribuit' }))).toBe(true);
  });
  it('eticheta butonului: proprietar / încheiată → Vezi licitația; ceilalți și neautentificați → Licitează', () => {
    expect(auctionActionLabel(auction(), owner)).toBe('Vezi licitația');
    expect(auctionActionLabel(auction(), { loggedIn: true, uid: 'x', companyId: 'co-1' })).toBe('Vezi licitația');
    expect(auctionActionLabel(auction(), carrier)).toBe('Licitează');
    expect(auctionActionLabel(auction(), { loggedIn: false })).toBe('Licitează');
    expect(auctionActionLabel(auction(), undefined)).toBe('Licitează');
    expect(auctionActionLabel(auction({ bidDeadline: past }), carrier)).toBe('Vezi licitația');
  });
});

describe('licitație vizibilă – badge și buton', () => {
  it('badge „Licitație” pe licitația activă, „Licitație încheiată” pe cea încheiată', () => {
    const a = renderToStaticMarkup(<Badges l={auction()} />);
    expect(a).toContain('badge auction');
    expect(a).toMatch(/Licitație<\/span>/);
    const e = renderToStaticMarkup(<Badges l={auction({ bidDeadline: past })} />);
    expect(e).toContain('Licitație încheiată');
  });
  it('fără badge de licitație pe anunțurile Facebook „Doar contact”, „doar contact” și „Rezervă acum”', () => {
    const f = renderToStaticMarkup(<Badges l={fb()} />);
    expect(f).not.toContain('badge auction');
    expect(f).toContain('Doar contact');
    expect(renderToStaticMarkup(<Badges l={auction({ bidMode: 'contact' })} />)).not.toContain('badge auction');
    expect(renderToStaticMarkup(<Badges l={auction({ bidMode: 'fix' })} />)).not.toContain('badge auction');
  });
  it('buton: „Vezi licitația” pentru proprietar, „Licitează” pentru ceilalți; nimic pentru Facebook', () => {
    expect(renderToStaticMarkup(<AuctionButton l={auction()} session={owner} />)).toContain('Vezi licitația');
    const c = renderToStaticMarkup(<AuctionButton l={auction()} session={carrier} />);
    expect(c).toContain('Licitează');
    expect(c).toContain('primary');
    expect(renderToStaticMarkup(<AuctionButton l={auction()} session={{ loggedIn: false }} />)).toContain('Licitează');
    expect(renderToStaticMarkup(<AuctionButton l={fb()} session={carrier} />)).toBe('');
  });
  it('cardul (ListingCard) arată badge + buton pe licitație și niciunul pe Facebook', () => {
    const card = renderToStaticMarkup(<ListingCard l={auction()} session={owner} onOpen={() => {}} />);
    expect(card).toContain('badge auction');
    expect(card).toContain('Vezi licitația');
    const f = renderToStaticMarkup(<ListingCard l={fb()} session={carrier} onOpen={() => {}} />);
    expect(f).not.toContain('auction-btn');
    expect(f).toContain('Detalii');
  });
});
