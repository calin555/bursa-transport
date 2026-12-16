import { CheckCircle2, Gavel, Send, ShieldCheck, Truck } from 'lucide-react';
import { DemoBadge } from './ui';

const STEPS = [
  [Send, 'Publică', 'Expeditorul pune ruta, ferestrele orare, greutatea, vehiculul și termenul licitației.'],
  [Gavel, 'Licitează', 'Transportatorii verificați trimit oferte în EUR (cu €/km) sau apasă „Rezervă acum” la preț fix.'],
  [CheckCircle2, 'Atribuie', 'Expeditorul acceptă oferta sau face o contraofertă (ori atribuirea e automată), apoi contactele se deschid.'],
  [Truck, 'Livrează și evaluează', 'Statusul trece prin În tranzit și Livrat, apoi părțile se evaluează reciproc.'],
];

export default function HelpPage({ go }) {
  return (
    <section className="fade-in">
      <div className="page-head"><div><h1>Ajutor</h1><p className="muted small">Cum funcționează CargoBursa</p></div></div>
      <div className="help-steps">
        {STEPS.map(([I, t, d], i) => (
          <div className="card" key={t}><div className="n"><I className="ico" aria-hidden /></div><h3>{i + 1}. {t}</h3><p className="muted small">{d}</p></div>
        ))}
      </div>
      <div className="card faq" style={{ marginTop: 12 }}>
        <div className="card-head"><h2>Întrebări frecvente</h2></div>
        <details open><summary>Ce este o licitație inversă?</summary><p>Transportatorii concurează coborând prețul. Fiecare ofertă nouă trebuie să fie mai mică decât cea mai bună cu cel puțin pasul minim. O ofertă în ultimul minut prelungește termenul cu 60 de secunde (anti-sniping). Ora afișată este ora serverului.</p></details>
        <details><summary>Licitație publică vs. confidențială</summary><p>La licitația publică toți văd cea mai bună ofertă. La cea confidențială (sealed), fiecare transportator își vede doar oferta proprie; expeditorul le vede pe toate.</p></details>
        <details><summary>Ce este licitarea automată (proxy)?</summary><p>Setezi un preț minim secret. Serverul îți plasează automat cea mai mică ofertă necesară doar când ești depășit, niciodată sub minimul tău.</p></details>
        <details><summary>Ce înseamnă insignele „verificat”?</summary><p><ShieldCheck className="ico-sm" aria-hidden style={{ verticalAlign: -2 }} /> O insignă verde apare doar după o verificare reală reușită: CUI activ la ANAF, cod TVA valid în VIES (automat) sau documente (licență, CMR, IBAN, reprezentant) aprobate de un administrator. Datele doar declarate sunt marcate „declarat, neverificat”.</p></details>
                <details><summary>Când primesc anunț că s-a încheiat licitația sau că am fost depășit?</summary><p>La închiderea termenului, fiecare transportator și expeditorul primesc o notificare în clopoțel (cea mai mică ofertă nu câștigă automat — expeditorul alege). Dacă cineva licitează sub tine cât timp licitația e deschisă, ești anunțat imediat. Când expeditorul alege o ofertă, câștigătorul și ceilalți primesc anunțul corespunzător. Emailul pentru aceste anunțuri pornește doar după configurarea unui furnizor; până atunci mesajele rămân în aplicație. Le poți opri pe email din Contul meu.</p></details>
<details><summary>Ce înseamnă marcajul „D” (date demonstrative)?</summary><p><DemoBadge /> Anunțurile, firmele și cursele marcate astfel sunt exemple fictive, ca platforma să nu arate goală la început. Statisticile din panou arată mereu câte dintre valori sunt demonstrative. Tariful mediu pe rută include un istoric sintetic până când există suficiente curse reale.</p></details>
        <details><summary>Anunțurile din Facebook</summary><p>Sunt preluate din grupuri publice și marcate „Preluat din Facebook”. Nu acceptă oferte online: contactezi direct autorul. Detaliile sunt extrase automat – verifică-le în postarea originală.</p></details>
        <details><summary>Văd cine este expeditorul?</summary><p>Nu, până la atribuire. În timpul licitației vezi ruta, marfa, greutatea, termenul de plată și reputația expeditorului (rating și curse finalizate, rotunjite, plus „firmă verificată”), dar nu numele firmei și nici datele de contact. Întrebările se pun public, pe pagina încărcării; expeditorul răspunde ca „Expeditor”. După ce îți acceptă oferta, vezi firma, contactul și vă puteți scrie privat. Anunțurile „doar contact” și cele preluate din Facebook nu sunt anonime.</p></details>
        <details><summary>Ce este grupajul (LTL)?</summary><p>O încărcătură care ocupă doar o parte din camion (de exemplu 2 paleți). La publicare alegi „Grupaj” și completezi paleții sau metrii de podea (camion întreg = 13,6 m, 33 de europaleți). Transportatorii își pot anunța camioanele cu „Loc pentru grupaj”, iar pagina grupajului arată camioanele potrivite. Calculatorul de marjă împarte costul cursei după spațiul sau greutatea ocupată. Tariful mediu pe rută se calculează doar din curse complete.</p></details>
        <details><summary>Harta și distanțele</summary><p>Harta (OpenStreetMap) desenează o linie dreaptă între orașe. Nu este traseul rutier; distanța este estimată sau declarată de expeditor.</p></details>
        <details><summary>Favorite și căutări salvate</summary><p>Sunt păstrate doar în browserul curent, pentru contul tău. Nu se sincronizează între dispozitive.</p></details>
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <div className="row wrap"><span className="grow">Gata să începi?</span><button className="btn" onClick={() => go('loads')}>Vezi licitațiile</button><button className="btn primary" onClick={() => go('account')}>Contul meu</button></div>
      </div>
    </section>
  );
}
