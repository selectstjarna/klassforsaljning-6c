// Mejlar köparen när Joel markerar en beställning som betald eller skickad.
// Anropas från adminsidan: supabase.functions.invoke("meddela", { body: { id, typ } }).
// Skickar från Gmail-kontot via SMTP (port 465). Hemligheten GMAIL_APP_PASSWORD läggs in i
// Supabase (Edge Functions → Secrets) och syns aldrig i koden.
import { createClient } from "npm:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";

const AVSANDARE = "rodabergsskolan6c@gmail.com";
const AVSANDARNAMN = "Julsaker 6C";
const SIDA = "https://rodabergsskolan-6c.netlify.app";
const SIGNATUR = "Hälsningar\nJoel och klass 6C";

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
    if (!id || !["betald", "skickad"].includes(typ)) return svara(400, { fel: "Fel anrop." });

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

    const amne = typ === "betald"
      ? `Betalningen är mottagen, order ${b.ordernummer}`
      : `Dina julsaker är på väg, order ${b.ordernummer}`;
    const text = typ === "betald"
      ? `Hej${fornamn ? " " + fornamn : ""}!

Tack! Vi har tagit emot din betalning på ${kr(b.summa_ore)} för order ${b.ordernummer}.

Varorna packas och skickas med ${b.barn} till skolan. Du får ett mejl till när de är skickade.

Din beställning:
${varor}
Summa: ${kr(b.summa_ore)}

Se beställningen: ${lank}

${SIGNATUR}`
      : `Hej${fornamn ? " " + fornamn : ""}!

Nu har vi skickat order ${b.ordernummer} med ${b.barn} till skolan.

${varor}

När du har fått varorna får du gärna trycka på "Jag har fått varorna" här:
${lank}

God jul!
${SIGNATUR}`;

    const smtp = nodemailer.createTransport({
      host: "smtp.gmail.com", port: 465, secure: true,
      auth: { user: AVSANDARE, pass: Deno.env.get("GMAIL_APP_PASSWORD") },
    });
    await smtp.sendMail({ from: `"${AVSANDARNAMN}" <${AVSANDARE}>`, to: profil.epost, subject: amne, text });

    await db.from("bestallning").update({ [typ === "betald" ? "mejl_betald" : "mejl_skickad"]: new Date().toISOString() }).eq("id", id);
    return svara(200, { till: profil.epost });
  } catch (e) {
    return svara(500, { fel: e instanceof Error ? e.message : String(e) });
  }
});
