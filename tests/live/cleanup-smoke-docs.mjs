// Șterge din Storage (company-docs) documentele încărcate de firmele de test „Smoke …”, cu adminul de test (E2E_ADMIN_*).
// Rulează ÎNAINTE de cleanup-smoke.sql (care șterge firmele și conturile).
import { createClient } from '@supabase/supabase-js';
const c = createClient('https://svvjzzumhnapeizgszdh.supabase.co', 'sb_publishable_SjMLrvcBFnZRyS9ixbvhFA_QGX2Eh-c', { auth: { persistSession: false } });
const { error } = await c.auth.signInWithPassword({ email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD });
if (error) { console.error(error.message); process.exit(1); }
const { data: cos } = await c.from('companies_public').select('id, name').like('name', 'Smoke %');
let removed = 0;
for (const co of cos || []) {
  const { data: dirs } = await c.storage.from('company-docs').list(co.id, { limit: 1000 });
  for (const d of dirs || []) {
    const { data: files } = await c.storage.from('company-docs').list(`${co.id}/${d.name}`, { limit: 1000 });
    const paths = (files || []).map((f) => `${co.id}/${d.name}/${f.name}`);
    if (paths.length) { const r = await c.storage.from('company-docs').remove(paths); if (r.error) console.error(r.error.message); else removed += paths.length; }
  }
}
console.log(`firme de test: ${(cos || []).length}, documente șterse: ${removed}`);
