import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Building2, Info, Lock, LogIn, MessagesSquare, Send, ShieldAlert } from 'lucide-react';
import * as api from '../data/api';
import { EmptyState, RouteText, Skeleton, fmtDateTime, timeAgo } from './ui';
import { openOnClick } from '../utils';
import { placeLabel } from '../data/constants';

const MAX = 2000;
const loadLabel = (l, loadId) => (l ? <RouteText from={placeLabel(l.fromCity, l.fromPostalCode)} fromC={l.fromCountry} to={placeLabel(l.toCity, l.toPostalCode)} toC={l.toCountry} /> : loadId ? <span className="muted small">Încărcare #{String(loadId).slice(0, 6)}</span> : null);

// Mesaje = conversații private între firme (legate de o încărcare) + întrebările publice de pe curse (Q&A existent)
export default function MessagesPage({ items, session, companies, go, param, dmTick = 0, onRead }) {
  const [tab, setTab] = useState(param === 'intrebari' ? 'qa' : 'dm');
  if (!session.loggedIn) {
    return <Wrap><div className="card flush"><EmptyState icon={LogIn} title="Intră în cont ca să vezi mesajele" action={<button className="btn primary" onClick={() => go('account')}>Intră în cont</button>} /></div></Wrap>;
  }
  if (!session.companyId) {
    return <Wrap><div className="card flush"><EmptyState icon={MessagesSquare} title="Înregistrează-ți firma" action={<button className="btn primary" onClick={() => go('account')}>Înregistrează firma</button>}>Mesajele sunt legate de firmă și de încărcări.</EmptyState></div></Wrap>;
  }
  return (
    <Wrap>
      <div className="tabs" role="tablist" aria-label="Tip mesaje">
        <button role="tab" aria-selected={tab === 'dm'} className={tab === 'dm' ? 'on' : ''} onClick={() => setTab('dm')}>Conversații private</button>
        <button role="tab" aria-selected={tab === 'qa'} className={tab === 'qa' ? 'on' : ''} onClick={() => setTab('qa')}>Întrebări pe curse</button>
      </div>
      {tab === 'dm'
        ? <PrivateChats items={items} session={session} companies={companies} go={go} param={param && param !== 'intrebari' ? param : null} dmTick={dmTick} onRead={onRead} />
        : <LoadQA items={items} session={session} companies={companies} go={go} />}
    </Wrap>
  );
}

function Wrap({ children }) {
  return (
    <section className="fade-in messages-page">
      <div className="page-head"><div><h1>Mesaje</h1><p className="muted small">Conversații private cu firmele cu care lucrezi și întrebările de pe încărcări.</p></div></div>
      {children}
    </section>
  );
}

// ---------------- conversații private ----------------
function PrivateChats({ items, session, companies, go, param, dmTick, onRead }) {
  const [convs, setConvs] = useState(null);
  const [err, setErr] = useState('');
  const byId = useMemo(() => Object.fromEntries(items.map((l) => [l.id, l])), [items]);
  const active = param ? (convs || []).find((c) => c.id === param) : null;

  const loadConvs = useCallback(() => api.listConversations().then((c) => { setConvs(c); setErr(''); }).catch((e) => { setErr(e.message); setConvs((x) => x || []); }), []);
  useEffect(() => { loadConvs(); }, [loadConvs, dmTick]);
  // rezervă: dacă Realtime e întrerupt, reîmprospătăm periodic cât timp pagina e vizibilă
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') loadConvs(); }, 30000);
    return () => clearInterval(t);
  }, [loadConvs]);

  const openConv = (id) => go('messages', id);
  return (
    <div className={`dm-layout${param ? ' has-active' : ''}`}>
      <div className="card flush dm-list" aria-label="Conversații">
        {convs == null ? <div style={{ padding: 12 }}><Skeleton rows={4} /></div>
          : convs.length === 0 ? (
            <EmptyState icon={MessagesSquare} title="Nicio conversație privată">
              {session.canBid ? 'Deschide o încărcare activă și apasă „Mesaj privat către expeditor”, sau deschide una dintre încărcările tale și apasă „Mesaj” la oferta unui transportator.' : 'Deschide una dintre încărcările tale și apasă „Mesaj” la oferta unui transportator.'}
            </EmptyState>
          ) : (
            <div className="conv" role="list">
              {convs.map((c) => {
                const l = byId[c.loadId];
                return (
                  <div key={c.id} role="listitem" className={`conv-item${c.id === param ? ' active' : ''}${c.unread ? ' unread' : ''}`} data-conv={c.id}
                    tabIndex={0} onClick={() => openConv(c.id)} onKeyDown={(e) => e.key === 'Enter' && openConv(c.id)} aria-current={c.id === param ? 'true' : undefined}>
                    <span className="avatar-sm" aria-hidden>{initials(c.counterpartName)}</span>
                    <div className="grow" style={{ display: 'grid', gap: 2, minWidth: 0 }}>
                      <span className="conv-name"><b>{c.counterpartName || 'Firmă'}</b>{c.counterpartBlocked && <span className="badge">blocată</span>}</span>
                      <span className="conv-load">{loadLabel(l, c.loadId)}</span>
                      <span className="last">{c.lastText ? <>{c.lastSender === session.companyId ? 'Tu: ' : ''}{c.lastText}</> : <i>Niciun mesaj încă</i>}</span>
                    </div>
                    <div className="conv-meta small muted">{timeAgo(c.lastAt)}{c.unread ? <span className="unread-pill">{c.unread}<span className="sr-only"> necitite</span></span> : null}</div>
                  </div>
                );
              })}
            </div>
          )}
        {err && <div className="alert error-alert" style={{ margin: 12 }}>{err}</div>}
      </div>
      <div className="dm-thread-wrap">
        {param ? (
          convs == null ? <div className="card"><Skeleton rows={6} /></div>
            : active ? <Thread key={active.id} conv={active} l={byId[active.loadId]} session={session} companies={companies} go={go} dmTick={dmTick} onRead={() => { loadConvs(); onRead?.(); }} onSent={loadConvs} />
            : <div className="card"><EmptyState icon={Lock} title="Conversație indisponibilă">Conversația nu există sau firma ta nu participă la ea.</EmptyState></div>
        ) : (
          <div className="card dm-empty"><EmptyState icon={MessagesSquare} title="Alege o conversație">Mesajele sunt vizibile doar firmelor din conversație.</EmptyState></div>
        )}
      </div>
    </div>
  );
}

const initials = (n) => String(n || '?').replace(/^(SC|S\.C\.)\s+/i, '').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

function Thread({ conv, l, session, companies, go, dmTick, onRead, onSent }) {
  const [msgs, setMsgs] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const endRef = useRef(null);
  const me = session.companyId;
  const awarded = l && !['activ', 'anulat'].includes(l.status) && [l.shipperId, l.carrierId].includes(me) && [l.shipperId, l.carrierId].includes(conv.counterpartId);

  const load = useCallback(async () => {
    try {
      const m = await api.listDirectMessages(conv.id);
      setMsgs(m);
      await api.markConversationRead(conv.id);
      onRead?.();
    } catch (e) { setErr(e.message); setMsgs((x) => x || []); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conv.id]);
  useEffect(() => { load(); }, [load, dmTick]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [msgs]);

  const send = async (e) => {
    e?.preventDefault();
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true); setErr('');
    try {
      const m = await api.sendDirectMessage(conv.id, t);
      setText('');
      setMsgs((x) => (x || []).some((y) => y.id === m.id) ? x : [...(x || []), m]);
      onSent?.();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const other = companies[conv.counterpartId];
  return (
    <div className="card flush dm-thread">
      <div className="dm-head">
        <button className="btn ghost small dm-back" onClick={() => go('messages')} aria-label="Înapoi la conversații"><ArrowLeft className="ico-sm" aria-hidden /></button>
        <span className="avatar-sm" aria-hidden>{initials(conv.counterpartName)}</span>
        <div className="grow" style={{ minWidth: 0 }}>
          <button className="link" onClick={() => go('company', conv.counterpartId)}><b>{conv.counterpartName || other?.name || 'Firmă'}</b></button>
          {conv.loadId && <div className="small"><button className="link muted" onClick={() => go('load', conv.loadId)}>{loadLabel(l, conv.loadId)}</button></div>}
        </div>
        <button className="btn small" onClick={() => go('company', conv.counterpartId)}><Building2 className="ico-sm" aria-hidden /> <span className="hide-sm">Profil firmă</span></button>
      </div>
      <div className={`dm-notice${awarded ? ' ok' : ''}`} role="note">
        {awarded ? <><Info className="ico-sm" aria-hidden /> Cursa este atribuită între voi: datele de contact sunt pe pagina încărcării.</>
          : <><ShieldAlert className="ico-sm" aria-hidden /> Telefonul și emailul rămân ascunse până la atribuirea cursei și nu sunt trimise automat în mesaje. Nu le scrie în conversație înainte de atribuire.</>}
      </div>
      <div className="dm-msgs" aria-live="polite" aria-label="Mesaje">
        {msgs == null ? <Skeleton rows={4} />
          : msgs.length === 0 ? <p className="muted small" style={{ textAlign: 'center', margin: '24px 0' }}>Niciun mesaj încă. Scrie primul mesaj.</p>
          : msgs.map((m, i) => {
            const mine = m.companyId === me;
            const day = new Date(m.createdAt).toDateString();
            const newDay = i === 0 || new Date(msgs[i - 1].createdAt).toDateString() !== day;
            return (
              <div key={m.id} className="dm-row-wrap">
                {newDay && <div className="dm-day"><span>{new Date(m.createdAt).toLocaleDateString('ro-RO', { day: 'numeric', month: 'long', year: 'numeric' })}</span></div>}
                <div className={`dm-row${mine ? ' mine' : ''}`} data-testid="dm-message">
                  <div className="dm-bubble">
                    <p>{m.text}</p>
                    <time dateTime={m.createdAt} title={fmtDateTime(m.createdAt)}>{new Date(m.createdAt).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' })}</time>
                  </div>
                </div>
              </div>
            );
          })}
        <div ref={endRef} />
      </div>
      {conv.counterpartBlocked ? <div className="alert error-alert" style={{ margin: 12 }}>Firma este blocată temporar de administrator; nu îi poți trimite mesaje.</div>
        : session.blocked ? <div className="alert error-alert" style={{ margin: 12 }}>Firma ta este blocată temporar; nu poți trimite mesaje.</div>
        : (
          <form className="dm-compose" onSubmit={send}>
            <label className="sr-only" htmlFor="dm-text">Mesaj</label>
            <textarea id="dm-text" name="dm-text" rows={2} maxLength={MAX} placeholder="Scrie un mesaj…" value={text} onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
            <button className="btn primary" disabled={busy || !text.trim()} aria-label="Trimite mesajul"><Send className="ico-sm" aria-hidden /> <span className="hide-sm">Trimite</span></button>
            <div className="dm-compose-foot small muted"><span>Enter trimite · Shift+Enter rând nou</span><span>{text.length}/{MAX}</span></div>
            {err && <div className="alert error-alert" style={{ gridColumn: '1 / -1' }}>{err}</div>}
          </form>
        )}
    </div>
  );
}

// ---------------- întrebări publice pe curse (existent) ----------------
// Întrebările de pe încărcările mele, de pe cele la care am licitat/am câștigat sau unde am scris.
function LoadQA({ items, session, companies, go }) {
  const [msgs, setMsgs] = useState(null);
  const [bidLoads, setBidLoads] = useState(new Set());
  useEffect(() => {
    api.listRecentMessages(500).then(setMsgs).catch(() => setMsgs([]));
    if (session.canBid) api.listMyBids().then((b) => setBidLoads(new Set(b.map((x) => x.loadId)))).catch(() => {});
  }, [session.canBid, items]);

  const convs = useMemo(() => {
    if (!msgs) return null;
    const byId = Object.fromEntries(items.map((l) => [l.id, l]));
    const mineLoad = (l) => l && (l.shipperId === session.companyId || l.carrierId === session.companyId);
    const groups = new Map();
    for (const m of msgs) {
      const l = byId[m.loadId];
      const relevant = m.companyId === session.companyId || mineLoad(l) || bidLoads.has(m.loadId);
      if (!relevant || !l) continue;
      if (!groups.has(m.loadId)) groups.set(m.loadId, { l, list: [] });
      groups.get(m.loadId).list.push(m);
    }
    return [...groups.values()].sort((a, b) => Date.parse(b.list[0].createdAt) - Date.parse(a.list[0].createdAt));
  }, [msgs, items, session.companyId, bidLoads]);

  return (
    <div className="card flush">
      <p className="muted small" style={{ padding: '10px 14px 0', margin: 0 }}>Întrebările de pe pagina unei încărcări sunt vizibile tuturor firmelor înregistrate.</p>
      {convs == null ? <div style={{ padding: 12 }}><Skeleton rows={4} /></div>
        : convs.length === 0 ? <EmptyState icon={MessagesSquare} title="Nicio întrebare">Când pui o întrebare la o încărcare sau primești una, apare aici.</EmptyState>
        : (
          <div className="conv">
            {convs.map(({ l, list }) => (
              <div key={l.id} className="conv-item" role="button" {...openOnClick(() => go('load', l.id))}>
                <div className="grow" style={{ display: 'grid', gap: 3, minWidth: 0 }}>
                  <RouteText from={placeLabel(l.fromCity, l.fromPostalCode)} fromC={l.fromCountry} to={placeLabel(l.toCity, l.toPostalCode)} toC={l.toCountry} />
                  <span className="last"><b>{companies[list[0].companyId]?.name || 'Firmă'}:</b> {list[0].text}</span>
                </div>
                <div style={{ textAlign: 'right' }} className="small muted">{timeAgo(list[0].createdAt)}<br /><span className="badge">{list.length} mesaje</span></div>
              </div>
            ))}
          </div>
        )}
    </div>
  );
}
