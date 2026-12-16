import { Search } from 'lucide-react';
import { useState } from 'react';
import ListingFields from './ListingFields';
import { Badge, Button, Card, Field, Input, PageHeader, Textarea, cn } from './kit';
import { parseFacebookPost, splitPosts, REQUIRED_LABELS } from '../parser/facebookParser';
import { SAMPLE_FB_TEXTS } from '../parser/samples';
import { isDuplicateSource } from '../data/api';
import { validate, normalizeFields } from '../validation';
import { safeSourceUrl, isValidSourceUrl } from '../utils';

let seq = 0;
const makeDraft = (text, opts, kind) => {
  const r = parseFacebookPost(text, { ...opts, kind });
  return { key: ++seq, text, kind: r.kind, values: r.fields, missing: r.missing, warnings: r.warnings, confidence: r.confidence,
    include: true, errors: {}, sourceUrl: opts.sourceUrl || '', author: opts.author || '', group: opts.group || '', open: true };
};

export default function FacebookImport({ items, onSaveMany, go }) {
  const [raw, setRaw] = useState('');
  const [postUrl, setPostUrl] = useState('');
  const [author, setAuthor] = useState('');
  const [group, setGroup] = useState('');
  const [drafts, setDrafts] = useState([]);
  const [msg, setMsg] = useState('');

  const analyze = () => {
    let posts = splitPosts(raw);
    if (!posts.length && raw.trim().length >= 5) posts = [raw.trim()];
    if (!posts.length) { setMsg('Lipește mai întâi textul unei postări.'); setDrafts([]); return; }
    const single = posts.length === 1;
    setDrafts(posts.map((t) => makeDraft(t, { author, group, sourceUrl: single ? postUrl.trim() : '' })));
    setMsg(single ? '' : `Am găsit ${posts.length} postări (separate prin rânduri goale). Completează linkul fiecăreia, dacă îl ai.`);
  };
  const loadSamples = () => { setRaw(SAMPLE_FB_TEXTS.join('\n\n')); setPostUrl(''); setMsg('Exemple încărcate – apasă „Analizează”.'); setDrafts([]); };
  const patch = (key, p) => setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, ...p } : d)));
  const switchKind = (d, kind) => { if (kind !== d.kind) setDrafts((ds) => ds.map((x) => (x.key === d.key ? { ...makeDraft(d.text, { author: d.author, group: d.group, sourceUrl: d.sourceUrl }, kind), key: d.key } : x))); };

  const saveAll = async () => {
    const chosen = drafts.filter((d) => d.include);
    if (!chosen.length) { setMsg('Nu ai selectat niciun anunț.'); return; }
    const ok = [], next = [];
    for (const d of drafts) {
      if (!d.include) { next.push(d); continue; }
      const errors = validate(d.kind, { ...d.values, bidMode: 'contact' });
      if (!isValidSourceUrl(d.sourceUrl)) errors.sourceUrl = 'Linkul trebuie să fie o postare https://…facebook.com/';
      const dup = isDuplicateSource(d.sourceUrl, items);
      if (Object.keys(errors).length || dup) next.push({ ...d, errors, dupWarn: dup });
      else ok.push({ kind: d.kind, ...normalizeFields(d.kind, { ...d.values, bidMode: 'contact' }), bidMode: 'contact', source: 'facebook', sourceUrl: safeSourceUrl(d.sourceUrl), sourceAuthor: d.author.trim(), sourceGroup: d.group.trim(), sourceText: d.text });
    }
    if (ok.length) await onSaveMany(ok);
    setDrafts(next);
    if (!next.some((d) => d.include)) { setRaw(''); setPostUrl(''); setMsg(''); go('mine'); }
    else setMsg(`${ok.length} salvate. ${next.filter((d) => d.include).length} necesită corecturi (câmpuri marcate) sau sunt duplicate.`);
  };

  return (
    <section className="animate-fade-up max-lg:pb-28">
      <PageHeader eyebrow="Import" title="Import din Facebook" sub="Lipește textul unui anunț (sau mai multe, separate printr-un rând gol). Aplicația recunoaște ruta, data, greutatea, vehiculul, prețul și telefonul – tu verifici și salvezi." />

      <Card as="div" className="p-5">
        <Field label="Text postare / postări">
          <Textarea className="font-mono text-[13px]" rows={8} value={raw} onChange={(e) => setRaw(e.target.value)}
            placeholder={'Ex.:\nOFER INCARCATURA Bucuresti - Budapesta, 22t, 33 paleti, prelata, incarcare maine. Pret 950 euro. Tel 0700 000 301\n\n(rând gol) următoarea postare…'} />
        </Field>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Field label="Link postare (opțional)"><Input type="url" value={postUrl} onChange={(e) => setPostUrl(e.target.value)} placeholder="https://www.facebook.com/groups/…/posts/…" /></Field>
          <Field label="Autor (opțional)"><Input value={author} onChange={(e) => setAuthor(e.target.value)} /></Field>
          <Field label="Grup (opțional)"><Input value={group} onChange={(e) => setGroup(e.target.value)} placeholder="ex. BURSA DE TRANSPORT" /></Field>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="primary" onClick={analyze}><Search aria-hidden /> Analizează</Button>
          <Button onClick={loadSamples}>Încarcă exemple</Button>
        </div>
        <p className="mt-3 text-[12.5px] text-muted">Doar cu rol de import manual: aplicația nu accesează Facebook. Postează doar anunțuri publice și respectă datele personale ale autorilor.</p>
      </Card>

      {msg && <div role="status" className="mt-4 rounded-xl border border-info/25 bg-info-soft px-4 py-2.5 text-[13.5px] text-info">{msg}</div>}

      {drafts.map((d, i) => (
        <Card as="div" className={cn('mt-4 p-5', !d.include && 'opacity-60')} key={d.key}>
          <div className="draft-head flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2"><input type="checkbox" className="size-4 accent-[var(--brand)]" checked={d.include} onChange={(e) => patch(d.key, { include: e.target.checked })} /> <b className="font-display">Anunț {i + 1}</b></label>
            <div className="inline-flex rounded-[10px] border border-line-2 bg-surface-2 p-0.5">
              {[['load', 'Încărcare'], ['truck', 'Camion liber']].map(([k, t]) => (
                <button key={k} className={cn('h-7 rounded-lg px-3 text-[12.5px] font-medium transition-colors', d.kind === k ? 'bg-surface text-fg shadow-sm' : 'text-muted hover:text-fg')} onClick={() => switchKind(d, k)}>{t}</button>
              ))}
            </div>
            <Badge tone={d.confidence >= 0.8 ? 'ok' : d.confidence >= 0.5 ? 'warn' : 'bad'} className="font-mono tnum">Recunoscut: {Math.round(d.confidence * 100)}%</Badge>
            <button className="ml-auto text-[13px] font-medium text-brand-fg hover:underline" onClick={() => patch(d.key, { open: !d.open })}>{d.open ? 'Ascunde' : 'Arată'}</button>
          </div>
          <blockquote className="my-3 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg border-l-2 border-line-2 bg-surface-2 px-3 py-2 font-mono text-[12px] leading-relaxed text-fg-2 scroll-thin">{d.text}</blockquote>
          {d.missing.length > 0 && <div className="mb-2 rounded-lg border border-warn/30 bg-warn-soft px-3 py-2 text-[13px] text-warn">De completat: {d.missing.map((m) => REQUIRED_LABELS[m] || m).join(', ')}.</div>}
          {d.warnings.map((w) => <div className="mb-2 rounded-lg border border-warn/30 bg-warn-soft px-3 py-2 text-[13px] text-warn" key={w}>{w}</div>)}
          {d.dupWarn && <div className="mb-2 rounded-lg border border-bad/30 bg-bad-soft px-3 py-2 text-[13px] text-bad">Un anunț cu acest link există deja – nu a fost salvat din nou.</div>}
          {d.open && (
            <>
              <ListingFields kind={d.kind} values={d.values} errors={d.errors} onChange={(values) => patch(d.key, { values })} />
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                <Field label="Link postare originală" error={d.errors?.sourceUrl}><Input type="url" value={d.sourceUrl} onChange={(e) => patch(d.key, { sourceUrl: e.target.value })} placeholder="https://www.facebook.com/…" aria-invalid={!!d.errors?.sourceUrl} /></Field>
                <Field label="Autor"><Input value={d.author} onChange={(e) => patch(d.key, { author: e.target.value })} /></Field>
                <Field label="Grup"><Input value={d.group} onChange={(e) => patch(d.key, { group: e.target.value })} /></Field>
              </div>
            </>
          )}
        </Card>
      ))}

      {drafts.length > 0 && (
        <div className="fixed inset-x-0 bottom-[76px] z-30 flex items-center justify-between gap-3 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur lg:sticky lg:bottom-0 lg:mt-4 lg:rounded-2xl lg:border">
          <span className="font-mono tnum text-[13px] text-fg-2">{drafts.filter((d) => d.include).length} din {drafts.length} selectate</span>
          <Button variant="primary" onClick={saveAll}>Salvează anunțurile selectate</Button>
        </div>
      )}
    </section>
  );
}
