// CargoExtra – colete pe traseu. Rute: #/extra[/traseu-nou|colet-nou|traseu/<id>|colet/<id>|comanda/<id>|utilizator/<id>|activitate|profil|urmarire/<token>|admin|trasee|colete]
// Modul încărcat la cerere; vizibil doar cu feature flag (server `cargoextra_enabled`, build `VITE_FEATURE_CARGOEXTRA=1`) sau pentru administratori.
import { useCallback, useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import * as api from '../../data/api';
import { EmptyState, Skeleton } from '../ui';
import { CityList, nav } from './bits';
import ExtraHome from './ExtraHome';
import { ParcelForm, ProfileForm, RouteForm } from './ExtraForms';
import ExtraRoute from './ExtraRoute';
import ExtraParcel from './ExtraParcel';
import ExtraDashboard from './ExtraDashboard';
import ExtraPublicProfile from './ExtraPublicProfile';
import ExtraTrack from './ExtraTrack';
import ExtraAdmin from './ExtraAdmin';
import { isDriverRole } from '../../data/extra/constants';

const TABS = [['', 'Acasă'], ['activitate', 'Activitatea mea'], ['profil', 'Profil CargoExtra']];

export default function ExtraApp({ session, go, say, param }) {
  const [cfg, setCfg] = useState(null);
  const [routes, setRoutes] = useState([]);
  const [parcels, setParcels] = useState([]);
  const [act, setAct] = useState(null);
  const [err, setErr] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [view, id] = String(param || '').split('/');

  const reload = useCallback(async () => {
    try {
      const [r, p, a] = await Promise.all([api.extraListRoutes(), api.extraListParcels(), session.loggedIn ? api.extraMyActivity() : null]);
      setRoutes(r || []); setParcels(p || []); setAct(a); setErr('');
    } catch (e) { setErr(e.message); }
    setLoaded(true);
  }, [session.loggedIn]);
  useEffect(() => { api.extraConfig().then(setCfg); }, []);
  useEffect(() => { if (cfg && (api.extraVisible(cfg, session) || view === 'urmarire')) reload(); }, [cfg, reload, session, view]);
  useEffect(() => {
    document.title = view === 'urmarire' ? 'Urmărire colet · CargoExtra' : 'CargoExtra – colete pe traseu · CargoBursa';
  }, [view]);

  if (view === 'urmarire') return <ExtraTrack token={id} />;
  if (!cfg) return <div className="card"><Skeleton rows={6} /></div>;
  if (!api.extraVisible(cfg, session)) {
    return <div className="card narrow"><EmptyState icon={Package} title="CargoExtra – colete pe traseu: în curând">Modulul este în testare și va fi activat după validarea juridică. Între timp poți folosi bursa de transport CargoBursa.</EmptyState></div>;
  }
  const profile = act?.profile || null;
  const ctx = { session, go, say, cfg, routes, parcels, act, profile, reload, loaded, onCfg: setCfg };
  const needLogin = !session.loggedIn;
  const loginGate = (
    <div className="card narrow"><EmptyState icon={Package} title="Intră în cont ca să continui. Contul este gratuit, nu ai nevoie de firmă și e același cu cel CargoBursa."
      action={<><button className="btn primary" onClick={() => go('account')}>Intră în cont</button> <button className="btn" onClick={() => go('signup', 'persoana')}>Cont nou fără firmă</button></>} /></div>
  );
  const needProfile = (driver) => {
    if (needLogin) return loginGate;
    if (!profile || (driver && !isDriverRole(profile.role))) {
      return <ProfileForm {...ctx} reason={driver ? 'Ca să publici un traseu, alege un rol de șofer sau firmă transportatoare.' : 'Completează profilul CargoExtra (durează câteva secunde).'} onDone={reload} />;
    }
    return null;
  };

  let body;
  switch (view) {
    case 'traseu-nou': body = needProfile(true) || <RouteForm {...ctx} />; break;
    case 'colet-nou': body = needProfile(false) || <ParcelForm {...ctx} />; break;
    case 'traseu': body = <ExtraRoute key={id} id={id} {...ctx} />; break;
    case 'colet': body = <ExtraParcel key={id} id={id} {...ctx} />; break;
    case 'comanda': {
      const o = (act?.orders || []).find((x) => x.id === id);
      body = o ? <ExtraParcel key={o.parcelId} id={o.parcelId} {...ctx} /> : needLogin ? loginGate : !act ? <div className="card"><Skeleton rows={4} /></div> : <div className="card narrow"><EmptyState icon={Package} title="Comanda nu a fost găsită în contul tău." /></div>;
      break;
    }
    case 'utilizator': body = needLogin ? loginGate : <ExtraPublicProfile key={id} userId={id} {...ctx} />; break;
    case 'activitate': body = needLogin ? loginGate : <ExtraDashboard {...ctx} />; break;
    case 'profil': body = needLogin ? loginGate : <ProfileForm {...ctx} onDone={reload} />; break;
    case 'admin': body = session.isAdmin ? <ExtraAdmin {...ctx} /> : <div className="card narrow"><EmptyState icon={Package} title="Pagină disponibilă doar administratorilor" /></div>; break;
    default: body = <ExtraHome {...ctx} initialTab={view === 'colete' ? 'parcels' : 'routes'} />;
  }
  return (
    <div className="cx">
      <CityList />
      <div className="row cx-top">
        <div className="tabs" role="tablist" aria-label="CargoExtra">
          {[...TABS, ...(session.isAdmin ? [['admin', 'Administrare']] : [])].map(([k, l]) => (
            <button key={k} role="tab" aria-selected={view === k || (!view && !k)} className={view === k || (!view && !k) ? 'on' : ''} onClick={() => nav(k)}>{l}</button>
          ))}
        </div>
        {!cfg.enabled && <span className="badge test" title="Modulul nu este activat public; doar administratorii pot publica.">Previzualizare – neactivat public</span>}
      </div>
      {err && <div className="alert error-alert">{err}</div>}
      {body}
    </div>
  );
}
