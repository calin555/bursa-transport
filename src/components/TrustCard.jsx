import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import * as api from '../data/api';
import { TRUST_LEVELS } from '../data/incidents';
import { Badge, Card, CardBody, CardHeader, Stat, StatStrip } from './kit';

const TONE = { ok: 'ok', warn: 'warn', danger: 'bad', muted: 'neutral' };

const StatRow = ({ k, v }) => <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-2.5 text-[13.5px] last:border-b-0"><span className="text-fg-2">{k}</span><b className="font-mono tnum">{v}</b></div>;

// „Scor de încredere și istoric comercial”: calculat pe server doar din incidente CONFIRMATE de administrator
// și din cursele livrate. Nu afișează sume, documente, descrieri sau partenerii incidentelor.
export default function TrustCard({ companyId, demo }) {
  const [t, setT] = useState(undefined);
  useEffect(() => { let on = true; api.companyTrust(companyId).then((x) => on && setT(x)).catch(() => on && setT(null)); return () => { on = false; }; }, [companyId]);
  const lvl = TRUST_LEVELS[t?.nivel];
  const open = t ? t.incidente_plata_confirmate_nerezolvate + t.incidente_transport_confirmate_nerezolvate : 0;
  return (
    <Card data-testid="trust-card">
      <CardHeader icon={ShieldCheck} title="Scor de încredere și istoric comercial" action={lvl && <Badge tone={TONE[lvl.tone] || 'neutral'} className="chip">{lvl.label}</Badge>} />
      {t === undefined && <p className="px-5 py-4 text-[13px] text-muted">Se calculează…</p>}
      {t === null && <p className="px-5 py-4 text-[13px] text-muted">Scorul nu poate fi afișat acum.</p>}
      {t && (
        <>
          <StatStrip className="profile-stats rounded-none border-0 border-b border-line sm:grid-cols-3">
            <Stat label={t.scor == null ? 'Istoric insuficient' : 'Scor de încredere'} value={t.scor == null ? '—' : `${t.scor}/100`} />
            <Stat label="Curse livrate pe platformă" value={t.curse_livrate} />
            <Stat label="Incidente confirmate nerezolvate" value={open} tone={open ? 'bad' : 'muted'} />
          </StatStrip>
          <div className="stat-rows">
            <StatRow k="Incidente de plată confirmate, nerezolvate" v={t.incidente_plata_confirmate_nerezolvate} />
            <StatRow k="Incidente de transport confirmate, nerezolvate" v={t.incidente_transport_confirmate_nerezolvate} />
            <StatRow k="Incidente rezolvate după confirmare" v={t.incidente_rezolvate_dupa_confirmare} />
            <StatRow k="Întârziere medie la plată (incidente confirmate)" v={t.intarziere_medie_plata || 'nespecificat'} />
            {t.restrictii_active && <StatRow k="Restricții active pe platformă" v="da" />}
          </div>
          <CardBody className="grid gap-2 border-t border-line">
            <details className="text-[13px]">
              <summary className="cursor-pointer font-medium text-fg-2 hover:text-fg">Cum se calculează?</summary>
              <p className="mt-2 text-[12.5px] leading-relaxed text-muted">{t.formula}</p>
              <p className="mt-2 text-[12.5px] leading-relaxed text-muted">Se iau în calcul doar incidente verificate și confirmate de un administrator, după ce firma a avut dreptul la răspuns și la contestare. Rapoartele neconfirmate rămân confidențiale și nu influențează scorul. Firma poate cere oricând corectarea informațiilor din Centrul de incidente.</p>
            </details>
            {demo && <p className="text-[12.5px] text-muted">Firmă demonstrativă: nu are istoric real.</p>}
          </CardBody>
        </>
      )}
    </Card>
  );
}
