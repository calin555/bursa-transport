import { describe, it, expect, vi } from 'vitest';
vi.mock('../../src/data/api.js', () => ({ getCurrentUserId: () => null, companyTrust: () => new Promise(() => {}), incidentReportableLoads: () => new Promise(() => {}), listIncidents: () => new Promise(() => {}), mySanctions: () => Promise.resolve([]) }));
import { renderToStaticMarkup } from 'react-dom/server';
import IncidentsPage from '../../src/components/IncidentsPage.jsx';
import TrustCard from '../../src/components/TrustCard.jsx';
import { DialogProvider } from '../../src/components/Dialog.jsx';

const render = (el) => renderToStaticMarkup(<DialogProvider>{el}</DialogProvider>);
const noop = () => {};

describe('Centrul de incidente – interfață', () => {
  it('cere autentificare', () => {
    expect(render(<IncidentsPage session={{ loggedIn: false }} go={noop} say={noop} companies={{}} />)).toMatch(/Autentifică-te/);
  });
  it('cere firmă înregistrată', () => {
    expect(render(<IncidentsPage session={{ loggedIn: true }} go={noop} say={noop} companies={{}} />)).toMatch(/Înregistrează-ți firma/);
  });
  it('lista are butonul „Raportează incident”', () => {
    expect(render(<IncidentsPage session={{ loggedIn: true, companyId: 'c1' }} go={noop} say={noop} companies={{}} />)).toMatch(/Raportează incident/);
  });
  it('formularul de raportare explică confidențialitatea', () => {
    expect(render(<IncidentsPage session={{ loggedIn: true, companyId: 'c1' }} param="nou" go={noop} say={noop} companies={{}} />)).toMatch(/ciornă privată/);
  });
  it('cardul de scor are titlul cerut', () => {
    expect(render(<TrustCard companyId="00000000-0000-0000-0000-000000000001" />)).toMatch(/Scor de încredere și istoric comercial/);
  });
});
