import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import * as api from '../data/api';
import { TRUST_LEVELS } from '../data/incidents';

const TONE = { ok: 'good', warn: 'mid', danger: 'bad', muted: '' };

// „Scor de încredere și istoric comercial”: calculat pe server doar din incidente CONFIRMATE de administrator
// și din cursele livrate. Nu afișează sume, documente, descrieri sau partenerii incidentelor.
export default function TrustCard({ companyId, demo }) {
  const [t, setT] = useState(undefined);
  useEffect(() => { let on = true; api.companyTrust(companyId).then((x) => on && setT(x)).catch(() => on && setT(null)); return () => { on = false; }; }, [companyId]);
  const lvl = TRUST_LEVELS[t?.nivel];
  return (
    <div className="card" style={{ marginTop: 12 }} data-testid="trust-card">
      <div className="card-head"><ShieldCheck className="ico" aria-hidden /><h2>Scor de încredere și istoric comercial</h2>
        {lvl && <span className={`chip ${TONE[lvl.tone]}`}>{lvl.label}</span>}</div>
      {t === undefined && <p className="muted small">Se calculează…</p>}
      {t === null && <p className="muted small">Scorul nu poate fi afișat acum.</p>}
      {t && (
        <>
          <div className="profile-stats">
            <div><b>{t.scor == null ? '—' : `${t.scor}/100`}</b><span>{t.scor == null ? 'istoric insuficient' : 'scor de încredere'}</span></div>
            <div><b>{t.curse_livrate}</b><span>curse livrate pe platformă</span></div>
            <div><b>{t.incidente_plata_confirmate_nerezolvate + t.incidente_transport_confirmate_nerezolvate}</b><span>incidente confirmate nerezolvate</span></div>
          </div>
          <div className="stat-rows" style={{ marginTop: 10 }}>
            <div><span>Incidente de plată confirmate, nerezolvate</span><b>{t.incidente_plata_confirmate_nerezolvate}</b></div>
            <div><span>Incidente de transport confirmate, nerezolvate</span><b>{t.incidente_transport_confirmate_nerezolvate}</b></div>
            <div><span>Incidente rezolvate după confirmare</span><b>{t.incidente_rezolvate_dupa_confirmare}</b></div>
            <div><span>Întârziere medie la plată (incidente confirmate)</span><b>{t.intarziere_medie_plata || 'nespecificat'}</b></div>
            {t.restrictii_active && <div><span>Restricții active pe platformă</span><b>da</b></div>}
          </div>
          <details className="small" style={{ marginTop: 8 }}>
            <summary>Cum se calculează?</summary>
            <p className="hint">{t.formula}</p>
            <p className="hint">Se iau în calcul doar incidente verificate și confirmate de un administrator, după ce firma a avut dreptul la răspuns și la contestare. Rapoartele neconfirmate rămân confidențiale și nu influențează scorul. Firma poate cere oricând corectarea informațiilor din Centrul de incidente.</p>
          </details>
          {demo && <p className="hint">Firmă demonstrativă: nu are istoric real.</p>}
        </>
      )}
    </div>
  );
}
