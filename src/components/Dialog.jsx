/**
 * Dialoguri proprii în locul ferestrelor native ale browserului (window.confirm / window.prompt),
 * care afișează „<domeniu> afișează mesajul” și nu pot fi stilizate.
 *
 *   const dialog = useDialog();
 *   if (await dialog.confirm({ title: 'Rezervi încărcarea?', message: '…', confirmLabel: 'Rezervă' })) …
 *   const motiv = await dialog.prompt({ title: 'Respinge', label: 'Motivul respingerii', required: true }); // null = anulat
 */
import { AlertTriangle, CheckCircle2, HelpCircle, PencilLine } from 'lucide-react';
import { Button, Field, Input, Textarea, cn } from './kit';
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
  const Icon = kind === 'prompt' ? PencilLine : tone === 'danger' ? AlertTriangle : tone === 'success' ? CheckCircle2 : HelpCircle;
  const okVariant = tone === 'danger' ? 'danger-solid' : tone === 'success' ? 'success' : 'primary';
  const icoTone = { danger: 'bg-bad-soft text-bad', success: 'bg-ok-soft text-ok' }[tone] || 'bg-brand-soft text-brand-fg';
  const field = { id: 'dlg-input', ref: inputRef, value, placeholder, inputMode, onChange: (e) => setValue(e.target.value), 'aria-invalid': invalid || undefined };

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-midnight/60 p-4 backdrop-blur-sm max-sm:items-end max-sm:p-0" onMouseDown={(e) => e.target === e.currentTarget && cancel()} role="presentation">
      <form className={`w-full max-w-md animate-fade-up rounded-2xl border border-line bg-surface p-6 shadow-pop max-sm:max-w-none max-sm:rounded-b-none max-sm:pb-[max(env(safe-area-inset-bottom),24px)]`} role="alertdialog" aria-modal="true" aria-labelledby="dlg-title" aria-describedby={message ? 'dlg-msg' : undefined} onSubmit={submit}>
        <div className="flex items-center gap-3.5">
          <span className={cn('dlg-ico grid size-11 shrink-0 place-items-center rounded-xl', icoTone)}><Icon className="size-5" aria-hidden /></span>
          <h2 id="dlg-title" className="font-display text-[18px] font-semibold leading-snug tracking-[-0.02em]">{title}</h2>
        </div>
        {message && <p id="dlg-msg" className="mt-3.5 text-[14px] leading-relaxed text-fg-2">{message}</p>}
        {details && <div className="mt-4 grid gap-px overflow-hidden rounded-xl border border-line bg-line text-[13.5px] [&>div]:flex [&>div]:items-center [&>div]:justify-between [&>div]:gap-4 [&>div]:bg-surface-2 [&>div]:px-3.5 [&>div]:py-2.5 [&_span]:text-muted [&_b]:text-right [&_b]:font-mono [&_b]:font-semibold">{details}</div>}
        {kind === 'prompt' && (
          <div className="mt-4">
            <Field label={label} htmlFor="dlg-input" required={required && !!label}>
              {multiline ? <Textarea rows={3} {...field} /> : <Input {...field} />}
            </Field>
          </div>
        )}
        <div className="mt-6 flex justify-end gap-2.5 max-sm:flex-col-reverse [&>button]:max-sm:h-11">
          <Button variant="secondary" onClick={cancel}>{cancelLabel}</Button>
          <Button ref={okRef} type="submit" variant={okVariant === 'danger-solid' ? 'danger' : okVariant} className={cn(okVariant === 'danger-solid' && 'border-bad bg-bad text-white hover:bg-bad hover:brightness-110')} disabled={invalid}>{confirmLabel}</Button>
        </div>
      </form>
    </div>
  );
}
