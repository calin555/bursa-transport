// CargoExtra – administrare: statistici, setări (activare, comisioane, tarife, promoții), verificare șoferi,
// incidente, recenzii contestate, moderarea anunțurilor. Totul prin RPC-urile admin_extra_* (verifică is_admin pe server).
import { useCallback, useEffect, useState } from 'react';
import * as api from '../../data/api';
import { Skeleton, money } from '../ui';
import { Field, fmtDT, nav, parcelLabel, routeLabel } from './bits';
import { incidentKindLabel, incidentStatusLabel, roleLabel } from '../../data/extra/constants';
import { orderStatusLabel } from '../../data/extra/status';
import { DEFAULT_TARIFFS } from '../../data/extra/pricing';

export default function ExtraAdmin({ cfg, say, onCfg }) {
  const [stats, setStats] = useState(null);
  const [queue, setQueue] = useState(null);
  const load = useCallback(async () => {
    try { const [s, q] = await Promise.all([api.adminExtraStats(), api.adminExtraQueue()]); setStats(s || {}); setQueue(q || {}); } catch (e) { say(e.message, 'err'); setStats({}); setQueue({}); }
  }, [say]);
  useEffect(() => { load(); }, [load]);
  const act = (fn, ok) => async () => { try { await fn(); say(ok, 'ok'); await load(); } catch (e) { say(e.message, 'err'); } };
  if (!stats) return <div className="card"><Skeleton rows={8} /></div>;
  const k = (label, v) => <div className="kpi"><span className="muted small">{label}</span><b className="kpi-value">{v ?? '—'}</b></div>;
  return (
    <>
      <div className="kpis">
        {k('Șoferi activi', stats.driversActive)}{k('Clienți activi', stats.clientsActive)}{k('Colete publicate', stats.parcelsPublished)}{k('Colete transportate', stats.parcelsTransported)}
        {k('Trasee active', stats.routesActive)}{k('Valoare tranzacții', money(stats.totalValueEur))}{k('Comisioane', money(stats.commissionsEur))}{k('Rata de conversie', stats.conversionRate != null ? `${Math.round(stats.conversionRate * 100)}%` : '—')}
        {k('Incidente deschise', stats.incidentsOpen)}{k('Profile în verificare', stats.profilesPending)}
      </div>
      {stats.ordersByStatus && <section className="card"><h2>Comenzi pe status</h2><div className="stat-rows">{Object.entries(stats.ordersByStatus).map(([s, n]) => <div key={s}><span>{orderStatusLabel(s)}</span><b>{n}</b></div>)}</div></section>}
      {(stats.topRoutes || []).length > 0 && <section className="card"><h2>Cele mai căutate / folosite rute</h2><div className="stat-rows">{stats.topRoutes.map((r, i) => <div key={i}><span>{r.fromCity || r.from} → {r.toCity || r.to}</span><b>{r.parcels ?? r.count} colete{r.valueEur != null ? ` · ${money(r.valueEur)}` : ''}</b></div>)}</div></section>}
      <Settings cfg={cfg} say={say} onSaved={() => api.extraConfig(true).then(onCfg)} />

      <section className="card"><h2>Verificarea șoferilor</h2>
        {!(queue.profiles || []).length ? <p className="muted">Nicio cerere.</p> : <ul className="cx-list">{queue.profiles.map((p) => (
          <li key={p.userId} className="cx-item static"><span className="cx-item-main"><b>{p.displayName} · {roleLabel(p.role)}</b><span className="small">{p.verificationNote || 'fără notă'} · {fmtDT(p.updatedAt || p.createdAt)}</span></span>
            <span className="cx-item-side row wrap">
              <button className="btn small primary" onClick={act(() => api.adminExtraVerifyProfile(p.userId, 'verificat', p.role === 'sofer_angajat', 'Documente verificate'), 'Profil verificat')}>Verifică{p.role === 'sofer_angajat' ? ' + autorizare angajator' : ''}</button>
              <button className="btn small danger" onClick={act(() => api.adminExtraVerifyProfile(p.userId, 'respins', false, 'Documente insuficiente'), 'Profil respins')}>Respinge</button>
            </span></li>))}</ul>}
      </section>

      <section className="card"><h2>Incidente CargoExtra</h2>
        <p className="hint">Nicio vină automată: decizia se ia după răspunsul ambelor părți și analiza dovezilor.</p>
        {!(queue.incidents || []).length ? <p className="muted">Niciun incident deschis.</p> : <ul className="cx-list">{queue.incidents.map((i) => (
          <li key={i.id} className="cx-item static"><span className="cx-item-main"><b>{incidentKindLabel(i.kind)} · {incidentStatusLabel(i.status)}</b><span className="small">{i.description}</span>{i.response && <span className="small">Răspuns: {i.response}</span>}</span>
            <span className="cx-item-side row wrap">
              <button className="btn small" onClick={act(() => api.adminExtraDecideIncident(i.id, 'in_analiza', 'În analiză'), 'Marcat în analiză')}>În analiză</button>
              <button className="btn small primary" onClick={act(() => api.adminExtraDecideIncident(i.id, 'rezolvat', 'Rezolvat de administrator'), 'Incident rezolvat')}>Rezolvat</button>
              <button className="btn small danger" onClick={act(() => api.adminExtraDecideIncident(i.id, 'respins', 'Reclamație nefondată'), 'Incident respins')}>Respinge</button>
            </span></li>))}</ul>}
      </section>

      <section className="card"><h2>Recenzii contestate sau suspecte</h2>
        {!(queue.ratings || []).length ? <p className="muted">Nimic de analizat.</p> : <ul className="cx-list">{queue.ratings.map((r) => (
          <li key={r.id} className="cx-item static"><span className="cx-item-main"><b>{r.stars}★ {r.flaggedAbuse ? '· posibil abuz' : ''}{r.disputed ? ' · contestată' : ''}</b><span className="small">{r.comment || 'fără comentariu'}{r.disputeReason ? ` · motiv: ${r.disputeReason}` : ''}</span></span>
            <span className="cx-item-side row wrap">
              <button className="btn small" onClick={act(() => api.adminExtraResolveRating(r.id, false, 'Menținută'), 'Recenzie menținută')}>Menține</button>
              <button className="btn small danger" onClick={act(() => api.adminExtraResolveRating(r.id, true, 'Ascunsă de moderator'), 'Recenzie ascunsă')}>Ascunde</button>
            </span></li>))}</ul>}
      </section>

      <section className="card"><h2>Moderare anunțuri recente</h2>
        <ul className="cx-list">
          {(queue.parcels || []).map((p) => <ModItem key={p.id} label={`${p.code || ''} ${parcelLabel(p)}`} sub={p.description} hidden={p.status === 'ascuns'} onOpen={() => nav('colet/' + p.id)} onToggle={(hide, reason) => act(() => api.adminExtraModerate('parcel', p.id, hide, reason), hide ? 'Colet ascuns' : 'Colet re-afișat')()} />)}
          {(queue.routes || []).map((r) => <ModItem key={r.id} label={routeLabel(r)} sub={fmtDT(r.departAt)} hidden={r.status === 'ascuns'} onOpen={() => nav('traseu/' + r.id)} onToggle={(hide, reason) => act(() => api.adminExtraModerate('route', r.id, hide, reason), hide ? 'Traseu ascuns' : 'Traseu re-afișat')()} />)}
        </ul>
        <p className="hint">Toate acțiunile sunt înregistrate în jurnalul de audit (Administrare → Audit).</p>
      </section>
    </>
  );
}

function ModItem({ label, sub, hidden, onOpen, onToggle }) {
  return (
    <li className="cx-item static"><span className="cx-item-main"><b><button className="link" onClick={onOpen}>{label}</button>{hidden ? ' · ascuns' : ''}</b><span className="small muted">{sub}</span></span>
      <span className="cx-item-side">{hidden ? <button className="btn small" onClick={() => onToggle(false, null)}>Re-afișează</button> : <button className="btn small danger" onClick={() => onToggle(true, 'Încalcă regulile CargoExtra')}>Ascunde</button>}</span></li>
  );
}

function Settings({ cfg, say, onSaved }) {
  const [f, setF] = useState(() => ({
    enabled: !!cfg.enabled, requireVerifiedDriver: cfg.requireVerifiedDriver !== false, commissionPct: cfg.commissionPct ?? 10, commissionPctFirma: cfg.commissionPctFirma ?? 10,
    commissionMinEur: cfg.commissionMinEur ?? 1, promoZeroUntil: cfg.promoZeroUntil || '', cancelFreeHours: cfg.cancelFreeHours ?? 24,
    tariffs: JSON.stringify(cfg.tariffs || DEFAULT_TARIFFS, null, 1),
  }));
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const save = async () => {
    let tariffs;
    try { tariffs = JSON.parse(f.tariffs); } catch { say('Tarifele nu sunt JSON valid.', 'err'); return; }
    try {
      await api.adminExtraSettings({
        cargoextra_enabled: !!f.enabled, cargoextra_require_verified_driver: !!f.requireVerifiedDriver, cargoextra_commission_pct: +f.commissionPct,
        cargoextra_commission_pct_firma: +f.commissionPctFirma, cargoextra_commission_min_eur: +f.commissionMinEur, cargoextra_promo_zero_until: f.promoZeroUntil || null,
        cargoextra_cancel_free_hours: +f.cancelFreeHours, cargoextra_tariffs: tariffs,
      });
      say('Setări CargoExtra salvate', 'ok');
      onSaved?.();
    } catch (e) { say(e.message, 'err'); }
  };
  return (
    <section className="card"><h2>Setări CargoExtra</h2>
      <div className="alert"><span><b>Activarea publică</b> (feature flag) necesită validare juridică: modelul de comandă, statutul fiscal al șoferilor, asigurarea, furnizorul de plăți. Vezi docs/CARGOEXTRA.md §9.</span></div>
      <div className="form-grid">
        <label className="row small"><input type="checkbox" checked={f.enabled} onChange={set('enabled')} /> CargoExtra activat pentru toți utilizatorii</label>
        <label className="row small"><input type="checkbox" checked={f.requireVerifiedDriver} onChange={set('requireVerifiedDriver')} /> Șoferul trebuie verificat ca să primească o comandă</label>
        <Field label="Comision șoferi (%)"><input type="number" min="0" max="50" step="0.5" value={f.commissionPct} onChange={set('commissionPct')} /></Field>
        <Field label="Comision firme (%)"><input type="number" min="0" max="50" step="0.5" value={f.commissionPctFirma} onChange={set('commissionPctFirma')} /></Field>
        <Field label="Comision minim (€)"><input type="number" min="0" step="0.5" value={f.commissionMinEur} onChange={set('commissionMinEur')} /></Field>
        <Field label="Promoție comision 0 până la"><input type="date" value={f.promoZeroUntil} onChange={set('promoZeroUntil')} /></Field>
        <Field label="Tarife orientative (JSON)" wide hint="Benzi [min, max] în euro; peste 30 kg: bază + €/kg, plafonat la maxim."><textarea rows={8} value={f.tariffs} onChange={set('tariffs')} className="mono" /></Field>
      </div>
      <p className="hint">Coduri promoționale, abonamente, anunțuri promovate și bonusuri de recomandare: faza 2.</p>
      <div className="form-actions"><button className="btn primary" onClick={save}>Salvează setările</button></div>
    </section>
  );
}
