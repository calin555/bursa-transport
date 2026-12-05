import { useState } from 'react';
import ListingFields from './ListingFields';
import { emptyFor, validate, normalizeFields } from '../validation';

export default function ListingForm({ kind, initial, onSave, onCancel }) {
  const editing = !!initial;
  const [values, setValues] = useState(() => {
    if (!initial) return emptyFor(kind);
    const base = { ...emptyFor(kind), ...initial };
    if (kind === 'load') base.price = initial.price == null ? '' : String(initial.price);
    return base;
  });
  const [errors, setErrors] = useState({});

  const submit = (e) => {
    e.preventDefault();
    const errs = validate(kind, values);
    setErrors(errs);
    if (Object.keys(errs).length) {
      requestAnimationFrame(() => document.querySelector('.has-error input, .has-error select')?.focus());
      return;
    }
    onSave(normalizeFields(kind, values));
  };

  const title = `${editing ? 'Editează' : 'Adaugă'} ${kind === 'load' ? 'încărcare' : 'camion liber'}`;
  return (
    <form className="card form-card" onSubmit={submit} noValidate>
      <h2>{title}</h2>
      {Object.keys(errors).length > 0 && <div className="alert error-alert">Verifică câmpurile marcate cu roșu.</div>}
      <ListingFields kind={kind} values={values} errors={errors} onChange={setValues} />
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Anulează</button>
        <button type="submit" className="btn primary">{editing ? 'Salvează modificările' : 'Publică anunțul'}</button>
      </div>
    </form>
  );
}
