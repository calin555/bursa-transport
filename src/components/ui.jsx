import { useEffect, useState } from 'react';
import { serverNow } from '../data/clock';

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

// ora SERVERULUI (offset calculat din rpc server_now), nu ceasul dispozitivului
export function useNow(ms = 1000) {
  const [now, setNow] = useState(serverNow());
  useEffect(() => { const t = setInterval(() => setNow(serverNow()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}
export function remaining(iso, now = serverNow()) {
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

// Insigna „verificat” apare DOAR când serverul are o verificare reală reușită (ANAF / VIES automat sau document
// aprobat de admin). Datele doar declarate de firmă sunt marcate explicit „declarat, neverificat”.
export function VerifyBadges({ c, full }) {
  if (!c) return null;
  const items = [];
  if (c.blocked) items.push([false, 'Firmă blocată', 'Firmă blocată temporar de administrator', 'blocked']);
  items.push([c.cuiVerified, 'CUI verificat ANAF', c.cuiVerified ? `CUI ${c.cui} – activ la ANAF${c.officialName ? ` (${c.officialName})` : ''}` : c.cui ? `CUI ${c.cui} – declarat, neverificat` : 'CUI nedeclarat']);
  if (c.viesVerified || full) items.push([c.viesVerified, 'TVA UE (VIES)', c.viesVerified ? 'Cod TVA valid în VIES' : 'Cod TVA intracomunitar neverificat în VIES']);
  if (c.type !== 'shipper') {
    items.push([c.licenseVerified, 'Licență verificată', c.licenseVerified ? `Licență transport ${c.license || ''} – document verificat` : c.license ? `Licență ${c.license} – declarată, neverificată` : 'Licență transport nedeclarată']);
    const cmrOk = c.cmrVerified && c.cmrInsurance && c.cmrInsurance.validUntil >= new Date().toISOString().slice(0, 10);
    items.push([cmrOk, 'CMR verificat', cmrOk ? `Asigurare CMR ${money(c.cmrInsurance.amount)}, valabilă până la ${c.cmrInsurance.validUntil.split('-').reverse().join('.')} – poliță verificată` : c.cmrInsurance ? `Asigurare CMR ${money(c.cmrInsurance.amount)} – declarată, neverificată` : 'Asigurare CMR nedeclarată']);
  }
  if (full) {
    items.push([c.ibanVerified, 'IBAN verificat', c.ibanVerified ? 'Titularul contului IBAN verificat (extras/adeverință bancară)' : 'Titular IBAN neverificat']);
    items.push([c.representativeVerified, 'Reprezentant verificat', c.representativeVerified ? 'Identitatea reprezentantului legal verificată' : 'Reprezentant legal neverificat']);
  }
  return (
    <span className="vbadges">
      {items.map(([ok, label, title, cls]) => (full || ok || cls) && (
        <span key={label} className={`vbadge ${ok ? 'ok' : cls || 'na'}`} title={title}>{ok ? '✔' : cls ? '⛔' : '○'} {full ? title : label}</span>
      ))}
    </span>
  );
}

export const STATUS_LABEL = { activ: 'Publicat', atribuit: 'Atribuit', in_tranzit: 'În tranzit', livrat: 'Livrat', anulat: 'Anulat' };
export function loadStatusLabel(l, now = serverNow()) {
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
