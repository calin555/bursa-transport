// CargoBursa Agregate: aplicație separată, la /agregate. Rutele de aplicație sunt în hash (#/cereri), paginile locale au adrese proprii (/agregate/nisip/cluj/).
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, Factory, House, ListChecks, MessageSquare, Moon, PackagePlus, Sun, Truck, UserRound } from 'lucide-react';
import ErrorBoundary from '../components/ErrorBoundary';
import { DialogProvider, useDialog } from '../components/Dialog';
import { StorageNotice } from '../components/SitePages';
import { Logo, Skeleton, ToastProvider, useToast } from '../components/ui';
import { Button, cn } from '../components/kit';
import { analyticsEnabled, trackPageView } from '../data/analytics';
import { getThemePref, resolveTheme, setThemePref } from '../data/prefs';
import { countVisit } from '../data/visits';
import * as api from './api';
import { findSeoPage } from './seo';
import { pickRole, roleByPath, ROLES, rolesOf, savedRole, saveRole } from './roles';
import { ITEM_ICON, RoleSwitcher } from './components/RoleUi';
import { BASE, Ctx, go } from './components/common';
import Home from './components/Home';
import SeoPage from './components/SeoPage';
import Requests from './components/Requests';

const RequestForm = lazy(() => import('./components/RequestForm'));
const RequestDetail = lazy(() => import('./components/RequestDetail'));
const MapPage = lazy(() => import('./components/MapPage'));
const Providers = lazy(() => import('./components/Providers'));
const ProviderPage = lazy(() => import('./components/Providers').then((m) => ({ default: m.ProviderPage })));
import MarketSwitch from '../components/MarketSwitch';
import { BRAND, MAIN, SHORT_BRAND, STANDALONE } from './site';
// panourile de rol (aici apare și selectorul de piață; pe constructbursa.ro nu: acolo e doar Agregate)
const ROLE_PAGES = ['cumparator', 'furnizor', 'transportator', 'utilaje'];
const ContactPage = lazy(() => import('../components/ContactPage'));
const Account = lazy(() => import('./components/Account'));
const MyProvider = lazy(() => import('./components/ProviderSetup'));
const Orders = lazy(() => import('./components/Orders'));
const OrderDetail = lazy(() => import('./components/Orders').then((m) => ({ default: m.OrderDetail })));
const Messages = lazy(() => import('./components/Messages'));
const Thread = lazy(() => import('./components/Messages').then((m) => ({ default: m.Thread })));
const Notifications = lazy(() => import('./components/Messages').then((m) => ({ default: m.Notifications })));
const Admin = lazy(() => import('./components/Admin'));
const Dashboard = lazy(() => import('./components/Dashboard'));

const TITLES = { contact: 'Contact', cumparator: 'Panou cumpărător', furnizor: 'Panou furnizor', transportator: 'Panou transportator', utilaje: 'Panou utilaje și servicii', 'devino-utilaje': 'Înscrie utilajele', 'cere-oferta': 'Cere oferte', cereri: 'Cereri disponibile', cerere: 'Cerere', furnizori: 'Furnizori și servicii', harta: 'Harta furnizorilor', firma: 'Firmă', cont: 'Contul meu', 'firma-mea': 'Firma mea', 'devino-furnizor': 'Devino furnizor', 'devino-transportator': 'Devino transportator', comenzi: 'Comenzile mele', comanda: 'Comandă', mesaje: 'Mesaje', notificari: 'Notificări', admin: 'Administrare Agregate' };
const parse = () => location.hash.replace(/^#\/?/, '').split('?')[0].split('/').map((x) => { try { return decodeURIComponent(x); } catch { return ''; } });
const slugPath = () => (location.pathname.startsWith(BASE) ? location.pathname.slice(BASE.length).replace(/index\.html$/, '') : '');

export default function App() { return <ToastProvider><DialogProvider><Shell /></DialogProvider></ToastProvider>; }

function Shell() {
  const say = useToast(), dialog = useDialog();
  const [route, setRoute] = useState(parse);
  const [session, setSession] = useState(api.getSession), [ready, setReady] = useState(false);
  const [me, setMe] = useState(undefined), [meta, setMeta] = useState(null), [metaErr, setMetaErr] = useState('');
  const [cookies, setCookies] = useState(false);
  const [theme, setTheme] = useState(() => resolveTheme(getThemePref()));
  const seo = useMemo(() => findSeoPage(slugPath()), []);
  const [page, a, b] = route;

  const reload = useCallback(async () => { try { setMe((await api.me()) || null); } catch { setMe((o) => o ?? null); } }, []);
  const loadMeta = useCallback(() => { setMetaErr(''); api.meta().then(setMeta, (e) => setMetaErr(e.message)); }, []);
  useEffect(() => {
    api.initSession().then(setSession).catch(() => {}).finally(() => setReady(true)); loadMeta();
    return api.onSessionChange(setSession);
  }, [loadMeta]);
  useEffect(() => {
    if (!ready) return undefined;
    if (!session.loggedIn) { setMe(null); return undefined; }
    setMe(undefined); reload();
    // întors de la Google: revenim pe ruta de unde a plecat (cheia e AFTER_GOOGLE din Account.jsx)
    try { const back = sessionStorage.getItem('agg:dupa-google'); if (back != null) { sessionStorage.removeItem('agg:dupa-google'); if (back && !location.hash) location.hash = back; } } catch { /* mod privat */ }
    const t = setInterval(() => { if (document.visibilityState === 'visible') reload(); }, 45000);
    return () => clearInterval(t);
  }, [ready, session.loggedIn, session.uid, reload]);
  useEffect(() => { const on = () => { setRoute(parse()); window.scrollTo(0, 0); }; window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); }, []);
  useEffect(() => {
    document.title = page ? `${TITLES[page] || 'Pagină inexistentă'} | ${BRAND}` : seo?.title || `Agregate livrate direct la tine | ${BRAND}`;
    const path = '/agregate/' + (page ? page + (a ? '/:id' : '') : seo?.path || '');     // fără identificatori
    trackPageView(path, document.title); countVisit(path);
  }, [page, a, seo]);

  const ctx = useMemo(() => ({ session, ready, me, meta, reload, say, dialog }), [session, ready, me, meta, reload, say, dialog]);
  const p = me?.provider?.active ? me.provider : null;
  // roluri: deținute (server) și activ (context de afișare, ținut în browser; se schimbă fără delogare)
  const held = useMemo(() => (session.loggedIn ? rolesOf(me) : []), [session.loggedIn, me]);
  const routeRole = roleByPath(page);
  const [saved, setSaved] = useState(savedRole);
  const role = session.loggedIn ? pickRole(held, saved, routeRole) : null;
  useEffect(() => { if (routeRole && held.includes(routeRole) && routeRole !== saved) { saveRole(routeRole); setSaved(routeRole); } }, [routeRole, held, saved]);
  const pickRoleUi = (k) => { saveRole(k); setSaved(k); go(ROLES[k].path); };
  const R = role ? ROLES[role] : null;
  const SHORT = { panou: 'Panou', solicita: 'Cere ofertă', oferte: 'Oferte', comenzi: 'Comenzi', cereri: 'Cereri', catalog: 'Catalog', curse: 'Curse', flota: 'Flotă', lucrari: 'Lucrări', utilaje: 'Utilaje' };
  const roleItem = (k) => (k === 'panou' ? [R.path, 'Panou', ITEM_ICON.panou] : [R.items.find((i) => i[0] === k)[2], SHORT[k], ITEM_ICON[k]]);
  const cur = [page, a].filter(Boolean).join('/');
  const NAV = R ? [...R.bottom.map(roleItem).map(([k, l]) => [k, l]), ['furnizori', 'Furnizori'], ...(session.loggedIn ? [['mesaje', 'Mesaje', me?.unread_messages]] : []), ...(me?.is_admin ? [['admin', 'Administrare']] : [])] : [['cereri', 'Cereri'], ['furnizori', 'Furnizori'], ['harta', 'Hartă'], ...(session.loggedIn ? [['comenzi', 'Comenzi'], ['mesaje', 'Mesaje', me?.unread_messages]] : []), ...(p ? [['firma-mea', 'Firma mea']] : []), ...(me?.is_admin ? [['admin', 'Administrare']] : [])];
  const BOTTOM = R ? [...R.bottom.map(roleItem), ['cont', 'Cont', UserRound]] : [['', 'Acasă', House], ['cereri', 'Cereri', ListChecks], p ? ['firma-mea', 'Firma', p.is_supplier ? Factory : Truck] : ['cere-oferta', 'Cere ofertă', PackagePlus], ['comenzi', 'Comenzi', Truck], ['cont', 'Cont', UserRound]];
  const on = (k) => (page || '') === k && !(R && k === R.path && a) || (k.includes('/') && cur === k) || (k === 'cereri' && page === 'cerere') || (k === 'comenzi' && page === 'comanda') || (k === 'furnizori' && page === 'firma');
  const wait = session.loggedIn && me === undefined && ['cere-oferta', 'cereri', 'cont', 'firma-mea', 'devino-furnizor', 'devino-transportator', 'devino-utilaje', 'admin', 'cumparator', 'furnizor', 'transportator', 'utilaje'].includes(page);

  const view = () => {
    switch (page) {
      case '': return seo ? <SeoPage pg={seo} /> : <Home />;
      case 'cere-oferta': return <RequestForm key={a + '|' + b} slug={a} mode={b} />;
      case 'cereri': return <Requests key={p?.id || 'x'} />;
      case 'cerere': return <RequestDetail key={a} id={a} />;
      case 'harta': return <MapPage key={a || 'x'} kind={a} />;
      case 'furnizori': return <Providers />;
      case 'firma': return <ProviderPage key={a} id={a} />;
      case 'cont': return <Account tab={a} />;
      case 'firma-mea': return <MyProvider tab={a} />;
      case 'devino-furnizor': return <MyProvider want="furnizor" />;
      case 'devino-transportator': return <MyProvider want="transportator" />;
      case 'devino-utilaje': return <MyProvider want="utilaje" />;
      case 'comenzi': return <Orders />;
      case 'comanda': return <OrderDetail key={a} id={a} />;
      case 'mesaje': return a && b ? <Thread key={a + b} r={a} p={b} /> : <Messages />;
      case 'notificari': return <Notifications />;
      case 'admin': return <Admin tab={a} />;
      case 'contact': return <ContactPage go={() => { location.href = `${MAIN}#/confidentialitate`; }} />;
      case 'cumparator': case 'furnizor': case 'transportator': case 'utilaje': return <Dashboard key={page} role={routeRole} tab={a} held={held} />;
      default: return <div className="py-16 text-center"><h1 className="font-display text-[26px] font-semibold">Pagina nu există</h1><Button variant="primary" className="mt-5" onClick={() => go('')}>Mergi la prima pagină</Button></div>;
    }
  };
  return (
    <Ctx.Provider value={ctx}>
      <div className={cn('flex min-h-dvh flex-col bg-bg', role && 'role-' + role)} data-role={role || undefined}>
        <a className="absolute -top-12 left-2 z-[200] rounded-lg bg-brand px-3 py-2 font-semibold text-white focus:top-2" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Sari la conținut</a>
        <header className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur-xl">
          <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-2 px-4 sm:gap-4 sm:px-6">
            <a href={seo ? BASE : '#/'} aria-label={`${BRAND}, prima pagină`} className="flex shrink-0 items-center gap-2.5">{STANDALONE ? <Logo variant="mark" height={30} /> : <><span className="sm:hidden"><Logo variant="mark" height={26} /></span><span className="max-sm:hidden"><Logo variant="wordmark" height={34} /></span></>}<span className={cn(!STANDALONE && 'border-l border-line-2 pl-2.5', 'font-display text-[17px] font-semibold tracking-[-0.02em] text-fg', session.loggedIn && 'max-sm:hidden')}>{SHORT_BRAND}</span></a>
            <nav className="ml-3 hidden items-center gap-0.5 lg:flex" aria-label="Meniu Agregate">{NAV.map(([k, l, n]) => <a key={k} href={'#/' + k} aria-current={on(k) ? 'page' : undefined} className={cn('rounded-lg px-3 py-2 text-[14px] font-medium', on(k) ? 'bg-surface-3 text-fg' : 'text-fg-2 hover:bg-surface-2')}>{l}{n > 0 && <span className="ml-1.5 rounded-full bg-brand px-1.5 text-[11px] font-semibold text-white">{n}</span>}</a>)}</nav>
            <div className="ml-auto flex items-center gap-1">
              {(!role || role === 'BUYER') && <Button variant="primary" size="sm" className="mr-1 max-md:hidden" onClick={() => go('cere-oferta')}>Cere ofertă</Button>}
              {session.loggedIn && me !== undefined && <RoleSwitcher held={held} active={role} onPick={pickRoleUi} />}
              {session.loggedIn && <><a href="#/mesaje" aria-label={`Mesaje${me?.unread_messages ? `, ${me.unread_messages} necitite` : ''}`} className="relative grid size-10 place-items-center rounded-lg text-fg-2 hover:bg-surface-2 lg:hidden"><MessageSquare className="size-5" aria-hidden />{me?.unread_messages > 0 && <span className="absolute right-1.5 top-1.5 size-2.5 rounded-full border-2 border-bg bg-brand" />}</a><a href="#/notificari" aria-label={`Notificări${me?.unread ? `, ${me.unread} necitite` : ''}`} className="relative grid size-10 place-items-center rounded-lg text-fg-2 hover:bg-surface-2"><Bell className="size-5" aria-hidden />{me?.unread > 0 && <span className="absolute right-1.5 top-1.5 size-2.5 rounded-full border-2 border-bg bg-brand" />}</a></>}
              <Button variant="ghost" size="icon" onClick={() => setTheme(setThemePref(theme === 'dark' ? 'light' : 'dark'))} aria-label={theme === 'dark' ? 'Comută pe tema luminoasă' : 'Comută pe tema întunecată'}>{theme === 'dark' ? <Sun /> : <Moon />}</Button>
              <Button size="sm" className={session.loggedIn ? 'max-lg:hidden' : ''} onClick={() => go('cont')}>{session.loggedIn ? 'Contul meu' : 'Intră în cont'}</Button>
            </div>
          </div>
        </header>
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1240px] flex-1 px-4 py-5 outline-none sm:px-6 sm:py-8">
          {metaErr && <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-bad/30 bg-bad-soft px-4 py-3 text-[14px]"><span className="flex-1">{metaErr}</span><Button size="sm" onClick={loadMeta}>Încearcă din nou</Button></div>}
          {!STANDALONE && ((page === '' && !seo) || ROLE_PAGES.includes(page)) && <MarketSwitch active="agregate" className="mb-5" />}
          <ErrorBoundary key={route.join('/')}><Suspense fallback={<Skeleton rows={5} />}>{wait ? <Skeleton rows={5} /> : view()}</Suspense></ErrorBoundary>
        </main>
        <footer className="mt-8 border-t border-line px-4 py-7 text-[13px] text-muted max-lg:pb-28 sm:px-6"><div className="mx-auto flex max-w-[1240px] flex-wrap gap-x-5 gap-y-2.5">{me?.is_admin && <a className="font-semibold text-fg-2 hover:text-fg lg:hidden" href="#/admin">Administrare</a>}<a className="text-muted hover:text-fg" href="#/furnizori">Furnizori și servicii</a><a className="text-muted hover:text-fg" href="#/harta">Harta furnizorilor</a><a className="text-muted hover:text-fg" href={`${BASE}agregate-de-constructii-cu-transport/`}>Agregate cu transport</a><a className="text-muted hover:text-fg" href={`${BASE}transport-basculanta/`}>Transport basculantă</a><a className="text-muted hover:text-fg" href={`${BASE}beton/`}>Beton</a><a className="text-muted hover:text-fg" href={`${BASE}asfaltare/`}>Asfaltare</a><a className="text-muted hover:text-fg" href={`${BASE}pompe-de-beton/`}>Pompe de beton</a><a className="text-muted hover:text-fg" href={`${MAIN}#/termeni`}>Termeni</a><a className="text-muted hover:text-fg" href={`${MAIN}#/confidentialitate`}>Confidențialitate</a><a className="text-muted hover:text-fg" href="#/contact">Contact</a>{analyticsEnabled && <button type="button" className="hover:text-fg" onClick={() => setCookies(true)}>Preferințe cookie</button>}</div></footer>
        <nav aria-label="Navigare mobilă" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface/90 px-1 pb-[max(env(safe-area-inset-bottom),8px)] pt-1.5 backdrop-blur-xl lg:hidden">{BOTTOM.map(([k, l, I]) => <a key={k} href={k === '' && seo ? BASE : '#/' + k} aria-current={on(k) ? 'page' : undefined} className={cn('flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold', on(k) ? 'text-brand-fg' : 'text-muted')}><I className="size-[22px]" strokeWidth={1.9} aria-hidden />{l}</a>)}</nav>
        <StorageNotice settingsOpen={cookies} closeSettings={() => setCookies(false)} />
      </div>
    </Ctx.Provider>
  );
}
