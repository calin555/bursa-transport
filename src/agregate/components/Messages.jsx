import { useEffect, useRef, useState } from 'react';
import { Bell, MessageSquare, SendHorizontal } from 'lucide-react';
import { Button, Card, PageHeader, Textarea, cn } from '../../components/kit';
import { EmptyState, timeAgo } from '../../components/ui';
import * as api from '../api';
import { qtyText } from '../logic';
import { Back, Loaded, placeText, useAct, useAgg, useLoad } from './common';
import { AuthGate } from './Account';

export default function Messages() {
  const { session } = useAgg(); const q = useLoad(() => (session.loggedIn ? api.myThreads() : Promise.resolve([])), [session.uid]);
  return <AuthGate page><PageHeader title="Mesaje" /><Loaded q={q}>{(l) => !l.length ? <Card><EmptyState icon={MessageSquare} title="Nicio conversație">Conversațiile pornesc de la o cerere sau o ofertă.</EmptyState></Card> : <Card className="divide-y divide-line">{l.map((t) => <a key={t.request_id + t.provider_id} href={`#/mesaje/${t.request_id}/${t.provider_id}`} className="flex items-center gap-3 px-4 py-3.5 text-fg hover:bg-surface-2"><div className="min-w-0 flex-1"><p className="flex items-baseline justify-between gap-3"><b className="truncate font-semibold">{t.with}</b><span className="shrink-0 text-[12px] text-muted">{timeAgo(t.at)}</span></p><p className="text-[12.5px] text-muted">{t.title}</p><p className={cn('mt-0.5 truncate text-[13.5px]', t.unread ? 'font-semibold text-fg' : 'text-fg-2')}>{t.last}</p></div>{t.unread > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1 text-[11px] font-semibold text-white">{t.unread}<span className="sr-only"> necitite</span></span>}</a>)}</Card>}</Loaded></AuthGate>;
}

export function Thread({ r, p }) {
  const { session, reload: reloadMe } = useAgg();
  const q = useLoad(() => (session.loggedIn ? api.getMessages(r, p) : Promise.resolve(null)), [r, p, session.uid]);
  const [text, setText] = useState(''); const [act, busy] = useAct(); const end = useRef(null);
  const n = q.data?.messages.length || 0, { reload } = q;
  useEffect(() => { const t = setInterval(() => { if (document.visibilityState === 'visible') reload(); }, 8000); return () => clearInterval(t); }, [reload]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); if (n) reloadMe(); }, [n, reloadMe]);
  const send = async (e) => { e.preventDefault(); if (text.trim() && await act('s', () => api.sendMessage(r, p, text))) { setText(''); reload(); } };
  return (
    <AuthGate page>
      <div className="mx-auto max-w-2xl"><Back to="mesaje">Mesaje</Back>
        <Loaded q={q}>{(d) => d && (
          <Card className="flex h-[calc(100dvh-230px)] min-h-96 flex-col">
            <a href={'#/cerere/' + r} className="border-b border-line px-4 py-3 text-fg hover:bg-surface-2"><b className="font-display text-[16px] font-semibold">{d.with}</b><span className="block text-[13px] text-muted">{d.request.category_name}, {qtyText(d.request.qty, d.request.unit)}, {placeText(d.request.county, d.request.locality)}</span></a>
            <div className="flex flex-1 flex-col gap-2 overflow-y-auto p-4" role="log" aria-label="Mesaje">
              {!n && <p className="m-auto max-w-xs text-center text-[13.5px] text-muted">Întreabă despre material, acces sau preț. Un preț nou devine valabil doar când oferta este actualizată.</p>}
              {d.messages.map((m) => <div key={m.id} className={cn('max-w-[82%] rounded-2xl px-3.5 py-2 text-[14.5px]', m.mine ? 'self-end bg-navy text-white' : 'self-start bg-surface-3')}><p className="whitespace-pre-line break-words">{m.body}</p><span className={cn('mt-0.5 block text-right text-[11px]', m.mine ? 'text-white/65' : 'text-muted')}>{timeAgo(m.at)}</span></div>)}<div ref={end} />
            </div>
            <form className="flex items-end gap-2 border-t border-line p-3" onSubmit={send}><Textarea aria-label="Mesaj" rows={1} className="max-h-32 min-h-11" maxLength={1500} placeholder="Scrie un mesaj" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer: fine)').matches) send(e); }} /><Button type="submit" variant="primary" size="icon" className="size-11" aria-label="Trimite" disabled={!!busy || !text.trim()}><SendHorizontal /></Button></form>
          </Card>)}</Loaded></div>
    </AuthGate>
  );
}

export function Notifications() {
  const { session, reload } = useAgg(); const q = useLoad(() => (session.loggedIn ? api.myNotifications() : Promise.resolve([])), [session.uid]);
  const n = q.data?.filter((x) => !x.read).length || 0;
  useEffect(() => { if (n) api.readNotifications().then(reload, () => {}); }, [n, reload]);
  return <AuthGate page><div className="mx-auto max-w-2xl"><PageHeader title="Notificări" actions={<Button as="a" href="#/cont">Alege ce primești</Button>} /><Loaded q={q}>{(l) => !l.length ? <Card><EmptyState icon={Bell} title="Nicio notificare" /></Card> : <Card className="divide-y divide-line">{l.map((x) => <a key={x.id} href={x.link || '#/notificari'} className={cn('block px-4 py-3.5 text-fg hover:bg-surface-2', !x.read && 'border-l-[3px] border-l-brand')}><p className="flex justify-between gap-3"><b className="font-semibold">{x.title}</b><span className="shrink-0 text-[12px] text-muted">{timeAgo(x.at)}</span></p>{x.body && <p className="mt-0.5 text-[13.5px] text-fg-2">{x.body}</p>}</a>)}</Card>}</Loaded></div></AuthGate>;
}
