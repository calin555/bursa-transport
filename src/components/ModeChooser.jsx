// Alegerea modulului la deschiderea site-ului: bursa de transport (firme) sau CargoExtra (colete pe traseu, fără firmă).
// Apare doar când CargoExtra este vizibil (feature flag sau administrator).
import { Building2, Package, Truck, Send } from 'lucide-react';

export default function ModeChooser({ go, session }) {
  const hasCompany = !!session?.company;
  return (
    <section className="mode-chooser" aria-label="Alege ce vrei să faci">
      <div className="card mode-card">
        <div className="mode-head"><Building2 className="ico" aria-hidden /><h2>CargoBursa pentru firme</h2></div>
        <p className="muted">Bursă de transport marfă: încărcături, camioane libere și licitații între firme. Necesită firmă înregistrată (CUI).</p>
        <div className="mode-btns">
          <button className="btn primary" onClick={() => go('loads')}><Truck className="ico-sm" aria-hidden /> Vezi bursa</button>
          {!hasCompany && <button className="btn" onClick={() => go(session?.loggedIn ? 'account' : 'signup')}>Înregistrează firma</button>}
        </div>
      </div>
      <div className="card mode-card extra">
        <div className="mode-head"><Package className="ico" aria-hidden /><h2>CargoExtra pentru șoferi și persoane fizice</h2></div>
        <p className="muted">Colete pe traseu: trimite colete cu șoferii care merg deja în direcția ta. Oricine poate trimite, nu e nevoie de firmă.</p>
        <div className="mode-btns">
          <button className="btn primary" onClick={() => go('extra', 'colet-nou')}><Send className="ico-sm" aria-hidden /> Vreau să trimit un colet</button>
          <button className="btn" onClick={() => go('extra', 'traseu-nou')}><Truck className="ico-sm" aria-hidden /> Sunt șofer și am spațiu</button>
        </div>
      </div>
    </section>
  );
}
