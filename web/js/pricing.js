// Priser: billigaste kombinationen av prisnivåerna för antalet i en prisgrupp.
// Samma regel som gruppris() i databasen, som är den som gäller vid beställningen.

export function kostnader(nivaer, max) {
  const kost = [0];
  for (let k = 1; k <= max; k++) {
    let basta = null;
    for (const n of nivaer) {
      if (n.antal <= k && kost[k - n.antal] != null) {
        const c = kost[k - n.antal] + n.pris_ore;
        if (basta == null || c < basta) basta = c;
      }
    }
    kost[k] = basta;
  }
  return kost;
}

export const gruppris = (nivaer, antal) => kostnader(nivaer, antal)[antal];

export const styckpris = nivaer => (nivaer.find(n => n.antal === 1) || {}).pris_ore ?? null;

// Prisrader för en varukorg. korg: { variantId: antal }
export function prisaKorg(katalog, korg) {
  const variant = id => katalog.varianter.find(v => v.id === id);
  const artikel = id => katalog.artiklar.find(a => a.id === id);
  const perGrupp = new Map();
  for (const [vid, antal] of Object.entries(korg)) {
    if (!antal) continue;
    const v = variant(vid);
    if (!v) continue;
    const g = artikel(v.artikel_id).prisgrupp;
    perGrupp.set(g, (perGrupp.get(g) || 0) + antal);
  }
  const grupper = [];
  let summa = 0, brutto = 0, ok = true;
  for (const g of katalog.grupper) {
    const antal = perGrupp.get(g.id);
    if (!antal) continue;
    const nivaer = katalog.nivaer.filter(n => n.prisgrupp === g.id).sort((a, b) => a.antal - b.antal);
    const kost = kostnader(nivaer, antal + Math.max(...nivaer.map(n => n.antal), 2));
    const pris = kost[antal];
    const styck = styckpris(nivaer);
    const rad = { id: g.id, namn: g.namn, antal, pris, brutto: pris == null ? null : styck != null ? styck * antal : pris, tips: null, fel: null };
    if (pris == null) {
      ok = false;
      let upp = antal + 1;
      while (kost[upp] == null && upp < kost.length - 1) upp++;
      let ned = antal - 1;
      while (ned > 0 && kost[ned] == null) ned--;
      const minsta = Math.min(...nivaer.map(n => n.antal));
      rad.fel = `${g.namn} säljs ${minsta} st åt gången. Välj ${upp - antal} till` + (ned > 0 ? ` eller ta bort ${antal - ned}.` : ".");
    } else {
      summa += pris;
      brutto += rad.brutto;
      if (styck != null) {
        for (let k = 1; k <= 2 && !rad.tips; k++) {
          const extra = kost[antal + k] - pris;
          if (kost[antal + k] != null && extra < k * styck) {
            rad.tips = extra < 0 ? `Ta ${k} till, så blir det ${kr(-extra)} billigare.`
              : extra === 0 ? `Ta ${k} till utan att det kostar mer.`
              : `${k} till kostar bara ${kr(extra)}.`;
          }
        }
      }
    }
    grupper.push(rad);
  }
  return { grupper, summa, rabatt: brutto - summa, ok };
}

// Pristext för en prisgrupp, till exempel "45 kr · 3 för 120 kr".
export function pristext(nivaer) {
  return nivaer.slice().sort((a, b) => a.antal - b.antal)
    .map(n => n.antal === 1 ? kr(n.pris_ore) : `${n.antal} för ${kr(n.pris_ore)}`)
    .join(" · ");
}

const nf = new Intl.NumberFormat("sv-SE", { maximumFractionDigits: 2 });
export const kr = ore => nf.format(ore / 100) + " kr";
