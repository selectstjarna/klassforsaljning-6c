// Inställningar för sidan. Lämnas supabaseUrl tom körs sidan i demoläge:
// allt sparas bara i webbläsaren och inloggningskoden är 123456.
export const CONFIG = {
  // Från Supabase: Project Settings → API Keys (eller Connect). Båda är publika och får ligga här.
  // Tomma värden ger demoläge.
  supabaseUrl: "https://qetugrmfhfwpbqnekmnj.supabase.co",
  supabaseAnonKey: "sb_publishable_vVvomFS8esch80BbkI25nw_qNLTUQ-W",

  // Swish-numret betalningarna går till, bara siffror: 0701234567
  swishNummer: "0704419104",
  // Namnet som Swish visar för numret, så att föräldrarna ser att det är rätt.
  swishNamn: "Joel Wikström",

  klass: "6C",
  // Adressen som inloggningskoder och besked om beställningen mejlas från.
  avsandare: "rodabergsskolan6c@gmail.com",
};
