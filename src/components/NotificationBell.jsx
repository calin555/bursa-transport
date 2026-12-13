import { useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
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
      panou: 'dashboard', incarcaturi: 'loads', camioane: 'trucks', 'activitatea-mea': 'mine',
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
    <div className="notif-wrap" ref={box}>
      <button
        className="icon-btn notif-btn"
        aria-label={unread ? `Notificări, ${unread} necitite` : 'Notificări'}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((v) => !v)}
      >
        <Bell className="ico" aria-hidden />
        {unread ? <span className="bn-badge">{unread > 99 ? '99+' : unread}</span> : null}
      </button>
      {open && (
        <div className="notif-drop" role="menu" aria-label="Notificări">
          <div className="notif-drop-head">
            <b>Notificări</b>
            {unread > 0 && <button className="link small" onClick={markAll}>Marchează citite</button>}
          </div>
          {notes.length === 0 ? (
            <p className="muted small" style={{ margin: '8px 12px 12px' }}>Nu ai notificări.</p>
          ) : (
            <ul className="notif-list">
              {notes.map((n) => (
                <li key={n.id}>
                  <button className={`notif-item${n.read_at ? '' : ' unread'}`} onClick={() => openNote(n)}>
                    <span className="notif-title">{n.title}</span>
                    {n.body && <span className="notif-body">{n.body}</span>}
                    <span className="muted small">{timeAgo(n.created_at)}</span>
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
