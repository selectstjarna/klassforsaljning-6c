// Inställningar för sidan. Databasen väljs efter adressen sidan visas på:
//   rodabergsskolan-6c.netlify.app             → den riktiga databasen (produktion)
//   utveckling--rodabergsskolan-6c.netlify.app → testdatabasen (grenen utveckling)
//   allt annat, till exempel localhost          → demoläge, allt sparas bara i webbläsaren
// Här står bara publika nycklar. De syns ändå för alla som öppnar sidan.

const MILJOER = {
  "rodabergsskolan-6c.netlify.app": {
    miljo: "produktion",
    supabaseUrl: "https://qetugrmfhfwpbqnekmnj.supabase.co",
    supabaseAnonKey: "sb_publishable_vVvomFS8esch80BbkI25nw_qNLTUQ-W",
  },
  "utveckling--rodabergsskolan-6c.netlify.app": {
    miljo: "test",
    supabaseUrl: "https://rsmnhnjrahduznszqghs.supabase.co",
    supabaseAnonKey: "sb_publishable_ilBa-l3ljCwRyeA23QLmqw_XGfRetPb",
  },
};

const DEMO_MILJO = { miljo: "demo", supabaseUrl: "", supabaseAnonKey: "" };

export const CONFIG = {
  ...(MILJOER[location.hostname] || DEMO_MILJO),
  swishNummer: "0704419104",
  swishNamn: "Joel Wikström",
  klass: "6C",
  // Adressen som inloggningskoder och besked om beställningen mejlas från.
  avsandare: "rodabergsskolan6c@gmail.com",
  // Upphämtning. Exakt adress ligger i databasen och visas bara för den som har betalat.
  hamtstalle: "hos oss i Vasastan",
  hamttid: "mellan 18 och 21",
  hamtSista: "2026-12-17",          // sista dagen för hämtning
  hamtInteDagar: [5, 6],            // ingen hämtning fredag (5) och lördag (6)
  smsNummer: "0704419104",
  smsNamn: "Joel",
};
