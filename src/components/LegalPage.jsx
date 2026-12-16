// Termeni și condiții + Politica de confidențialitate (versiunea curentă se salvează la acceptare, cu data și ora).
import * as api from '../data/api';
import { analyticsEnabled } from '../data/analytics';
import { Badge } from './kit';
import { OPERATOR, CONTACT_EMAIL, CONTACT_PHONE, shown } from '../data/site-info';

const OP = `${shown(OPERATOR.name)} (CUI ${shown(OPERATOR.cui)}, Reg. Com. ${shown(OPERATOR.regCom)}, sediul: ${shown(OPERATOR.address)})`;

const TERMS = [
  ['Cine operează platforma', `CargoBursa este operată de ${OP}. Contact: ${CONTACT_EMAIL}, telefon ${CONTACT_PHONE}.`],
  ['Ce este CargoBursa', 'O platformă online prin care expeditorii, transportatorii și casele de expediții publică încărcături și camioane libere și organizează licitații inverse. Platforma nu este parte în contractul de transport dintre utilizatori.'],
  ['Contul', 'Contul este gratuit. Un cont aparține unei singure firme. Datele declarate la înregistrare trebuie să fie reale; folosirea identității altei firme duce la suspendarea contului.'],
  ['Activarea comercială', 'Publicarea, licitarea, rezervarea și contactarea altor firme sunt disponibile după verificarea firmei (registru oficial, identitatea și dreptul de reprezentare, licența și asigurarea CMR, unde sunt obligatorii). Putem cere verificări suplimentare sau suspenda conturile cu risc ridicat.'],
  ['Ofertele', 'Ofertele trimise sunt angajamente ferme până la expirarea licitației sau retragerea lor în condițiile afișate. Istoricul ofertelor se păstrează pentru transparență și audit.'],
  ['Plăți', 'Plățile, când vor fi disponibile, se fac doar prin furnizori autorizați. Plățile către conturi bancare cu titular neverificat sunt blocate.'],
  ['Conduită', 'Sunt interzise anunțurile false, spam-ul, ocolirea verificărilor, manipularea licitațiilor și colectarea datelor altor utilizatori.'],
  ['Răspundere', 'Fiecare utilizator răspunde pentru transporturile contractate și pentru documentele încărcate. Platforma afișează „verificat” doar după o verificare efectivă.'],
];
const PRIVACY = [
  ['Operatorul datelor', `Operatorul datelor cu caracter personal este ${OP}. Pentru orice cerere privind datele tale scrie la ${CONTACT_EMAIL}.`],
  ['Ce date colectăm', 'La înregistrare: tipul contului, țara, CUI/cod TVA, numele și prenumele, telefonul, emailul și acceptarea termenilor (versiune, dată, browser). La activare: documentele încărcate și câmpurile confirmate de tine. Pentru securitate: o amprentă tehnică a dispozitivului, păstrată doar ca hash (nu poate fi refăcută), și jurnale de audit.'],
  ['De ce', 'Pentru crearea și securitatea contului, verificarea firmei, prevenirea fraudei, funcționarea licitațiilor și obligațiile legale (temei: contract, interes legitim, obligație legală).'],
  ['Surse oficiale', 'Datele firmei se preiau din ANAF (România) și VIES (Comisia Europeană). Căutarea după CUI înainte de cont nu se salvează.'],
  ['Documente și OCR', 'Citirea automată a documentelor (OCR) rulează în browserul tău; fotografia se trimite doar când o confirmi și este văzută numai de echipa de verificare. Nu păstrăm CNP-ul.'],
  ['Unde sunt datele', 'Baza de date și fișierele sunt găzduite în Uniunea Europeană (Supabase, Frankfurt). Site-ul este servit prin GitHub Pages.'],
  ['Cât timp', 'Cât timp contul este activ și apoi atât cât cere legea (ex. evidențe contabile); documentele de verificare se șterg la închiderea contului, cu excepția celor necesare pentru dispute sau obligații legale.'],
  ['Stocare în browser și cookie-uri', 'Stocarea necesară în browser păstrează sesiunea de autentificare, tema, preferințele de afișare, favoritele și căutările salvate.'],
  ...(analyticsEnabled ? [['Numărarea anonimă a vizitelor (fără cookies)', 'Numărăm vizitele pe pagini fără cookie-uri și fără identificatori: salvăm doar data, pagina vizitată (ex. /incarcaturi), parametrii de campanie din link (utm_source, utm_campaign) și domeniul site-ului de pe care ai venit, adunate ca total pe zi. Nu salvăm adresa IP, browserul sau alte date despre tine, deci nu te putem identifica.']] : []),
  ...(analyticsEnabled ? [['Statistici opționale de trafic', 'Cu acordul tău, folosim Google Analytics 4 pentru a măsura vizitele și sursele de trafic. Google primește date tehnice despre vizită, cum ar fi informații despre browser și sursa vizitei. Cookie-urile de analiză expiră după 180 de zile. Poți refuza sau retrage acordul oricând din „Preferințe cookie”, în subsolul site-ului.']] : []),
  ['Jurnal de erori', 'Când o pagină dă eroare, browserul trimite automat mesajul tehnic al erorii, pagina (fără parametri), tipul de browser și, dacă ești autentificat, identificatorul contului. Folosim aceste date doar pentru a repara problemele și le ștergem după 30 de zile.'],
  ['Drepturile tale', `Acces, rectificare, ștergere, restricționare, portabilitate și opoziție. Din „Cont → Datele mele” poți descărca datele tale și poți cere ștergerea contului; celelalte cereri le trimiți la ${CONTACT_EMAIL}. Ai dreptul să te adresezi ANSPDCP.`],
];

export default function LegalPage({ kind }) {
  const terms = kind === 'terms';
  const list = terms ? TERMS : PRIVACY;
  return (
    <article className="mx-auto max-w-3xl animate-fade-up" data-testid={terms ? 'terms-page' : 'privacy-page'}>
      <header className="mb-6 border-b border-line pb-6">
        <Badge tone="outline" className="mb-3 font-mono tnum">Versiunea {api.TERMS_VERSION}</Badge>
        <h1 className="font-display text-[30px] font-semibold leading-tight tracking-[-0.03em] sm:text-[36px]">{terms ? 'Termeni și condiții' : 'Politica de confidențialitate'}</h1>
      </header>
      <p className="mb-8 rounded-xl border border-warn/30 bg-warn-soft px-4 py-3 text-[13.5px] leading-relaxed text-fg-2" data-testid="legal-draft"><b className="text-warn">Document în curs de revizuire juridică.</b> Textul descrie fidel cum funcționează platforma, dar urmează să fie verificat de un avocat; versiunea finală va fi publicată aici, cu dată nouă, și ți se va cere din nou acceptul dacă se schimbă ceva important.</p>
      <div className="space-y-7">
        {list.map(([h, p], i) => (
          <section key={h} className="grid gap-1 sm:grid-cols-[2.5rem_1fr] sm:gap-x-3">
            <span className="font-mono tnum text-[12px] leading-8 text-faint">{String(i + 1).padStart(2, '0')}</span>
            <div><h2 className="font-display text-[18px] font-semibold tracking-[-0.01em]">{h}</h2><p className="mt-1.5 text-[15px] leading-[1.75] text-fg-2">{p}</p></div>
          </section>
        ))}
      </div>
    </article>
  );
}
