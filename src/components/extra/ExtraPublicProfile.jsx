// CargoExtra – profilul public al unui șofer (#/extra/utilizator/<userId>). Doar pentru utilizatori autentificați.
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, BadgeCheck, Copy, MessageCircle, Package, Star } from 'lucide-react';
import * as api from '../../data/api';
import { EmptyState, Skeleton } from '../ui';
import { Thread } from './ExtraParcel';
import { nav, parcelLabel } from './bits';
import { languageFlag, languageLabel, roleLabel } from '../../data/extra/constants';

const OPEN = ['publicat', 'oferta_primita'];

export default function ExtraPublicProfile({ userId, session, act, say, go }) {
  const [p, setP] = useState(undefined); // undefined = se încarcă, null = inexistent
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    setP(undefined); setErr('');
    api.extraPublicProfile(userId).then((r) => { if (live) setP(r || null); }).catch((e) => { if (live) { setErr(e.message); setP(null); } });
    return () => { live = false; };
  }, [userId]);
  const mine = useMemo(() => (act?.parcels || []).filter((x) => (x.senderUser == null || x.senderUser === session.uid) && OPEN.includes(x.status)), [act, session.uid]);
  const [pid, setPid] = useState('');
  const [chat, setChat] = useState(false);
  const parcelId = mine.some((x) => x.id === pid) ? pid : mine[0]?.id || '';

  if (p === undefined) return <div className="card narrow"><Skeleton rows={6} /></div>;
  if (!p) return <div className="card narrow"><EmptyState icon={Package} title={err || 'Profilul nu a fost găsit'} action={<button className="btn" onClick={() => nav('')}>Înapoi la CargoExtra</button>} /></div>;

  const name = p.displayName || 'nespecificat';
  const langs = Array.isArray(p.languages) ? p.languages : [];
  const isMe = p.userId === session.uid || userId === session.uid;
  const copyCode = () => navigator.clipboard?.writeText(p.code).then(() => say('Cod copiat', 'ok'), () => say('Nu am putut copia', 'err'));
  const rating = p.ratingAvg != null && +p.ratingCount > 0 ? Number(p.ratingAvg).toFixed(1).replace('.', ',') : '—';

  return (
    <div className="cx-pp">
      <button className="link cx-pp-back" onClick={() => history.back()}><ArrowLeft className="ico-sm" aria-hidden /> Înapoi</button>
      <section className="card cx-pp-card">
        <div className="cx-pp-band" aria-hidden />
        <div className="cx-pp-head">
          <span className="cx-pp-avatar" aria-hidden>{name.trim().charAt(0).toUpperCase() || '?'}</span>
          <h1>{name}</h1>
          <p className="muted">{roleLabel(p.role)} · Din {p.memberSince ?? 'nespecificat'}</p>
          {p.verified
            ? <span className="cx-pp-ver ok"><BadgeCheck className="ico-sm" aria-hidden /> Verificat</span>
            : <span className="cx-pp-ver">Neverificat</span>}
        </div>
        <div className="cx-pp-stats">
          <div><b>{p.deliveredAsDriver ?? 0}</b><span>Curse livrate</span></div>
          <div><b>{rating}{rating !== '—' && <Star className="ico-sm" aria-hidden />}</b><span>Rating</span></div>
          <div><b>{p.ratingCount ?? 0}</b><span>Recenzii</span></div>
        </div>
      </section>

      <section className="card">
        <h2>Despre</h2>
        <dl className="cx-pp-about">
          <div><dt>Cod</dt><dd>{p.code ? <><b>{p.code}</b> <button type="button" className="btn small" onClick={copyCode} aria-label="Copiază codul"><Copy className="ico-sm" aria-hidden /> Copiază</button></> : 'nespecificat'}</dd></div>
          <div><dt>Limbi vorbite</dt><dd>{langs.length ? <span className="cx-pp-chips">{langs.map((c) => <span key={c} className="cx-pp-chip"><span aria-hidden>{languageFlag(c)}</span> {languageLabel(c)}</span>)}</span> : 'nespecificat'}</dd></div>
          <div><dt>Tip</dt><dd>{p.kind === 'firma' ? 'Firmă' : p.kind === 'persoana' ? 'Persoană fizică' : 'nespecificat'}</dd></div>
          <div><dt>Trasee active</dt><dd>{p.activeRoutes ?? 0}</dd></div>
        </dl>
      </section>

      {!isMe && (
        <section className="card cx-pp-cta">
          {mine.length ? (
            <>
              {mine.length > 1 && (
                <label className="field"><span className="field-label">Despre care colet îi scrii?</span>
                  <select value={parcelId} onChange={(e) => { setPid(e.target.value); setChat(false); }}>{mine.map((x) => <option key={x.id} value={x.id}>{parcelLabel(x)}{x.code ? ` · ${x.code}` : ''}</option>)}</select></label>
              )}
              {!chat && <button className="btn primary cx-pp-msg" onClick={() => setChat(true)}><MessageCircle className="ico-sm" aria-hidden /> Mesaj</button>}
              {chat && parcelId && <Thread key={parcelId + userId} parcelId={parcelId} driver={userId} session={session} say={say} />}
            </>
          ) : (
            <>
              <p className="muted small">Ca să scrii unui șofer, ai nevoie de un colet publicat.</p>
              <button className="btn primary cx-pp-msg" onClick={() => go('extra', 'colet-nou')}><Package className="ico-sm" aria-hidden /> Trimite un colet</button>
            </>
          )}
        </section>
      )}
    </div>
  );
}
