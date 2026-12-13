// Filtrul de calitate pentru feed-ul public din Facebook: în bursă intră doar anunțuri cu rută clară.
// Exemple eliminate: „Încărcare ? → Arad” (lipsește plecarea), „Germania → Germania” fără orașe,
// „România → Arad” (doar țara la un capăt, în aceeași țară cu celălalt capăt), plecare = destinație.
//   feedQuality(entry) -> { ok: boolean, reason: string }
const bad = (reason) => ({ ok: false, reason });
const OK = { ok: true, reason: '' };

function endsOk(aCity, aCountry, bCity, bCountry, labels) {
  if (!aCity && !aCountry) return bad(labels[0]);
  if (!bCity && !bCountry) return bad(labels[1]);
  // un capăt doar cu țara, în aceeași țară cu celălalt capăt → nu știm de unde/unde exact
  if ((!aCity || !bCity) && aCountry && bCountry && aCountry === bCountry) return bad('rută neclară (doar țara la un capăt)');
  if (aCity && bCity && aCity === bCity) return bad('rută neclară (aceeași localitate)');
  return OK;
}

export function feedQuality(e) {
  if (!e || (e.type !== 'load' && e.type !== 'truck' && e.kind !== 'load' && e.kind !== 'truck')) return bad('tip necunoscut');
  const kind = e.type || e.kind;
  if (String(e.text || e.notes || '').replace(/\s+/g, ' ').trim().length < 20) return bad('text prea scurt');
  if (kind === 'load') return endsOk(e.fromCity, e.fromCountry, e.toCity, e.toCountry, ['lipsește locul de încărcare', 'lipsește destinația']);
  // camion liber: locația e obligatorie; destinația poate lipsi („oriunde”)
  if (!e.locCity && !e.locCountry) return bad('lipsește locația camionului');
  return OK;
}
