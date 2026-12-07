// Kontakten med databasen. Två varianter med samma funktioner:
// Supabase när config.js har en adress, annars ett demoläge som sparar i webbläsaren.
import { CONFIG } from "./config.js";
import { startKatalog } from "./data.js";
import { gruppris, styckpris } from "./pricing.js";
import { sthlmDelar } from "./ui.js";

export const DEMO = !CONFIG.supabaseUrl;

export async function skapaApi() {
  return DEMO ? demoApi() : supabaseApi();
}

const RAD_SELECT = "id, ordernummer, barn, status, summa_ore, rabatt_ore, skapad, anmald, betald, hamtad, hamttid, avbruten, mejl_betald, kommentar, user_id, bestallning_rad(variant_id, antal)";

async function supabaseApi() {
  const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
  const sb = createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey);
  const data = async q => { const { data, error } = await q; if (error) throw new Error(error.message); return data; };
  const uid = async () => (await sb.auth.getSession()).data.session?.user.id;

  return {
    async katalog() {
      const [grupper, nivaer, artiklar, varianter, lager] = await Promise.all([
        data(sb.from("prisgrupp").select("*")),
        data(sb.from("prisniva").select("*")),
        data(sb.from("artikel").select("*").order("sortering")),
        data(sb.from("variant").select("*").order("sortering")),
        data(sb.rpc("lager")),
      ]);
      return { grupper, nivaer, artiklar, varianter, kvar: Object.fromEntries(lager.map(l => [l.variant_id, l.kvar])) };
    },
    async session() {
      const s = (await sb.auth.getSession()).data.session;
      return s ? { id: s.user.id, epost: s.user.email } : null;
    },
    // Anropet läggs i en setTimeout: Supabase låser sig om callbacken själv anropar Supabase direkt.
    onAuth(cb) { sb.auth.onAuthStateChange(() => setTimeout(cb, 0)); },
    async skickaKod(epost) {
      const { error } = await sb.auth.signInWithOtp({ email: epost, options: { shouldCreateUser: true } });
      if (error) throw new Error(error.message);
    },
    async verifieraKod(epost, kod) {
      const { error } = await sb.auth.verifyOtp({ email: epost, token: kod, type: "email" });
      if (error) throw new Error("Koden stämmer inte eller är för gammal. Prova igen eller skicka en ny kod.");
    },
    async loggaUt() { await sb.auth.signOut(); },
    async profil() {
      return data(sb.from("profil").select("*").eq("user_id", await uid()).maybeSingle());
    },
    sparaProfil: (namn, barn) => data(sb.rpc("spara_profil", { p_namn: namn, p_barn: barn })),
    bestall: (barn, rader, kommentar) => data(sb.rpc("lagg_bestallning", { p_barn: barn, p_rader: rader, p_kommentar: kommentar || null })),
    async minaBestallningar() {
      return data(sb.from("bestallning").select(RAD_SELECT).eq("user_id", await uid()).order("skapad", { ascending: false }));
    },
    bestallning: nr => data(sb.from("bestallning").select(RAD_SELECT).eq("ordernummer", nr).maybeSingle()),
    avbryt: id => data(sb.rpc("avbryt_bestallning", { p_id: id })),
    markeraBetald: id => data(sb.rpc("markera_betald", { p_id: id })),
    bokaHamtning: (id, tid) => data(sb.rpc("boka_hamtning", { p_id: id, p_tid: tid })),
    hamtadress: () => data(sb.rpc("hamtadress")),
    arAdmin: () => data(sb.rpc("ar_admin")),
    admin: {
      bestallningar: () => data(sb.from("bestallning").select(RAD_SELECT + ", profil(namn, epost)").order("skapad")),
      profiler: () => data(sb.from("profil").select("*")),
      sattStatus: (id, status) => data(sb.rpc("satt_status", { p_id: id, p_status: status })),
      // Mejlar köparen att betalningen kommit in, med adressen och länken för att boka hämtning.
      async meddela(id, typ) {
        const { data: svar, error } = await sb.functions.invoke("meddela", { body: { id, typ } });
        if (error) {
          let text = error.message;
          try { text = (await error.context.json()).fel || text; } catch { /* inget */ }
          throw new Error("Mejlet gick inte iväg: " + text);
        }
        return svar;
      },
      sparaVariant: (id, andring) => data(sb.from("variant").update(andring).eq("id", id)),
      nyVariant: rad => data(sb.from("variant").insert(rad)),
      sparaArtikel: (id, andring) => data(sb.from("artikel").update(andring).eq("id", id)),
      async sparaNivaer(grupp, nivaer) {
        await data(sb.from("prisniva").delete().eq("prisgrupp", grupp));
        if (nivaer.length) await data(sb.from("prisniva").insert(nivaer.map(n => ({ ...n, prisgrupp: grupp }))));
      },
      avstamningar: () => data(sb.from("barn_avstamning").select("*")),
      sparaAvstamning: rad => data(sb.from("barn_avstamning").upsert(rad)),
      taBortAvstamning: namn => data(sb.from("barn_avstamning").delete().eq("namn_norm", namn)),
    },
  };
}

// ---------------------------------------------------------------------------
// Demoläge: samma regler som i databasen, men allt ligger i webbläsarens localStorage.
// ---------------------------------------------------------------------------
const NYCKEL = "klassforsaljning-6c-demo-v23";
export const DEMOKOD = "123456";

function demoStart() {
  const k = startKatalog();
  const s = { ...k, profiler: [], bestallningar: [], avstamning: [], session: null };
  // Några påhittade beställningar så att adminsidan har något att visa.
  const nu = Date.now(), h = 3600e3;
  const exempel = [
    ["demo-1", "Eva Exempelsson", "Alva", "ny", [["ljusa-karlbergs-slott", 2], ["morka-norra-tornen", 1]], 20 * h],
    ["demo-2", "Omar Påhittad", "Leo", "betald", [["coasters-runda-koppartalten", 3], ["coasters-tak-gustav-vasa-kyrka", 3]], 30 * h],
    ["demo-2", "Omar Påhittad", "Leo", "anmald", [["etiketter", 1]], 2 * h],
    ["demo-3", "Lisa Låtsas", "Ines", "hamtad", [["kakformar-sven-harrys", 3]], 50 * h],
  ];
  for (const [id, namn, barn] of exempel) {
    if (!s.profiler.some(p => p.user_id === id)) s.profiler.push({ user_id: id, namn, epost: id + "@exempel.se", barn: [barn], skapad: new Date(nu - 60 * h).toISOString() });
  }
  exempel.forEach(([id, , barn, status, rader, sedan], i) => {
    const korg = Object.fromEntries(rader);
    const { summa, rabatt } = demoPris(s, korg);
    const t = new Date(nu - sedan).toISOString();
    s.bestallningar.push({
      id: "o" + i, ordernummer: ["KQ7M", "HX4T", "RB9P", "WN3F"][i], user_id: id, barn, status, summa_ore: summa, rabatt_ore: rabatt,
      skapad: t, anmald: status !== "ny" ? t : null, betald: ["betald", "hamtad"].includes(status) ? t : null,
      hamtad: status === "hamtad" ? t : null, hamttid: null, avbruten: null, mejl_betald: null,
      bestallning_rad: rader.map(([variant_id, antal]) => ({ variant_id, antal })),
    });
  });
  return s;
}

function demoPris(s, korg) {
  const perGrupp = {};
  for (const [vid, antal] of Object.entries(korg)) {
    const v = s.varianter.find(x => x.id === vid);
    const g = s.artiklar.find(a => a.id === v.artikel_id).prisgrupp;
    perGrupp[g] = (perGrupp[g] || 0) + antal;
  }
  let summa = 0, brutto = 0;
  for (const [g, antal] of Object.entries(perGrupp)) {
    const nivaer = s.nivaer.filter(n => n.prisgrupp === g);
    const p = gruppris(nivaer, antal);
    if (p == null) {
      const namn = s.grupper.find(x => x.id === g).namn;
      throw new Error(`${namn} går inte att köpa ${antal} st. Se priserna på sidan.`);
    }
    summa += p;
    const st = styckpris(nivaer);
    brutto += st != null ? st * antal : p;
  }
  return { summa, rabatt: brutto - summa };
}

function demoApi() {
  let s;
  try { s = JSON.parse(localStorage.getItem(NYCKEL)); } catch (e) { s = null; }
  if (!s || !s.varianter) s = demoStart();
  const lyssnare = [];
  const spara = () => { try { localStorage.setItem(NYCKEL, JSON.stringify(s)); } catch (e) { /* inget */ } };
  const klon = x => JSON.parse(JSON.stringify(x));
  const vanta = () => new Promise(r => setTimeout(r, 120));
  // Samma regel som reserverar() i databasen: en ny beställning håller varorna i 60 minuter.
  const reserverar = b => ["anmald", "betald", "hamtad"].includes(b.status)
    || (b.status === "ny" && Date.now() - new Date(b.skapad).getTime() < 60 * 60e3);
  const kvar = () => Object.fromEntries(s.varianter.map(v => [v.id, v.antal_totalt - s.bestallningar
    .filter(reserverar).flatMap(b => b.bestallning_rad).filter(r => r.variant_id === v.id)
    .reduce((n, r) => n + r.antal, 0)]));
  // Vasastansmotiven går att beställa fler än lagret (samma regel som i databasen).
  const efter = vid => { const v = s.varianter.find(x => x.id === vid); return !!s.artiklar.find(x => x.id === v?.artikel_id)?.efterbestallning; };
  const inloggad = () => { if (!s.session) throw new Error("Du behöver logga in först."); return s.session; };
  const medProfil = b => ({ ...klon(b), profil: (({ namn, epost }) => ({ namn, epost }))(s.profiler.find(p => p.user_id === b.user_id) || {}) });

  return {
    demo: true,
    async katalog() { await vanta(); return { ...klon({ grupper: s.grupper, nivaer: s.nivaer, artiklar: s.artiklar, varianter: s.varianter }), kvar: kvar() }; },
    async session() { return s.session ? klon(s.session) : null; },
    onAuth(cb) { lyssnare.push(cb); },
    async skickaKod(epost) {
      await vanta();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(epost)) throw new Error("Det ser inte ut som en e-postadress.");
    },
    async verifieraKod(epost, kod) {
      await vanta();
      if (kod !== DEMOKOD) throw new Error("Koden stämmer inte eller är för gammal. Prova igen eller skicka en ny kod.");
      s.session = { id: "u-" + epost.toLowerCase(), epost: epost.toLowerCase() };
      spara(); lyssnare.forEach(f => f());
    },
    async loggaUt() { s.session = null; spara(); lyssnare.forEach(f => f()); },
    async profil() { const u = s.session; return u ? klon(s.profiler.find(p => p.user_id === u.id) || null) : null; },
    async sparaProfil(namn, barn) {
      const u = inloggad();
      if (!namn.trim()) throw new Error("Skriv ditt namn.");
      const forra = s.profiler.find(p => p.user_id === u.id);
      const lista = barn == null ? forra?.barn || [] : [...new Set(barn.map(b => b.trim()).filter(Boolean))];
      const rad = { user_id: u.id, namn: namn.trim(), epost: u.epost, barn: lista, skapad: forra?.skapad || new Date().toISOString() };
      s.profiler = s.profiler.filter(p => p.user_id !== u.id).concat(rad);
      spara(); return klon(rad);
    },
    async bestall(barn, rader, kommentar) {
      await vanta();
      const u = inloggad();
      const p = s.profiler.find(x => x.user_id === u.id);
      if (!p) throw new Error("Fyll i ditt namn under Konto först.");
      if (!barn.trim()) throw new Error("Skriv vilket barn du köper av.");
      if ((kommentar || "").length > 500) throw new Error("Kommentaren får vara högst 500 tecken.");
      const korg = {};
      rader.forEach(r => { if (r.antal > 0) korg[r.variant_id] = (korg[r.variant_id] || 0) + r.antal; });
      if (!Object.keys(korg).length) throw new Error("Varukorgen är tom.");
      const k = kvar();
      for (const [vid, antal] of Object.entries(korg)) {
        const v = s.varianter.find(x => x.id === vid), a = v && s.artiklar.find(x => x.id === v.artikel_id);
        if (!v || !v.synlig || !a.synlig) throw new Error("En av varorna säljs inte längre. Ladda om sidan.");
        if (!a.efterbestallning && antal > k[vid]) throw new Error(`${a.namn}${v.motiv ? ", " + v.motiv : ""}: det finns bara ${Math.max(k[vid], 0)} kvar.`);
      }
      const { summa, rabatt } = demoPris(s, korg);
      const alfabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
      let nr;
      do { nr = Array.from({ length: 4 }, () => alfabet[Math.floor(Math.random() * alfabet.length)]).join(""); }
      while (s.bestallningar.some(b => b.ordernummer === nr));
      const b = {
        id: "o" + Date.now(), ordernummer: nr, user_id: u.id, barn: barn.trim(), status: "ny", summa_ore: summa, rabatt_ore: rabatt,
        skapad: new Date().toISOString(), anmald: null, betald: null, hamtad: null, hamttid: null, avbruten: null, mejl_betald: null, kommentar: (kommentar || "").trim() || null,
        bestallning_rad: Object.entries(korg).map(([variant_id, antal]) => ({ variant_id, antal })),
      };
      s.bestallningar.push(b);
      if (!p.barn.includes(barn.trim())) p.barn.push(barn.trim());
      spara(); return klon(b);
    },
    async minaBestallningar() {
      const u = s.session; if (!u) return [];
      return klon(s.bestallningar.filter(b => b.user_id === u.id).sort((a, b) => b.skapad.localeCompare(a.skapad)));
    },
    async bestallning(nr) {
      const u = s.session;
      const b = u && s.bestallningar.find(x => x.ordernummer === nr && x.user_id === u.id);
      return b ? klon(b) : null;
    },
    async avbryt(id) {
      const u = inloggad();
      const b = s.bestallningar.find(x => x.id === id && x.user_id === u.id);
      if (!b) throw new Error("Beställningen finns inte.");
      if (b.status === "avbruten") return klon(b);
      if (b.status !== "ny") throw new Error("Du har redan anmält betalningen. Hör av dig till Joel om du vill ändra beställningen.");
      b.status = "avbruten"; b.avbruten = new Date().toISOString(); spara(); return klon(b);
    },
    async markeraBetald(id) {
      await vanta();
      const u = inloggad();
      const b = s.bestallningar.find(x => x.id === id && x.user_id === u.id);
      if (!b) throw new Error("Beställningen finns inte.");
      if (["anmald", "betald", "hamtad"].includes(b.status)) return klon(b);
      if (b.status === "avbruten") throw new Error("Beställningen är avbruten. Hör av dig till Joel om du redan har swishat.");
      if (!reserverar(b)) {
        const k = kvar();
        if (b.bestallning_rad.some(r => !efter(r.variant_id) && k[r.variant_id] < r.antal)) throw new Error("Reservationen har gått ut och några av varorna hann ta slut. Hör av dig till Joel om du redan har swishat.");
      }
      b.status = "anmald"; b.anmald = new Date().toISOString(); spara(); return klon(b);
    },
    async bokaHamtning(id, tid) {
      await vanta();
      const u = inloggad();
      const b = s.bestallningar.find(x => x.id === id && x.user_id === u.id);
      if (!b) throw new Error("Beställningen finns inte.");
      if (b.status === "hamtad") throw new Error("Varorna är redan hämtade.");
      if (b.status !== "betald") throw new Error("Du kan boka en tid när betalningen är avstämd. Du får ett mejl då.");
      const d = new Date(tid);
      if (![18, 19, 20].includes(sthlmDelar(d).h) || d.getUTCMinutes() || d.getUTCSeconds()) throw new Error("Välj en tid mellan 18 och 21.");
      const p = sthlmDelar(d), dag = new Date(Date.UTC(p.y, p.m - 1, p.d));
      if ((CONFIG.hamtInteDagar || []).includes(dag.getUTCDay())) throw new Error("Hämtning går inte på fredagar och lördagar. Välj en annan dag.");
      if (CONFIG.hamtSista && dag.toISOString().slice(0, 10) > CONFIG.hamtSista) throw new Error("Sista dagen för hämtning är 17 december. Sms:a Joel om det inte passar.");
      if (d.getTime() + 3600e3 <= Date.now()) throw new Error("Den tiden har redan varit. Välj en senare.");
      b.hamttid = d.toISOString(); spara(); return klon(b);
    },
    async hamtadress() {
      const u = s.session;
      const ok = u && s.bestallningar.some(b => b.user_id === u.id && ["betald", "hamtad"].includes(b.status));
      return ok ? "Exempelgatan 1, port A, 2 tr (påhittad i demoläget)" : null;
    },
    async arAdmin() { return true; },
    admin: {
      async bestallningar() { await vanta(); return s.bestallningar.slice().sort((a, b) => a.skapad.localeCompare(b.skapad)).map(medProfil); },
      async profiler() { return klon(s.profiler); },
      async sattStatus(id, status) {
        const b = s.bestallningar.find(x => x.id === id);
        if (!reserverar(b) && reserverar({ ...b, status })) {
          const k = kvar();
          if (b.bestallning_rad.some(r => !efter(r.variant_id) && k[r.variant_id] < r.antal)) throw new Error("Varorna i beställningen finns inte kvar i lager.");
        }
        const nu = new Date().toISOString();
        b.status = status;
        if (status === "ny") b.anmald = null;
        b.betald = ["betald", "hamtad"].includes(status) ? b.betald || nu : null;
        b.hamtad = status === "hamtad" ? b.hamtad || nu : null;
        b.avbruten = status === "avbruten" ? b.avbruten || nu : null;
        spara(); return klon(b);
      },
      async meddela(id, typ) {
        await vanta();
        const b = s.bestallningar.find(x => x.id === id);
        b["mejl_" + typ] = new Date().toISOString(); spara();
        const p = s.profiler.find(x => x.user_id === b.user_id);
        return { till: p?.epost, demo: true };
      },
      async sparaVariant(id, andring) {
        if (andring.antal_totalt != null && !(andring.antal_totalt >= 0)) throw new Error("Antalet kan inte vara negativt.");
        Object.assign(s.varianter.find(v => v.id === id), andring); spara();
      },
      async nyVariant(rad) { s.varianter.push({ id: "v" + Date.now(), antal_totalt: 0, synlig: true, bild: null, ...rad }); spara(); },
      async sparaArtikel(id, andring) { Object.assign(s.artiklar.find(a => a.id === id), andring); spara(); },
      async sparaNivaer(grupp, nivaer) { s.nivaer = s.nivaer.filter(n => n.prisgrupp !== grupp).concat(nivaer.map(n => ({ ...n, prisgrupp: grupp }))); spara(); },
      async avstamningar() { return klon(s.avstamning); },
      async sparaAvstamning(rad) { s.avstamning = s.avstamning.filter(a => a.namn_norm !== rad.namn_norm).concat(rad); spara(); },
      async taBortAvstamning(namn) { s.avstamning = s.avstamning.filter(a => a.namn_norm !== namn); spara(); },
      async aterstallDemo() { s = demoStart(); spara(); },
    },
  };
}
