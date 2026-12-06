// Startdata för demoläget. Ska motsvara startdatan i supabase/schema.sql.
const MOTIV = [
  ["stadsbiblioteket", "Stadsbiblioteket"],
  ["norra-tornen", "Norra tornen"],
  ["sven-harrys", "Sven-Harrys"],
  ["bonniers-konsthall", "Bonniers konsthall"],
  ["matteuskyrkan", "S:t Matteus kyrka"],
  ["gustav-vasa-kyrka", "Gustav Vasa kyrka"],
  ["karlbergs-slott", "Karlbergs slott"],
  ["koppartalten", "Koppartälten"],
  ["t-banan", "Tunnelbanestjärnan"],
];

export function startKatalog() {
  const grupper = [
    { id: "hangen", namn: "Hängen och kakformar" },
    { id: "coasters", namn: "Coasters" },
    { id: "etiketter", namn: "Etiketter" },
    { id: "stjarnor", namn: "Julstjärnor" },
    { id: "band", namn: "Sidenband" },
  ];
  const nivaer = [
    { prisgrupp: "hangen", antal: 1, pris_ore: 4500 },
    { prisgrupp: "hangen", antal: 3, pris_ore: 12000 },
    { prisgrupp: "coasters", antal: 6, pris_ore: 18000 },
    { prisgrupp: "etiketter", antal: 1, pris_ore: 6500 },
    { prisgrupp: "stjarnor", antal: 1, pris_ore: 10000 },
    { prisgrupp: "band", antal: 1, pris_ore: 3500 },
  ];
  const artiklar = [
    { id: "ljusa", namn: "Ljusa hängen", beskrivning: "Julgranshängen i björkplywood med Vasastansmotiv.", prisgrupp: "hangen", sortering: 10, synlig: true, bild: null },
    { id: "morka", namn: "Mörka hängen", beskrivning: "Julgranshängen i MDF med Vasastansmotiv.", prisgrupp: "hangen", sortering: 20, synlig: true, bild: null },
    { id: "kakformar", namn: "Kakformar", beskrivning: "Pepparkaksform med stämpel och utstickare.", prisgrupp: "hangen", sortering: 30, synlig: true, bild: null },
    { id: "coasters", namn: "Coasters", beskrivning: "Underlägg i plywood med graverat motiv.", prisgrupp: "coasters", sortering: 40, synlig: true, bild: null },
    { id: "etiketter", namn: "Etiketter, 10-pack", beskrivning: "10 paketetiketter med blandade Vasastansmotiv.", prisgrupp: "etiketter", sortering: 50, synlig: true, bild: null },
    { id: "stjarnor", namn: "Julstjärnor", beskrivning: "Stjärna av sadelgjord.", prisgrupp: "stjarnor", sortering: 60, synlig: false, bild: null },
    { id: "band", namn: "Sidenband", beskrivning: "Sidenband till paketen.", prisgrupp: "band", sortering: 70, synlig: false, bild: null },
  ];
  const varianter = [];
  for (const a of ["ljusa", "morka", "kakformar", "coasters"]) {
    MOTIV.forEach(([nyckel, namn], i) => {
      if (a === "kakformar" && nyckel === "t-banan") return;
      varianter.push({ id: a + "-" + nyckel, artikel_id: a, motiv: namn, antal_totalt: 100, sortering: i + 1, synlig: true, bild: null });
    });
  }
  varianter.push({ id: "etiketter", artikel_id: "etiketter", motiv: "", antal_totalt: 20, sortering: 1, synlig: true, bild: null });
  varianter.push({ id: "stjarnor", artikel_id: "stjarnor", motiv: "", antal_totalt: 5, sortering: 1, synlig: true, bild: null });
  varianter.push({ id: "band", artikel_id: "band", motiv: "", antal_totalt: 100, sortering: 1, synlig: true, bild: null });
  return { grupper, nivaer, artiklar, varianter };
}
