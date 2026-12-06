// Date personale în feed-ul public (public/data/facebook-posts.json): fișierul e descărcabil de oricine și rămâne în
// istoricul git, deci NU conține telefoane, nume de persoane sau linkuri de chat. Contactul se face prin postarea
// originală de pe Facebook. Aceeași regulă de mascare ca private.mask_contacts() din baza de date.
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

// intrarea din feed fără date personale: fără telefon / persoană de contact / autor, texte mascate, doar linkuri Facebook https
export function publicFeedEntry(e) {
  const { phone, contactName, author, ...rest } = e || {};
  const url = (u) => (FB_URL.test(String(u || '').trim()) ? String(u).trim() : '');
  return { ...rest, postUrl: url(rest.postUrl), groupUrl: url(rest.groupUrl), text: maskContacts(rest.text || ''), notes: maskContacts(rest.notes || '') };
}
