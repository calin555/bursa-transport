// CargoExtra – urmărirea coletului de către destinatar printr-un link securizat (fără cont).
// Afișează doar statusul, orașele, termenul și PIN-ul de livrare; fără nume, telefoane sau poziția șoferului.
import { useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import * as api from '../../data/api';
import { EmptyState, Skeleton } from '../ui';
import { OrderStatus, fmtDate, fmtDT } from './bits';
import { TIMELINE, orderStatusLabel } from '../../data/extra/status';

export default function ExtraTrack({ token }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!/^[0-9a-f]{32}$/i.test(String(token || ''))) { setErr('Link de urmărire invalid.'); return; }
    api.extraTrack(token).then((r) => (r ? setD(r) : setErr('Link de urmărire invalid sau expirat.'))).catch((e) => setErr(e.message));
  }, [token]);
  if (err) return <div className="card narrow"><EmptyState icon={Package} title={err} /></div>;
  if (!d) return <div className="card narrow"><Skeleton rows={4} /></div>;
  const step = TIMELINE.indexOf(d.status);
  return (
    <div className="card narrow">
      <div className="card-head"><h2>Colet {d.code}</h2><span className="right"><OrderStatus s={d.status} /></span></div>
      <p><b>{d.fromCity || 'nespecificat'} → {d.toCity || 'nespecificat'}</b> · termen {fmtDate(d.deliverBy)}</p>
      {step >= 0 && <ol className="cx-timeline">{TIMELINE.map((s, i) => <li key={s} className={i < step ? 'done' : i === step ? 'now' : ''}>{orderStatusLabel(s)}</li>)}</ol>}
      {d.deliveryPin && d.status !== 'livrat' && d.status !== 'anulat' && (
        <div className="alert info-alert"><span>PIN de livrare: <b className="cx-pin">{d.deliveryPin}</b><br />Spune-l șoferului <b>doar</b> când primești coletul. Nu îl comunica altcuiva.</span></div>
      )}
      {(d.events || []).length > 0 && <ul className="small">{d.events.map((e, i) => <li key={i}>{fmtDT(e.at)} – {orderStatusLabel(e.toStatus)}</li>)}</ul>}
      <p className="hint">Poziția șoferului nu este publică. Pentru întrebări, contactează expeditorul.</p>
    </div>
  );
}
