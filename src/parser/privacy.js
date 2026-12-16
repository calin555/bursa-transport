// Date personale în feed-ul public (public/data/facebook-posts.json): fișierul e descărcabil de oricine și rămâne în
// istoricul git. Decizia proprietarului platformei (15.12.2026): telefonul din anunț se păstrează, ca transportatorii
// să poată suna sau scrie pe WhatsApp. NU se păstrează: numele persoanei, autorul postării și emailurile.
// maskContacts() rămâne aceeași regulă ca private.mask_contacts() din baza de date (pentru anunțurile de pe platformă).
const HIDDEN = '[contact ascuns]';
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const CHAT = /(https?:\/\/)?(www\.)?(wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com|t\.me|m\.me|viber\.click)\/\S*/gi;
const PHONE = /(?:\+|00)?[0-9](?:[ .()-]{0,3}[0-9]){8,15}/g;
const FB_URL = /^https:\/\/([a-z0-9-]+\.)*(facebook\.com|fb\.com)(\/|$)/i;

export function maskContacts(t) {
  if (t == null || t === '') return t;
  return String(t).replace(EMAIL, HIDDEN).replace(CHAT, HIDDEN).replace(PHONE, (m) => {
    if (/^[0-9]{1,2}\.[0-9]{1,2}\.[0-9]{2,4}/.test(m)) return m;          // 06.12.2026 …
    if (m.replace(/[^0-9]/g, '').length < 9) return m;
    return HIDDEN;
  });
}

// în textul din feed se ascund doar emailurile; telefonul rămâne (decizia de mai sus)
export function maskEmails(t) {
  if (t == null || t === '') return t;
  return String(t).replace(EMAIL, HIDDEN);
}

// telefonul anunțului: doar cifre, cu „+” opțional în față, 9–15 cifre; altfel gol
export function feedPhone(p) {
  const s = String(p || '').trim();
  const digits = s.replace(/[^0-9]/g, '');
  if (digits.length < 9 || digits.length > 15 || /[A-Za-z@]/.test(s)) return '';
  return (/^\s*(\+|00)/.test(s) ? '+' : '') + digits.replace(/^00/, '');
}

// intrarea publică din feed: cu telefon, fără persoană de contact / autor / email, doar linkuri Facebook https
export function publicFeedEntry(e) {
  const { phone, contactName, author, ...rest } = e || {};
  const url = (u) => (FB_URL.test(String(u || '').trim()) ? String(u).trim() : '');
  const out = { ...rest, postUrl: url(rest.postUrl), groupUrl: url(rest.groupUrl), text: maskEmails(rest.text || ''), notes: maskEmails(rest.notes || '') };
  const tel = feedPhone(phone);
  if (tel) out.phone = tel;
  return out;
}
