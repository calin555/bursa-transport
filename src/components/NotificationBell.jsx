import { useEffect, useRef, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import * as api from '../data/api';
import { timeAgo } from './ui';

function openLink(go, link) {
  if (!link) return;
  const m = String(link).match(/^#\/incarcare\/([^/?#]+)/);
  if (m) { go('load', m[1]); return; }
  const ex = String(link).match(/^#\/extra(?:\/(.*))?$/);
  if (ex) { go('extra', ex[1] || null); return; }
  const act = String(link).match(/^#\/activare/);
  if (act) { go('activation'); return; }
  if (String(link).startsWith('#/')) {
    const [seg, param] = String(link).replace(/^#\/?/, '').split('/');
    const map = {
      panou: 'dashboard', incarcaturi: 'loads', marfuri: 'cargo', camioane: 'trucks', 'activitatea-mea': 'mine',
      incarcare: 'load', firma: 'company', cont: 'account', mesaje: 'messages', activare: 'activation',
    };
    go(map[seg] || 'dashboard', param || null);
  }
}

export default function NotificationBell({ session, go }) {
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState([]);
  const box = useRef(null);

  const load = () => { if (session?.loggedIn) api.listNotifications().then(setNotes).catch(() => {}); };

  useEffect(() => {
    if (!session?.loggedIn) { setNotes([]); return undefined; }
    load();
    const unsub = api.subscribeNotifications(() => load());
    const onVis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { unsub && unsub(); document.removeEventListener('visibilitychange', onVis); };
  }, [session?.loggedIn, session?.uid]); // eslint-disable-line react-hooks/exhaustive-deps -- load() citește starea curentă; reabonare doar la schimbarea contului

  useEffect(() => {
    if (!open) return undefined;
    const on = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', on);
    return () => document.removeEventListener('mousedown', on);
  }, [open]);

  if (!session?.loggedIn) return null;
  const unread = notes.filter((n) => !n.read_at).length;

  const openNote = async (n) => {
    setOpen(false);
    try { if (!n.read_at) await api.markNotificationRead(n.id); } catch { /* rămâne necitită */ }
    setNotes((list) => list.map((x) => (x.id === n.id ? { ...x, read_at: x.read_at || new Date().toISOString() } : x)));
    openLink(go, n.link);
  };

  const markAll = async () => {
    try { await api.markNotificationsRead(); } catch { /* ignore */ }
    setNotes((list) => list.map((n) => ({ ...n, read_at: n.read_at || new Date().toISOString() })));
  };

  return (
    <div className="notif-wrap relative" ref={box}>
      <button
        className="icon-btn notif-btn relative grid size-10 place-items-center rounded-[10px] border border-line-2 bg-surface text-fg-2 transition-colors hover:bg-surface-2 hover:text-fg"
        aria-label={unread ? `Notificări, ${unread} necitite` : 'Notificări'}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((v) => !v)}
      >
        <Bell className="size-[18px]" aria-hidden />
        {unread ? <span className="bn-badge absolute -right-1.5 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-brand px-1 font-mono text-[10.5px] font-semibold text-white ring-2 ring-bg">{unread > 99 ? '99+' : unread}</span> : null}
      </button>
      {open && (
        <div className="notif-drop absolute right-0 top-[calc(100%+8px)] z-50 w-[360px] max-w-[calc(100vw-24px)] origin-top-right overflow-hidden rounded-2xl border border-line bg-surface shadow-pop animate-fade-up max-sm:fixed max-sm:inset-x-3 max-sm:top-16 max-sm:w-auto" role="menu" aria-label="Notificări">
          <div className="notif-drop-head flex items-center justify-between border-b border-line px-4 py-3">
            <b className="font-display text-[15px]">Notificări</b>
            {unread > 0 && <button className="text-[12.5px] font-medium text-brand-fg hover:underline" onClick={markAll}>Marchează citite</button>}
          </div>
          {notes.length === 0 ? (
            <div className="grid place-items-center gap-2 px-4 py-10 text-center">
              <span className="grid size-10 place-items-center rounded-xl border border-line bg-surface-2 text-muted"><BellOff className="size-5" aria-hidden /></span>
              <p className="text-[13px] text-muted">Nu ai notificări.</p>
            </div>
          ) : (
            <ul className="notif-list max-h-[min(70vh,440px)] overflow-y-auto scroll-thin">
              {notes.map((n) => (
                <li key={n.id} className="border-b border-line last:border-b-0">
                  <button className={`notif-item${n.read_at ? '' : ' unread'} relative grid w-full gap-0.5 px-4 py-3 text-left transition-colors hover:bg-surface-2 ${n.read_at ? '' : 'bg-brand-soft/60'}`} onClick={() => openNote(n)}>
                    {!n.read_at && <span className="absolute left-1.5 top-4 size-1.5 rounded-full bg-brand" aria-hidden />}
                    <span className={`notif-title text-[13.5px] ${n.read_at ? 'font-medium text-fg-2' : 'font-semibold text-fg'}`}>{n.title}</span>
                    {n.body && <span className="notif-body line-clamp-2 text-[12.5px] text-muted">{n.body}</span>}
                    <span className="mt-0.5 font-mono text-[11px] text-faint">{timeAgo(n.created_at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
