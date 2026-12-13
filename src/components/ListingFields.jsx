import { Check } from 'lucide-react';
import { COUNTRIES, VEHICLE_TYPES, POSTAL_MAX, vehicleTypesOf, toggleVehicleType } from '../data/constants';
import { CITIES } from '../parser/cities';
import { countryOfCity } from '../data/geo';

const CITY_LIST_ID = 'city-suggestions';
export const CityDatalist = () => (
  <datalist id={CITY_LIST_ID}>
    {CITIES.map(([name]) => <option key={name} value={name} />)}
  </datalist>
);

function Field({ label, error, children, required, hint, wide }) {
  return (
    <label className={`field${wide ? ' wide' : ''}${error ? ' has-error' : ''}`}>
      <span className="field-label">{label}{required && <b className="req"> *</b>}</span>
      {children}
      {hint && !error && <span className="hint">{hint}</span>}
      {error && <span className="error">{error}</span>}
    </label>
  );
}

/** Selecție multiplă a tipului de vehicul: butoane (chip-uri) ușor de atins pe mobil, nu <select multiple>. */
function VehicleChips({ values, error, onChange }) {
  const selected = vehicleTypesOf(values);
  return (
    <div className={`field wide vehicle-field${error ? ' has-error' : ''}`} role="group" aria-labelledby="vehicle-chips-label">
      <span className="field-label" id="vehicle-chips-label">Tip vehicul<b className="req"> *</b></span>
      <div className="chip-grid" data-testid="vehicle-chips">
        {VEHICLE_TYPES.map((t) => {
          const on = selected.includes(t.id);
          return (
            <button key={t.id} type="button" className={`chip-toggle${on ? ' on' : ''}`} aria-pressed={on} data-vehicle={t.id}
              onClick={() => onChange({ ...values, ...toggleVehicleType(values, t.id) })}>
              {on && <Check className="ico-sm" aria-hidden />}{t.label}
            </button>
          );
        })}
      </div>
      <span className="hint">{selected.length ? `${selected.length} ${selected.length === 1 ? 'tip selectat' : 'tipuri selectate'} · apasă din nou pentru a renunța` : 'Poți selecta mai multe tipuri'}</span>
      {error && <span className="error">{error}</span>}
    </div>
  );
}

const CountrySelect = ({ value, onChange, allowEmpty }) => (
  <select value={value} onChange={(e) => onChange(e.target.value)}>
    {allowEmpty && <option value="">— oricare —</option>}
    {COUNTRIES.map(([c, n]) => <option key={c} value={c}>{n} ({c})</option>)}
  </select>
);

/** Câmpurile formularului, folosite atât în „Adaugă”, cât și în importul din Facebook. */
export default function ListingFields({ kind, values: v, errors = {}, onChange, auction = false, auctionExtra = null, contactHint = '' }) {
  const set = (k) => (e) => onChange({ ...v, [k]: e && e.target ? e.target.value : e });
  const text = (k, props = {}) => <input value={v[k] ?? ''} onChange={set(k)} {...props} />;
  // Oraș cunoscut → țara se completează automat (utilizatorul o poate schimba după, dar validarea verifică potrivirea).
  const city = (k, countryKey) => (
    <input value={v[k] ?? ''} list={CITY_LIST_ID} onChange={(e) => {
      const val = e.target.value, c = countryOfCity(val);
      onChange({ ...v, [k]: val, ...(c ? { [countryKey]: c } : {}) });
    }} />
  );
  const vehicle = <VehicleChips values={v} error={errors.vehicleType} onChange={onChange} />;
  const postal = (k) => (
    <Field label="Cod poștal" error={errors[k]}>
      {text(k, { placeholder: 'ex. 400001 / 80331', autoComplete: 'postal-code', maxLength: POSTAL_MAX, autoCapitalize: 'characters' })}
    </Field>
  );
  const contact = (
    <>
      <Field label="Persoană de contact" required error={errors.contactName}>{text('contactName', { autoComplete: 'name' })}</Field>
      <Field label="Telefon" required error={errors.phone}>{text('phone', { type: 'tel', placeholder: '+40 7xx xxx xxx', autoComplete: 'tel' })}</Field>
      {contactHint && (v.contactName || v.phone) && <p className="hint wide contact-prefill-hint" data-testid="contact-prefill-hint">{contactHint}</p>}
    </>
  );
  const notes = (
    <Field label="Observații" wide hint={kind === 'load' && v.bidMode !== 'contact' ? 'Nu scrie numele firmei: până la atribuire rămâi anonim pentru transportatori. Telefoanele, emailurile și linkurile de chat se ascund automat.' : 'Telefoanele, emailurile și linkurile de chat scrise aici se ascund automat. Contactul se pune în câmpul Telefon (vizibil doar firmelor activate).'}>
      <textarea rows={3} value={v.notes ?? ''} onChange={set('notes')} placeholder="Detalii despre marfă, ADR, ramplă, program…" />
    </Field>
  );

  if (kind === 'load') {
    return (
      <div className="form-grid">
        <CityDatalist />
        <fieldset className="group"><legend>Încărcare</legend>
          <Field label="Oraș" required error={errors.fromCity}>{city('fromCity', 'fromCountry')}</Field>
          {postal('fromPostalCode')}
          <Field label="Țară"><CountrySelect value={v.fromCountry} onChange={(x) => onChange({ ...v, fromCountry: x })} /></Field>
          <Field label="Data încărcării" required error={errors.loadDate}>{text('loadDate', { type: 'date' })}</Field>
        </fieldset>
        <fieldset className="group"><legend>Descărcare</legend>
          <Field label="Oraș" required error={errors.toCity}>{city('toCity', 'toCountry')}</Field>
          {postal('toPostalCode')}
          <Field label="Țară"><CountrySelect value={v.toCountry} onChange={(x) => onChange({ ...v, toCountry: x })} /></Field>
          <Field label="Data descărcării" error={errors.unloadDate}>{text('unloadDate', { type: 'date' })}</Field>
        </fieldset>
        <fieldset className="group"><legend>Marfă</legend>
          <Field label="Tip încărcătură" wide hint={v.loadType === 'grupaj' ? 'Ocupă doar o parte din camion; transportatorul poate lua și alte mărfuri pe drum.' : 'Ocupă tot camionul.'}>
            <select value={v.loadType || 'complet'} onChange={set('loadType')} data-testid="load-type">
              <option value="complet">Complet (FTL) – camion întreg</option>
              <option value="grupaj">Grupaj (LTL) – parțial, câțiva paleți</option>
            </select>
          </Field>
          <Field label="Greutate (t)" required error={errors.weight}>{text('weight', { inputMode: 'decimal', placeholder: 'ex. 22' })}</Field>
          <Field label="Paleți" required={v.loadType === 'grupaj'} error={errors.pallets}>{text('pallets', { inputMode: 'numeric' })}</Field>
          {v.loadType === 'grupaj' && <Field label="Metri de podea (LDM)" error={errors.ldm} hint="Opțional; camion întreg = 13,6 m">{text('ldm', { inputMode: 'decimal', placeholder: 'ex. 0,8' })}</Field>}
          <Field label="Volum (m³)" error={errors.volume}>{text('volume', { inputMode: 'decimal' })}</Field>
          {vehicle}
          <Field label={auction ? 'Buget orientativ (EUR)' : 'Preț (EUR)'} error={errors.price} hint="Opțional; gol = negociabil">{text('price', { inputMode: 'numeric', placeholder: 'negociabil' })}</Field>
        </fieldset>
        {auction && (
          <fieldset className="group"><legend>Atribuire (licitație / preț fix)</legend>
            <Field label="Mod de atribuire" required wide>
              <select value={v.bidMode} onChange={set('bidMode')}>
                <option value="licitatie">Licitație – transportatorii trimit oferte, alegi tu</option>
                <option value="licitatie_fix">Licitație + „Rezervă acum” la preț fix</option>
                <option value="fix">Doar „Rezervă acum” – primul care acceptă prețul câștigă</option>
                <option value="contact">Fără licitație – doar date de contact</option>
              </select>
            </Field>
            {String(v.bidMode).includes('licitatie') && <Field label="Termen licitație" required error={errors.bidDeadline} hint="O ofertă în ultimul minut prelungește automat cu 60 s">{text('bidDeadline', { type: 'datetime-local' })}</Field>}
            {String(v.bidMode).includes('licitatie') && (<>
              <Field label="Tip licitație">
                <select value={v.auctionVisibility || 'public'} onChange={set('auctionVisibility')}>
                  <option value="public">Publică – toți văd cea mai bună ofertă</option>
                  <option value="sealed">Confidențială – fiecare își vede doar oferta</option>
                </select>
              </Field>
              <Field label="Pas minim (EUR)" error={errors.minDecrement} hint="Cu cât trebuie să coboare următoarea ofertă">{text('minDecrement', { inputMode: 'numeric', placeholder: '10' })}</Field>
              <Field label="La închiderea licitației" wide>
                <select value={v.autoAward ? '1' : '0'} onChange={(e) => set('autoAward')({ target: { value: e.target.value === '1' } })}>
                  <option value="0">Aleg eu manual oferta câștigătoare</option>
                  <option value="1">Atribuie automat cea mai mică ofertă</option>
                </select>
              </Field>
            </>)}
            {String(v.bidMode).includes('fix') && <Field label="Preț „Rezervă acum” (EUR)" required error={errors.bookNowPrice}>{text('bookNowPrice', { inputMode: 'numeric', placeholder: 'ex. 950' })}</Field>}
            <Field label="Termen de plată">
              <select value={v.paymentTerms} onChange={set('paymentTerms')}>
                <option value="7">7 zile (plată rapidă)</option><option value="15">15 zile</option><option value="30">30 zile</option><option value="45">45 zile</option><option value="60">60 zile</option>
              </select>
            </Field>
            <Field label="Distanță (km)" error={errors.distanceKm} hint="Se estimează automat din orașe">{text('distanceKm', { inputMode: 'numeric' })}</Field>
            <Field label="Interval încărcare" hint="ex. 08:00–14:00">{text('loadWindow')}</Field>
            <Field label="Interval descărcare">{text('unloadWindow')}</Field>
            {auctionExtra && <div className="field wide">{auctionExtra}</div>}
          </fieldset>
        )}
        <fieldset className="group"><legend>Contact</legend>{contact}{notes}</fieldset>
      </div>
    );
  }
  return (
    <div className="form-grid">
      <CityDatalist />
      <fieldset className="group"><legend>Locație și destinație</legend>
        <Field label="Locația curentă (oraș)" required error={errors.locCity}>{city('locCity', 'locCountry')}</Field>
        {postal('locPostalCode')}
        <Field label="Țară"><CountrySelect value={v.locCountry} onChange={(x) => onChange({ ...v, locCountry: x })} /></Field>
        <Field label="Destinație dorită" hint="Oraș sau țară; gol = oriunde" error={errors.destCity}>{city('destCity', 'destCountry')}</Field>
        {postal('destPostalCode')}
        <Field label="Țară destinație"><CountrySelect allowEmpty value={v.destCountry} onChange={(x) => onChange({ ...v, destCountry: x })} /></Field>
        <Field label="Disponibil din" required error={errors.availDate}>{text('availDate', { type: 'date' })}</Field>
      </fieldset>
      <fieldset className="group"><legend>Vehicul</legend>
        {vehicle}
        <Field label="Capacitate (t)" required error={errors.capacity}>{text('capacity', { inputMode: 'decimal', placeholder: 'ex. 24' })}</Field>
        <Field label="Paleți" error={errors.pallets}>{text('pallets', { inputMode: 'numeric' })}</Field>
        <Field label="Volum (m³)" error={errors.volume}>{text('volume', { inputMode: 'decimal' })}</Field>
      </fieldset>
      <fieldset className="group"><legend>Spațiu liber pentru grupaj</legend>
        <p className="hint wide" style={{ margin: 0 }}>Completează doar dacă ai deja marfă în camion și mai ai loc. Gol = camion gol.</p>
        <Field label="Paleți liberi" error={errors.freePallets}>{text('freePallets', { inputMode: 'numeric', placeholder: 'ex. 10' })}</Field>
        <Field label="Metri de podea liberi" error={errors.freeLdm}>{text('freeLdm', { inputMode: 'decimal', placeholder: 'ex. 4,2' })}</Field>
      </fieldset>
      <fieldset className="group"><legend>Contact</legend>{contact}{notes}</fieldset>
    </div>
  );
}
