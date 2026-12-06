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
    { id: "hangen", namn: "Hängen", bild: "img/hangen-jamforelse.jpg", bildtext: "Ljusa (björkplywood) till vänster, mörka (MDF) till höger." },
    { id: "coasters", namn: "Glasunderlägg" },
    { id: "kakformar", namn: "Kakformar" },
    { id: "etiketter", namn: "Etiketter" },
    { id: "stjarnor", namn: "Julstjärnor" },
    { id: "elefant", namn: "Stjärnhängen med elefant" },
    { id: "band", namn: "Luciaband och hårband" },
  ];
  const nivaer = [
    { prisgrupp: "hangen", antal: 1, pris_ore: 4500 },
    { prisgrupp: "hangen", antal: 3, pris_ore: 12000 },
    { prisgrupp: "coasters", antal: 6, pris_ore: 18000 },
    { prisgrupp: "kakformar", antal: 1, pris_ore: 4500 },
    { prisgrupp: "kakformar", antal: 3, pris_ore: 12000 },
    { prisgrupp: "etiketter", antal: 1, pris_ore: 6500 },
    { prisgrupp: "stjarnor", antal: 1, pris_ore: 10000 },
    { prisgrupp: "elefant", antal: 1, pris_ore: 10000 },
    { prisgrupp: "band", antal: 1, pris_ore: 3500 },
  ];
  const artiklar = [
    { id: "ljusa", matris: true, namn: "Ljusa hängen", beskrivning: "Julgranshängen i björkplywood med Vasastansmotiv.", prisgrupp: "hangen", sortering: 10, synlig: true, bild: null },
    { id: "morka", matris: true, namn: "Mörka hängen", beskrivning: "Julgranshängen i MDF med Vasastansmotiv.", prisgrupp: "hangen", sortering: 20, synlig: true, bild: null },
    { id: "coasters-runda", matris: true, namn: "Runda glasunderlägg", beskrivning: "Runda glasunderlägg i plywood med graverat motiv.", prisgrupp: "coasters", sortering: 30, synlig: true, bild: null },
    { id: "coasters-tak", matris: true, namn: "Takformade glasunderlägg", beskrivning: "Takformade glasunderlägg i plywood med graverat motiv.", prisgrupp: "coasters", sortering: 35, synlig: true, bild: null },
    { id: "kakformar", matris: true, namn: "Kakformar", beskrivning: "Pepparkaksform med stämpel och utstickare.", prisgrupp: "kakformar", sortering: 40, synlig: true, bild: null },
    { id: "etiketter", namn: "Etiketter, 10-pack", beskrivning: "10 paketetiketter med blandade Vasastansmotiv.", prisgrupp: "etiketter", sortering: 50, synlig: true, bild: null },
    { id: "julstjarna", namn: "Julstjärna", beskrivning: "Flätad stjärna av jute med snöre att hänga upp den i.", prisgrupp: "stjarnor", sortering: 60, synlig: true, bild: null },
    { id: "elefantstjarna", namn: "Stjärnhänge med elefant", beskrivning: "Röd pappersstjärna med vit elefant och rött band att hänga upp den i, i cellofanpåse.", prisgrupp: "elefant", sortering: 65, synlig: true, bild: null },
    { id: "band", namn: "Luciaband / hårband", beskrivning: "Rött sidenband att ha som luciaband eller hårband.", prisgrupp: "band", sortering: 70, synlig: true, bild: null },
  ];
  // Foton per motiv. Samma lista finns i schema.sql.
  const FOTON = {
    "ljusa-stadsbiblioteket": "img/ljusa-stadsbiblioteket.jpg",
    "ljusa-norra-tornen": "img/ljusa-norra-tornen.jpg",
    "ljusa-sven-harrys": "img/ljusa-sven-harrys.jpg",
    "ljusa-bonniers-konsthall": "img/ljusa-bonniers-konsthall.jpg",
    "ljusa-matteuskyrkan": "img/ljusa-matteuskyrkan.jpg",
    "ljusa-gustav-vasa-kyrka": "img/ljusa-gustav-vasa-kyrka.jpg",
    "ljusa-karlbergs-slott": "img/ljusa-karlbergs-slott.jpg",
    "ljusa-koppartalten": "img/ljusa-koppartalten.jpg",
    "ljusa-t-banan": "img/ljusa-t-banan.jpg",
    "morka-stadsbiblioteket": "img/morka-stadsbiblioteket.jpg",
    "morka-norra-tornen": "img/morka-norra-tornen.jpg",
    "morka-sven-harrys": "img/morka-sven-harrys.jpg",
    "morka-bonniers-konsthall": "img/morka-bonniers-konsthall.jpg",
    "morka-matteuskyrkan": "img/morka-matteuskyrkan.jpg",
    "morka-gustav-vasa-kyrka": "img/morka-gustav-vasa-kyrka.jpg",
    "morka-karlbergs-slott": "img/morka-karlbergs-slott.jpg",
    "morka-koppartalten": "img/morka-koppartalten.jpg",
    "morka-t-banan": "img/morka-t-banan.jpg",
    "coasters-runda-karlbergs-slott": "img/coasters-runda-karlbergs-slott.jpg",
    "coasters-runda-koppartalten": "img/coasters-runda-koppartalten.jpg",
    "coasters-runda-sven-harrys": "img/coasters-runda-sven-harrys.jpg",
  };
  // Lagret enligt inventeringen 6 december.
  const LAGER = [
    ["ljusa", "bonniers-konsthall", 12],
    ["ljusa", "gustav-vasa-kyrka", 11],
    ["ljusa", "karlbergs-slott", 19],
    ["ljusa", "koppartalten", 18],
    ["ljusa", "norra-tornen", 10],
    ["ljusa", "matteuskyrkan", 3],
    ["ljusa", "stadsbiblioteket", 0],
    ["ljusa", "sven-harrys", 14],
    ["ljusa", "t-banan", 13],
    ["morka", "bonniers-konsthall", 17],
    ["morka", "gustav-vasa-kyrka", 1],
    ["morka", "karlbergs-slott", 14],
    ["morka", "koppartalten", 0],
    ["morka", "norra-tornen", 4],
    ["morka", "matteuskyrkan", 10],
    ["morka", "stadsbiblioteket", 0],
    ["morka", "sven-harrys", 19],
    ["morka", "t-banan", 3],
    ["kakformar", "bonniers-konsthall", 5],
    ["kakformar", "gustav-vasa-kyrka", 2],
    ["kakformar", "karlbergs-slott", 5],
    ["kakformar", "koppartalten", 1],
    ["kakformar", "norra-tornen", 2],
    ["kakformar", "matteuskyrkan", 5],
    ["kakformar", "stadsbiblioteket", 1],
    ["kakformar", "sven-harrys", 6],
    ["coasters-runda", "bonniers-konsthall", 8],
    ["coasters-runda", "gustav-vasa-kyrka", 8],
    ["coasters-runda", "karlbergs-slott", 8],
    ["coasters-runda", "koppartalten", 9],
    ["coasters-runda", "norra-tornen", 9],
    ["coasters-runda", "matteuskyrkan", 8],
    ["coasters-runda", "stadsbiblioteket", 7],
    ["coasters-runda", "sven-harrys", 8],
    ["coasters-runda", "t-banan", 8],
    ["coasters-tak", "bonniers-konsthall", 5],
    ["coasters-tak", "gustav-vasa-kyrka", 6],
    ["coasters-tak", "karlbergs-slott", 3],
    ["coasters-tak", "koppartalten", 3],
    ["coasters-tak", "norra-tornen", 2],
    ["coasters-tak", "matteuskyrkan", 3],
    ["coasters-tak", "stadsbiblioteket", 3],
    ["coasters-tak", "sven-harrys", 4],
    ["coasters-tak", "t-banan", 1],
  ];
  const varianter = LAGER.map(([a, nyckel, antal]) => {
    const i = MOTIV.findIndex(m => m[0] === nyckel);
    return { id: a + "-" + nyckel, artikel_id: a, motiv: MOTIV[i][1], antal_totalt: antal, sortering: i + 1, synlig: true, bild: FOTON[a + "-" + nyckel] || null };
  });
  const ovrigt = [
    ["etiketter", "etiketter", "", 20, null],
    ["julstjarna-sackvav", "julstjarna", "Säckväv", 2, "img/julstjarna-sackvav.jpg"],
    ["julstjarna-sadelgjord", "julstjarna", "Sadelgjord", 2, "img/julstjarna-sadelgjord.jpg"],
    ["elefantstjarna", "elefantstjarna", "", 5, "img/elefantstjarna.jpg"],
    ["band-smalt", "band", "4 cm brett, 2 m långt", 7, "img/band-smalt.jpg"],
    ["band-brett", "band", "6 cm brett, 2,5 m långt", 6, "img/band-brett.jpg"],
  ];
  ovrigt.forEach(([id, artikel_id, motiv, antal_totalt, bild], i) =>
    varianter.push({ id, artikel_id, motiv, antal_totalt, sortering: i + 1, synlig: true, bild }));
  return { grupper, nivaer, artiklar, varianter };
}
