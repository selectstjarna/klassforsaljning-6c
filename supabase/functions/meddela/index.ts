// Mejlar köparen när Joel markerar en beställning som betald: adressen och länken för att boka hämtning.
// Anropas från adminsidan: supabase.functions.invoke("meddela", { body: { id, typ } }).
// Skickar från Gmail-kontot via SMTP (port 465). Hemligheten GMAIL_APP_PASSWORD läggs in i
// Supabase (Edge Functions → Secrets) och syns aldrig i koden.
//
// Samma kod körs i testdatabasen. Där får ämnesraden [TEST] framför sig, och mejlet går bara
// till adresser i hemligheten TESTADRESSER (kommaseparerad, valfri). Alla andra mejl skickas i
// stället till försäljningens egen Gmail, med den riktiga mottagaren överst i texten.
//
// Hämtadressen ligger i databasen (tabellen installning, nyckeln hamtadress) och står aldrig i koden.
import { createClient } from "npm:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";

const AVSANDARE = "rodabergsskolan6c@gmail.com";
const AVSANDARNAMN = "Julsaker 6C";
const PROD_REF = "qetugrmfhfwpbqnekmnj";
const PROD = (Deno.env.get("SUPABASE_URL") ?? "").includes(PROD_REF);
const SIDA = PROD ? "https://rodabergsskolan-6c.netlify.app" : "https://utveckling--rodabergsskolan-6c.netlify.app";
const TESTADRESSER = (Deno.env.get("TESTADRESSER") ?? "").split(",").map((a) => a.trim().toLowerCase()).filter(Boolean);

// Vem mejlet faktiskt ska till. I produktion alltid köparen.
function mottagare(epost: string, amne: string, text: string) {
  if (PROD) return { till: epost, amne, text };
  const ok = TESTADRESSER.includes(epost.toLowerCase());
  return {
    till: ok ? epost : AVSANDARE,
    amne: "[TEST] " + amne,
    text: ok ? text : `(Testmiljön. Mejlet skulle ha gått till ${epost}.)\n\n` + text,
  };
}
const SIGNATUR = "Hälsningar\nJoel och klass 6C";
const SMS = "070-441 91 04";
const HAMTTID = "mellan 18 och 21";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const svara = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const kr = (ore: number) => (ore / 100).toLocaleString("sv-SE", { maximumFractionDigits: 2 }) + " kr";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const { id, typ } = await req.json();
    if (!id || typ !== "betald") return svara(400, { fel: "Fel anrop." });

    const url = Deno.env.get("SUPABASE_URL")!;
    // Bara admin får skicka: fråga databasen som den som anropar.
    const somAnropare = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const { data: arAdmin } = await somAnropare.rpc("ar_admin");
    if (!arAdmin) return svara(403, { fel: "Bara admin kan skicka mejl." });

    const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: b, error } = await db.from("bestallning")
      .select("id, ordernummer, barn, status, summa_ore, profil(namn, epost), bestallning_rad(antal, variant(motiv, artikel(namn)))")
      .eq("id", id).single();
    if (error || !b) return svara(404, { fel: "Hittar inte beställningen." });
    const profil = b.profil as unknown as { namn: string; epost: string };
    if (!profil?.epost) return svara(400, { fel: "Köparen har ingen e-postadress." });

    const fornamn = (profil.namn || "").trim().split(/\s+/)[0] || "";
    const varor = (b.bestallning_rad as unknown as { antal: number; variant: { motiv: string; artikel: { namn: string } } }[])
      .map((r) => `  ${r.antal} × ${r.variant.artikel.namn}${r.variant.motiv ? ", " + r.variant.motiv : ""}`).join("\n");
    const lank = `${SIDA}/#/order/${b.ordernummer}`;

    const { data: inst } = await db.from("installning").select("varde").eq("nyckel", "hamtadress").maybeSingle();
    const adress = inst?.varde ? `Adress: ${inst.varde}` : "Adressen får du när vi har bestämt en tid.";

    const amne = `Betalningen är mottagen, order ${b.ordernummer}`;
    const text = `Hej${fornamn ? " " + fornamn : ""}!

Tack! Vi har tagit emot din betalning på ${kr(b.summa_ore)} för order ${b.ordernummer}.

Du hämtar varorna hos oss${inst?.varde ? "" : " i Vasastan"}. Boka en tid här, en kväll ${HAMTTID} söndag–torsdag, senast 17 december:
${lank}

${adress}

Passar ingen tid? Svara på det här mejlet eller sms:a Joel på ${SMS}, så hittar vi en annan.

Din beställning:
${varor}
Summa: ${kr(b.summa_ore)}

God jul!
${SIGNATUR}`;

    const smtp = nodemailer.createTransport({
      host: "smtp.gmail.com", port: 465, secure: true,
      auth: { user: AVSANDARE, pass: Deno.env.get("GMAIL_APP_PASSWORD") },
    });
    const m = mottagare(profil.epost, amne, text);
    await smtp.sendMail({ from: `"${AVSANDARNAMN}" <${AVSANDARE}>`, to: m.till, subject: m.amne, text: m.text });

    await db.from("bestallning").update({ mejl_betald: new Date().toISOString() }).eq("id", id);
    return svara(200, { till: m.till });
  } catch (e) {
    // Syns under Edge Functions → meddela → Logs i Supabase.
    console.error("meddela misslyckades:", e);
    return svara(500, { fel: e instanceof Error ? e.message : String(e) });
  }
});
