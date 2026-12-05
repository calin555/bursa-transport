import { useCallback, useEffect, useState } from 'react';
import { createListing, createListings, deleteListing, getCurrentUserId, listListings, resetDemo, updateListing } from './data/api';
import Dashboard from './components/Dashboard';
import ListingsPage from './components/ListingsPage';
import ListingForm from './components/ListingForm';
import MyListings from './components/MyListings';
import DetailModal from './components/DetailModal';
import FacebookImport from './components/FacebookImport';

const ROUTES = {
  dashboard: 'panou', loads: 'incarcaturi', trucks: 'camioane', mine: 'anunturile-mele',
  'add-load': 'adauga-incarcare', 'add-truck': 'adauga-camion', import: 'import-facebook',
};
const BY_HASH = Object.fromEntries(Object.entries(ROUTES).map(([k, v]) => [v, k]));
const pageFromHash = () => BY_HASH[location.hash.replace(/^#\/?/, '')] || 'dashboard';

const NAV = [
  ['dashboard', 'Panou'], ['loads', 'Încărcături'], ['trucks', 'Camioane libere'], ['mine', 'Anunțurile mele'], ['import', 'Import Facebook'],
];

export default function App() {
  const [page, setPage] = useState(pageFromHash);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(null);
  const [editing, setEditing] = useState(null);
  const [toast, setToast] = useState('');
  const [menu, setMenu] = useState(false);
  const uid = getCurrentUserId();

  const refresh = useCallback(async () => { setItems(await listListings()); setLoading(false); }, []);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    const on = () => { setPage(pageFromHash()); setEditing(null); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(''), 3500); return () => clearTimeout(t); } }, [toast]);

  const go = (p) => { setEditing(null); setMenu(false); location.hash = '#/' + ROUTES[p]; setPage(p); window.scrollTo(0, 0); };
  const say = (m) => setToast(m);

  const saveNew = (kind) => async (data) => {
    await createListing({ kind, ...data });
    await refresh(); say('Anunțul a fost publicat ✔'); go('mine');
  };
  const saveEdit = async (data) => {
    await updateListing(editing.id, data);
    const kind = editing.kind;
    await refresh(); say('Modificările au fost salvate ✔'); go('mine'); void kind;
  };
  const startEdit = (l) => { setEditing(l); setPage(l.kind === 'load' ? 'add-load' : 'add-truck'); window.scrollTo(0, 0); };
  const remove = async (l) => {
    if (!window.confirm('Ștergi acest anunț?')) return;
    await deleteListing(l.id); await refresh(); say('Anunț șters');
  };
  const reset = async () => {
    if (!window.confirm('Resetezi datele demo? Toate anunțurile tale locale vor fi șterse.')) return;
    await resetDemo(); await refresh(); say('Datele demo au fost resetate'); go('dashboard');
  };
  const saveMany = async (list) => { await createListings(list); await refresh(); say(`${list.length} anunț(uri) preluate din Facebook ✔`); };

  const kindForm = page === 'add-load' ? 'load' : 'truck';
  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-in">
          <button className="brand" onClick={() => go('dashboard')}><span className="logo">🚚</span> Bursa Transport</button>
          <button className="burger" onClick={() => setMenu((m) => !m)} aria-label="Meniu">☰</button>
          <nav className={menu ? 'open' : ''}>
            {NAV.map(([k, label]) => (
              <button key={k} className={page === k ? 'active' : ''} onClick={() => go(k)}>{label}</button>
            ))}
          </nav>
        </div>
      </header>

      <main className="container">
        {loading ? <p className="muted">Se încarcă…</p> : (
          <>
            {page === 'dashboard' && <Dashboard items={items} uid={uid} go={go} onOpen={setOpen} onReset={reset} />}
            {page === 'loads' && <ListingsPage kind="load" items={items.filter((l) => l.kind === 'load')} onOpen={setOpen} onAdd={() => go('add-load')} />}
            {page === 'trucks' && <ListingsPage kind="truck" items={items.filter((l) => l.kind === 'truck')} onOpen={setOpen} onAdd={() => go('add-truck')} />}
            {page === 'mine' && <MyListings items={items} uid={uid} onOpen={setOpen} onEdit={startEdit} onDelete={remove} go={go} />}
            {(page === 'add-load' || page === 'add-truck') && (
              <ListingForm key={(editing?.id || 'new') + kindForm} kind={editing ? editing.kind : kindForm} initial={editing}
                onSave={editing ? saveEdit : saveNew(kindForm)} onCancel={() => go(editing ? 'mine' : kindForm === 'load' ? 'loads' : 'trucks')} />
            )}
            {page === 'import' && <FacebookImport items={items} onSaveMany={saveMany} go={go} />}
          </>
        )}
      </main>

      <footer className="footer">
        <span>Bursa Transport · prototip (date salvate local în browser) · interfață în limba română</span>
        <button className="link" onClick={reset}>Resetează datele demo</button>
      </footer>

      {open && <DetailModal l={open} onClose={() => setOpen(null)} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
