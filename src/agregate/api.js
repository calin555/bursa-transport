// Punctul unic de acces la date pentru modulul Agregate. Sesiunea și autentificarea sunt cele ale platformei (src/data/api-remote.js);
// restul trece prin funcțiile RPC agg_* (tabelele agg_* nu sunt accesibile direct).
import { getCurrentUserId, sb } from '../data/api-remote';

export { getSession, initSession, onSessionChange, onReconnect, roCuiValid, lookupCompany, signInPassword, signInWithGoogle, googleLoginEnabled, signOut, signUpPassword } from '../data/api-remote';

async function rpc(name, args) {
  if (!sb) throw new Error('Platforma nu este configurată.');
  const { data, error } = await sb.rpc(name, args);
  if (!error) return data;
  const m = error.message || '';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) throw new Error('Nu mă pot conecta la server. Verifică internetul.');
  if (/JWT|permission denied|row-level/i.test(m)) throw new Error('Nu ai drept pentru această operație. Intră din nou în cont.');
  if (/could not find the function|schema cache/i.test(m)) throw new Error('Modulul Agregate nu este încă activat pe server.');
  // mesajele noastre sunt în română; erorile interne Postgres (constrângeri, conversii) primesc un mesaj general
  if (/violates|invalid input|syntax|out of range|ambiguous/i.test(m)) throw new Error('Datele trimise nu sunt valide. Verifică formularul.');
  throw new Error(m || 'A apărut o eroare. Încearcă din nou.');
}

let metaP = null;
export const meta = () => (metaP ||= rpc('agg_meta').catch((e) => { metaP = null; throw e; }));
export const resetMeta = () => { metaP = null; };
export const me = () => rpc('agg_me');
export const listRequests = (p) => rpc('agg_list_requests', { p });
export const getRequest = (id, as) => rpc('agg_get_request', as ? { p_id: id, p_as: as } : { p_id: id });
export const listProviders = (p) => rpc('agg_list_providers', { p });
export const getProvider = (id) => rpc('agg_get_provider', { p_id: id });
export const market = (p) => rpc('agg_market', { p });
export const saveMember = (p) => rpc('agg_save_member', { p });
export const saveProvider = (p) => rpc('agg_save_provider', { p });
export const requestAccess = (p) => rpc('agg_request_access', { p });
export const adminRep = (id, ok, note) => rpc('agg_admin_rep', { p_provider: id, p_ok: ok, p_note: note || null });
export const adminAccess = (id, ok, note) => rpc('agg_admin_access', { p_id: id, p_ok: ok, p_note: note || null });
// verificarea oficială la ANAF: doar prin funcția de server anaf-verify (care salvează rezultatul pe server)
export async function anafVerify(cui) {
  const fallback = { ok: false, status: 'unavailable', reason: 'Serviciul ANAF nu răspunde momentan. Poți salva datele ca ciornă; contul se activează după confirmarea ANAF.' };
  if (!sb) return fallback;
  const { data, error } = await sb.functions.invoke('anaf-verify', { body: { cui } });
  if (error) { let j = null; try { j = await error.context?.json?.(); } catch { /* răspuns fără JSON */ } return j || fallback; }
  return data || fallback;
}
export const saveProduct = (p) => rpc('agg_save_product', { p });
export const saveVehicle = (p) => rpc('agg_save_vehicle', { p });
export const savePlant = (p) => rpc('agg_save_plant', { p });
export const mapPoints = (p) => rpc('agg_map', { p });
export const countEligible = (p) => rpc('agg_count_eligible', { p });
export const saveDeliveries = (id, p) => rpc('agg_save_deliveries', { p_order: id, p });
export const deliveryAction = (id, action, qty = null) => rpc('agg_delivery_action', { p_id: id, p_action: action, p_qty: qty });
export const deleteItem = (kind, id) => rpc('agg_delete_item', { p_kind: kind, p_id: id });
export const createRequest = (p) => rpc('agg_create_request', { p });
export const myRequests = () => rpc('agg_my_requests');
export const cancelRequest = (id) => rpc('agg_cancel_request', { p_id: id });
export const submitOffer = (p) => rpc('agg_submit_offer', { p });
export const myOffers = () => rpc('agg_my_offers');
export const receivedOffers = () => rpc('agg_received_offers');
export const closeOffer = (id) => rpc('agg_close_offer', { p_id: id });
export const acceptOffer = (id, payment, total) => rpc('agg_accept_offer', { p_id: id, p_payment: payment, p_total: total, p_terms: true });
export const myThreads = () => rpc('agg_my_threads');
export const getMessages = (r, p) => rpc('agg_get_messages', { p_request: r, p_provider: p });
export const sendMessage = (r, p, body) => rpc('agg_send_message', { p_request: r, p_provider: p, p_body: body });
export const myOrders = () => rpc('agg_my_orders');
export const getOrder = (id) => rpc('agg_get_order', { p_id: id });
export async function orderAction(id, action, p = {}) {
  const r = await rpc('agg_order_action', { p_id: id, p_action: action, p });
  if (r?.ok === false) throw new Error(r.message);
  return r;
}
export const addOrderFile = (id, kind, path, name) => rpc('agg_add_order_file', { p_id: id, p_kind: kind, p_path: path, p_name: name });
export const addReview = (id, rating, comment) => rpc('agg_add_review', { p_id: id, p_rating: rating, p_comment: comment });
export const myNotifications = () => rpc('agg_my_notifications');
export const readNotifications = () => rpc('agg_read_notifications');
export const adminStats = (days) => rpc('agg_admin_stats', { p_days: days });
export const adminList = (kind, q) => rpc('agg_admin_list', { p_kind: kind, p_q: q || null });
export const adminSet = (kind, p) => rpc('agg_admin_set', { p_kind: kind, p });
export async function adminEmptyTrash() {
  const list = await adminList('fisiere');
  for (const bucket of ['agg-files', 'agg-public']) {
    const paths = list.filter((x) => x.bucket === bucket).map((x) => x.path);
    if (!paths.length) continue;
    const { error } = await sb.storage.from(bucket).remove(paths);
    if (error) throw new Error('Fișierele nu s-au putut șterge: ' + error.message);
    await adminSet('fisiere_sterse', { paths });
  }
  return list.length;
}

// ---------- fișiere ----------
// Fotografiile se redesenează în browser: maximum 1600 px și fără metadate (coordonatele GPS din poze nu ajung pe server).
async function shrink(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!bmp) throw new Error('Imaginea nu poate fi citită. Încearcă un fișier JPG sau PNG.');
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
  const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85));
  if (!blob) throw new Error('Imaginea nu poate fi pregătită pentru încărcare.');
  return blob;
}
export async function upload(file, { pub = false, pdf = false } = {}) {
  const uid = getCurrentUserId(); if (!uid) throw new Error('Intră în cont ca să adaugi fișiere.');
  const isPdf = file.type === 'application/pdf';
  if (isPdf && !pdf) throw new Error('Adaugă doar fotografii (JPG, PNG sau WebP).');
  if (!isPdf && !/^image\//.test(file.type)) throw new Error(pdf ? 'Adaugă un PDF sau o fotografie.' : 'Adaugă doar fotografii.');
  if (isPdf && file.size > 10 * 1048576) throw new Error('PDF-ul depășește 10 MB.');
  const body = isPdf ? file : await shrink(file);
  const path = `${uid}/${crypto.randomUUID()}.${isPdf ? 'pdf' : 'jpg'}`;
  const { error } = await sb.storage.from(pub ? 'agg-public' : 'agg-files').upload(path, body, { contentType: isPdf ? 'application/pdf' : 'image/jpeg', upsert: false });
  if (error) throw new Error('Fișierul nu a putut fi încărcat: ' + error.message);
  return path;
}
export const publicUrl = (path) => (path && sb ? sb.storage.from('agg-public').getPublicUrl(path).data.publicUrl : null);
export async function fileUrl(path) {
  const { data, error } = await sb.storage.from('agg-files').createSignedUrl(path, 300);
  if (error) throw new Error('Fișierul nu poate fi deschis.');
  return data.signedUrl;
}
export const addRole = (role) => rpc('agg_add_role', { p_role: role });
