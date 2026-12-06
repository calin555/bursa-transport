/** Alegerea furnizorului și corpul cererii. Fără I/O: e testabilă din vitest. Nu trimite nimic dacă nu există cheie. */
export function isEmailSenderActive(env = {}) {
  return Boolean(env.RESEND_API_KEY || env.BREVO_API_KEY);
}

export function pickProvider(env = {}) {
  if (env.RESEND_API_KEY) return { name: 'resend', key: env.RESEND_API_KEY };
  if (env.BREVO_API_KEY) return { name: 'brevo', key: env.BREVO_API_KEY };
  return null;
}

export function parseFrom(from) {
  const s = String(from || '').trim();
  const m = s.match(/^(.*)<([^>]+)>$/);
  if (m) return { name: m[1].trim().replace(/^"|"$/g, '') || 'Bursa Transport', email: m[2].trim() };
  if (s.includes('@')) return { name: 'Bursa Transport', email: s };
  return { name: 'Bursa Transport', email: 'noreply@cargobursa.ro' };
}

export function buildProviderPayload(name, { to, subject, body, from }) {
  const sender = parseFrom(from);
  const text = String(body || '');
  if (name === 'resend') {
    return {
      url: 'https://api.resend.com/emails',
      headers: { Authorization: `Bearer ${''}`, 'Content-Type': 'application/json' },
      body: { from: `${sender.name} <${sender.email}>`, to: [to], subject, text },
    };
  }
  if (name === 'brevo') {
    return {
      url: 'https://api.brevo.com/v3/smtp/email',
      headers: { 'api-key': '', 'Content-Type': 'application/json', Accept: 'application/json' },
      body: {
        sender: { name: sender.name, email: sender.email },
        to: [{ email: to }],
        subject,
        textContent: text,
      },
    };
  }
  throw new Error('Furnizor necunoscut');
}

export function authorizeFlush(reqHeaders, env = {}) {
  const secret = env.EMAIL_FLUSH_SECRET;
  const service = env.SUPABASE_SERVICE_ROLE_KEY;
  const h = (name) => {
    if (!reqHeaders) return '';
    if (typeof reqHeaders.get === 'function') return reqHeaders.get(name) || '';
    return reqHeaders[name] || reqHeaders[name.toLowerCase()] || '';
  };
  const bearer = (h('authorization') || '').replace(/^Bearer\s+/i, '');
  const custom = h('x-email-flush-secret');
  if (secret && (custom === secret || bearer === secret)) return true;
  if (service && bearer === service) return true;
  return false;
}
