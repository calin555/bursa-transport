import { useEffect, useState } from 'react';

export const money = (n) => (n == null || n === '' ? '—' : `${Number(n).toLocaleString('ro-RO')} €`);
export const fmtDateTime = (iso) => {
  if (!iso) return 'nespecificat';
  const d = new Date(iso);
  return d.toLocaleString('ro-RO', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};
export const timeAgo = (iso) => {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'acum';
  if (s < 3600) return `acum ${Math.floor(s / 60)} min`;
  if (s < 86400) return `acum ${Math.floor(s / 3600)} h`;
  return `acum ${Math.floor(s / 86400)} zile`;
};

export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}
export function remaining(iso, now = Date.now()) {
  const ms = Date.parse(iso) - now;
  if (!(ms > 0)) return null;
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (d > 0) return `${d}z ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${String(sec).padStart(2, '0')}s`;
}
export function Countdown({ iso, compact }) {
  const now = useNow(compact ? 30000 : 1000);
  const r = remaining(iso, now);
  const urgent = r && Date.parse(iso) - now < 3 * 3600e3;
  if (!iso) return null;
  return <span className={`countdown${urgent ? ' urgent' : ''}${r ? '' : ' closed'}`}>⏱ {r ? (compact ? r.replace(/ \d+s$/, '') : r) : 'Licitație încheiată'}</span>;
}

export function Stars({ value, count, small }) {
  if (value == null) return <span className="stars muted">fără evaluări</span>;
  const full = Math.round(value);
  return (
    <span className={`stars${small ? ' small' : ''}`} title={`${value} din 5`}>
      {'★★★★★'.slice(0, full)}<span className="off">{'★★★★★'.slice(full)}</span>
      <b> {value.toFixed(1)}</b>{count != null && <span className="muted"> ({count})</span>}
    </span>
  );
}

export function VerifyBadges({ c, full }) {
  if (!c) return null;
  const items = [];
  items.push([c.cuiVerified, 'CUI verificat', `CUI ${c.cui}${c.cuiVerified ? ' – verificat la ANAF (demo)' : ' – neverificat'}`]);
  if (c.type === 'carrier') {
    items.push([c.licenseVerified, 'Licență transport', c.license ? `${c.license}${c.licenseVerified ? ' – verificată' : ' – neverificată'}` : 'Fără licență încărcată']);
    const cmrOk = c.cmrInsurance && c.cmrInsurance.validUntil >= new Date().toISOString().slice(0, 10);
    items.push([cmrOk, 'Asigurare CMR', c.cmrInsurance ? `Asigurare CMR ${money(c.cmrInsurance.amount)}, valabilă până la ${c.cmrInsurance.validUntil.split('-').reverse().join('.')}` : 'Fără asigurare CMR încărcată']);
  }
  return (
    <span className="vbadges">
      {items.map(([ok, label, title]) => (full || ok) && (
        <span key={label} className={`vbadge ${ok ? 'ok' : 'no'}`} title={title}>{ok ? '✔' : '✖'} {full ? title : label}</span>
      ))}
    </span>
  );
}

export const STATUS_LABEL = { activ: 'Publicat', atribuit: 'Atribuit', in_tranzit: 'În tranzit', livrat: 'Livrat', anulat: 'Anulat' };
export function loadStatusLabel(l, now = Date.now()) {
  if (l.status !== 'activ') return STATUS_LABEL[l.status] || l.status;
  if (String(l.bidMode).includes('licitatie')) return l.bidDeadline && Date.parse(l.bidDeadline) > now ? 'Licitație deschisă' : 'Licitație închisă';
  return 'Publicat';
}
export function StatusChip({ l }) {
  const label = loadStatusLabel(l);
  const cls = { 'Licitație deschisă': 'open', 'Licitație închisă': 'closed', Publicat: 'open', Atribuit: 'awarded', 'În tranzit': 'transit', Livrat: 'done', Anulat: 'closed' }[label] || '';
  return <span className={`status-chip ${cls}`}>{label}</span>;
}
export const BID_STATUS = { activa: 'Activă', contraoferta: 'Contraofertă', acceptata: 'Acceptată', respinsa: 'Respinsă', retrasa: 'Retrasă' };
