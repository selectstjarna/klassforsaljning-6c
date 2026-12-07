// Föräldrasidan, förslag "ny layout": en vanlig webbutik.
// Sortiment (rutnät eller lista) → varans sida med motivtabell → kassa → betalning med Swish.
// Varukorgen ligger till höger på datorn och som en rad längst ner på mobilen.
// Allt sortiment, alla priser och allt lager kommer från katalogen (api.katalog()).
import { skapaApi, DEMO, DEMOKOD } from "./api.js";
import { prisaKorg, pristext, kostnader, styckpris } from "./pricing.js";
import { esc, kr, datum, statusPill, hamtText, sthlmDelar, sthlmTid, bild, kortPlatshallare, varuText, toast, bekraftat, utgangen, reservationSlut, RESERVATION_MIN, versionText } from "./ui.js";
import { swishLank, swishQrSvg, swishMeddelande, snyggtNummer } from "./swish.js";

// Upphämtning: var man hämtar. Exakt adress visas bara för den som har en betald beställning
// (databasfunktionen hamtadress) och i mejlet om att betalningen är mottagen.
const HAMTA = `${CONFIG.hamtstalle || "hos oss"}`;
const HAMT_TIMMAR = [18, 19, 20];  // fönster 18–19, 19–20, 20–21
const HAMT_DAGAR = 14;
// Dagar man kan boka: från i dag (om sista fönstret inte har gått), högst två veckor framåt och
// till sista hämtdagen, utom fredag och lördag. En dag är { y, m, d } i svensk tid.
function hamtDagar() {
  const nu = new Date(), p = sthlmDelar(nu), dagar = [];
  const sista = CONFIG.hamtSista || "9999-12-31", inte = CONFIG.hamtInteDagar || [];
  for (let i = 0; i < 31 && dagar.length < HAMT_DAGAR; i++) {
    const u = new Date(Date.UTC(p.y, p.m - 1, p.d + i));
    const dag = { y: u.getUTCFullYear(), m: u.getUTCMonth() + 1, d: u.getUTCDate(), i };
    if (isoDag(dag) > sista) break;
    if (inte.includes(u.getUTCDay())) continue;
    if (HAMT_TIMMAR.some(h => sthlmTid(dag.y, dag.m, dag.d, h + 1) > nu)) dagar.push(dag);
  }
  return dagar;
}
const dagNamn = dag => {
  const text = new Date(Date.UTC(dag.y, dag.m - 1, dag.d)).toLocaleDateString("sv-SE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  return dag.i === 0 ? "I dag, " + text : dag.i === 1 ? "I morgon, " + text : text.charAt(0).toUpperCase() + text.slice(1);
};
const isoDag = dag => `${dag.y}-${String(dag.m).padStart(2, "0")}-${String(dag.d).padStart(2, "0")}`;
import { CONFIG } from "./config.js";

const view = document.getElementById("view");
const cartbar = document.getElementById("cartbar");
const nav = document.getElementById("nav");
const KORG = "klassforsaljning-6c-korg";
const VY = "klassforsaljning-6c-vy";

let api, katalog, session = null, profil = null, admin = false;
// Sidan man var på när man skickades till kontosidan för att fylla i sitt namn.
let efterProfil = null;
let hamtFel = "";  // felmeddelande när en bokning av hämtningstid inte gick
let mina = [];            // den inloggades beställningar, för menyn och hälsningen
let korg = laddaKorg();   // { variantId: antal }
let vyLage = lasVy();     // "bilder" eller "lista" på startsidan
const login = { epost: "", skickad: false, fel: "", upptagen: false };
let valtBarn = null, bestallFel = "", upptagen = false, nyssLagd = null, kommentar = "";
let forraAntal = 0;

function laddaKorg() { try { return JSON.parse(localStorage.getItem(KORG)) || {}; } catch (e) { return {}; } }
function sparaKorg() { try { localStorage.setItem(KORG, JSON.stringify(korg)); } catch (e) { /* inget */ } }
function lasVy() { try { return localStorage.getItem(VY) === "lista" ? "lista" : "bilder"; } catch (e) { return "bilder"; } }

// ---------------------------------------------------------------------------
// Katalogen
// ---------------------------------------------------------------------------
const variant = id => katalog.varianter.find(v => v.id === id);
const artikel = id => katalog.artiklar.find(a => a.id === id);
const grupp = id => katalog.grupper.find(g => g.id === id);
const nivaer = gid => katalog.nivaer.filter(n => n.prisgrupp === gid).sort((a, b) => a.antal - b.antal);
const saljs = v => v && v.synlig && artikel(v.artikel_id)?.synlig;
// Vasastansmotiven går att beställa fler än lagret: köparen ser inte lagret och stoppas inte.
const obegransad = id => !!artikel(variant(id)?.artikel_id)?.efterbestallning;
const OBEGRANSAT = 99;
const kvar = id => obegransad(id) ? OBEGRANSAT : Math.max(0, katalog.kvar[id] ?? 0);
const sorterade = lista => lista.slice().sort((a, b) => a.sortering - b.sortering);
const varianterAv = a => sorterade(katalog.varianter.filter(v => v.artikel_id === a.id && v.synlig));
const synligaArtiklar = () => sorterade(katalog.artiklar.filter(a => a.synlig && varianterAv(a).length));
const syskon = a => synligaArtiklar().filter(x => x.prisgrupp === a.prisgrupp);
const antalIKorg = () => Object.values(korg).reduce((n, x) => n + x, 0);
const iKorgen = a => varianterAv(a).reduce((n, v) => n + (korg[v.id] || 0), 0);
const lista = ord => ord.length < 2 ? ord.join("") : ord.slice(0, -1).join(", ") + " och " + ord[ord.length - 1];
const stor = s => s.charAt(0).toUpperCase() + s.slice(1);

// "Ljusa hängen" i gruppen "Hängen" blir "Ljusa".
function kortNamn(a) {
  const g = grupp(a.prisgrupp);
  const bort = g.namn.toLowerCase().split(/\s+/);
  return a.namn.split(/\s+/).filter(w => !bort.includes(w.toLowerCase())).join(" ") || a.namn;
}
// Namnet på en rad i varukorgen: "Ljusa hängen" + "Karlbergs slott".
const radNamn = v => ({ vara: artikel(v.artikel_id).namn, variant: v.motiv || "" });

// Hur priset blir: "3 för 120 kr + 1 × 45 kr". Samma billigaste kombination som pricing.js räknar fram.
function uppdelning(gid, antal) {
  const niv = nivaer(gid);
  const kost = kostnader(niv, antal);
  if (kost[antal] == null) return "";
  const fallande = niv.slice().reverse();
  const delar = new Map();
  let k = antal;
  while (k > 0) {
    const n = fallande.find(x => x.antal <= k && kost[k - x.antal] != null && kost[k - x.antal] + x.pris_ore === kost[k]);
    if (!n) break;
    delar.set(n, (delar.get(n) || 0) + 1);
    k -= n.antal;
  }
  return [...delar].map(([n, c]) => n.antal === 1 ? `${c} × ${kr(n.pris_ore)}` : `${c > 1 ? c + " × " : ""}${n.antal} för ${kr(n.pris_ore)}`).join(" + ");
}

// "Ljusa och mörka hängen räknas ihop i priset."
function blandtext(gid) {
  const g = grupp(gid);
  const arts = synligaArtiklar().filter(a => a.prisgrupp === gid);
  if (arts.length < 2) return arts[0]?.matris ? "Blanda motiven som du vill." : "";
  const korta = arts.map(kortNamn);
  const namn = korta.every((k, i) => k !== arts[i].namn)
    ? lista(korta.map(k => k.toLowerCase())) + " " + g.namn.toLowerCase()
    : lista(arts.map(a => a.namn.toLowerCase()));
  return `${stor(namn)} räknas ihop i priset. Blanda sorter och motiv som du vill.`;
}

// ---------------------------------------------------------------------------
// Små byggstenar
// ---------------------------------------------------------------------------
const IKON = {
  korg: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8h14l-1.2 11.1a2 2 0 0 1-2 1.9H8.2a2 2 0 0 1-2-1.9z"/><path d="M9 10V6.5a3 3 0 0 1 6 0V10"/></svg>',
  person: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="8" r="3.8"/><path d="M4.5 20.5c.6-4 3.7-6.2 7.5-6.2s6.9 2.2 7.5 6.2"/></svg>',
  kvitto: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/></svg>',
  rutnat: '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" fill="currentColor"><rect x="2" y="2" width="7" height="7" rx="1.5"/><rect x="11" y="2" width="7" height="7" rx="1.5"/><rect x="2" y="11" width="7" height="7" rx="1.5"/><rect x="11" y="11" width="7" height="7" rx="1.5"/></svg>',
  lista: '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" fill="currentColor"><rect x="2" y="3" width="16" height="2.4" rx="1"/><rect x="2" y="8.8" width="16" height="2.4" rx="1"/><rect x="2" y="14.6" width="16" height="2.4" rx="1"/></svg>',
  tips: '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true" fill="currentColor"><path d="M10 1.5l2.3 5.2 5.7.5-4.3 3.8 1.3 5.6L10 13.7l-5 2.9 1.3-5.6L2 7.2l5.7-.5z"/></svg>',
  bock: '<svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10.5l4 4 8-9"/></svg>',
  zoom: '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="8.5" cy="8.5" r="5.5"/><path d="M13 13l4.5 4.5M8.5 6v5M6 8.5h5"/></svg>',
};

// Antal: − [fält] +. Fältet går att skriva i, som en cell i ett kalkylark.
function stepper(v) {
  const n = korg[v.id] || 0, max = kvar(v.id);
  const namn = esc(artikel(v.artikel_id).namn + (v.motiv ? ", " + v.motiv : ""));
  return `<span class="steg${n ? " har" : ""}">`
    + `<button type="button" data-a="dec" data-id="${esc(v.id)}" aria-label="${namn}: en mindre"${n ? "" : " disabled"}>−</button>`
    + `<input type="text" inputmode="numeric" pattern="[0-9]*" data-antal="${esc(v.id)}" value="${n}" aria-label="Antal ${namn}" autocomplete="off">`
    + `<button type="button" data-a="inc" data-id="${esc(v.id)}" aria-label="${namn}: en till"${n >= max ? " disabled" : ""}>+</button></span>`;
}

// Liten bild som går att klicka upp.
function tumme(a, v, storlek = 44) {
  const src = bild(a, v), foto = (v && v.bild) || a.bild;
  const alt = a.namn + (v && v.motiv ? ", " + v.motiv : "");
  const img = `<img src="${esc(src)}" alt="" width="${storlek}" height="${storlek}" loading="lazy">`;
  return foto ? `<button type="button" class="tumme" data-a="visabild" data-src="${esc(src)}" data-alt="${esc(alt)}" aria-label="Visa större bild: ${esc(alt)}">${img}</button>` : img;
}

function lagerText(v) {
  if (obegransad(v.id)) return "";
  const k = kvar(v.id);
  if (!k) return '<span class="slut-tagg">Slut</span>';
  return k <= 2 ? `<span class="fa">Bara ${k} kvar</span>` : `${k} kvar`;
}

// Prisrad för en grupp i varukorgen: antal, hur priset blir, pris och tips.
function gruppPris(r, kompakt) {
  if (r.fel) return `<p class="fel">${esc(r.fel)}</p>`;
  const spar = r.brutto > r.pris ? `<s>${kr(r.brutto)}</s> ` : "";
  return `<div class="gp"><span class="gp-text"><b>${esc(grupp(r.id).namn)}</b>${kompakt ? "" : `, ${r.antal} st`}<span class="gp-upp">${esc(uppdelning(r.id, r.antal))}</span></span>`
    + `<span class="gp-pris">${spar}<b>${kr(r.pris)}</b></span></div>`
    + (r.tips ? `<p class="tips">${IKON.tips}<span>${esc(r.tips)}</span></p>` : "");
}

// ---------------------------------------------------------------------------
// Startsidan: hälsning, kort introduktion och sortimentet
// ---------------------------------------------------------------------------
// Pågående: obetalda som fortfarande är reserverade, och allt som är på väg.
const pagaende = () => mina.filter(b => (b.status === "ny" && !utgangen(b)) || ["anmald", "betald"].includes(b.status));
const klock = d => d.toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });
// Barnet i profilen: det man oftast köper av. Föreslås i kassan.
const profilBarn = () => (profil?.barn || [])[0] || "";
// Både köparens namn och barnets förnamn måste vara ifyllda innan man kan beställa.
const profilKlar = () => !!(profil && (profil.namn || "").trim() && profilBarn());
const forNamn = () => (profil?.namn || "").trim().split(/\s+/)[0] || "";

function statusRad() {
  if (!session) return "";
  const namn = forNamn() ? " " + esc(forNamn()) : "";
  const obet = mina.filter(b => b.status === "ny" && !utgangen(b));
  const anmalda = mina.filter(b => b.status === "anmald");
  const betalda = mina.filter(b => b.status === "betald");

  const rader = [];
  let knapp = "";
  if (obet.length === 1) {
    const b = obet[0];
    rader.push(`Order <b>${esc(b.ordernummer)}</b> på <b>${kr(b.summa_ore)}</b> väntar på betalning. Varorna är reserverade till ${klock(reservationSlut(b))}.`);
    knapp = `<a class="knapp primar" href="#/order/${esc(b.ordernummer)}">Betala med Swish</a>`;
  } else if (obet.length > 1) {
    rader.push(`${obet.length} beställningar väntar på betalning, <b>${kr(obet.reduce((s, b) => s + b.summa_ore, 0))}</b> totalt.`);
    knapp = `<a class="knapp primar" href="#/mina">Visa och betala</a>`;
  }
  if (anmalda.length) rader.push(`${anmalda.length === 1 ? `Din betalning för <b>${esc(anmalda[0].ordernummer)}</b> är anmäld` : `${anmalda.length} betalningar är anmälda`}. Du får ett mejl när den är avstämd.`);
  for (const b of betalda.filter(b => b.hamttid)) rader.push(`Du hämtar order <b>${esc(b.ordernummer)}</b> ${esc(HAMTA)} ${esc(hamtText(b.hamttid))}.`);
  const obokade = betalda.filter(b => !b.hamttid);
  if (obokade.length) {
    rader.push(`${obokade.length === 1 ? `Order <b>${esc(obokade[0].ordernummer)}</b> är betald` : `${obokade.length} beställningar är betalda`}. Boka en tid för att hämta ${esc(HAMTA)}.`);
    if (!knapp) knapp = `<a class="knapp primar" href="#/order/${esc(obokade[0].ordernummer)}">Boka tid för hämtning</a>`;
  }
  if (!rader.length) {
    return `<div class="statusrad"><p><b>Hej${namn}!</b> Du är inloggad.${mina.length ? ` <a href="#/mina">Mina beställningar</a>` : ""}</p></div>`;
  }
  return `<div class="statusrad aktiv${obet.length ? " varn" : ""}"><div><p><b>Hej${namn}!</b></p>${rader.map(r => `<p>${r}</p>`).join("")}</div>${knapp}</div>`;
}

function intro() {
  const arts = synligaArtiklar();
  const motivArt = arts.filter(a => a.matris);
  const motiv = new Set(motivArt.flatMap(a => varianterAv(a).map(v => v.motiv))).size;
  const grupper = [...new Set(motivArt.map(a => grupp(a.prisgrupp).namn.toLowerCase()))];
  const text = motivArt.length
    ? `${stor(lista(grupper))} med ${motiv} byggnader från Vasastan, och lite till paketen och granen.`
    : "Lite till paketen och granen.";
  // Den som redan har beställt behöver ingen introduktion på mobilen.
  return `<section class="intro${session && mina.length ? " kort" : ""}">
    <div class="intro-text"><p class="overrad">Klass ${esc(CONFIG.klass)} säljer</p>
      <h1>Julsaker med Vasastansmotiv</h1>
      <p>${esc(text)} Överskottet går till klassresan.</p></div>
    <ol class="sa-funkar">
      <li><span><b>Välj</b> <span>varor och motiv</span></span></li>
      <li><span><b>Beställ</b> <span>och betala med Swish</span></span></li>
      <li><span><b>Hämta</b> <span>${esc(HAMTA)}</span></span></li>
    </ol></section>`;
}

function vyStart() {
  const arts = synligaArtiklar();
  const vaxla = `<div class="vaxla" role="group" aria-label="Visa som">
      <button type="button" data-a="vy" data-id="bilder" aria-pressed="${vyLage === "bilder"}">${IKON.rutnat}<span>Bilder</span></button>
      <button type="button" data-a="vy" data-id="lista" aria-pressed="${vyLage === "lista"}">${IKON.lista}<span>Lista</span></button></div>`;
  view.innerHTML = statusRad() + intro()
    + `<div class="verktyg" id="sortiment"><h2>Sortiment <span class="hint">${arts.length} varor</span></h2>${vaxla}</div>`
    + (vyLage === "lista" ? listvy(arts) : `<div class="rutnat">${arts.map(ruta).join("")}</div>`);
}

function ruta(a) {
  const vs = varianterAv(a), niv = nivaer(a.prisgrupp);
  const foto = a.bild || (vs.find(v => v.bild && kvar(v.id)) || vs.find(v => v.bild))?.bild || kortPlatshallare(a);
  const st = styckpris(niv);
  const paket = niv.filter(n => n.antal > 1);
  const totKvar = vs.reduce((n, v) => n + kvar(v.id), 0);
  const medLager = vs.filter(v => kvar(v.id)).length;
  const lager = a.efterbestallning ? (vs.length > 1 ? `${vs.length} motiv` : "")
    : !totKvar ? '<span class="slut-tagg">Slut</span>'
    : a.matris ? `${medLager} av ${vs.length} motiv i lager`
    : vs.length > 1 ? `${vs.length} varianter · ${totKvar} kvar` : `${totKvar} kvar`;
  const andra = syskon(a).filter(x => x.id !== a.id);
  const n = iKorgen(a);
  return `<a class="ruta${totKvar ? "" : " slut"}" href="#/vara/${esc(a.id)}" data-id="${esc(a.id)}">
    <span class="ruta-bild"><img src="${esc(foto)}" alt="" loading="lazy">${n ? `<span class="i-korg">${IKON.bock}${n} i korgen</span>` : ""}</span>
    <span class="ruta-text">
      <span class="ruta-namn">${esc(a.namn)}</span>
      <span class="ruta-pris"><b>${st != null ? kr(st) : esc(pristext(niv))}</b>${paket.map(p => `<span class="tagg">${p.antal} för ${kr(p.pris_ore)}</span>`).join("")}</span>
      ${andra.length ? `<span class="ruta-blanda">Blandas med ${esc(lista(andra.map(x => x.namn.toLowerCase())))}</span>` : ""}
      <span class="ruta-lager">${lager}</span>
    </span></a>`;
}

// Listan: hela sortimentet i en tabell, för den som vill beställa snabbt.
function listvy(arts) {
  const kroppar = arts.map(a => {
    const niv = nivaer(a.prisgrupp);
    const andra = syskon(a).filter(x => x.id !== a.id);
    const rader = varianterAv(a).map(v => rad(a, v, v.motiv || a.namn)).join("");
    return `<tbody><tr class="lista-rubrik"><th colspan="4"><a href="#/vara/${esc(a.id)}">${esc(a.namn)}</a>`
      + `<span class="lr-pris">${esc(pristext(niv))}${andra.length ? ` · blandas med ${esc(lista(andra.map(x => kortNamn(x).toLowerCase())))}` : ""}</span></th></tr>${rader}</tbody>`;
  }).join("");
  return `<table class="tabell motiv lista" data-galleri><thead><tr><th class="tumme-k"><span class="sr">Bild</span></th><th>Vara</th><th class="num">I lager</th><th class="num antal-k">Antal</th></tr></thead>${kroppar}</table>`;
}

function rad(a, v, namn) {
  const n = korg[v.id] || 0, k = kvar(v.id);
  return `<tr data-v="${esc(v.id)}" class="${n ? "vald" : ""}${!k && !n ? " slut" : ""}" data-bild="${esc(bild(a, v))}" data-alt="${esc(a.namn + (v.motiv ? ", " + v.motiv : ""))}">
    <td class="tumme-k">${tumme(a, v)}</td>
    <th scope="row">${esc(namn)}<span class="lager-m">${lagerText(v)}</span></th>
    <td class="num lager">${lagerText(v)}</td>
    <td class="num antal-k">${k || n ? stepper(v) : ""}</td></tr>`;
}

// ---------------------------------------------------------------------------
// En vara: bild, pris, sorter och en tabell med motiven
// ---------------------------------------------------------------------------
function vyVara(id) {
  const a = artikel(id);
  if (!a || !a.synlig || !varianterAv(a).length) {
    view.innerHTML = `<div class="tomt"><p>Den varan finns inte längre.</p><p><a class="knapp primar" href="#/">Till sortimentet</a></p></div>`;
    return;
  }
  const g = grupp(a.prisgrupp), niv = nivaer(g.id), vs = varianterAv(a), sys = syskon(a);
  const forsta = vs.find(v => v.bild && kvar(v.id)) || vs.find(v => v.bild) || vs[0];
  const huvud = (forsta && forsta.bild) || a.bild || kortPlatshallare(a);
  const huvudAlt = a.namn + (forsta?.motiv && forsta.bild ? ", " + forsta.motiv : "");
  const st = styckpris(niv);
  const paket = niv.filter(n => n.antal > 1);
  const r = prisaKorg(katalog, korg).grupper.find(x => x.id === g.id);

  const sorter = sys.length > 1 ? `<div class="sorter" role="group" aria-label="Sort">${sys.map(x => {
    const f = varianterAv(x).find(v => v.bild && kvar(v.id)) || varianterAv(x).find(v => v.bild);
    const n = iKorgen(x);
    return `<a class="sort" href="#/vara/${esc(x.id)}" data-a="sort" data-id="${esc(x.id)}"${x.id === a.id ? ' aria-current="true"' : ""}>`
      + `<img src="${esc(f ? f.bild : kortPlatshallare(x))}" alt="" width="36" height="36"><span>${esc(kortNamn(x))}</span>`
      + `${n ? `<span class="badge">${n}</span>` : ""}</a>`;
  }).join("")}</div>` : "";

  const stege = niv.length > 1 ? `<div class="prisstege">
      <table><tr><th scope="row">Antal</th>${niv.map(n => `<td>${n.antal} st</td>`).join("")}</tr>
      <tr><th scope="row">Pris</th>${niv.map(n => `<td><b>${kr(n.pris_ore)}</b></td>`).join("")}</tr>
      <tr><th scope="row">Per st</th>${niv.map(n => `<td>${kr(Math.round(n.pris_ore / n.antal))}</td>`).join("")}</tr></table>
      <p>${esc(blandtext(g.id))} Priset räknas automatiskt till det billigaste.</p></div>` : "";

  const rubrik = a.matris ? "Välj motiv och antal" : vs.length > 1 ? "Välj variant och antal" : "Antal";
  const rader = vs.map(v => rad(a, v, v.motiv || a.namn)).join("");
  const summa = r ? `<div class="gruppsumma">${gruppPris(r)}</div>`
    : `<div class="gruppsumma tom"><p class="hint">Fyll i antal, så ser du priset här.</p></div>`;
  const brod = sys.length > 1 ? `<span>${esc(g.namn)}</span><span aria-hidden="true">›</span>` : "";

  view.innerHTML = `<nav class="smula" aria-label="Du är här"><a href="#/">Sortiment</a><span aria-hidden="true">›</span>${brod}<span aria-current="page">${esc(a.namn)}</span></nav>
    <article class="produkt" data-galleri>
      <div class="produkt-media">
        <button type="button" class="huvudbild" id="huvudbild" data-a="visabild" data-src="${esc(huvud)}" data-alt="${esc(huvudAlt)}" aria-label="Visa större bild">
          <img src="${esc(huvud)}" alt="${esc(huvudAlt)}"><span class="zoom">${IKON.zoom}Förstora</span></button>
        ${g.bild ? `<figure class="gruppbild"><button type="button" class="tumme" data-a="visabild" data-src="${esc(g.bild)}" data-alt="${esc(g.bildtext || g.namn)}" aria-label="Visa större bild: ${esc(g.namn)}"><img src="${esc(g.bild)}" alt="" loading="lazy"></button><figcaption>${esc(g.bildtext || "")}</figcaption></figure>` : ""}
      </div>
      <div class="produkt-info">
        <h1>${esc(a.namn)}</h1>
        <p class="produkt-pris"><b>${st != null ? kr(st) : esc(pristext(niv))}</b>${st != null && paket.length ? '<span class="hint">styck</span>' : ""}${paket.map(p => `<span class="tagg">${p.antal} för ${kr(p.pris_ore)}</span>`).join("")}</p>
        <p class="beskr">${esc(a.beskrivning || "")}</p>
        ${sorter}
        ${stege}
        <h2 class="valj">${rubrik}</h2>
        <table class="tabell motiv" id="motivtabell"><tbody>${rader}</tbody></table>
        ${summa}
        <p class="vidare"><a class="knapp" href="#/">‹ Fler varor</a><a class="knapp primar" href="#/kassa" data-a="till-kassan">Till kassan</a></p>
      </div>
    </article>`;
}

// ---------------------------------------------------------------------------
// Varukorgen: till höger på datorn, en rad längst ner på mobilen
// ---------------------------------------------------------------------------
function ritaKorg(route) {
  const handla = route === "" || route === "vara";
  document.body.classList.toggle("med-korg", handla);
  const n = antalIKorg();
  document.body.classList.toggle("korgrad", handla && n > 0);
  if (!handla) { cartbar.innerHTML = ""; return; }
  if (!n) { cartbar.innerHTML = tomKorg(); return; }
  const p = prisaKorg(katalog, korg);
  const perGrupp = {};
  for (const id of Object.keys(korg)) {
    const v = variant(id);
    if (v) (perGrupp[artikel(v.artikel_id).prisgrupp] ||= []).push(v);
  }
  const grupper = p.grupper.map(r => {
    const vs = perGrupp[r.id].sort((a, b) => artikel(a.artikel_id).sortering - artikel(b.artikel_id).sortering || a.sortering - b.sortering);
    const rader = vs.map(v => {
      const { vara, variant: vt } = radNamn(v);
      return `<li><span class="mk-n">${korg[v.id]}</span><span class="mk-t">${esc(vara)}${vt ? `<small>${esc(vt)}</small>` : ""}</span>`
        + `<button type="button" class="mk-bort" data-a="bort" data-id="${esc(v.id)}" aria-label="Ta bort ${esc(vara)} ${esc(vt)}">×</button></li>`;
    }).join("");
    return `<div class="mk-grupp"><ul>${rader}</ul>${gruppPris(r)}</div>`;
  }).join("");
  const tipsMobil = p.grupper.filter(r => r.fel || r.tips)
    .map(r => r.fel ? `<p class="fel">${esc(r.fel)}</p>` : `<p class="tips">${IKON.tips}<span>${esc(grupp(r.id).namn)}: ${esc(r.tips)}</span></p>`).join("");
  cartbar.innerHTML = `<div class="minikorg">
    <div class="mk-dator">
      <h2>Varukorg <span class="hint">${n} st</span></h2>
      ${grupper}
      ${p.rabatt ? `<div class="mk-rad"><span>Mängdrabatt</span><span class="rabatt">−${kr(p.rabatt)}</span></div>` : ""}
      <div class="mk-rad mk-tot"><span>Totalt</span><b>${p.ok ? kr(p.summa) : "–"}</b></div>
      <a class="knapp primar bred" href="#/kassa" data-a="till-kassan">Till kassan</a>
      ${route === "vara" ? '<a class="knapp bred mk-fler" href="#/">Fler varor</a>' : ""}
      <p class="hint mk-not">Du betalar med Swish när du har beställt.</p>
    </div>
    <div class="mk-mobil">
      ${tipsMobil ? `<div class="mk-tips">${tipsMobil}</div>` : ""}
      <div class="mk-bar"><a class="mk-sum" href="#/kassa"><span>${n} ${n === 1 ? "vara" : "varor"} i korgen${p.rabatt ? ` · rabatt ${kr(p.rabatt)}` : ""}</span><b>${p.ok ? kr(p.summa) : "–"}</b></a>
        ${route === "vara" ? '<a class="knapp" href="#/">Fler varor</a>' : ""}
        <a class="knapp primar" href="#/kassa" data-a="till-kassan">Till kassan</a></div>
    </div></div>`;
}

// Tom varukorg på datorn: prislistan för mängdpriserna i stället.
function tomKorg() {
  const rader = katalog.grupper.map(g => {
    const niv = nivaer(g.id);
    if (niv.length < 2 || !synligaArtiklar().some(a => a.prisgrupp === g.id)) return "";
    const arts = synligaArtiklar().filter(a => a.prisgrupp === g.id);
    const sorter = arts.length > 1 ? `<small>${esc(arts.map(a => kortNamn(a).toLowerCase()).join(" + "))}</small>` : "";
    return `<tr><th scope="row">${esc(g.namn)}${sorter}</th><td>${niv.map(n => n.antal === 1 ? `${kr(n.pris_ore)} st` : `${n.antal} för ${kr(n.pris_ore)}`).join("<br>")}</td></tr>`;
  }).join("");
  return `<div class="minikorg tom"><div class="mk-dator">
    <h2>Varukorg</h2><p class="hint">Tom än så länge. Välj en vara och fyll i antal.</p>
    ${rader ? `<h3>Mängdpriser</h3><table class="pristabell"><tbody>${rader}</tbody></table>
    <p class="hint">Sorterna i samma grupp räknas ihop, så du kan blanda motiv och sorter fritt. Det billigaste priset räknas fram automatiskt.</p>` : ""}
  </div></div>`;
}

function andraAntal(id, n) {
  const v = variant(id);
  if (!v) return;
  const max = kvar(id);
  n = Number.isFinite(n) ? Math.floor(n) : 0;
  if (n > max) toast(max ? `Det finns bara ${max} kvar.` : "Den är slut.", true);
  n = Math.max(0, Math.min(n, max));
  const forut = korg[id] || 0;
  if (n) korg[id] = n; else delete korg[id];
  sparaKorg();
  render();
  // Tydligt besked att varan ligger i korgen och att man kan fortsätta handla.
  if (!forut && n) toast("Lagt i varukorgen.");
}

function stadaKorg() {
  for (const id of Object.keys(korg)) if (!korg[id] || !saljs(variant(id))) delete korg[id];
  sparaKorg();
}

// ---------------------------------------------------------------------------
// Menyn
// ---------------------------------------------------------------------------
function ritaMeny(aktiv) {
  const n = antalIKorg(), p = pagaende().length;
  const obetalda = mina.some(b => b.status === "ny" && !utgangen(b));
  const pris = n ? prisaKorg(katalog, korg) : null;
  const rakn = (x, varn) => x ? `<span class="rakn${varn ? " varn" : ""}">${x}</span>` : "";
  const cur = id => aktiv === id ? ' aria-current="page"' : "";
  nav.innerHTML = `
    <a href="#/" class="nav-sortiment"${cur("")}>Sortiment</a>
    <a href="#/mina"${cur("mina")} aria-label="Mina beställningar${p ? `, ${p} pågående${obetalda ? ", väntar på betalning" : ""}` : ""}">
      <span class="ikon">${IKON.kvitto}${rakn(p, obetalda)}</span><span class="etikett"><span class="lang">Mina beställningar</span><span class="kort">Beställningar</span></span></a>
    <a href="#/konto"${cur("konto")} aria-label="${session ? `Konto, inloggad som ${esc(profil?.namn || session.epost)}` : "Logga in"}">
      <span class="ikon">${IKON.person}</span><span class="etikett namn">${session ? esc(forNamn() || "Konto") : "Logga in"}</span></a>
    <a href="#/kassa" class="nav-korg"${cur("kassa")} aria-label="Varukorg${n ? `, ${n} varor` : ", tom"}">
      <span class="ikon">${IKON.korg}${rakn(n)}</span><span class="etikett"><span class="lang">${pris && pris.ok ? kr(pris.summa) : "Varukorg"}</span><span class="kort">Varukorg</span></span></a>`;
  if (n > forraAntal) {
    const r = nav.querySelector(".nav-korg .rakn");
    if (r) r.classList.add("puls");
  }
  forraAntal = n;
}

// ---------------------------------------------------------------------------
// Inloggning och profil
// ---------------------------------------------------------------------------
// Mejlen kommer från ett nytt Gmail-konto och kan hamna i skräpposten: säg det och hur man gör.
function skrappostInfo() {
  const fran = CONFIG.avsandare ? ` från <b>${esc(CONFIG.avsandare)}</b>` : "";
  return `<div class="skrappost"><p><b>Hittar du inte mejlet?</b> Det kommer${fran} och hamnar ibland i skräpposten. Titta där om det inte har kommit inom en minut.</p>
    <p>Markera det som <i>Inte skräppost</i>${CONFIG.avsandare ? " eller lägg till adressen som kontakt" : ""}. Då kommer också beskeden om din beställning fram.</p></div>`;
}

function loginHtml(rubrik, text) {
  const steg = `<ol class="ministeg" aria-label="Steg"><li${!login.skickad ? ' aria-current="step"' : ' class="klar"'}>E-post</li><li${login.skickad ? ' aria-current="step"' : ""}>Kod</li><li>Klart</li></ol>`;
  if (!login.skickad) {
    return `<form class="form" data-form="epost" novalidate>
      ${rubrik ? `<h2>${esc(rubrik)}</h2>` : ""}${steg}
      <p class="hint">${esc(text || "Vi mejlar en engångskod till dig. Du behöver inget lösenord.")}</p>
      <label class="falt"><span>E-postadress</span>
        <input id="epost" type="email" autocomplete="email" inputmode="email" required placeholder="namn@exempel.se" value="${esc(login.epost)}"></label>
      ${login.fel ? `<p class="err fel">${esc(login.fel)}</p>` : ""}
      <button class="knapp primar bred" type="submit"${login.upptagen ? " disabled" : ""}>Skicka kod</button></form>`;
  }
  return `<form class="form" data-form="kod">
    ${rubrik ? `<h2>${esc(rubrik)}</h2>` : ""}${steg}
    <p>Vi har skickat en kod till <b>${esc(login.epost)}</b>.</p>
    ${DEMO ? `<p class="demo-not">Demoläge: koden är <b>${DEMOKOD}</b>.</p>` : ""}
    <label class="falt"><span>Kod från mejlet</span>
      <input id="kod" class="kod" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="10" required placeholder="••••••"></label>
    ${login.fel ? `<p class="err fel">${esc(login.fel)}</p>` : ""}
    <button class="knapp primar bred" type="submit"${login.upptagen ? " disabled" : ""}>Logga in</button>
    ${skrappostInfo()}
    <p class="lankar"><button class="lank" type="button" data-a="nykod">Skicka ny kod</button><button class="lank" type="button" data-a="bytepost">Byt e-post</button></p></form>`;
}

function profilHtml(rubrik, knapptext = "Spara") {
  return `<form class="form" data-form="profil">
    ${rubrik ? `<h2>${esc(rubrik)}</h2>` : ""}
    <label class="falt"><span>Ditt namn</span>
      <input id="namn" type="text" autocomplete="name" required placeholder="Förnamn Efternamn" value="${esc(profil?.namn || "")}"></label>
    <label class="falt"><span>Vilket barn i ${esc(CONFIG.klass)} köper du av?</span>
      <input id="profil-barn" type="text" autocomplete="off" autocapitalize="words" required placeholder="Barnets förnamn" value="${esc(profilBarn())}"></label>
    <small class="hint">Föräldrar, släkt och vänner är välkomna att handla. Förnamnet räcker, och du kan byta barn i kassan. Varorna hämtar du ${esc(HAMTA)}.</small>
    <button class="knapp primar bred" type="submit">${esc(knapptext)}</button></form>`;
}

async function laddaSession() {
  session = await api.session();
  profil = session ? await api.profil() : null;
  admin = false;
  if (session) { try { admin = !!(await api.arAdmin()); } catch { admin = false; } }
  await laddaMina();
}

async function laddaMina() {
  mina = [];
  if (session) { try { mina = await api.minaBestallningar(); } catch { mina = []; } }
}

// ---------------------------------------------------------------------------
// Kassan
// ---------------------------------------------------------------------------
function kassaSteg(aktivt) {
  const steg = ["Logga in", "Beställ", "Betala"];
  return `<ol class="kassasteg">${steg.map((s, i) => `<li class="${i < aktivt ? "klar" : i === aktivt ? "aktiv" : ""}"${i === aktivt ? ' aria-current="step"' : ""}><span class="nr">${i < aktivt ? IKON.bock : i + 1}</span>${s}</li>`).join("")}</ol>`;
}

function korgTabell() {
  const p = prisaKorg(katalog, korg);
  const perGrupp = {};
  for (const id of Object.keys(korg)) {
    const v = variant(id);
    (perGrupp[artikel(v.artikel_id).prisgrupp] ||= []).push(v);
  }
  let html = "";
  for (const r of p.grupper) {
    const vs = perGrupp[r.id].sort((a, b) => artikel(a.artikel_id).sortering - artikel(b.artikel_id).sortering || a.sortering - b.sortering);
    html += `<tbody>` + vs.map(v => {
      const a = artikel(v.artikel_id), over = korg[v.id] > kvar(v.id);
      return `<tr data-v="${esc(v.id)}"><td class="tumme-k">${tumme(a, v)}</td>
        <td><a class="kt-namn" href="#/vara/${esc(a.id)}">${esc(a.namn)}</a>${v.motiv ? `<span class="kt-var">${esc(v.motiv)}</span>` : ""}${over ? `<span class="fel">Bara ${kvar(v.id)} kvar</span>` : ""}</td>
        <td class="num antal-k">${stepper(v)}</td></tr>`;
    }).join("") + `<tr class="delsumma"><td colspan="3">${gruppPris(r)}</td></tr></tbody>`;
  }
  return { html: `<table class="tabell korgtabell" data-galleri>${html}</table>`, pris: p };
}

// Förval i kassan: barnet i profilen, annars det man köpte av senast.
function senasteBarn() {
  return profilBarn() || mina[0]?.barn || "";
}

// Förnamn med stor bokstav: "maj" → "Maj".
const snyggtNamn = s => s.trim().replace(/\s+/g, " ").replace(/(^|[\s-])(\p{L})/gu, (m, f, b) => f + b.toUpperCase());

function vyKassa() {
  stadaKorg();
  if (!antalIKorg()) {
    view.innerHTML = `<h1 class="sidrubrik">Varukorg</h1><div class="tomt"><p>Varukorgen är tom.</p><p><a class="knapp primar" href="#/">Till sortimentet</a></p></div>`;
    return;
  }
  const t = korgTabell(), p = t.pris;
  const forMycket = Object.keys(korg).some(id => korg[id] > kvar(id));
  let steg, aktivt;
  if (!session) { aktivt = 0; steg = loginHtml("Logga in för att beställa", "Vi mejlar en engångskod. Varukorgen finns kvar när du har loggat in."); }
  else if (!profilKlar()) { aktivt = 0; steg = profilHtml("Vem är du?", "Fortsätt"); }
  else {
    aktivt = 1;
    if (valtBarn == null) valtBarn = senasteBarn();
    steg = `<form class="form" data-form="bestall">
      <h2>Vilket barn i ${esc(CONFIG.klass)} köper du av?</h2>
      <label class="falt"><span>Barnets förnamn</span>
        <input type="text" id="barn-namn" autocomplete="off" autocapitalize="words" placeholder="Förnamn" value="${esc(valtBarn)}" required></label>
      <label class="falt"><span>Kommentar <span class="hint">(frivilligt)</span></span>
        <textarea id="best-kommentar" rows="2" maxlength="500" placeholder="Något vi behöver veta om beställningen?">${esc(kommentar)}</textarea></label>
      <p class="hint">Förnamnet räcker. När betalningen har kommit in bokar du en tid och hämtar varorna ${esc(HAMTA)}.</p>
      ${bestallFel ? `<p class="err fel">${esc(bestallFel)}</p>` : ""}
      ${!p.ok ? `<p class="err fel">Rätta varukorgen först.</p>` : ""}
      <button class="knapp primar stor bred" type="submit"${!p.ok || forMycket || upptagen ? " disabled" : ""}>Lägg beställning${p.ok ? ` · ${kr(p.summa)}` : ""}</button>
      <p class="hint center">Sedan får du ett ordernummer och betalar med Swish. Varorna är reserverade i ${RESERVATION_MIN} minuter.</p>
      <p class="som">Beställer som <b>${esc(profil.namn)}</b>, ${esc(session.epost)}. <a href="#/konto">Ändra</a></p></form>`;
  }
  view.innerHTML = `<div class="kassa-topp"><h1 class="sidrubrik">Kassa</h1>${kassaSteg(aktivt)}</div>
    <div class="kassa">
      <section class="kassa-korg"><h2>Varukorg <span class="hint">${antalIKorg()} st</span></h2>${t.html}
        <p><a class="knapp bred" href="#/">‹ Fortsätt handla</a></p></section>
      <aside class="kassa-sida">
        <div class="box summering"><h2>Att betala</h2>
          <div class="mk-rad"><span>Varor</span><span>${p.ok ? kr(p.summa + p.rabatt) : "–"}</span></div>
          ${p.rabatt ? `<div class="mk-rad"><span>Mängdrabatt</span><span class="rabatt">−${kr(p.rabatt)}</span></div>` : ""}
          <div class="mk-rad"><span>Hämtning</span><span>Hos oss i Vasastan, 0 kr</span></div>
          <div class="mk-rad mk-tot"><span>Totalt</span><b>${p.ok ? kr(p.summa) : "–"}</b></div></div>
        <div class="box">${steg}</div>
      </aside></div>`;
}

// ---------------------------------------------------------------------------
// En beställning och betalningen
// ---------------------------------------------------------------------------
async function vyOrder(nr) {
  if (!session) { view.innerHTML = `<div class="smal">${loginHtml("Logga in för att se beställningen")}</div>`; return; }
  const b = await api.bestallning(nr);
  const adress = b && b.status === "betald" ? await api.hamtadress().catch(() => null) : null;
  if (!b) { view.innerHTML = `<div class="tomt"><p>Hittar ingen beställning ${esc(nr)} på ditt konto.</p><p><a class="knapp" href="#/mina">Mina beställningar</a></p></div>`; return; }
  const rader = b.bestallning_rad.map(r => {
    const v = variant(r.variant_id), a = v && artikel(v.artikel_id);
    return `<tr><td class="tumme-k">${a ? `<img src="${esc(bild(a, v))}" alt="" width="40" height="40">` : ""}</td>
      <td><span class="kt-namn">${a ? esc(a.namn) : "Okänd vara"}</span>${v?.motiv ? `<span class="kt-var">${esc(v.motiv)}</span>` : ""}</td><td class="num">${r.antal} st</td></tr>`;
  }).join("");
  const ute = utgangen(b), slut = klock(reservationSlut(b));
  const status = {
    ny: (ute
      ? `Reservationen gick ut ${slut}. Har du redan swishat, tryck ändå på <b>Jag har betalat</b>. Finns varorna kvar går det bra.`
      : `Varorna är reserverade till <b>${slut}</b>. Swisha och tryck sedan på <b>Jag har betalat</b>.`)
      + ` När betalningen är avstämd packar vi varorna, och du hämtar dem ${esc(HAMTA)}.`,
    anmald: `Du anmälde betalningen ${datum(b.anmald)}. Joel stämmer av Swish och mejlar dig när den är mottagen. Då bokar du en tid för att hämta varorna ${esc(HAMTA)}.`
      + (CONFIG.avsandare ? ` Mejlet kommer från ${esc(CONFIG.avsandare)}. Titta i skräpposten om det dröjer.` : ""),
    // Står adressen på sidan behöver det inte stå "i Vasastan".
    betald: b.hamttid
      ? `Betalningen är mottagen. Du hämtar varorna ${esc(adress ? "hos oss" : HAMTA)} <b>${esc(hamtText(b.hamttid))}</b>.`
      : `Betalningen är mottagen. Boka en tid för att hämta varorna ${esc(adress ? "hos oss" : HAMTA)}.`,
    hamtad: `Varorna hämtades ${datum(b.hamtad)}. Tack för att du handlade!`,
    avbruten: `Beställningen är avbruten.`,
  }[b.status];
  const tack = nyssLagd === b.ordernummer && b.status === "ny";
  let betala = "";
  if (b.status === "ny") {
    const lank = swishLank(b.ordernummer, b.summa_ore);
    betala = `<section class="box betala">
      <div class="betala-info">
        <p class="overrad">Att betala</p>
        <p class="belopp">${kr(b.summa_ore)}</p>
        <dl class="swishdata"><dt>Swish till</dt><dd>${esc(snyggtNummer(CONFIG.swishNummer) || "–")}${CONFIG.swishNamn ? ` · ${esc(CONFIG.swishNamn)}` : ""}</dd>
          <dt>Meddelande</dt><dd>${esc(swishMeddelande(b.ordernummer))}</dd></dl>
        <a class="knapp primar stor bred swishknapp" href="${esc(lank)}">1. Öppna Swish</a>
        <p class="hint">Belopp och meddelande är redan ifyllda. Godkänn med BankID. Swishar du på annat sätt, skriv <b>${esc(b.ordernummer)}</b> i meddelandet.</p>
        <button class="knapp stor bred" type="button" data-a="anmal" data-id="${esc(b.id)}">2. Jag har betalat</button>
      </div>
      <div class="betala-qr"><div class="qr">${swishQrSvg(b.ordernummer, b.summa_ore)}</div>
        <p class="hint"><span class="bara-dator">Skanna med Swish-appen i mobilen.</span><span class="bara-mobil">Betalar du från en annan telefon? Skanna koden.</span></p></div>
      ${!CONFIG.swishNummer ? `<p class="fel">Swish-numret är inte inställt än. Koden är bara ett exempel.</p>` : ""}
    </section>`;
  } else if (b.status === "betald") {
    const vald = b.hamttid ? sthlmDelar(b.hamttid) : null;
    const dagar = hamtDagar();
    const valdDag = vald ? isoDag(vald) : dagar.length ? isoDag(dagar[0]) : "";
    betala = `<form class="box hamta form" data-form="boka" data-id="${esc(b.id)}">
      <h3>${vald ? "Din tid för hämtning" : "Boka tid för hämtning"}</h3>
      ${vald ? `<p class="bokad">${IKON.bock} <b>${esc(hamtText(b.hamttid))}</b></p><p class="hint">Vill du byta tid? Välj en ny och tryck Ändra tid.</p>` : `<p>Välj en kväll och en tid ${esc(CONFIG.hamttid || "")}.${CONFIG.hamtSista ? ` Sista dagen är ${esc(new Date(CONFIG.hamtSista + "T12:00Z").toLocaleDateString("sv-SE", { day: "numeric", month: "long" }))}.` : ""}</p>`}
      ${!dagar.length ? `<p>Det finns inga tider kvar att boka. Sms:a ${esc(CONFIG.smsNamn || "oss")} på <b>${esc(snyggtNummer(CONFIG.smsNummer))}</b> så bestämmer vi en tid.</p>` : `<div class="hamt-val">
        <label class="falt"><span>Dag</span><select id="hamt-dag">${dagar.map(d => `<option value="${isoDag(d)}"${isoDag(d) === valdDag ? " selected" : ""}>${esc(dagNamn(d))}</option>`).join("")}</select></label>
        <label class="falt"><span>Tid</span><select id="hamt-tid">${HAMT_TIMMAR.map(h => `<option value="${h}"${vald && vald.h === h ? " selected" : ""}>${h}–${h + 1}</option>`).join("")}</select></label>
      </div>
      ${hamtFel ? `<p class="err fel">${esc(hamtFel)}</p>` : ""}
      <button class="knapp${vald ? "" : " primar"} bred" type="submit">${vald ? "Ändra tid" : "Boka tid"}</button>`}
      ${adress ? `<p class="adress"><span class="hint">Adress</span><br><b>${esc(adress)}</b></p>` : ""}
      <p class="hint">Passar ingen tid? Sms:a ${esc(CONFIG.smsNamn || "oss")} på <b>${esc(snyggtNummer(CONFIG.smsNummer))}</b> eller svara på mejlet, så hittar vi en annan.</p></form>`;
  }
  view.innerHTML = `${b.status === "ny" ? `<div class="kassa-topp">${tack ? '<p class="tack">' + IKON.bock + " Tack! Beställningen är lagd.</p>" : ""}${kassaSteg(2)}</div>` : ""}
    <div class="order">
      <div class="order-huvud"><h2 class="ordernr">Order ${esc(b.ordernummer)}</h2>${statusPill(b, { kund: true })}<span class="hint">Lagd ${datum(b.skapad)} · köper av ${esc(b.barn)}</span></div>
      <p class="order-status">${status}</p>
      <div class="order-grid">
        ${betala}
        <section class="box order-varor"><h3>Varor</h3>
          <table class="tabell korgtabell"><tbody>${rader}</tbody></table>
          ${b.rabatt_ore ? `<div class="mk-rad"><span>Mängdrabatt</span><span class="rabatt">−${kr(b.rabatt_ore)}</span></div>` : ""}
          <div class="mk-rad mk-tot"><span>Summa</span><b>${kr(b.summa_ore)}</b></div>
          ${b.kommentar ? `<p class="kommentar"><span class="hint">Din kommentar</span><br>${esc(b.kommentar)}</p>` : ""}
        </section>
      </div>
      <p class="knapprad"><a class="knapp" href="#/mina">Mina beställningar</a><a class="knapp" href="#/">Till sortimentet</a>
        ${b.status === "ny" ? `<button class="knapp fara" type="button" data-a="avbryt" data-id="${esc(b.id)}">Avbryt beställningen</button>` : ""}</p>
    </div>`;
}

async function vyMina() {
  if (!session) { view.innerHTML = `<div class="smal">${loginHtml("Logga in för att se dina beställningar")}</div>`; return; }
  await laddaMina();
  if (!mina.length) { view.innerHTML = `<h1 class="sidrubrik">Mina beställningar</h1><div class="tomt"><p>Du har inga beställningar än.</p><p><a class="knapp primar" href="#/">Till sortimentet</a></p></div>`; return; }
  view.innerHTML = `<h1 class="sidrubrik">Mina beställningar</h1>
    <table class="tabell ordrar"><thead><tr><th>Order</th><th>Lagd</th><th>Barn</th><th>Varor</th><th class="num">Summa</th><th>Status</th><th></th></tr></thead><tbody>
    ${mina.map(b => `<tr class="klick" data-order="${esc(b.ordernummer)}">
      <td class="o-nr"><a href="#/order/${esc(b.ordernummer)}"><b>${esc(b.ordernummer)}</b></a></td>
      <td class="o-dat">${datum(b.skapad)}</td><td class="o-barn">${esc(b.barn)}</td>
      <td class="o-varor">${esc(varuText(katalog, b.bestallning_rad))}</td>
      <td class="num o-sum">${kr(b.summa_ore)}</td><td class="o-st">${statusPill(b, { kund: true })}</td>
      <td class="o-knapp">${b.status === "ny" ? `<a class="knapp${utgangen(b) ? "" : " primar"} liten" href="#/order/${esc(b.ordernummer)}">Betala</a>`
        : b.status === "betald" && !b.hamttid ? `<a class="knapp primar liten" href="#/order/${esc(b.ordernummer)}">Boka hämtning</a>` : ""}</td></tr>`).join("")}
    </tbody></table>`;
}

function vyKonto() {
  if (!session) { view.innerHTML = `<div class="smal">${loginHtml("Logga in")}</div>`; return; }
  view.innerHTML = `<div class="smal">
    <div class="box">${profilHtml(profilKlar() ? "Konto" : "Välkommen! Vem är du?", profilKlar() ? "Spara" : "Spara och fortsätt")}</div>
    <div class="box konto-fot"><p><span class="hint">Inloggad som</span><br><b>${esc(session.epost)}</b></p>
      <button class="knapp" type="button" data-a="loggaut">Logga ut</button></div></div>`;
}

// ---------------------------------------------------------------------------
// Bildvisning: stor bild, bläddra med pilar, tangenter eller svep
// ---------------------------------------------------------------------------
function visaBild(knapp) {
  const behallare = knapp.closest("[data-galleri]");
  const alla = behallare ? [...behallare.querySelectorAll('[data-a="visabild"]')] : [knapp];
  const bilder = [];
  for (const k of alla) if (!bilder.some(b => b.src === k.dataset.src)) bilder.push({ src: k.dataset.src, alt: k.dataset.alt });
  let i = Math.max(0, bilder.findIndex(b => b.src === knapp.dataset.src));
  const d = document.createElement("div");
  d.className = "bildvisning";
  d.setAttribute("role", "dialog");
  d.setAttribute("aria-modal", "true");
  d.innerHTML = `<figure><img alt=""><figcaption></figcaption></figure>
    ${bilder.length > 1 ? '<button type="button" class="bv-pil v" data-bv="-1" aria-label="Föregående bild">‹</button><button type="button" class="bv-pil h" data-bv="1" aria-label="Nästa bild">›</button>' : ""}
    <button type="button" class="knapp bv-stang" data-bv="stang">Stäng</button>`;
  const img = d.querySelector("img"), cap = d.querySelector("figcaption");
  const visa = () => {
    img.src = bilder[i].src; img.alt = bilder[i].alt;
    cap.textContent = bilder[i].alt + (bilder.length > 1 ? `  ·  ${i + 1} av ${bilder.length}` : "");
    d.setAttribute("aria-label", bilder[i].alt);
  };
  const steg = s => { i = (i + s + bilder.length) % bilder.length; visa(); };
  const stang = () => { d.remove(); document.removeEventListener("keydown", tangent); document.body.classList.remove("las"); knapp.focus?.(); };
  const tangent = e => { if (e.key === "Escape") stang(); else if (e.key === "ArrowLeft") steg(-1); else if (e.key === "ArrowRight") steg(1); };
  d.addEventListener("click", e => {
    const b = e.target.closest("[data-bv]");
    if (b) { if (b.dataset.bv === "stang") stang(); else steg(Number(b.dataset.bv)); return; }
    if (e.target === d || e.target.tagName === "FIGURE") stang();
  });
  let x0 = null;
  d.addEventListener("touchstart", e => { x0 = e.touches[0].clientX; }, { passive: true });
  d.addEventListener("touchend", e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50 && bilder.length > 1) steg(dx < 0 ? 1 : -1); x0 = null; });
  document.addEventListener("keydown", tangent);
  visa();
  document.body.append(d);
  document.body.classList.add("las");
  d.querySelector(".bv-stang").focus();
}

// ---------------------------------------------------------------------------
// Rendering och händelser
// ---------------------------------------------------------------------------
const tolka = () => location.hash.replace(/^#\/?/, "").split("/");

async function render() {
  const [route, arg] = tolka();
  // Inloggad men namnen är inte ifyllda (till exempel första gången): fyll i dem först, sedan tillbaka.
  if (session && !profilKlar() && route !== "konto") {
    efterProfil = location.hash || "#/";
    location.hash = "#/konto";
    return;
  }
  const aktiv = route === "order" ? "mina" : route === "vara" ? "" : route || "";
  document.body.dataset.vy = route || "start";
  try {
    if (route === "kassa") vyKassa();
    else if (route === "vara") vyVara(decodeURIComponent(arg || ""));
    else if (route === "order") await vyOrder(decodeURIComponent(arg || ""));
    else if (route === "mina") await vyMina();
    else if (route === "konto") vyKonto();
    else vyStart();
  } catch (e) {
    view.innerHTML = `<p class="fel">${esc(e.message)}</p>`;
  }
  ritaMeny(aktiv);
  ritaKorg(route === "vara" ? "vara" : route || "");
  document.getElementById("fot").innerHTML = `<span>Julsaker från ${esc(CONFIG.klass)}. Överskottet går till klassresan.</span><span class="fot-hoger"><span class="version">${esc(versionText())}</span>${admin ? '<a href="admin.html">Admin</a>' : ""}</span>`;
}

async function uppdateraKatalog() { katalog = await api.katalog(); stadaKorg(); }

document.addEventListener("click", async e => {
  const el = e.target.closest("[data-a], tr[data-order]");
  if (!el || !(view.contains(el) || cartbar.contains(el))) return;
  if (el.dataset.order && !e.target.closest("a")) { location.hash = "#/order/" + el.dataset.order; return; }
  const a = el.dataset.a, id = el.dataset.id;
  if (a === "visabild") { visaBild(el); return; }
  if (a === "vy") { vyLage = id; try { localStorage.setItem(VY, id); } catch (err) { /* inget */ } render(); return; }
  if (a === "inc") andraAntal(id, (korg[id] || 0) + 1);
  else if (a === "dec") andraAntal(id, (korg[id] || 0) - 1);
  else if (a === "bort") andraAntal(id, 0);
  else if (a === "bytepost") { login.skickad = false; login.fel = ""; render(); }
  else if (a === "nykod") { await skickaKod(); }
  else if (a === "loggaut") { await api.loggaUt(); await laddaSession(); login.skickad = false; location.hash = "#/"; render(); }
  else if (a === "avbryt") {
    if (!bekraftat(el, "Tryck igen för att avbryta")) return;
    try { await api.avbryt(id); await Promise.all([uppdateraKatalog(), laddaMina()]); toast("Beställningen är avbruten."); render(); }
    catch (err) { toast(err.message, true); }
  }
  else if (a === "anmal") {
    el.disabled = true;
    try {
      await api.markeraBetald(id);
      await Promise.all([uppdateraKatalog(), laddaMina()]);
      toast("Tack! Joel stämmer av betalningen.");
      render();
    } catch (err) { el.disabled = false; toast(err.message, true); }
  }
});

view.addEventListener("change", e => {
  const t = e.target;
  if (t.dataset.antal) andraAntal(t.dataset.antal, parseInt(t.value, 10));
});
view.addEventListener("keydown", e => {
  // Enter i ett antalsfält sparar, som i ett kalkylark.
  if (e.key === "Enter" && e.target.dataset?.antal) { e.preventDefault(); e.target.blur(); }
});
view.addEventListener("focusin", e => { if (e.target.dataset?.antal) e.target.select(); });
view.addEventListener("input", e => {
  if (e.target.id === "barn-namn") valtBarn = e.target.value;
  if (e.target.id === "best-kommentar") kommentar = e.target.value;
});
// Datorn: huvudbilden visar motivet man pekar på i tabellen.
view.addEventListener("mouseover", e => {
  const tr = e.target.closest("#motivtabell tr[data-bild]");
  const hb = document.getElementById("huvudbild");
  if (!tr || !hb || !matchMedia("(hover: hover)").matches || hb.dataset.src === tr.dataset.bild) return;
  hb.dataset.src = tr.dataset.bild; hb.dataset.alt = tr.dataset.alt;
  const img = hb.querySelector("img"); img.src = tr.dataset.bild; img.alt = tr.dataset.alt;
});

async function skickaKod() {
  login.fel = ""; login.upptagen = true;
  try { await api.skickaKod(login.epost); login.skickad = true; toast("Koden är skickad."); }
  catch (err) { login.fel = /rate|seconds/i.test(err.message) ? "Vänta en liten stund innan du ber om en ny kod." : err.message; }
  login.upptagen = false;
  render();
}

function gaVidare() { location.hash = Object.keys(korg).length ? "#/kassa" : "#/"; }

view.addEventListener("submit", async e => {
  e.preventDefault();
  const f = e.target.dataset.form;
  if (f === "epost") {
    login.epost = document.getElementById("epost").value.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(login.epost)) { login.fel = "Det ser inte ut som en e-postadress. Kolla stavningen."; render(); return; }
    await skickaKod();
  } else if (f === "kod") {
    const kod = document.getElementById("kod").value.replace(/\s/g, "");
    login.fel = ""; login.upptagen = true; render();
    try {
      await api.verifieraKod(login.epost, kod);
      login.skickad = false;
      await laddaSession();
      // Inloggad via menyn: till varorna (eller kassan), inte till kontosidan.
      if (tolka()[0] === "konto" && profilKlar()) gaVidare();
    } catch (err) { login.fel = err.message; }
    login.upptagen = false;
    render();
  } else if (f === "boka") {
    const [y, m, d] = document.getElementById("hamt-dag").value.split("-").map(Number);
    const tid = sthlmTid(y, m, d, Number(document.getElementById("hamt-tid").value));
    hamtFel = "";
    try {
      await api.bokaHamtning(e.target.dataset.id, tid.toISOString());
      await laddaMina();
      toast(`Bokat: ${hamtText(tid)}.`);
    } catch (err) { hamtFel = err.message; }
    render();
  } else if (f === "profil") {
    const namn = document.getElementById("namn").value;
    const barn = snyggtNamn(document.getElementById("profil-barn").value);
    if (!barn) { toast("Skriv förnamnet på barnet du köper av.", true); return; }
    try {
      const forsta = !profilKlar();
      profil = await api.sparaProfil(namn, [barn]); toast("Sparat."); valtBarn = null;
      if (forsta) {
        // Tillbaka dit man var på väg, till exempel en order från mejlet. Annars till varorna eller kassan.
        const mal = efterProfil; efterProfil = null;
        if (mal && !["#/", "#/konto", "#/kassa"].includes(mal)) location.hash = mal; else gaVidare();
      } else render();
    } catch (err) { toast(err.message, true); }
  } else if (f === "bestall") {
    const barn = snyggtNamn(document.getElementById("barn-namn")?.value || valtBarn || "");
    valtBarn = barn;
    bestallFel = "";
    if (!barn) { bestallFel = "Skriv förnamnet på barnet du köper av."; render(); return; }
    if (!profilKlar()) { bestallFel = "Fyll i ditt namn och barnets förnamn först."; render(); return; }
    upptagen = true; render();
    try {
      const rader = Object.entries(korg).map(([variant_id, antal]) => ({ variant_id, antal }));
      const b = await api.bestall(barn, rader, kommentar.trim());
      korg = {}; sparaKorg(); valtBarn = null; kommentar = ""; nyssLagd = b.ordernummer;
      // Köpte man av ett annat barn än i profilen blir det barnet förvalt nästa gång.
      if (barn !== profilBarn()) await api.sparaProfil(profil.namn, [barn]);
      profil = await api.profil();
      await Promise.all([uppdateraKatalog(), laddaMina()]);
      location.hash = "#/order/" + b.ordernummer;
    } catch (err) {
      bestallFel = err.message;
      await uppdateraKatalog();
    }
    upptagen = false;
    render();
  }
});

async function start() {
  api = await skapaApi();
  document.getElementById("logo-klass").textContent = "från " + CONFIG.klass;
  document.title = "Julsaker från " + CONFIG.klass;
  if (DEMO) {
    const d = document.getElementById("demo");
    d.hidden = false;
    d.innerHTML = `<div class="wrap">Demoläge: inget skickas eller sparas på riktigt. Inloggningskoden är <b>${DEMOKOD}</b>.</div>`;
  } else if (CONFIG.miljo === "test") {
    // Testadressen (grenen utveckling) har en egen databas.
    const d = document.getElementById("demo");
    d.hidden = false;
    d.innerHTML = `<div class="wrap">Testversion med en egen testdatabas. Beställningar här påverkar inte den riktiga försäljningen. Mejl går bara till testadresser.</div>`;
  }
  await Promise.all([uppdateraKatalog(), laddaSession()]);
  forraAntal = antalIKorg();
  api.onAuth(async () => { await laddaSession(); render(); });
  window.addEventListener("hashchange", () => { bestallFel = ""; hamtFel = ""; render(); window.scrollTo(0, 0); });
  render();
}

start().catch(e => { view.innerHTML = `<p class="fel">Sidan kunde inte laddas: ${esc(e.message)}</p>`; });
