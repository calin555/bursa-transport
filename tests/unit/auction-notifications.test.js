import { describe, expect, it } from 'vitest';
import {
  moneyEur, routeLabel, closeBestBody, closeOtherBody, closeShipperBody, closeEmptyBody,
  outbidBody, wonBody, lostBody, reminderBody, loadLink,
} from '../../src/data/auction-notifications';
import { isEmailSenderActive, pickProvider, buildProviderPayload } from '../../supabase/functions/send-email-outbox/logic.js';

describe('texte licitație', () => {
  const route = routeLabel('Satu Mare', 'Cracovia');
  it('formatează ruta și suma ca în interfață', () => {
    expect(route).toBe('Satu Mare → Cracovia');
    expect(moneyEur(430)).toBe('430 €');
    expect(moneyEur(2550)).toBe('2550 €');
    expect(moneyEur(12.5)).toBe('12,50 €');
  });
  it('texte de închidere / depășire / atribuire', () => {
    expect(closeBestBody(route, 430)).toBe('Licitația pentru Satu Mare → Cracovia s-a încheiat. Ai cea mai bună ofertă (430 €). Aștepți alegerea expeditorului.');
    expect(closeOtherBody(route, 520, 3, 3)).toBe('Licitația pentru Satu Mare → Cracovia s-a încheiat. Oferta ta: 520 € (locul 3 din 3). Expeditorul alege oferta.');
    expect(closeShipperBody(route, 3)).toBe('Licitația pentru Satu Mare → Cracovia s-a încheiat cu 3 oferte. Alege oferta câștigătoare.');
    expect(closeEmptyBody(route)).toBe('Licitația pentru Satu Mare → Cracovia s-a încheiat fără oferte.');
    expect(outbidBody(route, 430, 520)).toBe('Ai fost depășit la licitația Satu Mare → Cracovia: cea mai bună ofertă e acum 430 € (a ta: 520 €).');
    expect(outbidBody(route, 430, 520, { sealed: true })).toBe('Ai fost depășit la licitația Satu Mare → Cracovia. A fost depusă o ofertă mai bună decât a ta (520 €).');
    expect(outbidBody(route, 430, 520, { sealed: true })).not.toContain('430 €');
    expect(wonBody(route, 700)).toBe('Expeditorul a ales oferta ta de 700 € la licitația Satu Mare → Cracovia.');
    expect(lostBody(route, 650)).toBe('Licitația pentru Satu Mare → Cracovia s-a atribuit. Oferta ta de 650 € nu a fost aleasă.');
    expect(reminderBody(route)).toBe('Licitația pentru Satu Mare → Cracovia s-a încheiat ieri și încă nu ai ales o ofertă. Alege oferta câștigătoare.');
    expect(loadLink('bddbc95f-0962-5593-a7ed-07293b68c28d')).toBe('#/incarcare/bddbc95f-0962-5593-a7ed-07293b68c28d');
  });
});

describe('trimitere email (inactivă fără cheie)', () => {
  it('rămâne oprită fără RESEND_API_KEY / BREVO_API_KEY', () => {
    expect(isEmailSenderActive({})).toBe(false);
    expect(isEmailSenderActive({ EMAIL_FROM: 'a@b.ro' })).toBe(false);
    expect(pickProvider({})).toBeNull();
  });
  it('alege Resend sau Brevo când există cheia, fără a trimite nimic', () => {
    expect(isEmailSenderActive({ RESEND_API_KEY: 're_test' })).toBe(true);
    expect(pickProvider({ RESEND_API_KEY: 're_test', BREVO_API_KEY: 'sib' })).toEqual({ name: 'resend', key: 're_test' });
    expect(pickProvider({ BREVO_API_KEY: 'sib' })).toEqual({ name: 'brevo', key: 'sib' });
    const r = buildProviderPayload('resend', { to: 'a@b.ro', subject: 'Subiect', body: 'Corp', from: 'Bursa Transport <noreply@cargobursa.ro>' });
    expect(r.url).toBe('https://api.resend.com/emails');
    expect(r.body.from).toContain('noreply@cargobursa.ro');
    const b = buildProviderPayload('brevo', { to: 'a@b.ro', subject: 'Subiect', body: 'Corp', from: 'Bursa Transport <noreply@cargobursa.ro>' });
    expect(b.url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(b.body.sender.email).toBe('noreply@cargobursa.ro');
  });
});
