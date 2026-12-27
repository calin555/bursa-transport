// Piese comune ale modulului Agregate.
import { cloneElement, createContext, lazy, Suspense, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { Check, FileText, ImagePlus, LocateFixed, Loader2, ShieldCheck, Trash2 } from 'lucide-react';
import { Badge, Button, Card, Field, Input, Select, cn } from '../../components/kit';
import { EmptyState, Skeleton } from '../../components/ui';
import * as api from '../api';
import { COUNTIES, countyName, countyOf, findPlace, placesIn } from '../geo';
import { artOf } from '../materials';
import { ANAF_STATE } from '../anaf';

const MapPicker = lazy(() => import('./MapPicker'));
export { AGG_BASE as BASE } from '../site';
import { AGG_ASSETS } from '../site';
export const imgOf = (slug) => `${AGG_ASSETS}mat/${artOf(slug)}.webp`;
export const go = (path) => { location.hash = '#/' + path; };

// contextul modulului: { session, me, meta, reload, say, dialog }
export const Ctx = createContext(null);
export const useAgg = () => useContext(Ctx);

export function useLoad(fn, deps) {
  const [s, setS] = useState({ loading: true, data: null, err: null });
  const seq = useRef(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const cb = useCallback(fn, deps);
  const reload = useCallback(async () => {
    const my = ++seq.current;
    try { const data = await cb(); if (my === seq.current) setS({ loading: false, data, err: null }); } catch (e) { if (my === seq.current) setS((o) => ({ loading: false, data: o.data, err: e.message })); }
  }, [cb]);
  useEffect(() => { setS((o) => ({ ...o, loading: true })); reload(); return () => { seq.current++; }; }, [reload]);
  return { ...s, reload };
}
export function Loaded({ q, children, rows = 4 }) {
  if (q.data == null && q.loading) return <Skeleton rows={rows} />;
  if (q.data == null && q.err) return <Card><EmptyState title="Datele nu s-au încărcat" action={<Button onClick={q.reload}>Încearcă din nou</Button>}>{q.err}</EmptyState></Card>;
  return children(q.data);
}
// rulează o acțiune: blochează butonul, afișează eroarea, întoarce true la succes
export function useAct() {
  const { say } = useAgg();
  const [busy, setBusy] = useState('');
  const act = useCallback(async (key, fn, ok) => {
    setBusy(key);
    try { await fn(); if (ok) say(ok, 'ok'); return true; } catch (e) { say(e.message, 'err'); return false; } finally { setBusy(''); }
  }, [say]);
  return [act, busy];
}

export function F({ label, hint, required, className, children }) {
  const id = useId();
  return <Field label={label} hint={hint} required={required} htmlFor={id} className={className}>{cloneElement(children, { id })}</Field>;
}
export const Num = (p) => <Input inputMode="decimal" autoComplete="off" {...p} />;
export function Choice({ options, value, onChange, label, cols = 'sm:grid-cols-3' }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('grid gap-2', cols)}>
      {options.map(([v, t, sub]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={cn('min-h-12 rounded-xl border px-3.5 py-2.5 text-left text-[13.5px] font-semibold transition-colors', value === v ? 'border-brand bg-brand-soft text-fg' : 'border-line-2 bg-surface text-fg-2 hover:bg-surface-2')}>
          <span className="flex items-center gap-2">{t}{value === v && <Check className="ml-auto size-4 shrink-0 text-brand" aria-hidden />}</span>
          {sub && <span className="mt-0.5 block text-[12px] font-normal text-muted">{sub}</span>}
        </button>
      ))}
    </div>
  );
}
export const Status = ({ map, s }) => { const [t, tone] = map[s] || [s, 'neutral']; return <Badge tone={tone}>{t}</Badge>; };
// insigna statutului ANAF (verde „Verificată ANAF” doar pentru firmele confirmate de serviciul oficial)
export const AnafBadge = ({ s, small }) => { const x = ANAF_STATE[s]; return x ? <Badge tone={x.tone} size={small ? 'sm' : 'md'} title={s === 'verificata' ? 'Firmă activă, confirmată prin serviciul web ANAF' : undefined}>{s === 'verificata' && <ShieldCheck />}{x.label}</Badge> : null; };
export const Verified = ({ on, small }) => (on ? <Badge tone="ok" size={small ? 'sm' : 'md'}><ShieldCheck />Verificat</Badge> : <Badge tone="outline" size={small ? 'sm' : 'md'}>Neverificat</Badge>);
export function Rows({ items, className }) {
  return (
    <dl className={cn('grid gap-x-6 gap-y-2.5 text-[13.5px] sm:grid-cols-2', className)}>
      {items.filter(Boolean).map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-b border-line pb-2"><dt className="text-muted">{k}</dt><dd className="min-w-0 break-words text-right font-medium text-fg">{v ?? 'nespecificat'}</dd></div>)}
    </dl>
  );
}
export function CountySelect({ value, onChange, any, ...p }) {
  return <Select value={value || ''} onChange={(e) => onChange(e.target.value)} {...p}><option value="">{any || 'Alege județul'}</option>{COUNTIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</Select>;
}

// județ + localitate + punct pe hartă. value = { county, locality, lat, lng, exact }
export function PlacePicker({ value, onChange, mapHint = 'Atinge harta ca să pui punctul exact.', map = true }) {
  const listId = useId();
  const { say } = useAgg();
  const v = value || {};
  const set = (patch) => onChange({ ...v, ...patch });
  // centrul localității alese, până când omul pune punctul exact
  const locality = (name, county = v.county) => { const p = findPlace(name, county); set({ county, locality: name, ...(p && !v.exact ? { lat: p.lat, lng: p.lng } : {}) }); };
  const locate = () => navigator.geolocation?.getCurrentPosition((g) => set({ lat: g.coords.latitude, lng: g.coords.longitude, exact: true }), () => say('Locația nu este disponibilă. Atinge harta ca să pui punctul.', 'info'), { enableHighAccuracy: true, timeout: 10000 });
  const c = countyOf(v.county);
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <F label="Județ" required><CountySelect value={v.county} onChange={(county) => { const k = countyOf(county); set({ county, locality: county === 'B' ? 'București' : v.county === county ? v.locality : '', exact: false, lat: k?.lat, lng: k?.lng }); }} /></F>
        <F label="Localitate" required><Input value={v.locality || ''} list={listId} maxLength={80} autoComplete="off" onChange={(e) => locality(e.target.value)} placeholder="ex. Huedin" /></F>
        <datalist id={listId}>{placesIn(v.county).map((p) => <option key={p.name} value={p.name} />)}</datalist>
      </div>
      {map && (
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-3"><span className="text-[12.5px] font-medium text-fg-2">Punctul pe hartă<span className="text-brand"> *</span></span><Button size="sm" variant="ghost" onClick={locate}><LocateFixed />Locația mea</Button></div>
          <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-surface-2" />}><MapPicker lat={v.lat ?? c?.lat} lng={v.lng ?? c?.lng} pinned={v.lat != null && !!v.locality} exact={!!v.exact} onPick={(lat, lng) => set({ lat, lng, exact: true })} /></Suspense>
          <p className="mt-1 text-[12px] text-muted">{v.exact ? 'Punctul este setat.' : mapHint}</p>
        </div>
      )}
    </div>
  );
}
export const placeText = (county, locality) => (county === 'B' ? 'București' : `${locality}, ${countyName(county)}`);

// fișiere încărcate imediat; value = listă de căi
export function Files({ value = [], onChange, max = 6, pub, pdf, label }) {
  const [act, busy] = useAct();
  const id = useId();
  const add = async (list) => { let cur = value; for (const f of [...list].slice(0, max - value.length)) { await act('up', async () => { cur = [...cur, await api.upload(f, { pub, pdf })]; onChange(cur); }); } };
  return (
    <div>
      <span className="mb-1.5 block text-[12.5px] font-medium text-fg-2">{label}</span>
      <div className="flex flex-wrap gap-2.5">
        {value.map((p) => <div key={p} className="relative"><Thumb path={p} pub={pub} /><button type="button" className="absolute -right-2 -top-2 grid size-7 place-items-center rounded-full border border-line-2 bg-surface text-bad shadow" aria-label="Scoate fișierul" onClick={() => onChange(value.filter((x) => x !== p))}><Trash2 className="size-3.5" /></button></div>)}
        {value.length < max && (
          <label htmlFor={id} className="grid size-20 cursor-pointer place-items-center rounded-xl border border-dashed border-line-2 bg-surface-2 text-center text-[11.5px] text-muted focus-within:border-brand hover:text-fg">
            {busy ? <Loader2 className="size-5 animate-spin" aria-label="Se încarcă" /> : <span className="grid place-items-center gap-1"><ImagePlus className="size-5" aria-hidden />Adaugă</span>}
            <input id={id} type="file" className="sr-only" multiple accept={pdf ? 'image/jpeg,image/png,image/webp,application/pdf' : 'image/jpeg,image/png,image/webp'} disabled={!!busy} onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
          </label>
        )}
      </div>
    </div>
  );
}
export function Thumb({ path, pub, label }) {
  const [url, setUrl] = useState(pub ? api.publicUrl(path) : null);
  const pdf = /\.pdf$/.test(path);
  useEffect(() => { let on = true; if (!pub && !pdf) api.fileUrl(path).then((u) => on && setUrl(u), () => {}); return () => { on = false; }; }, [path, pub, pdf]);
  const { say } = useAgg();
  // linkul semnat expiră în 5 minute: îl cerem din nou la deschidere; fereastra se deschide înainte de await, altfel o blochează telefonul
  const open = async () => { if (pub) { window.open(url, '_blank', 'noopener'); return; } const w = window.open('', '_blank'); try { const u = await api.fileUrl(path); if (w) { w.opener = null; w.location = u; } else location.href = u; } catch (e) { w?.close(); say(e.message, 'err'); } };
  return <button type="button" onClick={open} className="grid size-20 place-items-center overflow-hidden rounded-xl border border-line-2 bg-surface-2 text-[11.5px] text-muted" aria-label={label || 'Deschide fișierul'}>{url && !pdf ? <img src={url} alt="" className="size-full object-cover" /> : <span className="grid place-items-center gap-1"><FileText className="size-6" aria-hidden />{pdf ? 'PDF' : 'Foto'}</span>}</button>;
}
export function Back({ to, children }) { return <a href={'#/' + to} className="mb-3 inline-flex min-h-9 items-center text-[13px] font-medium text-muted hover:text-fg">← {children}</a>; }
export const Note = ({ tone = 'info', className, ...p }) => <div className={cn('rounded-xl border px-4 py-3 text-[13.5px] leading-relaxed', { info: 'border-info/25 bg-info-soft text-fg-2', warn: 'border-warn/30 bg-warn-soft text-fg-2', ok: 'border-ok/25 bg-ok-soft text-fg-2', bad: 'border-bad/30 bg-bad-soft text-fg-2' }[tone], className)} {...p} />;
