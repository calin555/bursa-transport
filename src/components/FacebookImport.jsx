import { Search } from 'lucide-react';
import { useState } from 'react';
import ListingFields from './ListingFields';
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
    <section>
      <div className="page-head"><div><h1>Import din Facebook</h1>
        <p className="muted">Lipește textul unui anunț (sau mai multe, separate printr-un rând gol). Aplicația recunoaște ruta, data, greutatea, vehiculul, prețul și telefonul – tu verifici și salvezi.</p></div></div>

      <div className="card">
        <label className="field wide"><span className="field-label">Text postare / postări</span>
          <textarea className="paste" rows={8} value={raw} onChange={(e) => setRaw(e.target.value)}
            placeholder={'Ex.:\nOFER INCARCATURA Bucuresti - Budapesta, 22t, 33 paleti, prelata, incarcare maine. Pret 950 euro. Tel 0700 000 301\n\n(rând gol) următoarea postare…'} />
        </label>
        <div className="form-grid three">
          <label className="field"><span className="field-label">Link postare (opțional)</span><input type="url" value={postUrl} onChange={(e) => setPostUrl(e.target.value)} placeholder="https://www.facebook.com/groups/…/posts/…" /></label>
          <label className="field"><span className="field-label">Autor (opțional)</span><input value={author} onChange={(e) => setAuthor(e.target.value)} /></label>
          <label className="field"><span className="field-label">Grup (opțional)</span><input value={group} onChange={(e) => setGroup(e.target.value)} placeholder="ex. BURSA DE TRANSPORT" /></label>
        </div>
        <div className="form-actions left">
          <button className="btn primary" onClick={analyze}><Search className="ico-sm" aria-hidden /> Analizează</button>
          <button className="btn" onClick={loadSamples}>Încarcă exemple</button>
        </div>
        <p className="hint">Doar cu rol de import manual: aplicația nu accesează Facebook. Postează doar anunțuri publice și respectă datele personale ale autorilor.</p>
      </div>

      {msg && <div className="alert info-alert">{msg}</div>}

      {drafts.map((d, i) => (
        <div className={`card draft${d.include ? '' : ' off'}`} key={d.key}>
          <div className="draft-head">
            <label className="check"><input type="checkbox" checked={d.include} onChange={(e) => patch(d.key, { include: e.target.checked })} /> <b>Anunț {i + 1}</b></label>
            <div className="seg">
              <button className={d.kind === 'load' ? 'on' : ''} onClick={() => switchKind(d, 'load')}>Încărcare</button>
              <button className={d.kind === 'truck' ? 'on' : ''} onClick={() => switchKind(d, 'truck')}>Camion liber</button>
            </div>
            <span className={`chip ${d.confidence >= 0.8 ? 'good' : d.confidence >= 0.5 ? 'mid' : 'bad'}`}>Recunoscut: {Math.round(d.confidence * 100)}%</span>
            <button className="link" onClick={() => patch(d.key, { open: !d.open })}>{d.open ? 'Ascunde' : 'Arată'}</button>
          </div>
          <blockquote className="orig">{d.text}</blockquote>
          {d.missing.length > 0 && <div className="alert warn-alert">De completat: {d.missing.map((m) => REQUIRED_LABELS[m] || m).join(', ')}.</div>}
          {d.warnings.map((w) => <div className="alert warn-alert" key={w}>{w}</div>)}
          {d.dupWarn && <div className="alert error-alert">Un anunț cu acest link există deja – nu a fost salvat din nou.</div>}
          {d.open && (
            <>
              <ListingFields kind={d.kind} values={d.values} errors={d.errors} onChange={(values) => patch(d.key, { values })} />
              <div className="form-grid three">
                <label className={`field${d.errors?.sourceUrl ? ' has-error' : ''}`}><span className="field-label">Link postare originală</span><input type="url" value={d.sourceUrl} onChange={(e) => patch(d.key, { sourceUrl: e.target.value })} placeholder="https://www.facebook.com/…" aria-invalid={!!d.errors?.sourceUrl} />{d.errors?.sourceUrl && <span className="error">{d.errors.sourceUrl}</span>}</label>
                <label className="field"><span className="field-label">Autor</span><input value={d.author} onChange={(e) => patch(d.key, { author: e.target.value })} /></label>
                <label className="field"><span className="field-label">Grup</span><input value={d.group} onChange={(e) => patch(d.key, { group: e.target.value })} /></label>
              </div>
            </>
          )}
        </div>
      ))}

      {drafts.length > 0 && (
        <div className="sticky-bar">
          <span>{drafts.filter((d) => d.include).length} din {drafts.length} selectate</span>
          <button className="btn primary" onClick={saveAll}>Salvează anunțurile selectate</button>
        </div>
      )}
    </section>
  );
}
