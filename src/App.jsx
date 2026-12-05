import { useCallback, useEffect, useState } from 'react';
import * as api from './data/api';
import Dashboard from './components/Dashboard';
import ListingsPage from './components/ListingsPage';
import ListingForm from './components/ListingForm';
import MyListings from './components/MyListings';
import DetailModal from './components/DetailModal';
import FacebookImport from './components/FacebookImport';
import LoadDetail from './components/LoadDetail';
import CompanyProfile from './components/CompanyProfile';
import AccountPage from './components/AccountPage';

const ROUTES = {
  dashboard: 'panou', loads: 'incarcaturi', trucks: 'camioane', mine: 'activitatea-mea',
  'add-load': 'adauga-incarcare', 'add-truck': 'adauga-camion', import: 'import-facebook',
  load: 'incarcare', company: 'firma', account: 'cont',
};
const BY_HASH = Object.fromEntries(Object.entries(ROUTES).map(([k, v]) => [v, k]));
BY_HASH['anunturile-mele'] = 'mine';
function parseHash() {
  const [seg, param] = location.hash.replace(/^#\/?/, '').split('/');
  return { page: BY_HASH[seg] || 'dashboard', param: param ? decodeURIComponent(param) : null };
}

export default function App() {
  const [route, setRoute] = useState(parseHash);
  const [items, setItems] = useState([]);
  const [companies, setCompanies] = useState({});
  const [session, setSession] = useState(api.getSession);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(null);
  const [editing, setEditing] = useState(null);
  const [toast, setToast] = useState('');
  const [menu, setMenu] = useState(false);
  const page = route.page;

  const refresh = useCallback(async () => {
    const [ls, cs] = await Promise.all([api.listListings(), api.listCompanies()]);
    setItems(ls); setCompanies(Object.fromEntries(cs.map((c) => [c.id, c]))); setLoading(false);
  }, []);
  useEffect(() => {
    api.initSession().then((s) => { setSession(s); setReady(true); }).catch(() => setReady(true));
    return api.onSessionChange((s) => setSession(s));
  }, []);
  useEffect(() => { if (ready) refresh().catch((e) => { setLoading(false); setToast('⚠️ ' + e.message); }); }, [refresh, ready, session.role, session.companyId, session.loggedIn]);
  useEffect(() => {
    const on = () => { setRoute(parseHash()); setEditing(null); setOpen(null); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(''), 3800); return () => clearTimeout(t); } }, [toast]);

  const go = (p, param) => {
    setEditing(null); setMenu(false); setOpen(null);
    const h = '#/' + ROUTES[p] + (param ? '/' + encodeURIComponent(param) : '');
    if (location.hash !== h) location.hash = h; else setRoute(parseHash());
    window.scrollTo(0, 0);
  };
  const say = (m) => setToast(m);
  const openItem = (l) => (l.kind === 'load' ? go('load', l.id) : setOpen(l));
  const switchRole = (role) => {
    setSession(api.setRole(role));
    say(api.isLive ? `Acum lucrezi ca ${role === 'carrier' ? 'Transportator' : 'Expeditor'}` : role === 'carrier' ? 'Acum ești Transportator (Firma Mea Trans SRL)' : 'Acum ești Expeditor (Firma Mea Logistic SRL)');
  };

  const saveNew = (kind) => async (data) => {
    try {
      const item = await api.createListing({ kind, ...data });
      await refresh(); say('Anunțul a fost publicat ✔');
      if (kind === 'load') go('load', item.id); else go('mine');
    } catch (e) { say('⚠️ ' + e.message); }
  };
  const saveEdit = async (data) => {
    try { await api.updateListing(editing.id, data); await refresh(); say('Modificările au fost salvate ✔'); go(editing.kind === 'load' ? 'load' : 'mine', editing.kind === 'load' ? editing.id : undefined); }
    catch (e) { say('⚠️ ' + e.message); }
  };
  const startEdit = (l) => { setEditing(l); setRoute({ page: l.kind === 'load' ? 'add-load' : 'add-truck', param: null }); window.scrollTo(0, 0); };
  const remove = async (l) => {
    if (!window.confirm('Ștergi acest anunț?')) return;
    try { await api.deleteListing(l.id); await refresh(); say('Anunț șters'); } catch (e) { say('⚠️ ' + e.message); }
  };
  const reset = async () => {
    if (!window.confirm('Resetezi datele demo? Anunțurile, ofertele și evaluările tale locale vor fi șterse.')) return;
    await api.resetDemo(); await refresh(); say('Datele demo au fost resetate'); go('dashboard');
  };
  const saveMany = async (list) => {
    try { await api.createListings(list); await refresh(); say(`${list.length} anunț(uri) preluate din Facebook ✔`); }
    catch (e) { say('⚠️ ' + e.message); throw e; }
  };
  // în modul live, publicarea / activitatea cer cont + firmă (și rolul potrivit)
  const gate = (need) => {
    if (!api.isLive) return null;
    if (!session.loggedIn) return { msg: 'Intră în cont ca să continui. Contul este gratuit.', btn: 'Intră în cont' };
    if (session.needsCompany) return { msg: 'Înregistrează-ți firma (Expeditor sau Transportator) ca să continui.', btn: 'Înregistrează firma' };
    if (need && session.role !== need) return { msg: need === 'shipper' ? 'Doar expeditorii publică încărcături. Firma ta este înregistrată ca transportator.' : 'Doar transportatorii publică camioane libere. Firma ta este înregistrată ca expeditor.', btn: null };
    return null;
  };
  const Gate = ({ g }) => (
    <div className="card empty narrow"><p>{g.msg}</p>{g.btn && <button className="btn primary" onClick={() => go('account')}>{g.btn}</button>}</div>
  );

  const kindForm = page === 'add-load' ? 'load' : 'truck';
  const NAV = [['dashboard', 'Panou'], ['loads', 'Încărcături'], ['trucks', 'Camioane libere'], ['mine', session.role === 'shipper' ? 'Încărcările mele' : 'Activitatea mea'], ['import', 'Import Facebook']];
  const me = companies[session.companyId];
  const formGate = page === 'add-load' || page === 'add-truck' ? gate(editing ? null : kindForm === 'load' ? 'shipper' : 'carrier') : null;

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-in">
          <button className="brand" onClick={() => go('dashboard')}><span className="logo">🚚</span> Bursa Transport</button>
          {session.canSwitch ? (
            <div className="role-switch" role="group" aria-label="Rol">
              <button className={session.role === 'shipper' ? 'on' : ''} onClick={() => switchRole('shipper')}>Expeditor</button>
              <button className={session.role === 'carrier' ? 'on' : ''} onClick={() => switchRole('carrier')}>Transportator</button>
            </div>
          ) : session.loggedIn && session.role ? (
            <span className="role-chip" title="Rolul firmei tale">{session.role === 'carrier' ? 'Transportator' : 'Expeditor'}</span>
          ) : (
            <button className="btn small login-btn" onClick={() => go('account')}>{session.loggedIn ? 'Înregistrează firma' : 'Intră în cont'}</button>
          )}
          {!api.isLive && <span className="mode-chip" title="Date salvate doar în acest browser">DEMO</span>}
          <button className="burger" onClick={() => setMenu((m) => !m)} aria-label="Meniu">☰</button>
          <nav className={menu ? 'open' : ''}>
            {NAV.map(([k, label]) => (
              <button key={k} className={page === k ? 'active' : ''} onClick={() => go(k)}>{label}</button>
            ))}
            {api.isLive
              ? <button className={`me-link${page === 'account' ? ' active' : ''}`} onClick={() => go('account')} title="Contul meu">👤 {session.loggedIn ? (session.company?.name || 'Contul meu') : 'Cont'}</button>
              : me && <button className={`me-link${page === 'company' && route.param === me.id ? ' active' : ''}`} onClick={() => go('company', me.id)} title="Profilul firmei tale (demo)">👤 {me.name}</button>}
          </nav>
        </div>
      </header>

      <main className="container">
        {loading || !ready ? <p className="muted">Se încarcă…</p> : (
          <>
            {page === 'dashboard' && <Dashboard items={items} session={session} go={go} onOpen={openItem} onReset={reset} companies={companies} />}
            {page === 'loads' && <ListingsPage kind="load" items={items.filter((l) => l.kind === 'load')} onOpen={openItem} onAdd={() => go('add-load')} companies={companies} />}
            {page === 'trucks' && <ListingsPage kind="truck" items={items.filter((l) => l.kind === 'truck')} onOpen={openItem} onAdd={() => go('add-truck')} companies={companies} />}
            {page === 'mine' && gate(null) && <Gate g={gate(null)} />}
            {page === 'mine' && !gate(null) && <MyListings items={items} session={session} onOpen={openItem} onEdit={startEdit} onDelete={remove} go={go} companies={companies} />}
            {formGate && <Gate g={formGate} />}
            {(page === 'add-load' || page === 'add-truck') && !formGate && (
              <ListingForm key={(editing?.id || 'new') + kindForm} kind={editing ? editing.kind : kindForm} initial={editing}
                onSave={editing ? saveEdit : saveNew(kindForm)} onCancel={() => go(editing ? 'mine' : kindForm === 'load' ? 'loads' : 'trucks')} />
            )}
            {page === 'import' && <FacebookImport items={items} onSaveMany={saveMany} go={go} />}
            {page === 'load' && <LoadDetail key={route.param} id={route.param} session={session} go={go} onChanged={refresh} say={say} />}
            {page === 'account' && <AccountPage session={session} go={go} say={say} />}
            {page === 'company' && <CompanyProfile key={route.param} id={route.param} items={items} go={go} onOpen={openItem} />}
          </>
        )}
      </main>

      <footer className="footer">
        {api.isLive ? (<>
          <span>Bursa Transport · licitație pentru transport marfă · EUR, km · anunțurile marcate DEMO sunt exemple</span>
          <button className="link" onClick={() => api.setMode('demo')}>Încearcă modul demo (local, fără cont)</button>
        </>) : (<>
          <span>Bursa Transport · mod demo (date salvate local în browser) · EUR, km</span>
          <button className="link" onClick={reset}>Resetează datele demo</button>
          {api.liveAvailable && <button className="link" onClick={() => api.setMode('live')}>Înapoi la platforma live</button>}
        </>)}
      </footer>

      {open && <DetailModal l={open} onClose={() => setOpen(null)} company={companies[open.carrierId]} onCompany={(id) => go('company', id)} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
