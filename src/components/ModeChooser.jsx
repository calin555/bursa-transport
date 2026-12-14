// Alegerea aplicației la deschiderea site-ului: CargoBursa (bursa de transport pentru firme) sau CargoExtra
// (colete pe traseu, fără firmă). Alegerea se ține minte; se poate schimba din meniu („Schimbă aplicația”).
// Apare doar când CargoExtra este vizibil (feature flag sau administrator).
import { Building2, Package, Truck, Send, ArrowRight } from 'lucide-react';

export default function ModeChooser({ pick, session, mode }) {
  const hasCompany = !!session?.company;
  return (
    <section className="mode-page" aria-labelledby="mode-title">
      <h1 id="mode-title" className="mode-title">Ce vrei să folosești?</h1>
      <p className="muted mode-sub">Poți schimba oricând din meniu, la „Schimbă aplicația”.</p>
      <div className="mode-chooser">
        <div className={`card mode-card${mode === 'bursa' ? ' current' : ''}`}>
          <div className="mode-head"><Building2 className="ico" aria-hidden /><h2>CargoBursa pentru firme</h2></div>
          <p className="muted">Bursă de transport marfă: încărcături, camioane libere și licitații între firme. Necesită firmă înregistrată (CUI).</p>
          <div className="mode-btns">
            <button className="btn primary" onClick={() => pick('bursa', 'dashboard')}>Intră în CargoBursa <ArrowRight className="ico-sm" aria-hidden /></button>
            {!hasCompany && <button className="btn" onClick={() => pick('bursa', session?.loggedIn ? 'account' : 'signup')}>Înregistrează firma</button>}
          </div>
        </div>
        <div className={`card mode-card extra${mode === 'extra' ? ' current' : ''}`}>
          <div className="mode-head"><Package className="ico" aria-hidden /><h2>CargoExtra pentru șoferi și persoane fizice</h2></div>
          <p className="muted">Colete pe traseu: trimite colete cu șoferii care merg deja în direcția ta. Oricine poate trimite, nu e nevoie de firmă.</p>
          <div className="mode-btns">
            <button className="btn primary" onClick={() => pick('extra', 'extra', 'colet-nou')}><Send className="ico-sm" aria-hidden /> Vreau să trimit un colet</button>
            <button className="btn" onClick={() => pick('extra', 'extra', 'traseu-nou')}><Truck className="ico-sm" aria-hidden /> Sunt șofer și am spațiu</button>
            <button className="btn ghost" onClick={() => pick('extra', 'extra')}>Intră în CargoExtra <ArrowRight className="ico-sm" aria-hidden /></button>
          </div>
        </div>
      </div>
    </section>
  );
}
