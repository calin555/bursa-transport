// Specificațiile tehnice ale cererii, pe secțiuni: câmpuri în formular și afișare.
import { Input, Select, Textarea, Checkbox } from '../../components/kit';
import { asphaltTonnes, fmtNum, num } from '../logic';
import { Choice, F, Note, Num } from './common';

const CONS = ['S1', 'S2', 'S3', 'S4', 'S5'], EXPO = ['X0', 'XC1', 'XC2', 'XC3', 'XC4', 'XD1', 'XD2', 'XD3', 'XF1', 'XF2', 'XF3', 'XF4', 'XA1', 'XA2', 'XA3'], DMAX = ['8 mm', '16 mm', '22 mm', '32 mm'];
const Opt = ({ list }) => <><option value="">Nu știu</option>{list.map((x) => <option key={x}>{x}</option>)}</>;

export function PumpFields({ s, set, always }) {
  return (
    <div className="grid gap-3">
      {!always && <Checkbox checked={!!s.pump} onChange={(e) => set({ pump: e.target.checked })} label="Am nevoie de pompă de beton" />}
      {(always || s.pump) && <div className="grid grid-cols-2 gap-3"><F label="Lungimea brațului, m" hint="Distanța până la cel mai departe punct. Lasă gol dacă nu știi."><Num value={s.boom_m || ''} onChange={(e) => set({ boom_m: e.target.value })} /></F>{always && <F label="Volum de pompat, m³"><Num value={s.volume_m3 || ''} onChange={(e) => set({ volume_m3: e.target.value })} /></F>}</div>}
    </div>
  );
}
export function BetonFields({ s, set, transport }) {
  const on = (k) => (e) => set({ [k]: e.target.value });
  return (
    <fieldset className="grid gap-4"><legend className="mb-2 text-[14px] font-semibold">Detalii pentru beton</legend>
      <F label="Ce torni"><Input value={s.element || ''} maxLength={120} placeholder="ex. placă peste parter, 15 cm" onChange={on('element')} /></F>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <F label="Consistență"><Select value={s.consistency || ''} onChange={on('consistency')}><Opt list={CONS} /></Select></F><F label="Expunere"><Select value={s.exposure || ''} onChange={on('exposure')}><Opt list={EXPO} /></Select></F>
        <F label="Agregat maxim"><Select value={s.dmax || ''} onChange={on('dmax')}><Opt list={DMAX} /></Select></F><F label="Ritm, m³ pe oră"><Num value={s.rate_m3h || ''} onChange={on('rate_m3h')} /></F>
      </div>
      {!transport && <PumpFields s={s} set={set} />}
    </fieldset>
  );
}
export function AsfaltFields({ s, set, by, setBy, density, full }) {
  const d = s.density || String(density || '').replace('.', ','), t = asphaltTonnes(s.area_m2, s.thickness_cm, d);
  return (
    <fieldset className="grid gap-4"><legend className="mb-2 text-[14px] font-semibold">Cât asfalt</legend>
      {!full && <Choice label="Cum dai cantitatea" cols="grid-cols-2" value={by} onChange={setBy} options={[['m2', 'Știu suprafața'], ['t', 'Știu tonele']]} />}
      {(full || by === 'm2') && <><div className="grid grid-cols-2 gap-3 sm:grid-cols-3"><F label="Suprafață, m²" required><Num value={s.area_m2 || ''} onChange={(e) => set({ area_m2: e.target.value })} /></F><F label="Grosime strat, cm" required><Num value={s.thickness_cm || ''} onChange={(e) => set({ thickness_cm: e.target.value })} /></F><F label="Densitate, t/m³" hint="Orientativă. Schimb-o dacă o știi de la stație."><Num value={d} onChange={(e) => set({ density: e.target.value })} /></F></div>
        <Note tone={t ? 'ok' : 'info'} aria-live="polite">{t ? <>Circa <b className="tnum">{fmtNum(t)} tone</b> de mixtură compactată. Stația poate propune o rezervă.</> : 'Completează suprafața și grosimea ca să calculăm tonele.'}</Note></>}
      {full && <F label="Pe ce se așterne"><Input value={s.base || ''} maxLength={200} placeholder="ex. balast compactat, asfalt vechi" onChange={(e) => set({ base: e.target.value })} /></F>}
    </fieldset>
  );
}
export function MachineFields({ s, set, pump, work }) {
  return (
    <fieldset className="grid gap-4"><legend className="mb-2 text-[14px] font-semibold">Lucrarea</legend>
      {pump && <PumpFields s={s} set={set} always />}
      <F label={work ? 'Descrie lucrarea' : 'Ce ai de făcut'} required={work} hint={work ? 'Ce, cât și unde: de ex. săpătură fundație 10 x 12 m, adâncime 1 m, pământul rămâne pe teren.' : undefined}><Textarea value={s.job || ''} maxLength={500} onChange={(e) => set({ job: e.target.value })} /></F>
      {work && <F label="Suprafață aproximativă, m²" className="sm:max-w-xs"><Num value={s.area_m2 || ''} onChange={(e) => set({ area_m2: e.target.value })} placeholder="opțional" /></F>}
      <div className="flex flex-wrap gap-x-6 gap-y-2"><Checkbox checked={s.operator !== false} onChange={(e) => set({ operator: e.target.checked })} label="Am nevoie și de operator" /><Checkbox checked={s.fuel !== false} onChange={(e) => set({ fuel: e.target.checked })} label="Combustibilul să fie inclus" /></div>
    </fieldset>
  );
}
export const specRows = (r) => {
  const s = r.specs || {}, u = (v, x) => (v == null ? null : `${fmtNum(v)} ${x}`);
  return [s.element && ['Se toarnă', s.element], r.section === 'beton' && ['Consistență', s.consistency || 'nespecificat'], r.section === 'beton' && ['Expunere', s.exposure || 'nespecificat'], s.dmax && ['Agregat maxim', s.dmax], s.rate_m3h && ['Ritm de livrare', u(s.rate_m3h, 'm³ pe oră')],
    s.pump && ['Pompă', s.boom_m ? `da, braț ${u(s.boom_m, 'm')}` : 'da'], !s.pump && s.boom_m && ['Braț pompă', u(s.boom_m, 'm')], s.volume_m3 && ['De pompat', u(s.volume_m3, 'm³')],
    s.area_m2 && ['Suprafață', u(s.area_m2, 'm²')], s.thickness_cm && ['Grosime strat', u(s.thickness_cm, 'cm')], s.area_m2 && s.density && ['Densitate folosită', u(s.density, 't/m³')], s.base && ['Strat suport', s.base], s.job && ['Lucrarea', s.job], r.section === 'utilaje' && ['Tip', s.service === 'lucrare' ? 'Executare lucrare' : 'Închiriere utilaj'], r.section === 'utilaje' && ['Operator', s.operator === false ? 'nu' : 'da'], r.section === 'utilaje' && s.fuel != null && ['Combustibil inclus', s.fuel ? 'da' : 'nu']];
};
export const specsOut = (s) => { const o = { ...s }; for (const k of ['boom_m', 'rate_m3h', 'area_m2', 'thickness_cm', 'density', 'volume_m3']) if (k in o) o[k] = num(o[k]); return o; };
