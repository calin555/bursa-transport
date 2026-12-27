// Utilitare comune pentru Edge Functions apelate din browser.
//
// CORS: doar originile site-ului. Lista vine din secretul ALLOWED_ORIGINS (separate prin virgulă), de ex.
//   supabase secrets set ALLOWED_ORIGINS="https://bursatransport.ro,https://calin555.github.io"
// Fără el: GitHub Pages al proiectului + serverele locale de dezvoltare. La trecerea pe domeniu propriu trebuie actualizat.
const DEFAULT_ORIGINS = ['https://cargobursa.ro', 'https://www.cargobursa.ro', 'https://constructbursa.ro', 'https://www.constructbursa.ro', 'https://calin555.github.io', 'http://localhost:5173', 'http://localhost:4173'];
const allowed = () => {
  const v = (Deno.env.get('ALLOWED_ORIGINS') || '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
  return v.length ? v : DEFAULT_ORIGINS;
};

export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') || '';
  const h: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
  if (origin && allowed().includes(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

export const jsonResponse = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(req), 'Content-Type': 'application/json' } });

// IP-ul clientului: cf-connecting-ip e pus de Cloudflare (în fața Supabase) și suprascrie ce trimite clientul.
// X-Forwarded-For poate fi completat de client, deci se folosește doar ultimul hop (adăugat de proxy).
export function clientIp(req: Request): string {
  const cf = req.headers.get('cf-connecting-ip')?.trim();
  if (cf) return cf;
  const real = req.headers.get('x-real-ip')?.trim();
  if (real) return real;
  const xff = (req.headers.get('x-forwarded-for') || '').split(',').map((s) => s.trim()).filter(Boolean);
  return xff[xff.length - 1] || 'necunoscut';
}
