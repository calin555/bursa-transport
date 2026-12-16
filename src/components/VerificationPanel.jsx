import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import * as api from '../data/api';
import { fmtDateTime } from './ui';
import { Badge, Button, Card, CardBody, CardHeader, Field, Input } from './kit';

const MANUAL = [
  ['arr_license', 'Licență transport (ARR / comunitară)', [['number', 'Număr licență'], ['valid_until', 'Valabilă până la', 'date']], 'Copie licență / certificat ARR'],
  ['cmr_insurance', 'Asigurare CMR', [['insurer', 'Asigurător'], ['policy', 'Nr. poliță'], ['limit_eur', 'Limită (EUR)', 'number'], ['valid_until', 'Valabilă până la', 'date']], 'Polița CMR'],
  ['representation_right', 'Drept de reprezentare', [['role', 'Calitate (administrator / împuternicit)'], ['document_date', 'Data documentului', 'date']], 'Certificat constatator ONRC sau împuternicire semnată'],
  ['representative_id', 'Reprezentant legal', [['name', 'Nume reprezentant'], ['role', 'Calitate (ex. administrator)']], 'Act de identitate + document care arată calitatea (ex. certificat ONRC)'],
];
const ST_CLS = { verified: 'ok', failed: 'no', rejected: 'no', expired: 'no', unavailable: 'warn', manual_review: 'warn', pending: 'warn' };
const ST_TONE = { ok: 'ok', no: 'bad', warn: 'warn' };

// Verificările firmei proprii: automat la ANAF / VIES (Edge Function), restul cu document + revizuire admin.
export default function VerificationPanel({ company, say, onChanged }) {
  const [list, setList] = useState([]);
  const [busy, setBusy] = useState('');
  const [form, setForm] = useState(null);
  const reload = () => api.listVerifications(company.id).then(setList).catch(() => {});
  useEffect(() => { reload(); }, [company.id]); // eslint-disable-line react-hooks/exhaustive-deps -- reîncărcare doar la schimbarea firmei

  const auto = async (kind) => {
    setBusy(kind);
    try {
      const v = await api.verifyCompany(kind);
      say(v.status === 'verified' ? 'Verificare reușită' : `Rezultat: ${api.VERIFICATION_STATUS[v.status]}${v.summary?.reason ? ' – ' + v.summary.reason : ''}`, v.status === 'verified' ? 'ok' : 'info');
      await reload(); onChanged && onChanged();
    } catch (e) { say(e.message, 'err'); } finally { setBusy(''); }
  };
  const submitManual = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const [kind, , fields] = form;
    const data = Object.fromEntries(fields.map(([k]) => [k, String(fd.get(k) || '').trim()]).filter(([, v]) => v));
    setBusy(kind);
    try { await api.requestVerification(kind, data, fd.get('file')); say('Document trimis – intră în revizuirea administratorului'); setForm(null); await reload(); }
    catch (err) { say(err.message, 'err'); } finally { setBusy(''); }
  };

  return (
    <Card className="verif-panel">
      <CardHeader icon={ShieldCheck} title="Verifică firma" />
      <CardBody className="grid gap-4">
        <p className="text-[13px] leading-relaxed text-muted">Insigna „verificat” apare doar după o verificare reală. CUI-ul și codul de TVA se verifică automat în sursele oficiale gratuite (ANAF, VIES – Comisia Europeană); rezultatul brut, sursa și ora se păstrează. Celelalte se verifică pe baza documentului, de către un administrator.</p>
        <div className="head-btns flex flex-wrap gap-2">
          {(company.vatCountry || 'RO') === 'RO' && <Button disabled={!!busy || !company.cui} onClick={() => auto('cui_anaf')}>{busy === 'cui_anaf' ? 'Se verifică la ANAF…' : 'Verifică CUI la ANAF'}</Button>}
          <Button disabled={!!busy || !company.cui} onClick={() => auto('vies')}>{busy === 'vies' ? 'Se verifică în VIES…' : 'Verifică TVA în VIES'}</Button>
        </div>
        {!company.cui && <p className="text-[12.5px] text-muted">Firma nu are CUI declarat. Contactează administratorul pentru a-l adăuga.</p>}
        <div className="head-btns flex flex-wrap gap-2">
          {MANUAL.filter(([k]) => company.type !== 'shipper' || !['arr_license', 'cmr_insurance'].includes(k)).map((m) => (
            <Button key={m[0]} size="sm" variant={form?.[0] === m[0] ? 'primary' : 'secondary'} onClick={() => setForm(form?.[0] === m[0] ? null : m)}>{m[1]}</Button>
          ))}
        </div>
        {form && (
          <form className="form-grid verif-form grid gap-4 rounded-xl border border-line bg-surface-2 p-4 sm:grid-cols-2" onSubmit={submitManual}>
            <b className="font-display text-[15px] sm:col-span-2">{form[1]}</b>
            {form[2].map(([k, label, type]) => <Field key={k} label={label} htmlFor={`vf-${k}`}><Input id={`vf-${k}`} name={k} type={type || 'text'} required={k !== 'bank'} /></Field>)}
            <Field className="sm:col-span-2" label={`${form[3]} (PDF / JPG / PNG, max. 10 MB)`} htmlFor="vf-file"><Input id="vf-file" className="h-auto py-2 file:mr-3 file:rounded-md file:border-0 file:bg-surface-3 file:px-3 file:py-1 file:text-[13px] file:text-fg" name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required /></Field>
            <p className="text-[12.5px] text-muted sm:col-span-2">Documentul se păstrează privat (vizibil doar firmei tale și administratorilor).</p>
            <Button type="submit" variant="primary" className="sm:col-span-2 sm:justify-self-start" disabled={!!busy}>{busy ? 'Se trimite…' : 'Trimite spre verificare'}</Button>
          </form>
        )}
      </CardBody>
      {list.length > 0 && (
        <div className="overflow-x-auto border-t border-line">
          <table className="verif-table w-full text-left text-[13px]">
            <thead><tr className="border-b border-line text-[11.5px] uppercase tracking-[.06em] text-muted"><th className="px-5 py-2.5 font-medium">Ce</th><th className="px-3 py-2.5 font-medium">Rezultat</th><th className="px-3 py-2.5 font-medium">Sursă</th><th className="px-5 py-2.5 font-medium">Când</th></tr></thead>
            <tbody>
              {list.map((v) => (
                <tr key={v.id} className="border-b border-line align-top last:border-b-0 hover:bg-surface-2">
                  <td className="px-5 py-3 font-medium">{api.VERIFICATION_LABEL[v.kind]}</td>
                  <td className="px-3 py-3"><Badge size="sm" tone={ST_TONE[ST_CLS[v.status]] || 'neutral'} className={`vbadge ${ST_CLS[v.status] || ''}`}>{api.VERIFICATION_STATUS[v.status]}</Badge>{(v.summary?.reason || v.reviewNote) && <small className="text-muted"> {v.summary?.reason || v.reviewNote}</small>}{v.summary?.official_name && <small className="text-muted"> · {v.summary.official_name}</small>}</td>
                  <td className="px-3 py-3"><small className="text-muted">{v.source}</small></td>
                  <td className="whitespace-nowrap px-5 py-3"><small className="font-mono text-muted tnum">{fmtDateTime(v.checkedAt || v.createdAt)}</small></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
