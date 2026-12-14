import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Package, Send, Shuffle, ShieldAlert, ClipboardList, Download, Gavel, HelpCircle, LayoutDashboard, Menu, MessagesSquare, Moon, PanelLeftClose, PanelLeftOpen, Plus, ShieldCheck, Sun, Truck, UserCircle, X } from 'lucide-react';
import * as api from './data/api';
import { applyTheme, getAppMode, setAppMode, getSidebarCollapsed, getThemePref, resolveTheme, setSidebarCollapsed, setThemePref } from './data/prefs';
import Dashboard from './components/Dashboard';
import Landing from './components/Landing';
import DemoLoadPreview from './components/DemoLoadPreview';
import { isVisitorDemo, visitorDemoLoads, withVisitorDemo } from './data/demo-visitor-loads';
import ListingsPage from './components/ListingsPage';
import ListingForm from './components/ListingForm';
import MyListings from './components/MyListings';
import DetailModal from './components/DetailModal';
import LoadDetail from './components/LoadDetail';
import CompanyProfile from './components/CompanyProfile';
import AccountPage from './components/AccountPage';
import ErrorBoundary from './components/ErrorBoundary';
import { DialogProvider, useDialog } from './components/Dialog';
import { NotFound, StorageNotice } from './components/SitePages';
import { CONTACT_EMAIL } from './data/site-info';
import { analyticsEnabled, trackPageView } from './data/analytics';
import { routePath } from './data/route-path';
import { countVisit } from './data/visits';
import { EmptyState, Logo, Skeleton, ToastProvider, useToast } from './components/ui';
import NotificationBell from './components/NotificationBell';
import { rememberContact, contactScope } from './data/contact-prefill';

// pagini folosite rar: încărcate la cerere (bundle inițial mai mic)
const FacebookImport = lazy(() => import('./components/FacebookImport'));
const AdminPage = lazy(() => import('./components/AdminPage'));
const MessagesPage = lazy(() => import('./components/MessagesPage'));
const HelpPage = lazy(() => import('./components/HelpPage'));
const ActivationPage = lazy(() => import('./components/ActivationPage'));
const LegalPage = lazy(() => import('./components/LegalPage'));
const ContactPage = lazy(() => import('./components/ContactPage'));
const IncidentsPage = lazy(() => import('./components/IncidentsPage'));
const ExtraApp = lazy(() => import('./components/extra/ExtraApp'));
const ModeChooser = lazy(() => import('./components/ModeChooser'));

const ROUTES = {
  dashboard: 'panou', loads: 'incarcaturi', trucks: 'camioane', mine: 'activitatea-mea',
  'add-load': 'adauga-incarcare', 'add-truck': 'adauga-camion', import: 'import-facebook',
  load: 'incarcare', company: 'firma', account: 'cont', admin: 'admin', messages: 'mesaje', help: 'ajutor',
  activation: 'activare', signup: 'inregistrare', terms: 'termeni', privacy: 'confidentialitate', contact: 'contact', incidents: 'incidente', extra: 'extra', choose: 'alege',
};
// pagini comune ambelor aplicații: nu schimbă aplicația curentă
const SHARED_PAGES = new Set(['account', 'signup', 'help', 'terms', 'privacy', 'contact', 'notfound', 'choose']);
const BY_HASH = Object.fromEntries(Object.entries(ROUTES).map(([k, v]) => [v, k]));
BY_HASH['anunturile-mele'] = 'mine';
// cale necunoscută pe server (GitHub Pages servește 404.html = aplicația) sau rută # necunoscută → pagina 404
const BASE = import.meta.env.BASE_URL;
function badPath() {
  const p = location.pathname;
  return !(p === BASE || p === BASE + 'index.html' || p + '/' === BASE);
}
function parseHash() {
  if (badPath()) return { page: 'notfound', param: null };
  const [seg, ...rest] = location.hash.replace(/^#\/?/, '').split('?')[0].split('/');
  if (seg && !BY_HASH[seg]) return { page: 'notfound', param: null };
  // CargoExtra are sub-rute (#/extra/colet/<id>); celelalte pagini au cel mult un parametru
  const param = seg === 'extra' ? rest.join('/') : rest[0];
  let p = null;
  try { p = param ? decodeURIComponent(param) : null; } catch { return { page: 'notfound', param: null }; }
  return { page: BY_HASH[seg] || 'dashboard', param: p, root: !seg };
}
const TITLES = { dashboard: 'Panou', loads: 'Licitații', trucks: 'Camioane libere', mine: 'Cursele mele', 'add-load': 'Încărcare nouă', 'add-truck': 'Camion liber nou', import: 'Import Facebook', load: 'Licitație', company: 'Profil firmă', account: 'Cont', admin: 'Administrare', messages: 'Mesaje', incidents: 'Centrul de incidente', extra: 'CargoExtra – colete pe traseu', choose: 'Alege aplicația', help: 'Ajutor', activation: 'Activare cont', signup: 'Cont nou', terms: 'Termeni și condiții', privacy: 'Confidențialitate', notfound: 'Pagină inexistentă' };

export default function App() {
  return <ToastProvider><DialogProvider><Shell /></DialogProvider></ToastProvider>;
}

function Shell() {
  const toast = useToast();
  const dialog = useDialog();
  const [route, setRoute] = useState(parseHash);
  const [items, setItems] = useState([]);
  const [companies, setCompanies] = useState({});
  const [session, setSession] = useState(api.getSession);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(null);
  const [demoOpen, setDemoOpen] = useState(null);
  const [demoLoads] = useState(() => visitorDemoLoads());
  const [editing, setEditing] = useState(null);
  const [drawer, setDrawer] = useState(false);
  const [collapsed, setCollapsed] = useState(getSidebarCollapsed);
  const [theme, setTheme] = useState(() => resolveTheme(getThemePref()));
  const [storageSettingsOpen, setStorageSettingsOpen] = useState(false);
  const [extraCfg, setExtraCfg] = useState(null);
  const page = route.page;
  useEffect(() => { api.extraConfig().then(setExtraCfg).catch(() => {}); }, []);
  const extraOn = api.extraVisible(extraCfg, session);
  // două aplicații în același site: CargoBursa (firme) și CargoExtra (șoferi și persoane fizice); alegerea se ține minte
  const [mode, setModeState] = useState(getAppMode);
  const setMode = useCallback((m) => { setAppMode(m); setModeState(m); }, []);
  const showChooser = extraOn && (page === 'choose' || (route.root && page === 'dashboard' && !mode));
  const inExtra = extraOn && mode === 'extra';
  useEffect(() => {
    if (!extraOn) return;
    if (route.root && page === 'dashboard' && mode === 'extra') { location.replace('#/extra'); return; }
    if (page === 'extra') { if (mode !== 'extra') setMode('extra'); }
    else if (!SHARED_PAGES.has(page) && !showChooser && mode !== 'bursa') setMode('bursa');
  }, [extraOn, page, route.root, mode, showChooser, setMode]);

  useEffect(() => {
    applyTheme();
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const on = () => { if (getThemePref() === 'system') setTheme(applyTheme('system')); };
    mq?.addEventListener?.('change', on);
    return () => mq?.removeEventListener?.('change', on);
  }, []);
  const toggleTheme = () => setTheme(setThemePref(theme === 'dark' ? 'light' : 'dark'));
  const toggleSide = () => setCollapsed((c) => { setSidebarCollapsed(!c); return !c; });

  // say(mesaj, tip): tip = 'ok' | 'err' | 'info'
  const say = useCallback((m, type = 'info') => toast(String(m), type), [toast]);

  const refresh = useCallback(async () => {
    const [ls, cs] = await Promise.all([api.listListings(), api.listCompanies()]);
    setItems(ls); setCompanies(Object.fromEntries(cs.map((c) => [c.id, c]))); setLoading(false);
  }, []);
  useEffect(() => {
    api.syncServerClock();
    api.initSession().then((s) => { setSession(s); setReady(true); }).catch(() => setReady(true));
    return api.onSessionChange((s) => setSession(s));
  }, []);
  // Realtime: orice schimbare de anunț/ofertă pe server → reîmprospătăm lista (debounce), plus la revenirea online
  useEffect(() => {
    if (!ready) return undefined;
    let t = null;
    const soon = () => { clearTimeout(t); t = setTimeout(() => refresh().catch(() => {}), 600); };
    const unsub = api.subscribeLoads(soon);
    const unre = api.onReconnect(soon);
    return () => { clearTimeout(t); unsub(); unre(); };
  }, [ready, refresh]);
  // mesaje private: număr necitite + notificări Realtime pe `company:<id>` (doar id-uri; conținutul se recitește prin RLS)
  const [unread, setUnread] = useState(0);
  const [dmTick, setDmTick] = useState(0);
  const refreshUnread = useCallback(() => { api.unreadMessageCount().then((n) => setUnread(n || 0)).catch(() => {}); }, []);
  useEffect(() => {
    if (!ready || !session.companyId) { setUnread(0); return undefined; }
    refreshUnread();
    const bump = () => { refreshUnread(); setDmTick((t) => t + 1); };
    const unsub = api.subscribeCompany(session.companyId, bump);
    const unre = api.onReconnect(bump);
    const iv = setInterval(() => { if (document.visibilityState === 'visible') refreshUnread(); }, 60000);
    return () => { unsub(); unre(); clearInterval(iv); };
  }, [ready, session.companyId, refreshUnread]);
  useEffect(() => { if (ready) refresh().catch((e) => { setLoading(false); say(e.message, 'err'); }); }, [refresh, ready, session.role, session.companyId, session.loggedIn, say]);
  useEffect(() => {
    const on = () => { setRoute(parseHash()); setEditing(null); setOpen(null); setDemoOpen(null); setDrawer(false); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  // meniul mobil (drawer) se închide cu Escape
  useEffect(() => {
    if (!drawer) return undefined;
    const esc = (e) => { if (e.key === 'Escape') setDrawer(false); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [drawer]);
  // acțiune comercială încercată înainte de aprobare (client sau server P0403) → ghidăm spre activare
  useEffect(() => {
    const h = (e) => { say(e.detail || 'Activează contul comercial ca să continui.', 'info'); go('activation'); };
    window.addEventListener('bursa:activation-required', h);
    return () => window.removeEventListener('bursa:activation-required', h);
  });
  const landing = page === 'dashboard' && !session.loggedIn && !showChooser;
  useEffect(() => {
    document.title = landing ? 'CargoBursa – bursă de transport cu licitație inversă' : `${TITLES[page] || 'CargoBursa'} · CargoBursa`;
    // măsurare: GA4 (doar cu acord) + contorul anonim fără cookies; rutele cu # devin căi curate (/incarcaturi)
    const path = page === 'notfound' ? '/pagina-inexistenta' : routePath(location.hash);
    trackPageView(path, document.title);
    countVisit(path);
  }, [page, route.param, landing]);

  const go = (p, param) => {
    setEditing(null); setDrawer(false); setOpen(null); setDemoOpen(null);
    const h = '#/' + ROUTES[p] + (param ? '/' + encodeURIComponent(param) : '');
    if (location.hash !== h) location.hash = h; else setRoute(parseHash());
    window.scrollTo(0, 0);
  };
  const pick = (m, p, param) => { setMode(m); go(p, param); };
  const navTo = (k) => {
    if (k.startsWith('extra:')) go('extra', k.slice(6) || undefined);
    else if (k === 'switch-bursa') pick('bursa', 'dashboard');
    else if (k === 'switch-extra') pick('extra', 'extra');
    else go(k);
  };
  const openItem = (l) => (isVisitorDemo(l) ? setDemoOpen(l) : l.kind === 'load' ? go('load', l.id) : setOpen(l));

  const saveNew = (kind) => async (data) => {
    try {
      const item = await api.createListing({ kind, ...data });
      rememberContact(contactScope(session), data);
      await refresh(); say('Anunțul a fost publicat', 'ok');
      if (kind === 'load') go('load', item.id); else go('mine');
    } catch (e) { say(e.message, 'err'); }
  };
  const saveEdit = async (data) => {
    try { await api.updateListing(editing.id, data); rememberContact(contactScope(session), data); await refresh(); say('Modificările au fost salvate', 'ok'); go(editing.kind === 'load' ? 'load' : 'mine', editing.kind === 'load' ? editing.id : undefined); }
    catch (e) { say(e.message, 'err'); }
  };
  const startEdit = (l) => { setEditing(l); setRoute({ page: l.kind === 'load' ? 'add-load' : 'add-truck', param: null }); window.scrollTo(0, 0); };
  const remove = async (l) => {
    if (!(await dialog.confirm({ title: 'Ștergi acest anunț?', message: 'Anunțul dispare din bursă și nu mai poate fi recuperat.', confirmLabel: 'Șterge anunțul', tone: 'danger' }))) return;
    try { await api.deleteListing(l.id); await refresh(); say('Anunț șters', 'ok'); } catch (e) { say(e.message, 'err'); }
  };
  const saveMany = async (list) => {
    try { await api.createListings(list); await refresh(); say(`${list.length} anunț(uri) preluate din Facebook`, 'ok'); }
    catch (e) { say(e.message, 'err'); throw e; }
  };
  // publicarea / activitatea cer cont + firmă (și rolul potrivit)
  const gate = (need) => {   // need: null = doar cont activ; true = publicare (orice tip de firmă); fără restricție pe tipul firmei
    if (!session.loggedIn) return { msg: 'Intră în cont ca să continui. Contul este gratuit.', btn: 'Intră în cont' };
    if (session.blocked) return { msg: 'Firma ta este blocată temporar de administrator. Contactează suportul: ' + CONTACT_EMAIL + '.', btn: null };
    if (session.needsCompany) return { msg: 'Înregistrează-ți firma ca să continui (durează un minut).', btn: 'Înregistrează firma' };
    if (need !== null && !session.canAct) return { msg: api.ACTIVATION_MSG, btn: 'Activează contul', to: 'activation' };
    return null;
  };
  const Gate = ({ g }) => (
    <div className="card narrow"><EmptyState icon={UserCircle} title={g.msg} action={g.btn && <button className="btn primary" onClick={() => go(g.to || 'account')}>{g.btn}</button>} /></div>
  );

  const kindForm = page === 'add-load' ? 'load' : 'truck';
  const formGate = page === 'add-load' || page === 'add-truck' ? gate(editing ? null : true) : null;
  const needsActivation = session.loggedIn && session.companyId && !session.canAct && !session.blocked;
  // cursele demonstrative apar doar pentru vizitatorii neautentificați; după autentificare rămân doar cele reale (platformă + Facebook)
  const shownItems = useMemo(() => withVisitorDemo(items, session, demoLoads), [items, session, demoLoads]);
  const activeLoads = shownItems.filter((l) => l.kind === 'load' && !l.demo && api.listedAuction(l)).length;
  const extraSub = page === 'extra' ? String(route.param || '').split('/')[0] : null;
  const navActive = (k) => (k.startsWith('extra:') ? extraSub !== null && (k.slice(6) === extraSub || (k === 'extra:' && ['trasee', 'colete'].includes(extraSub))) : page === k) || (k === 'loads' && page === 'load') || (k === 'mine' && (page === 'add-load' || page === 'add-truck'));

  const SIDE = inExtra ? [
    ['CargoExtra', [
      ['extra:', 'Acasă', Package],
      ['extra:colet-nou', 'Trimite un colet', Send],
      ['extra:traseu-nou', 'Publică un traseu', Truck],
      ['extra:activitate', 'Activitatea mea', ClipboardList],
      ...(session.loggedIn ? [['extra:profil', 'Profil CargoExtra', UserCircle]] : []),
      ...(session.isAdmin ? [['extra:admin', 'Administrare', ShieldCheck]] : []),
    ]],
    ['Aplicații', [['switch-bursa', 'CargoBursa pentru firme', Gavel], ['choose', 'Schimbă aplicația', Shuffle]]],
    ['Instrumente', [['help', 'Ajutor', HelpCircle]]],
  ] : [
    ['Operațiuni', [
      ['dashboard', session.loggedIn ? 'Panou' : 'Acasă', LayoutDashboard],
      ['loads', 'Licitații', Gavel, activeLoads],
      ['trucks', 'Camioane libere', Truck],
      ['mine', 'Cursele mele', ClipboardList],
      ['messages', 'Mesaje', MessagesSquare, unread],
      ...(session.loggedIn ? [['incidents', 'Incidente', ShieldAlert]] : []),
    ]],
    ...(extraOn ? [['Aplicații', [['switch-extra', 'CargoExtra – colete pe traseu', Package], ['choose', 'Schimbă aplicația', Shuffle]]]] : []),
    ['Instrumente', [
      ...(session.loggedIn ? [['add-load', 'Publică marfă', Plus], ['add-truck', 'Publică camion', Plus]] : []),
      // instrumente interne: doar pentru administratori
      ...(session.isAdmin ? [['import', 'Import Facebook', Download], ['admin', 'Administrare', ShieldCheck]] : []),
      ['help', 'Ajutor', HelpCircle],
    ]],
  ];
  const BOTTOM = inExtra ? [['extra:', 'Acasă', Package], ['extra:colet-nou', 'Trimite', Send], ['extra:traseu-nou', 'Traseu', Truck], ['extra:activitate', 'Activitate', ClipboardList], ['account', 'Cont', UserCircle]] : [['dashboard', session.loggedIn ? 'Panou' : 'Acasă', LayoutDashboard], ['loads', 'Licitații', Gavel], ['mine', 'Curse', ClipboardList], ['messages', 'Mesaje', MessagesSquare], ['account', 'Cont', UserCircle]];
  const initials = (session.company?.name || session.email || '?').replace(/^(SC|S\.C\.)\s+/i, '').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

  const sidebar = (
    <aside className="sidebar" aria-label="Navigare principală" style={drawer ? { display: 'flex', position: 'fixed', left: 0, top: 0, width: 260, boxShadow: 'var(--shadow-pop)' } : undefined}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <button className="brand" onClick={() => go(inExtra ? 'extra' : 'dashboard')} title="Panou" aria-label="CargoBursa – Panou"><Logo variant="wordmark" height={50} onDark className="brand-full" /><Logo variant="mark" height={28} onDark className="brand-mark" /></button>
        {drawer && <button className="icon-btn" style={{ background: 'transparent', color: '#fff', borderColor: 'transparent' }} onClick={() => setDrawer(false)} aria-label="Închide meniul"><X className="ico" /></button>}
      </div>
      <nav>
        {SIDE.map(([sec, list]) => (
          <div key={sec}>
            <div className="nav-sec">{sec}</div>
            {list.map(([k, label, I, count]) => (
              <button key={k} className={`nav-item${navActive(k) ? ' active' : ''}`} aria-current={navActive(k) ? 'page' : undefined} onClick={() => navTo(k)} title={collapsed ? label : undefined}>
                <I className="ico" aria-hidden /><span className="nav-label">{label}</span>{count ? <span className={`count${k === 'messages' ? ' alert-count' : ''}`}>{count > 99 ? '99+' : count}{k === 'messages' && <span className="sr-only"> mesaje necitite</span>}</span> : null}
              </button>
            ))}
          </div>
        ))}
      </nav>
      <div className="side-foot">
        <button className={`nav-item${page === 'account' ? ' active' : ''}`} onClick={() => go('account')} title={collapsed ? 'Cont' : undefined}><UserCircle className="ico" aria-hidden /><span className="nav-label">{session.loggedIn ? (session.company?.name || 'Contul meu') : 'Intră în cont'}</span></button>
        {!drawer && <button className="nav-item" onClick={toggleSide} aria-label={collapsed ? 'Extinde meniul' : 'Restrânge meniul'}>{collapsed ? <PanelLeftOpen className="ico" aria-hidden /> : <PanelLeftClose className="ico" aria-hidden />}<span className="nav-label">Restrânge</span></button>}
      </div>
    </aside>
  );

  return (
    <div  className={`shell${collapsed && !drawer ? ' collapsed' : ''}`}>
      <a className="skip-link" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Sari la conținut</a>
      {sidebar}
      {drawer && <div className="overlay" style={{ zIndex: 29 }} onClick={() => setDrawer(false)} />}
      <div className="main">
        <header className="topbar">
          <button className="icon-btn mobile-brand" onClick={() => setDrawer(true)} aria-label="Deschide meniul"><Menu className="ico" /></button>
          <button className="mobile-brand brand" style={{ padding: 0, color: 'var(--text)' }} onClick={() => go(inExtra ? 'extra' : 'dashboard')} aria-label="CargoBursa"><Logo variant="mark" height={28} /></button>
          <div className="crumb">{showChooser ? 'Alege aplicația' : landing ? 'Acasă' : inExtra && page === 'extra' ? 'CargoExtra' : TITLES[page]}</div>
          <div className="top-actions">
            {session.loggedIn && session.company ? (
              <span className="role-chip" title={session.isAdmin ? `Cont administrator · firma ta este înregistrată ca ${session.companyTypeLabel || 'firmă'}` : 'Tipul firmei tale'} data-testid="role-chip">{session.typeLabel}</span>
            ) : (
              session.loggedIn
                ? (extraOn ? null : <button className="btn small primary login-btn" onClick={() => go('account')}>Înregistrează firma</button>)
                : <><button className="btn small login-btn" onClick={() => go('account')}>Intră în cont</button><button className="btn small primary login-btn" onClick={() => go('signup')}>Cont gratuit</button></>
            )}
            {needsActivation && <button className="btn small activate-btn" onClick={() => go('activation')} data-testid="activate-chip">{session.commercial === 'pending' ? 'În verificare' : <>Activează<span className="hide-xs"> contul</span></>}</button>}
            {session.loggedIn && <NotificationBell session={session} go={go} />}
            <button className="icon-btn theme-toggle" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Comută pe tema luminoasă' : 'Comută pe tema întunecată'} title="Temă luminoasă / întunecată">
              {theme === 'dark' ? <Sun className="ico" /> : <Moon className="ico" />}
            </button>
            {session.loggedIn && <button className="user-chip" onClick={() => go('account')} aria-label="Contul meu"><span className="avatar-sm">{initials}</span><span>{session.company?.name || session.email}</span></button>}
          </div>
        </header>

        <main id="main" className="container" tabIndex={-1}>
          {loading || !ready ? (
            page === 'loads' || page === 'trucks' ? <div className="card"><Skeleton rows={8} /></div>
              : <><div className="kpis">{[0, 1, 2, 3].map((i) => <div key={i} className="sk sk-kpi" />)}</div><div className="card"><Skeleton rows={6} /></div></>
          ) : (
            <ErrorBoundary key={page + (route.param || '')}>
              <Suspense fallback={<Skeleton />}>
              {page === 'notfound' && <NotFound go={go} />}
              {showChooser && <ModeChooser go={go} pick={pick} session={session} mode={mode} />}
              {page === 'choose' && !extraOn && <NotFound go={go} />}
              {landing && <Landing items={shownItems} go={go} onOpen={openItem} />}
              {page === 'dashboard' && !landing && !showChooser && <Dashboard items={shownItems} session={session} go={go} onOpen={openItem} companies={companies} extraOn={extraOn} />}
              {page === 'loads' && <ListingsPage kind="load" items={shownItems.filter((l) => l.kind === 'load')} onOpen={openItem} onAdd={() => go('add-load')} companies={companies} session={session} go={go} onChanged={refresh} />}
              {page === 'trucks' && <ListingsPage kind="truck" items={shownItems.filter((l) => l.kind === 'truck')} onOpen={openItem} onAdd={() => go('add-truck')} companies={companies} session={session} go={go} onChanged={refresh} />}
              {page === 'mine' && gate(null) && <Gate g={gate(null)} />}
              {page === 'mine' && !gate(null) && <MyListings items={items} session={session} onOpen={openItem} onEdit={startEdit} onDelete={remove} go={go} companies={companies} />}
              {formGate && <Gate g={formGate} />}
              {(page === 'add-load' || page === 'add-truck') && !formGate && (
                <ListingForm key={(editing?.id || 'new') + kindForm} kind={editing ? editing.kind : kindForm} initial={editing}
                  onSave={editing ? saveEdit : saveNew(kindForm)} onCancel={() => go(editing ? 'mine' : kindForm === 'load' ? 'loads' : 'trucks')} />
              )}
              {page === 'import' && (session.isAdmin ? <FacebookImport items={items} onSaveMany={saveMany} go={go} /> : <div className="card narrow"><EmptyState icon={ShieldCheck} title="Pagină disponibilă doar administratorilor" /></div>)}
              {page === 'load' && String(route.param || '').startsWith('demo-vizitator-') && (!session.loggedIn
                ? <DemoLoadPreview l={demoLoads.find((d) => d.id === route.param)} go={go} onClose={() => go('loads')} />
                : <div className="card narrow"><EmptyState icon={ShieldCheck} title="Acesta a fost un exemplu demonstrativ" action={<button className="btn primary" onClick={() => go('loads')}>Vezi cursele reale</button>}>Cursele demonstrative apar doar vizitatorilor. În contul tău vezi doar cursele reale.</EmptyState></div>)}
              {page === 'load' && !String(route.param || '').startsWith('demo-vizitator-') && <LoadDetail key={route.param} id={route.param} session={session} go={go} onChanged={refresh} say={say} />}
              {page === 'account' && <AccountPage extraOn={extraOn} session={session} go={go} say={say} theme={theme} onTheme={(p) => setTheme(setThemePref(p))} />}
              {page === 'signup' && <AccountPage key={'signup' + (route.param || '')} extraOn={extraOn} initialTab={extraOn && route.param === 'persoana' ? 'personal' : 'signup'} session={session} go={go} say={say} theme={theme} onTheme={(p) => setTheme(setThemePref(p))} />}
              {page === 'activation' && <ActivationPage session={session} go={go} say={say} />}
              {(page === 'terms' || page === 'privacy') && <LegalPage kind={page} />}
              {page === 'company' && <CompanyProfile key={route.param} id={route.param} items={items} go={go} onOpen={openItem} session={session} say={say} />}
              {page === 'messages' && <MessagesPage key={session.companyId || 'x'} items={items} session={session} companies={companies} go={go} param={route.param} dmTick={dmTick} onRead={refreshUnread} />}
              {page === 'help' && <HelpPage go={go} />}
              {page === 'contact' && <ContactPage go={go} />}
              {page === 'extra' && <ExtraApp key={String(route.param || '').split('/')[0]} session={session} go={go} say={say} param={route.param} />}
              {page === 'incidents' && <IncidentsPage key={route.param || 'list'} session={session} go={go} say={say} param={route.param} companies={companies} />}
              {page === 'admin' && (session.isAdmin ? <AdminPage key={route.param || 'admin'} param={route.param} go={go} say={say} companies={companies} onChanged={refresh} /> : <div className="card narrow"><EmptyState icon={ShieldCheck} title="Pagină disponibilă doar administratorilor" /></div>)}
              </Suspense>
            </ErrorBoundary>
          )}
        </main>

        <footer className="footer">
          <span>CargoBursa · licitație inversă pentru transport marfă · EUR, km</span>
          <span>Anunțurile marcate „Date demonstrative” sunt exemple, nu firme reale · <button className="link small" onClick={() => go('help')}>Ajutor</button> · <button className="link small" onClick={() => go('terms')}>Termeni</button> · <button className="link small" onClick={() => go('privacy')}>Confidențialitate</button> · <button className="link small" onClick={() => go('contact')}>Contact</button>{analyticsEnabled && <> · <button className="link small" onClick={() => setStorageSettingsOpen(true)}>Preferințe cookie</button></>}</span>
        </footer>
      </div>

      <nav className="bottom-nav" aria-label="Navigare mobilă">
        {BOTTOM.map(([k, label, I]) => (
          <button key={k} className={navActive(k) ? 'active' : ''} aria-current={navActive(k) ? 'page' : undefined} onClick={() => navTo(k)}><I className="ico" aria-hidden /><span>{label}</span>{k === 'messages' && unread ? <span className="bn-badge">{unread > 99 ? '99+' : unread}<span className="sr-only"> mesaje necitite</span></span> : null}</button>
        ))}
      </nav>

      <StorageNotice settingsOpen={storageSettingsOpen} closeSettings={() => setStorageSettingsOpen(false)} />
      {demoOpen && <DemoLoadPreview l={demoOpen} go={go} onClose={() => setDemoOpen(null)} />}
      {open && <DetailModal l={open} onClose={() => setOpen(null)} company={companies[open.carrierId]} onCompany={(id) => go('company', id)} />}
    </div>
  );
}
