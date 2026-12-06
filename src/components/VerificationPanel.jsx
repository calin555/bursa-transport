import { useEffect, useState } from 'react';
import * as api from '../data/api';
import { fmtDateTime } from './ui';

const MANUAL = [
  ['arr_license', 'Licență transport (ARR / comunitară)', [['number', 'Număr licență'], ['valid_until', 'Valabilă până la', 'date']], 'Copie licență / certificat ARR'],
  ['cmr_insurance', 'Asigurare CMR', [['insurer', 'Asigurător'], ['policy', 'Nr. poliță'], ['limit_eur', 'Limită (EUR)', 'number'], ['valid_until', 'Valabilă până la', 'date']], 'Polița CMR'],
  ['representation_right', 'Drept de reprezentare', [['role', 'Calitate (administrator / împuternicit)'], ['document_date', 'Data documentului', 'date']], 'Certificat constatator ONRC sau împuternicire semnată'],
  ['representative_id', 'Reprezentant legal', [['name', 'Nume reprezentant'], ['role', 'Calitate (ex. administrator)']], 'Act de identitate + document care arată calitatea (ex. certificat ONRC)'],
];
const ST_CLS = { verified: 'ok', failed: 'no', rejected: 'no', expired: 'no', unavailable: 'warn', manual_review: 'warn', pending: 'warn' };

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
    <div className="card verif-panel">
      <h2>Verifică firma</h2>
      <p className="hint">Insigna „verificat” apare doar după o verificare reală. CUI-ul și codul de TVA se verifică automat în sursele oficiale gratuite (ANAF, VIES – Comisia Europeană); rezultatul brut, sursa și ora se păstrează. Celelalte se verifică pe baza documentului, de către un administrator.</p>
      <div className="head-btns">
        {(company.vatCountry || 'RO') === 'RO' && <button className="btn" disabled={!!busy || !company.cui} onClick={() => auto('cui_anaf')}>{busy === 'cui_anaf' ? 'Se verifică la ANAF…' : 'Verifică CUI la ANAF'}</button>}
        <button className="btn" disabled={!!busy || !company.cui} onClick={() => auto('vies')}>{busy === 'vies' ? 'Se verifică în VIES…' : 'Verifică TVA în VIES'}</button>
      </div>
      {!company.cui && <p className="hint">Firma nu are CUI declarat. Contactează administratorul pentru a-l adăuga.</p>}
      <div className="head-btns">
        {MANUAL.filter(([k]) => company.type !== 'shipper' || !['arr_license', 'cmr_insurance'].includes(k)).map((m) => (
          <button key={m[0]} className={`btn small${form?.[0] === m[0] ? ' primary' : ''}`} onClick={() => setForm(form?.[0] === m[0] ? null : m)}>{m[1]}</button>
        ))}
      </div>
      {form && (
        <form className="form-grid verif-form" onSubmit={submitManual}>
          <b>{form[1]}</b>
          {form[2].map(([k, label, type]) => <label key={k}>{label}<input name={k} type={type || 'text'} required={k !== 'bank'} /></label>)}
          <label>{form[3]} (PDF / JPG / PNG, max. 10 MB)<input name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required /></label>
          <p className="hint">Documentul se păstrează privat (vizibil doar firmei tale și administratorilor).</p>
          <button className="btn primary" disabled={!!busy}>{busy ? 'Se trimite…' : 'Trimite spre verificare'}</button>
        </form>
      )}
      {list.length > 0 && (
        <table className="verif-table">
          <thead><tr><th>Ce</th><th>Rezultat</th><th>Sursă</th><th>Când</th></tr></thead>
          <tbody>
            {list.map((v) => (
              <tr key={v.id}>
                <td>{api.VERIFICATION_LABEL[v.kind]}</td>
                <td><span className={`vbadge ${ST_CLS[v.status] || ''}`}>{api.VERIFICATION_STATUS[v.status]}</span>{(v.summary?.reason || v.reviewNote) && <small className="muted"> {v.summary?.reason || v.reviewNote}</small>}{v.summary?.official_name && <small className="muted"> · {v.summary.official_name}</small>}</td>
                <td><small>{v.source}</small></td>
                <td><small>{fmtDateTime(v.checkedAt || v.createdAt)}</small></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
