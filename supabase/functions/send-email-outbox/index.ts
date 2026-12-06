// Trimite emailurile din public.email_outbox (status = queued).
// INACTIVĂ până există RESEND_API_KEY sau BREVO_API_KEY în secretele funcției.
// Nu simulează trimiterea: fără cheie răspunde { active: false } și lasă coada neatinsă.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { isEmailSenderActive, pickProvider, buildProviderPayload, authorizeFlush } from './logic.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-email-flush-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const env = () => ({
  RESEND_API_KEY: Deno.env.get('RESEND_API_KEY') || '',
  BREVO_API_KEY: Deno.env.get('BREVO_API_KEY') || '',
  EMAIL_FROM: Deno.env.get('EMAIL_FROM') || 'Bursa Transport <noreply@cargobursa.ro>',
  EMAIL_FLUSH_SECRET: Deno.env.get('EMAIL_FLUSH_SECRET') || '',
  SUPABASE_URL: Deno.env.get('SUPABASE_URL') || '',
  SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '',
});

async function sendOne(provider: { name: string; key: string }, row: { to_email: string; subject: string; body: string }, from: string) {
  const built = buildProviderPayload(provider.name, { to: row.to_email, subject: row.subject, body: row.body, from });
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (provider.name === 'resend') headers.Authorization = `Bearer ${provider.key}`;
  if (provider.name === 'brevo') { headers['api-key'] = provider.key; headers.Accept = 'application/json'; }
  const res = await fetch(built.url, { method: 'POST', headers, body: JSON.stringify(built.body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${provider.name} ${res.status}: ${text.slice(0, 400)}`);
  return text;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Metodă nepermisă' }, 405);
  const e = env();
  if (!authorizeFlush(req.headers, e)) return json({ error: 'Neautorizat' }, 401);
  if (!isEmailSenderActive(e)) {
    return json({
      active: false,
      sent: 0,
      message: 'Trimiterea de email este oprită. Configurează secretul RESEND_API_KEY sau BREVO_API_KEY (și EMAIL_FROM), apoi pune private.app_settings.email_provider pe "resend" sau "brevo".',
    });
  }
  const provider = pickProvider(e)!;
  const admin = createClient(e.SUPABASE_URL, e.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data, error } = await admin.from('email_outbox').select('id, to_email, subject, body').eq('status', 'queued').order('id').limit(25);
  if (error) return json({ error: error.message }, 500);
  const rows = data || [];
  let sent = 0, failed = 0;
  for (const row of rows) {
    try {
      await sendOne(provider, row, e.EMAIL_FROM);
      const { error: up } = await admin.from('email_outbox').update({ status: 'sent', sent_at: new Date().toISOString(), error: null }).eq('id', row.id);
      if (up) throw up;
      sent += 1;
    } catch (err) {
      failed += 1;
      await admin.from('email_outbox').update({ status: 'failed', error: String((err as Error).message || err).slice(0, 500) }).eq('id', row.id);
    }
  }
  return json({ active: true, provider: provider.name, sent, failed, remaining: Math.max(0, rows.length - sent - failed) });
});
