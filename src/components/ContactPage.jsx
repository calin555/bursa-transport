// Contact și datele operatorului site-ului (cine deține platforma). Datele vin din src/data/site-info.js.
import { Mail, Phone, Building2 } from 'lucide-react';
import { OPERATOR, CONTACT_EMAIL, CONTACT_PHONE, operatorRows, operatorComplete, mailtoHref, telHref } from '../data/site-info';

export default function ContactPage({ go }) {
  const complete = operatorComplete(OPERATOR);
  return (
    <article className="card narrow contact-page" data-testid="contact-page">
      <h1>Contact</h1>
      <section>
        <h2><Mail className="ico-sm" aria-hidden style={{ verticalAlign: -2 }} /> Email</h2>
        <p><a href={mailtoHref(CONTACT_EMAIL, 'Bursa Transport')} data-testid="contact-email">{CONTACT_EMAIL}</a></p>
        <p className="small muted">Pentru suport, verificarea firmei, raportarea unui anunț suspect și cereri privind datele personale (GDPR). Răspundem de regulă în 1–2 zile lucrătoare. Nu trimite parole sau coduri de autentificare pe email.</p>
      </section>
      {telHref(CONTACT_PHONE) && (
        <section>
          <h2><Phone className="ico-sm" aria-hidden style={{ verticalAlign: -2 }} /> Telefon</h2>
          <p><a href={telHref(CONTACT_PHONE)} data-testid="contact-phone">{CONTACT_PHONE}</a></p>
        </section>
      )}
      <section>
        <h2><Building2 className="ico-sm" aria-hidden style={{ verticalAlign: -2 }} /> Cine operează site-ul</h2>
        <p className="small muted">Operatorul platformei și operatorul datelor cu caracter personal (GDPR):</p>
        <dl className="details" style={{ gridTemplateColumns: '1fr' }} data-testid="operator">
          {operatorRows(OPERATOR).map(([k, v]) => (<div key={k} className="drow"><dt>{k}</dt><dd>{v}</dd></div>))}
        </dl>
        {!complete && <p className="legal-draft" data-testid="operator-incomplete">Datele de identificare ale firmei sunt în curs de completare.</p>}
      </section>
      <section>
        <h2>Date personale</h2>
        <p>Detalii despre ce date prelucrăm și drepturile tale găsești în <button className="link" onClick={() => go('privacy')}>Politica de confidențialitate</button>. Poți descărca sau cere ștergerea datelor tale și din „Cont → Datele mele”. Ai dreptul să depui plângere la ANSPDCP (dataprotection.ro).</p>
      </section>
    </article>
  );
}
