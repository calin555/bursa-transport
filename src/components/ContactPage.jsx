// Contact și datele operatorului site-ului (cine deține platforma). Datele vin din src/data/site-info.js.
import { Mail, Phone, Building2 } from 'lucide-react';
import { Button, Card, CardHeader, PageHeader } from './kit';
import { OPERATOR, CONTACT_EMAIL, CONTACT_PHONE, operatorRows, operatorComplete, mailtoHref, telHref } from '../data/site-info';

export default function ContactPage({ go }) {
  const complete = operatorComplete(OPERATOR);
  return (
    <article className="mx-auto max-w-3xl animate-fade-up" data-testid="contact-page">
      <PageHeader title="Contact" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="p-5">
          <h2 className="flex items-center gap-2 font-display text-[15px] font-semibold"><Mail className="size-4 text-brand" aria-hidden /> Email</h2>
          <p className="mt-2 break-all font-mono text-[15px]"><a className="text-brand-fg hover:underline" href={mailtoHref(CONTACT_EMAIL, 'CargoBursa')} data-testid="contact-email">{CONTACT_EMAIL}</a></p>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">Pentru suport, verificarea firmei, raportarea unui anunț suspect și cereri privind datele personale (GDPR). Răspundem de regulă în 1–2 zile lucrătoare. Nu trimite parole sau coduri de autentificare pe email.</p>
        </Card>
        {telHref(CONTACT_PHONE) && (
          <Card className="p-5">
            <h2 className="flex items-center gap-2 font-display text-[15px] font-semibold"><Phone className="size-4 text-brand" aria-hidden /> Telefon</h2>
            <p className="mt-2 font-mono tnum text-[15px]"><a className="text-brand-fg hover:underline" href={telHref(CONTACT_PHONE)} data-testid="contact-phone">{CONTACT_PHONE}</a></p>
          </Card>
        )}
      </div>
      <Card className="mt-4">
        <CardHeader icon={Building2} title="Cine operează site-ul" sub="Operatorul platformei și operatorul datelor cu caracter personal (GDPR)" />
        <dl className="divide-y divide-line" data-testid="operator">
          {operatorRows(OPERATOR).map(([k, v]) => (<div key={k} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 px-5 py-2.5 text-[13.5px]"><dt className="text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>))}
        </dl>
        {!complete && <p className="m-4 rounded-xl border border-warn/30 bg-warn-soft px-4 py-3 text-[13px] text-fg-2" data-testid="operator-incomplete">Datele de identificare ale firmei sunt în curs de completare.</p>}
      </Card>
      <Card className="mt-4 p-5">
        <h2 className="font-display text-[15px] font-semibold">Date personale</h2>
        <p className="mt-2 text-[14px] leading-relaxed text-fg-2">Detalii despre ce date prelucrăm și drepturile tale găsești în <Button variant="link" className="inline" onClick={() => go('privacy')}>Politica de confidențialitate</Button>. Poți descărca sau cere ștergerea datelor tale și din „Cont → Datele mele”. Ai dreptul să depui plângere la ANSPDCP (dataprotection.ro).</p>
      </Card>
    </article>
  );
}
