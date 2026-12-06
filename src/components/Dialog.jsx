/**
 * Dialoguri proprii în locul ferestrelor native ale browserului (window.confirm / window.prompt),
 * care afișează „<domeniu> afișează mesajul” și nu pot fi stilizate.
 *
 *   const dialog = useDialog();
 *   if (await dialog.confirm({ title: 'Rezervi încărcarea?', message: '…', confirmLabel: 'Rezervă' })) …
 *   const motiv = await dialog.prompt({ title: 'Respinge', label: 'Motivul respingerii', required: true }); // null = anulat
 */
import { AlertTriangle, HelpCircle, PencilLine } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

const DialogCtx = createContext(null);
export const useDialog = () => useContext(DialogCtx);

export function DialogProvider({ children }) {
  const [d, setD] = useState(null); // { id, kind, opts, resolve }
  const seq = useRef(0);
  const open = useCallback((kind, opts) => new Promise((resolve) => {
    setD((cur) => { cur?.resolve(kind === 'prompt' ? null : false); return { id: ++seq.current, kind, opts, resolve }; });
  }), []);
  const api = useMemo(() => ({
    confirm: (opts) => open('confirm', opts),
    prompt: (opts) => open('prompt', opts),
  }), [open]);
  const close = (value) => { d?.resolve(value); setD(null); };
  return (
    <DialogCtx.Provider value={api}>
      {children}
      {d && <DialogView key={d.id} kind={d.kind} opts={d.opts} onClose={close} />}
    </DialogCtx.Provider>
  );
}

function DialogView({ kind, opts, onClose }) {
  const {
    title, message, confirmLabel = kind === 'prompt' ? 'Salvează' : 'Confirmă', cancelLabel = 'Anulează',
    tone = 'primary', label, defaultValue = '', placeholder, required = false, inputMode, multiline = false, details,
  } = opts || {};
  const [value, setValue] = useState(defaultValue);
  const inputRef = useRef(null);
  const okRef = useRef(null);
  const cancel = useCallback(() => onClose(kind === 'prompt' ? null : false), [kind, onClose]);

  useEffect(() => {
    const prev = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    (inputRef.current || okRef.current)?.focus({ preventScroll: true });
    inputRef.current?.select?.();
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); cancel(); } };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = prevOverflow;
      if (prev && document.contains(prev)) prev.focus?.({ preventScroll: true });
    };
  }, [cancel]);

  const trimmed = String(value).trim();
  const invalid = kind === 'prompt' && required && !trimmed;
  const submit = (e) => {
    e.preventDefault();
    if (invalid) return;
    onClose(kind === 'prompt' ? trimmed : true);
  };
  const Icon = kind === 'prompt' ? PencilLine : tone === 'danger' ? AlertTriangle : HelpCircle;
  const okClass = tone === 'danger' ? 'btn danger-solid' : tone === 'success' ? 'btn success' : 'btn primary';
  const field = { id: 'dlg-input', ref: inputRef, value, placeholder, inputMode, onChange: (e) => setValue(e.target.value), 'aria-invalid': invalid || undefined };

  return (
    <div className="overlay dlg-overlay" onMouseDown={(e) => e.target === e.currentTarget && cancel()} role="presentation">
      <form className={`dlg dlg-${tone}`} role="alertdialog" aria-modal="true" aria-labelledby="dlg-title" aria-describedby={message ? 'dlg-msg' : undefined} onSubmit={submit}>
        <div className="dlg-head">
          <span className="dlg-ico"><Icon className="ico" aria-hidden /></span>
          <h2 id="dlg-title">{title}</h2>
        </div>
        {message && <p id="dlg-msg" className="dlg-msg">{message}</p>}
        {details && <div className="dlg-details">{details}</div>}
        {kind === 'prompt' && (
          <div className="field">
            {label && <label className="field-label" htmlFor="dlg-input">{label}{required && <span className="req"> *</span>}</label>}
            {multiline ? <textarea rows={3} {...field} /> : <input {...field} />}
          </div>
        )}
        <div className="dlg-actions">
          <button type="button" className="btn" onClick={cancel}>{cancelLabel}</button>
          <button ref={okRef} type="submit" className={okClass} disabled={invalid}>{confirmLabel}</button>
        </div>
      </form>
    </div>
  );
}
