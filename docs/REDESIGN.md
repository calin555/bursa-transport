# Redesign enterprise (decembrie 2026)

Backup înainte de redesign: tag `backup-pre-redesign-2026-12-05` (main `f97e7f5`). Backend / schema DB neschimbate
(singura adăugare în client: `listRecentMessages`, citire prin RLS-ul existent).

## Sistem de design
- Tokens CSS în `src/styles.css` (`:root` + `[data-theme='dark']`), font Inter Variable (self-hosted, `@fontsource-variable/inter`),
  icoane `lucide-react`, steaguri SVG generate în `src/data/flags.js` (din country-flag-icons, MIT). Fără emoji în interfață.
- Temă luminoasă / întunecată: comutator în bara de sus și în Cont (Luminoasă / Întunecată / Ca sistemul), salvat în
  `localStorage` (`bt:theme`), aplicat înainte de randare (script în `index.html`), respectă `prefers-color-scheme`.
- Componente comune în `src/components/ui.jsx`: Logo, Flag, Place, RouteText, Countdown (ora serverului), Stars, VerifyBadges,
  StatusChip, DemoBadge („Date demonstrative”), EmptyState, Skeleton, ToastProvider/useToast.

## Pagini
- Layout (`App.jsx`): sidebar vertical pliabil (desktop), bară de sus (rol, temă, cont), bottom nav pe mobil
  (Panou, Licitații, Curse, Mesaje, Cont) + meniu complet din butonul de meniu. Rute noi: `#/mesaje`, `#/ajutor`.
- Panou: fără hero / carduri explicative (mutate în Ajutor). KPI-uri reale cu numărul de anunțuri demonstrative afișat;
  media EUR/km = Σ preț final / Σ km pe cursele atribuite (eșantion, câte sunt demonstrative, perioada).
- Bursă (`ListingsPage.jsx`): tabel desktop / carduri mobile, filtre avansate, sortare din antet, favorite și căutări
  salvate (local, per utilizator), ofertă rapidă (popover), hartă Leaflet + OSM (linii drepte, „distanță estimată”),
  evidențiere în timp real a rândurilor modificate.
- Licitație (`LoadDetail.jsx`): hartă, cronometru server cu bară de progres, cea mai bună ofertă / nr. oferte / €/km,
  grafic SVG al evoluției (`BidChart.jsx`, din jurnalul `bid_events` sau din ofertele curente), istoric, oferte cu profil,
  calculator de marjă (`MarginCalc.jsx`, estimare din valorile utilizatorului), bară fixă de licitare pe mobil.
- Profil firmă: identitate juridică, documente verificate, punctualitate/fiabilitate (sau „fără date”), rating, istoric
  comercial (curse atribuite), recenzii.
- PWA: `public/manifest.webmanifest` (start_url/scope relative), `public/sw.js` (cache doar pentru shell, nu pentru Supabase
  sau tile-uri), iconițe în `public/icons/`, înregistrare sub `import.meta.env.BASE_URL` (/ și /dev/ separat).

## Teste
- `npm test`, `npm run test:sql`, `npm run build`
- `E2E_URL=… SHOTS=… npm run test:e2e:ui` – panou, filtre/sortare/favorite, hartă, ofertă rapidă, licitație, mobil 375 px,
  temă întunecată, manifest + service worker, verificări a11y de bază și contrast WCAG AA, capturi.
- `E2E_URL=… npm run test:e2e:public` – smoke public (înregistrare reală). Ambele creează conturi `bt-smoke-*@example.com`;
  se șterg cu `tests/live/cleanup-smoke.sql`.
