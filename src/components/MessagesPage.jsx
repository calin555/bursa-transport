import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Building2, Info, Lock, LogIn, MessagesSquare, Send, ShieldAlert } from 'lucide-react';
import * as api from '../data/api';
import { EmptyState, RouteText, Skeleton, fmtDateTime, timeAgo } from './ui';
import { openOnClick } from '../utils';
import { placeLabel } from '../data/constants';
import { Badge, Button, Card, PageHeader, Segmented, cn } from './kit';

const MAX = 2000;
const loadLabel = (l, loadId) => (l ? <RouteText from={placeLabel(l.fromCity, l.fromPostalCode)} fromC={l.fromCountry} to={placeLabel(l.toCity, l.toPostalCode)} toC={l.toCountry} /> : loadId ? <span className="text-[12.5px] text-muted">Încărcare #{String(loadId).slice(0, 6)}</span> : null);

// Mesaje = conversații private între firme (legate de o încărcare) + întrebările publice de pe curse (Q&A existent)
export default function MessagesPage({ items, session, companies, go, param, dmTick = 0, onRead }) {
  const [tab, setTab] = useState(param === 'intrebari' ? 'qa' : 'dm');
  if (!session.loggedIn) {
    return <Wrap><Card as="div"><EmptyState icon={LogIn} title="Intră în cont ca să vezi mesajele" action={<Button variant="primary" className="btn primary" onClick={() => go('account')}>Intră în cont</Button>} /></Card></Wrap>;
  }
  if (!session.companyId) {
    return <Wrap><Card as="div"><EmptyState icon={MessagesSquare} title="Înregistrează-ți firma" action={<Button variant="primary" className="btn primary" onClick={() => go('account')}>Înregistrează firma</Button>}>Mesajele sunt legate de firmă și de încărcări.</EmptyState></Card></Wrap>;
  }
  return (
    <Wrap>
      <Segmented className={cn('tabs mb-4 w-full sm:w-auto', param && param !== 'intrebari' && tab === 'dm' && 'max-lg:hidden')} value={tab} onChange={setTab} aria-label="Tip mesaje"
        options={[['dm', 'Conversații private'], ['qa', 'Întrebări pe curse']]} />
      {tab === 'dm'
        ? <PrivateChats items={items} session={session} companies={companies} go={go} param={param && param !== 'intrebari' ? param : null} dmTick={dmTick} onRead={onRead} />
        : <LoadQA items={items} session={session} companies={companies} go={go} />}
    </Wrap>
  );
}

function Wrap({ children }) {
  return (
    <section className="messages-page animate-fade-up">
      <PageHeader className="mb-4" title="Mesaje" sub="Conversații private cu firmele cu care lucrezi și întrebările de pe încărcări." />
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
    <div className={cn('dm-layout grid gap-4 lg:h-[calc(100dvh-230px)] lg:min-h-[520px] lg:grid-cols-[minmax(300px,360px)_1fr]', param && 'has-active')}>
      <Card as="div" className={cn('dm-list flex min-h-0 flex-col overflow-hidden', param && 'max-lg:hidden')} aria-label="Conversații">
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
          {convs == null ? <div className="p-3"><Skeleton rows={4} /></div>
            : convs.length === 0 ? (
              <EmptyState icon={MessagesSquare} title="Nicio conversație privată">
                {session.canBid ? 'Deschide o încărcare activă și apasă „Mesaj privat către expeditor”, sau deschide una dintre încărcările tale și apasă „Mesaj” la oferta unui transportator.' : 'Deschide una dintre încărcările tale și apasă „Mesaj” la oferta unui transportator.'}
              </EmptyState>
            ) : (
              <div className="conv divide-y divide-line" role="list">
                {convs.map((c) => {
                  const l = byId[c.loadId];
                  const sel = c.id === param;
                  return (
                    <div key={c.id} role="listitem" className={cn('conv-item relative flex min-h-[72px] cursor-pointer items-center gap-3 px-4 py-3 outline-none transition-colors hover:bg-surface-2 focus-visible:bg-surface-2', sel && 'active bg-brand-soft hover:bg-brand-soft', c.unread && 'unread')} data-conv={c.id}
                      tabIndex={0} onClick={() => openConv(c.id)} onKeyDown={(e) => e.key === 'Enter' && openConv(c.id)} aria-current={c.id === param ? 'true' : undefined}>
                      {sel && <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-brand" />}
                      <Avatar name={c.counterpartName} />
                      <div className="grid min-w-0 flex-1 gap-0.5">
                        <span className="flex items-center gap-2"><b className={cn('truncate text-[14px]', c.unread ? 'font-semibold text-fg' : 'font-medium text-fg')}>{c.counterpartName || 'Firmă'}</b>{c.counterpartBlocked && <Badge tone="bad" size="sm">blocată</Badge>}</span>
                        <span className="truncate text-[12px] text-muted">{loadLabel(l, c.loadId)}</span>
                        <span className={cn('truncate text-[13px]', c.unread ? 'text-fg-2' : 'text-muted')}>{c.lastText ? <>{c.lastSender === session.companyId ? 'Tu: ' : ''}{c.lastText}</> : <i>Niciun mesaj încă</i>}</span>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1.5 self-start pt-0.5 text-[11.5px] text-muted">{timeAgo(c.lastAt)}{c.unread ? <span className="unread-pill grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1.5 font-mono text-[11px] font-semibold text-white tnum">{c.unread}<span className="sr-only"> necitite</span></span> : null}</div>
                    </div>
                  );
                })}
              </div>
            )}
        </div>
        {err && <div className="alert error-alert m-3 rounded-[10px] border border-bad/25 bg-bad-soft px-3 py-2.5 text-[13px] text-bad">{err}</div>}
      </Card>
      <div className={cn('dm-thread-wrap min-h-0 min-w-0', !param && 'max-lg:hidden')}>
        {param ? (
          convs == null ? <Card as="div" className="p-4"><Skeleton rows={6} /></Card>
            : active ? <Thread key={active.id} conv={active} l={byId[active.loadId]} session={session} companies={companies} go={go} dmTick={dmTick} onRead={() => { loadConvs(); onRead?.(); }} onSent={loadConvs} />
            : <Card as="div"><EmptyState icon={Lock} title="Conversație indisponibilă">Conversația nu există sau firma ta nu participă la ea.</EmptyState></Card>
        ) : (
          <Card as="div" className="dm-empty grid h-full place-items-center"><EmptyState icon={MessagesSquare} title="Alege o conversație">Mesajele sunt vizibile doar firmelor din conversație.</EmptyState></Card>
        )}
      </div>
    </div>
  );
}

function Avatar({ name, className }) {
  return <span className={cn('avatar-sm grid size-10 shrink-0 place-items-center rounded-full bg-midnight font-display text-[13px] font-semibold text-orange', className)} aria-hidden>{initials(name)}</span>;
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
    <Card as="div" className="dm-thread flex min-h-[calc(100dvh-190px)] flex-col overflow-hidden lg:h-full lg:min-h-0">
      <div className="dm-head flex items-center gap-3 border-b border-line px-3 py-3 sm:px-4">
        <Button variant="ghost" size="icon-sm" className="dm-back lg:hidden" onClick={() => go('messages')} aria-label="Înapoi la conversații"><ArrowLeft aria-hidden /></Button>
        <Avatar name={conv.counterpartName} />
        <div className="min-w-0 flex-1">
          <button type="button" className="link block max-w-full truncate text-left font-display text-[15px] font-semibold hover:text-brand-fg" onClick={() => go('company', conv.counterpartId)}>{conv.counterpartName || other?.name || 'Firmă'}</button>
          {conv.loadId && <button type="button" className="link block max-w-full truncate text-left text-[12.5px] text-muted hover:text-fg" onClick={() => go('load', conv.loadId)}>{loadLabel(l, conv.loadId)}</button>}
        </div>
        <Button size="sm" onClick={() => go('company', conv.counterpartId)}><Building2 aria-hidden /> <span className="hide-sm max-sm:hidden">Profil firmă</span></Button>
      </div>
      <div className={cn('dm-notice flex items-start gap-2 border-b px-4 py-2.5 text-[12.5px] leading-snug', awarded ? 'ok border-ok/20 bg-ok-soft text-ok' : 'border-warn/20 bg-warn-soft text-fg-2')} role="note">
        {awarded ? <><Info className="mt-0.5 size-4 shrink-0" aria-hidden /> <span>Cursa este atribuită între voi: datele de contact sunt pe pagina încărcării.</span></>
          : <><ShieldAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden /> <span>Telefonul și emailul rămân ascunse până la atribuirea cursei și nu sunt trimise automat în mesaje. Nu le scrie în conversație înainte de atribuire.</span></>}
      </div>
      <div className="dm-msgs scroll-thin flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto bg-bg-2 px-3 py-4 sm:px-5" aria-live="polite" aria-label="Mesaje">
        {msgs == null ? <Skeleton rows={4} />
          : msgs.length === 0 ? <p className="my-6 text-center text-[13px] text-muted">Niciun mesaj încă. Scrie primul mesaj.</p>
          : msgs.map((m, i) => {
            const mine = m.companyId === me;
            const day = new Date(m.createdAt).toDateString();
            const newDay = i === 0 || new Date(msgs[i - 1].createdAt).toDateString() !== day;
            return (
              <div key={m.id} className="dm-row-wrap grid gap-1">
                {newDay && <div className="dm-day my-2 text-center"><span className="rounded-full bg-surface-3 px-3 py-1 font-mono text-[11px] uppercase tracking-[.06em] text-muted">{new Date(m.createdAt).toLocaleDateString('ro-RO', { day: 'numeric', month: 'long', year: 'numeric' })}</span></div>}
                <div className={cn('dm-row flex', mine ? 'mine justify-end' : 'justify-start')} data-testid="dm-message">
                  <div className={cn('dm-bubble max-w-[82%] rounded-2xl px-3.5 py-2 shadow-[0_1px_2px_rgb(2_6_23/.06)] sm:max-w-[68%]', mine ? 'rounded-br-md bg-brand text-white' : 'rounded-bl-md border border-line bg-surface text-fg')}>
                    <p className="whitespace-pre-wrap break-words text-[14px] leading-relaxed">{m.text}</p>
                    <time className={cn('mt-0.5 block text-right font-mono text-[10.5px] tnum', mine ? 'text-white/70' : 'text-faint')} dateTime={m.createdAt} title={fmtDateTime(m.createdAt)}>{new Date(m.createdAt).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' })}</time>
                  </div>
                </div>
              </div>
            );
          })}
        <div ref={endRef} />
      </div>
      {conv.counterpartBlocked ? <div className="alert error-alert m-3 rounded-[10px] border border-bad/25 bg-bad-soft px-3 py-2.5 text-[13px] text-bad">Firma este blocată temporar de administrator; nu îi poți trimite mesaje.</div>
        : session.blocked ? <div className="alert error-alert m-3 rounded-[10px] border border-bad/25 bg-bad-soft px-3 py-2.5 text-[13px] text-bad">Firma ta este blocată temporar; nu poți trimite mesaje.</div>
        : (
          <form className="dm-compose grid grid-cols-[1fr_auto] items-end gap-2 border-t border-line bg-surface p-3 max-lg:sticky max-lg:bottom-[76px] max-lg:z-20" onSubmit={send}>
            <label className="sr-only" htmlFor="dm-text">Mesaj</label>
            <textarea id="dm-text" name="dm-text" rows={2} maxLength={MAX} placeholder="Scrie un mesaj…" value={text} onChange={(e) => setText(e.target.value)}
              className="min-h-11 w-full resize-none rounded-xl border border-line-2 bg-surface-2 px-3.5 py-2.5 text-[14px] text-fg outline-none transition-[border-color,box-shadow] placeholder:text-faint focus:border-brand focus:ring-4 focus:ring-brand/15"
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
            <Button type="submit" variant="primary" size="lg" className="btn primary h-11 max-sm:px-3.5" disabled={busy || !text.trim()} aria-label="Trimite mesajul"><Send aria-hidden /> <span className="hide-sm max-sm:hidden">Trimite</span></Button>
            <div className="dm-compose-foot col-span-2 flex justify-between text-[11.5px] text-muted"><span className="max-sm:hidden">Enter trimite · Shift+Enter rând nou</span><span className="font-mono tnum sm:ml-auto">{text.length}/{MAX}</span></div>
            {err && <div className="alert error-alert col-span-full rounded-[10px] border border-bad/25 bg-bad-soft px-3 py-2.5 text-[13px] text-bad">{err}</div>}
          </form>
        )}
    </Card>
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
    <Card as="div" className="overflow-hidden">
      <p className="border-b border-line px-4 py-3 text-[13px] text-muted">Întrebările de pe pagina unei încărcări sunt vizibile tuturor firmelor înregistrate.</p>
      {convs == null ? <div className="p-3"><Skeleton rows={4} /></div>
        : convs.length === 0 ? <EmptyState icon={MessagesSquare} title="Nicio întrebare">Când pui o întrebare la o încărcare sau primești una, apare aici.</EmptyState>
        : (
          <div className="conv divide-y divide-line">
            {convs.map(({ l, list }) => (
              <div key={l.id} className="conv-item flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2" role="button" {...openOnClick(() => go('load', l.id))}>
                <div className="grid min-w-0 flex-1 gap-1">
                  <RouteText from={placeLabel(l.fromCity, l.fromPostalCode)} fromC={l.fromCountry} to={placeLabel(l.toCity, l.toPostalCode)} toC={l.toCountry} />
                  <span className="truncate text-[13px] text-muted"><b className="font-medium text-fg-2">{companies[list[0].companyId]?.name || 'Firmă'}:</b> {list[0].text}</span>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1 text-[11.5px] text-muted">{timeAgo(list[0].createdAt)}<Badge size="sm">{list.length} mesaje</Badge></div>
              </div>
            ))}
          </div>
        )}
    </Card>
  );
}
