// Ajutoare e2e pentru noul flux de înregistrare (etapa 1) + aprobarea comercială făcută de un admin de test.
// Adminul de test (bt-smoke-admin-*@example.com) se dă prin E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD și se șterge cu cleanup-smoke.sql.
import { createClient } from '@supabase/supabase-js';

const SB_URL = process.env.SUPABASE_URL || 'https://svvjzzumhnapeizgszdh.supabase.co';
const SB_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_SjMLrvcBFnZRyS9ixbvhFA_QGX2Eh-c';

// CUI RO cu cifră de control validă, de 10 cifre (nu există în registru → completare manuală, fără date ale unei firme reale)
export function fakeCui() {
  for (;;) {
    const body = '9' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
    const key = '753217532';
    let s = 0; for (let i = 0; i < 9; i++) s += Number(body[i]) * Number(key[i]);
    let c = (s * 10) % 11; if (c === 10) c = 0;
    return body + c;
  }
}
const TYPE_LABEL = { carrier: 'Transportator', shipper: 'Expeditor', forwarder: 'Casă de expediții', both: 'Casă de expediții' };

// completează ecranul „Creează cont gratuit”; întoarce timpul (ms) de la deschiderea paginii până la intrarea în panou
export async function wizardSignUp(p, base, { email, type, company, person = 'Smoke Test', phone, cui = fakeCui(), typeDelay = 0 }) {
  const t0 = Date.now();
  await p.goto(base + '#/inregistrare', { waitUntil: 'networkidle' });
  await p.getByRole('radio', { name: TYPE_LABEL[type] }).click();
  const typeIn = async (sel, v) => (typeDelay ? p.locator(sel).pressSequentially(v, { delay: typeDelay }) : p.fill(sel, v));
  await typeIn('input[name=cui]', cui);
  await p.locator('[data-testid=autofill-manual], [data-testid=autofill-card]').first().waitFor({ timeout: 25000 });
  if (await p.locator('[data-testid=autofill-manual]').count()) await typeIn('input[name=company]', company);
  await typeIn('input[name=person]', person);
  await typeIn('input[name=phone]', phone || '+40 7' + String(Math.floor(1e7 + Math.random() * 8.9e7)));
  await typeIn('input[name=email]', email);
  await p.locator('input[name=terms]').check();
  await p.getByTestId('signup-submit').click();
  await p.getByText(/Cont creat/).waitFor({ timeout: 25000 });
  return Date.now() - t0;
}

let adminP = null;
async function admin() {
  if (!adminP) {
    adminP = (async () => {
      const email = process.env.E2E_ADMIN_EMAIL, password = process.env.E2E_ADMIN_PASSWORD;
      if (!email || !password) throw new Error('Lipsește E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD (admin de test).');
      const c = createClient(SB_URL, SB_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
      const { error } = await c.auth.signInWithPassword({ email, password });
      if (error) throw error;
      return c;
    })();
  }
  return adminP;
}
// aprobarea comercială făcută de admin (ca din pagina Admin → Activări)
export async function adminApprove(companyName, note = 'aprobare e2e') {
  const c = await admin();
  const { data: q, error } = await c.rpc('admin_onboarding_queue');
  if (error) throw error;
  const co = (q.pending || []).find((x) => x.name === companyName);
  if (!co) throw new Error('Firma nu e în coada de activare: ' + companyName);
  const r = await c.rpc('admin_set_commercial_status', { p_company: co.id, p_status: 'approved', p_note: note });
  if (r.error) throw r.error;
  return co.id;
}
// înregistrare + aprobare + reîncărcare (pentru suitele vechi care testează funcții comerciale)
export async function signUpApproved(p, base, opts) {
  await wizardSignUp(p, base, opts);
  await adminApprove(opts.company);
  await p.reload({ waitUntil: 'networkidle' });
  await p.waitForTimeout(500);
}
// cont creat fără parolă (link pe email) → își setează prima parolă din Cont (fără parola curentă)
export async function setFirstPassword(p, base, password) {
  await p.goto(base + '#/cont', { waitUntil: 'networkidle' });
  const card = p.getByTestId('password-card');
  await card.locator('input[name=new-password]').fill(password);
  await card.locator('input[name=confirm-password]').fill(password);
  await card.getByRole('button', { name: 'Setează parola' }).click();
  await p.getByText('Parola nouă a fost setată').waitFor({ timeout: 15000 });
}
