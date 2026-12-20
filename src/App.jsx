import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Package, Send, Shuffle, ShieldAlert, ClipboardList, Download, Gavel, HelpCircle, LayoutDashboard, Menu, MessagesSquare, Moon, PanelLeftClose, PanelLeftOpen, Plus, ShieldCheck, Sun, Truck, UserCircle, X } from 'lucide-react';
import * as api from './data/api';
import { applyTheme, getAppMode, setAppMode, getSidebarCollapsed, getThemePref, resolveTheme, setSidebarCollapsed, setThemePref } from './data/prefs';
import Dashboard from './components/Dashboard';
import Landing from './components/Landing';
import DemoLoadPreview from './components/DemoLoadPreview';
import { isVisitorDemo, visitorDemoLoads, withVisitorDemo } from './data/demo-visitor-loads';
import ListingsPage from './components/ListingsPage';
import { isAuctionLoad } from './data/auction-ui';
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
import { Button, Card, cn } from './components/kit';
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
  dashboard: 'panou', loads: 'incarcaturi', cargo: 'marfuri', trucks: 'camioane', mine: 'activitatea-mea',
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
const TITLES = { dashboard: 'Panou', loads: 'Licitații', cargo: 'Mărfuri', trucks: 'Camioane libere', mine: 'Cursele mele', 'add-load': 'Încărcare nouă', 'add-truck': 'Camion liber nou', import: 'Import Facebook', load: 'Licitație', company: 'Profil firmă', account: 'Cont', admin: 'Administrare', messages: 'Mesaje', incidents: 'Centrul de incidente', extra: 'CargoExtra – colete pe traseu', choose: 'Alege aplicația', help: 'Ajutor', activation: 'Activare cont', signup: 'Cont nou', terms: 'Termeni și condiții', privacy: 'Confidențialitate', notfound: 'Pagină inexistentă' };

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
    <Card className="mx-auto max-w-xl"><EmptyState icon={UserCircle} title={g.msg} action={g.btn && <Button variant="primary" onClick={() => go(g.to || 'account')}>{g.btn}</Button>} /></Card>
  );

  const kindForm = page === 'add-load' ? 'load' : 'truck';
  const formGate = page === 'add-load' || page === 'add-truck' ? gate(editing ? null : true) : null;
  const needsActivation = session.loggedIn && session.companyId && !session.canAct && !session.blocked;
  // cursele demonstrative apar doar pentru vizitatorii neautentificați; după autentificare rămân doar cele reale (platformă + Facebook)
  const shownItems = useMemo(() => withVisitorDemo(items, session, demoLoads), [items, session, demoLoads]);
  const activeLoads = shownItems.filter((l) => l.kind === 'load' && !l.demo && api.listedAuction(l)).length;
  const extraSub = page === 'extra' ? String(route.param || '').split('/')[0] : null;
  const curLoad = page === 'load' ? shownItems.find((x) => x.id === route.param) : null;
  const navActive = (k) => (k.startsWith('extra:') ? extraSub !== null && (k.slice(6) === extraSub || (k === 'extra:' && ['trasee', 'colete'].includes(extraSub))) : page === k) || (page === 'load' && k === (curLoad && !isAuctionLoad(curLoad) ? 'cargo' : 'loads')) || (k === 'mine' && (page === 'add-load' || page === 'add-truck'));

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
      ['cargo', 'Mărfuri', Package],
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
  const BOTTOM = inExtra ? [['extra:', 'Acasă', Package], ['extra:colet-nou', 'Trimite', Send], ['extra:traseu-nou', 'Traseu', Truck], ['extra:activitate', 'Activitate', ClipboardList], ['account', 'Cont', UserCircle]] : [['dashboard', session.loggedIn ? 'Panou' : 'Acasă', LayoutDashboard], ['loads', 'Licitații', Gavel], ['cargo', 'Mărfuri', Package], ['mine', 'Curse', ClipboardList], ['messages', 'Mesaje', MessagesSquare], ['account', 'Cont', UserCircle]];
  const initials = (session.company?.name || session.email || '?').replace(/^(SC|S\.C\.)\s+/i, '').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

  const sidebar = (
    <aside aria-label="Navigare principală"
      className={cn('sidebar z-40 flex h-dvh flex-col gap-1 overflow-hidden border-r border-white/5 bg-rail px-3 py-3 text-rail-fg',
        drawer ? 'fixed inset-y-0 left-0 w-[272px] shadow-pop animate-fade-up' : 'sticky top-0 max-lg:hidden')}>
      <div className="flex items-center justify-between gap-2 px-1 pb-3 pt-1">
        <button className="brand flex min-w-0 items-center" onClick={() => go(inExtra ? 'extra' : 'dashboard')} title="Panou" aria-label="CargoBursa – Panou">
          {collapsed && !drawer ? <Logo variant="mark" height={30} onDark /> : <Logo variant="wordmark" height={40} onDark className="max-w-[188px]" />}
        </button>
        {drawer && <Button variant="ghost" size="icon-sm" className="text-white hover:bg-white/10 hover:text-white" onClick={() => setDrawer(false)} aria-label="Închide meniul"><X /></Button>}
      </div>
      <nav className="scroll-thin -mr-1 flex-1 overflow-y-auto pr-1">
        {SIDE.map(([sec, list]) => (
          <div key={sec} className="mb-2">
            <div className={cn('px-2.5 pb-1.5 pt-3 font-mono text-[10.5px] uppercase tracking-[.14em] text-white/35', collapsed && !drawer && 'sr-only')}>{sec}</div>
            {list.map(([k, label, I, count]) => {
              const on = navActive(k);
              return (
                <button key={k} className={cn('nav-item group relative flex h-10 w-full items-center gap-3 rounded-[10px] px-2.5 text-left text-[13.5px] font-medium transition-colors',
                  on ? 'active bg-white/[.07] text-white' : 'text-rail-fg hover:bg-white/[.04] hover:text-white', collapsed && !drawer && 'justify-center px-0')}
                  aria-current={on ? 'page' : undefined} onClick={() => navTo(k)} title={collapsed ? label : undefined}>
                  {on && <span className="absolute inset-y-2 left-0 w-[3px] rounded-r bg-orange" aria-hidden />}
                  <I className={cn('size-[18px] shrink-0', on ? 'text-orange' : 'text-white/45 group-hover:text-white/80')} aria-hidden />
                  <span className={cn('nav-label truncate', collapsed && !drawer && 'sr-only')}>{label}</span>
                  {count ? <span className={cn('count ml-auto rounded-full px-1.5 font-mono text-[10.5px] leading-5 tnum', k === 'messages' ? 'alert-count bg-orange text-white' : 'bg-white/10 text-white/70', collapsed && !drawer && 'absolute right-1 top-1 ml-0 px-1 leading-4')}>{count > 99 ? '99+' : count}{k === 'messages' && <span className="sr-only"> mesaje necitite</span>}</span> : null}
                </button>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="grid gap-1 border-t border-white/5 pt-2">
        <button className={cn('nav-item flex h-11 w-full items-center gap-3 rounded-[10px] px-2 text-left text-[13px] text-rail-fg hover:bg-white/[.04] hover:text-white', page === 'account' && 'active bg-white/[.07] text-white', collapsed && !drawer && 'justify-center px-0')} onClick={() => go('account')} title={collapsed ? 'Cont' : undefined}>
          {session.loggedIn ? <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-navy font-display text-[11px] font-semibold text-white">{initials}</span> : <UserCircle className="size-[18px] shrink-0" aria-hidden />}
          <span className={cn('nav-label min-w-0 flex-1 truncate', collapsed && !drawer && 'sr-only')}>{session.loggedIn ? (session.company?.name || 'Contul meu') : 'Intră în cont'}</span>
        </button>
        {!drawer && <button className={cn('nav-item flex h-9 w-full items-center gap-3 rounded-[10px] px-2.5 text-[12.5px] text-white/40 hover:bg-white/[.04] hover:text-white', collapsed && 'justify-center px-0')} onClick={toggleSide} aria-label={collapsed ? 'Extinde meniul' : 'Restrânge meniul'}>{collapsed ? <PanelLeftOpen className="size-4" aria-hidden /> : <PanelLeftClose className="size-4" aria-hidden />}<span className={cn('nav-label', collapsed && 'sr-only')}>Restrânge</span></button>}
      </div>
    </aside>
  );

  const themeBtn = (
    <Button variant="ghost" size="icon" className="theme-toggle" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Comută pe tema luminoasă' : 'Comută pe tema întunecată'} title="Temă luminoasă / întunecată">
      {theme === 'dark' ? <Sun /> : <Moon />}
    </Button>
  );
  const footer = (
    <footer className="footer mt-auto border-t border-line px-5 py-6 text-[12.5px] text-muted max-lg:pb-28 sm:px-8">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-6 gap-y-2">
        <span className="font-display font-semibold text-fg-2">CargoBursa</span>
        <span>Licitație inversă pentru transport marfă · EUR, km</span>
        <span className="basis-full sm:basis-auto">Anunțurile marcate „D” (date demonstrative) sunt exemple, nu firme reale</span>
        <span className="flex flex-wrap gap-x-4 gap-y-1 sm:ml-auto">
          {[['help', 'Ajutor'], ['terms', 'Termeni'], ['privacy', 'Confidențialitate'], ['contact', 'Contact']].map(([k, l]) => <button key={k} className="link hover:text-fg" onClick={() => go(k)}>{l}</button>)}
          {analyticsEnabled && <button className="link hover:text-fg" onClick={() => setStorageSettingsOpen(true)}>Preferințe cookie</button>}
        </span>
      </div>
    </footer>
  );
  const body = loading || !ready ? (
    page === 'loads' || page === 'trucks' ? <Skeleton rows={8} />
      : <><div className="kpis mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="sk sk-kpi h-24 animate-pulse rounded-2xl bg-surface-2" />)}</div><Skeleton rows={6} /></>
  ) : (
    <ErrorBoundary key={page + (route.param || '')}>
      <Suspense fallback={<Skeleton />}>
      {page === 'notfound' && <NotFound go={go} />}
      {showChooser && <ModeChooser go={go} pick={pick} session={session} mode={mode} />}
      {page === 'choose' && !extraOn && <NotFound go={go} />}
      {landing && <Landing items={shownItems} go={go} onOpen={openItem} theme={theme} />}
      {page === 'dashboard' && !landing && !showChooser && <Dashboard items={shownItems} session={session} go={go} onOpen={openItem} companies={companies} extraOn={extraOn} />}
      {page === 'loads' && <ListingsPage kind="load" scope="auction" preset={route.param} items={shownItems.filter((l) => l.kind === 'load')} onOpen={openItem} onAdd={() => go('add-load')} companies={companies} session={session} go={go} onChanged={refresh} />}
      {page === 'cargo' && <ListingsPage kind="load" scope="other" items={shownItems.filter((l) => l.kind === 'load')} onOpen={openItem} onAdd={() => go('add-load')} companies={companies} session={session} go={go} onChanged={refresh} />}
      {page === 'trucks' && <ListingsPage kind="truck" items={shownItems.filter((l) => l.kind === 'truck')} onOpen={openItem} onAdd={() => go('add-truck')} companies={companies} session={session} go={go} onChanged={refresh} />}
      {page === 'mine' && gate(null) && <Gate g={gate(null)} />}
      {page === 'mine' && !gate(null) && <MyListings items={items} session={session} onOpen={openItem} onEdit={startEdit} onDelete={remove} go={go} companies={companies} />}
      {formGate && <Gate g={formGate} />}
      {(page === 'add-load' || page === 'add-truck') && !formGate && (
        <ListingForm key={(editing?.id || 'new') + kindForm} kind={editing ? editing.kind : kindForm} initial={editing}
          onSave={editing ? saveEdit : saveNew(kindForm)} onCancel={() => go(editing ? 'mine' : kindForm === 'load' ? 'loads' : 'trucks')} />
      )}
      {page === 'import' && (session.isAdmin ? <FacebookImport items={items} onSaveMany={saveMany} go={go} /> : <Card className="mx-auto max-w-xl"><EmptyState icon={ShieldCheck} title="Pagină disponibilă doar administratorilor" /></Card>)}
      {page === 'load' && String(route.param || '').startsWith('demo-vizitator-') && (!session.loggedIn
        ? <DemoLoadPreview l={demoLoads.find((d) => d.id === route.param)} go={go} onClose={() => go('loads')} />
        : <Card className="mx-auto max-w-xl"><EmptyState icon={ShieldCheck} title="Acesta a fost un exemplu demonstrativ" action={<Button variant="primary" onClick={() => go('loads')}>Vezi cursele reale</Button>}>Cursele demonstrative apar doar vizitatorilor. În contul tău vezi doar cursele reale.</EmptyState></Card>)}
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
      {page === 'admin' && (session.isAdmin ? <AdminPage key={route.param || 'admin'} param={route.param} go={go} say={say} companies={companies} onChanged={refresh} /> : <Card className="mx-auto max-w-xl"><EmptyState icon={ShieldCheck} title="Pagină disponibilă doar administratorilor" /></Card>)}
      </Suspense>
    </ErrorBoundary>
  );
  const overlays = (
    <>
      <StorageNotice settingsOpen={storageSettingsOpen} closeSettings={() => setStorageSettingsOpen(false)} />
      {demoOpen && <DemoLoadPreview l={demoOpen} go={go} onClose={() => setDemoOpen(null)} />}
      {open && <DetailModal l={open} onClose={() => setOpen(null)} company={companies[open.carrierId]} onCompany={(id) => go('company', id)} />}
    </>
  );
  const skip = <a className="skip-link absolute -top-12 left-2 z-[200] rounded-lg bg-brand px-3 py-2 font-semibold text-white focus:top-2" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Sari la conținut</a>;

  // pagina publică (vizitator pe „Acasă”): navigare de site, fără bara laterală
  if (landing) {
    return (
      <div className="shell landing-shell flex min-h-dvh flex-col bg-bg">
        {skip}
        <header className="topbar sticky top-0 z-40 border-b border-line bg-bg/80 backdrop-blur-xl">
          <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-3 px-3 sm:gap-6 sm:px-8">
            <button onClick={() => go('dashboard')} aria-label="CargoBursa" className="shrink-0"><span className="sm:hidden"><Logo variant="mark" height={30} /></span><span className="max-sm:hidden"><Logo variant="wordmark" height={36} /></span></button>
            <nav className="hidden items-center gap-1 md:flex" aria-label="Secțiuni">
              {[['loads', 'Licitații'], ['trucks', 'Camioane libere'], ['help', 'Cum funcționează']].map(([k, l]) => <Button key={k} variant="ghost" size="sm" onClick={() => go(k)}>{l}</Button>)}
            </nav>
            <div className="top-actions ml-auto flex items-center gap-1.5 sm:gap-2">
              {themeBtn}
              <Button variant="secondary" size="sm" className="login-btn sm:border-transparent sm:bg-transparent sm:shadow-none" onClick={() => go('account')}>Intră în cont</Button>
              <Button variant="primary" size="sm" className="login-btn" onClick={() => go('signup')}>Cont gratuit<ArrowRight className="max-sm:hidden" /></Button>
            </div>
          </div>
        </header>
        <main id="main" tabIndex={-1} className="flex-1 outline-none">{body}</main>
        {footer}
        <MobileNav items={BOTTOM} active={navActive} go={navTo} unread={unread} />
        {overlays}
      </div>
    );
  }

  return (
    <div className={cn('shell grid min-h-dvh lg:grid-cols-[var(--side)_1fr]', collapsed && !drawer && 'collapsed')} style={{ '--side': collapsed ? '72px' : '248px' }}>
      {skip}
      {sidebar}
      {drawer && <div className="overlay fixed inset-0 z-30 bg-midnight/60 backdrop-blur-sm" onClick={() => setDrawer(false)} />}
      <div className="main flex min-w-0 flex-col">
        <header className="topbar sticky top-0 z-20 border-b border-line bg-bg/80 backdrop-blur-xl">
          <div className="flex h-14 items-center gap-2 px-3 sm:gap-3 sm:px-6">
            <Button variant="ghost" size="icon" className="mobile-brand lg:hidden" onClick={() => setDrawer(true)} aria-label="Deschide meniul"><Menu /></Button>
            <button className="mobile-brand lg:hidden" onClick={() => go(inExtra ? 'extra' : 'dashboard')} aria-label="CargoBursa"><Logo variant="mark" height={26} /></button>
            <div className="crumb min-w-0 truncate font-display text-[15px] font-semibold max-lg:hidden">{showChooser ? 'Alege aplicația' : inExtra && page === 'extra' ? 'CargoExtra' : TITLES[page]}</div>
            <div className="top-actions ml-auto flex items-center gap-1.5 sm:gap-2">
              {session.loggedIn && session.company ? (
                <span className="role-chip inline-flex h-7 items-center rounded-full border border-line-2 px-2.5 text-[12px] font-medium text-fg-2 max-sm:hidden" title={session.isAdmin ? `Cont administrator · firma ta este înregistrată ca ${session.companyTypeLabel || 'firmă'}` : 'Tipul firmei tale'} data-testid="role-chip">{session.typeLabel}</span>
              ) : (
                session.loggedIn
                  ? (extraOn ? null : <Button size="sm" variant="primary" className="login-btn" onClick={() => go('account')}>Înregistrează firma</Button>)
                  : <><Button size="sm" variant="ghost" className="login-btn" onClick={() => go('account')}>Intră în cont</Button><Button size="sm" variant="primary" className="login-btn" onClick={() => go('signup')}>Cont gratuit</Button></>
              )}
              {needsActivation && <Button size="sm" variant="secondary" className="activate-btn border-brand/40 text-brand-fg" onClick={() => go('activation')} data-testid="activate-chip">{session.commercial === 'pending' ? 'În verificare' : <>Activează<span className="max-sm:hidden"> contul</span></>}</Button>}
              {session.loggedIn && (page === 'dashboard' || page === 'loads' || page === 'trucks') && <Button size="sm" variant="primary" className="max-md:hidden" onClick={() => go('add-load')}><Plus />Publică încărcare</Button>}
              {session.loggedIn && <NotificationBell session={session} go={go} />}
              {themeBtn}
              {session.loggedIn && <button className="user-chip inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-line-2 p-1 text-[13px] font-medium hover:bg-surface-2 md:pr-3" onClick={() => go('account')} aria-label="Contul meu"><span className="avatar-sm grid size-7 place-items-center rounded-full bg-navy font-display text-[11px] font-semibold text-white">{initials}</span><span className="max-w-40 truncate max-md:hidden">{session.company?.name || session.email}</span></button>}
            </div>
          </div>
        </header>

        <main id="main" className="container mx-auto w-full max-w-[1400px] flex-1 px-3 py-5 outline-none sm:px-6 sm:py-7 max-lg:pb-28" tabIndex={-1}>
          {body}
        </main>
        {footer}
      </div>

      <MobileNav items={BOTTOM} active={navActive} go={navTo} unread={unread} />
      {overlays}
    </div>
  );
}

// bara de navigare mobilă (stil aplicație nativă)
function MobileNav({ items, active, go, unread }) {
  return (
    <nav className={cn('bottom-nav fixed inset-x-0 bottom-0 z-30 grid border-t border-line bg-surface/85 px-2 pb-[max(env(safe-area-inset-bottom),10px)] pt-1.5 backdrop-blur-xl lg:hidden', items.length > 5 ? 'grid-cols-6' : 'grid-cols-5')} aria-label="Navigare mobilă">
      {items.map(([k, label, I]) => {
        const on = active(k);
        return (
          <button key={k} className={cn('relative flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10.5px] font-semibold', on ? 'active text-brand' : 'text-muted')} aria-current={on ? 'page' : undefined} onClick={() => go(k)}>
            <I className="size-[22px]" strokeWidth={on ? 2.2 : 1.8} aria-hidden /><span>{label}</span>
            {k === 'messages' && unread ? <span className="bn-badge absolute right-[calc(50%-20px)] top-0.5 min-w-4 rounded-full bg-orange px-1 font-mono text-[10px] leading-4 text-white">{unread > 99 ? '99+' : unread}<span className="sr-only"> mesaje necitite</span></span> : null}
          </button>
        );
      })}
    </nav>
  );
}
