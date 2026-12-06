// Föräldrasidan: sortiment, varukorg, inloggning, beställning, betalning och mina beställningar.
import { skapaApi, DEMO, DEMOKOD } from "./api.js";
import { prisaKorg, pristext } from "./pricing.js";
import { esc, kr, datum, statusPill, bild, kortPlatshallare, varuText, toast, bekraftat } from "./ui.js";
import { swishLank, swishQrSvg, swishMeddelande, snyggtNummer } from "./swish.js";
import { CONFIG } from "./config.js";

const view = document.getElementById("view");
const cartbar = document.getElementById("cartbar");
const KORG = "klassforsaljning-6c-korg";

let api, katalog, session = null, profil = null, admin = false;
let mina = [];  // inloggad förälders beställningar, för menyn och startsidan
let korg = laddaKorg();
const login = { epost: "", skickad: false, fel: "", upptagen: false };
let valtBarn = null, annatBarn = "", bestallFel = "", upptagen = false;
// På mobilen visas motivtabellen en artikel i taget, med flikar.
const mobil = window.matchMedia("(max-width: 760px)");
let mobilFlik = null;

function laddaKorg() { try { return JSON.parse(localStorage.getItem(KORG)) || {}; } catch (e) { return {}; } }
function sparaKorg() { try { localStorage.setItem(KORG, JSON.stringify(korg)); } catch (e) { /* inget */ } }

const variant = id => katalog.varianter.find(v => v.id === id);
const artikel = id => katalog.artiklar.find(a => a.id === id);
const saljs = v => v && v.synlig && artikel(v.artikel_id)?.synlig;
const kvar = id => Math.max(0, katalog.kvar[id] ?? 0);
const antalIKorg = () => Object.values(korg).reduce((n, x) => n + x, 0);
const vNamn = v => artikel(v.artikel_id).namn + (v.motiv ? ", " + v.motiv : "");
const sorterade = lista => lista.slice().sort((a, b) => a.sortering - b.sortering);

// Tar bort sådant ur korgen som inte längre säljs.
function stadaKorg() {
  for (const id of Object.keys(korg)) if (!korg[id] || !saljs(variant(id))) delete korg[id];
  sparaKorg();
}

// ---------------------------------------------------------------------------
// Sortiment
// ---------------------------------------------------------------------------
// Antal: en liten +-knapp så länge inget är valt, och − antal + när något ligger i korgen.
// Samma mönster som i appar för mat- och matvaruleveranser.
function stepper(v) {
  const n = korg[v.id] || 0, max = kvar(v.id), namn = esc(vNamn(v));
  if (max === 0 && n === 0) return '<span class="hint">Slut</span>';
  if (!n) return `<button type="button" class="add" data-a="inc" data-id="${esc(v.id)}" aria-label="Lägg till ${namn}">+</button>`;
  return `<span class="step">`
    + `<button type="button" data-a="dec" data-id="${esc(v.id)}" aria-label="${namn}: en mindre">−</button>`
    + `<span class="n" aria-live="polite" aria-label="${n} st ${namn}">${n}</span>`
    + `<button type="button" data-a="inc" data-id="${esc(v.id)}" aria-label="${namn}: en till"${n >= max ? " disabled" : ""}>+</button></span>`;
}

// Bild i en tabellcell. Riktiga foton går att klicka upp i större format.
function bildTagg(a, v, storlek = 38) {
  const src = bild(a, v), foto = (v && v.bild) || a.bild;
  const alt = a.namn + (v && v.motiv ? ", " + v.motiv : "");
  return foto
    ? `<button type="button" class="bildknapp" data-a="visabild" data-src="${esc(src)}" data-alt="${esc(alt)}" aria-label="Visa större bild: ${esc(alt)}"><img src="${esc(src)}" alt="" width="${storlek}" height="${storlek}" loading="lazy"></button>`
    : `<img src="${esc(src)}" alt="" width="${storlek}" height="${storlek}" loading="lazy">`;
}

// Bild för en hel prisgrupp, med bildtext. Går att klicka upp.
function gruppBild(g) {
  if (!g.bild) return "";
  return `<figure class="gruppbild"><button type="button" class="bildknapp" data-a="visabild" data-src="${esc(g.bild)}" data-alt="${esc(g.namn + ": " + g.bildtext)}" aria-label="Visa större bild: ${esc(g.namn)}"><img src="${esc(g.bild)}" alt="" loading="lazy"></button>`
    + `<figcaption><b>${esc(g.namn)}</b> ${esc(g.bildtext || "")}</figcaption></figure>`;
}

const synligaVarianter = a => sorterade(katalog.varianter.filter(v => v.artikel_id === a.id && v.synlig));

// Alla artiklar med motiv visas i en matris: motiven som rader, artiklarna som kolumner,
// med prisgrupperna som rubriker över sina kolumner.
function blandtext(g, artiklar, nivaer) {
  const minsta = Math.min(...nivaer.map(n => n.antal));
  const namn = artiklar.map(a => kortNamn(a, g).toLowerCase()).join(", ").replace(/, ([^,]*)$/, " och $1");
  if (!nivaer.some(n => n.antal === 1)) return `${g.namn} säljs ${minsta} st åt gången${artiklar.length > 1 ? `, blanda ${namn} och motiven` : ", blanda motiven"} som du vill.`;
  if (artiklar.length > 1) return `${g.namn}: ${namn} räknas ihop i priset, så du kan blanda fritt.`;
  return "";
}

// Kort kolumnrubrik: "Ljusa hängen" under "Hängen" blir "Ljusa".
function kortNamn(a, g) {
  const ord = g.namn.toLowerCase().split(/\s+/);
  const kvar = a.namn.split(/\s+/).filter(w => !ord.includes(w.toLowerCase())).join(" ");
  return kvar || a.namn;
}

function matris(artiklar) {
  const grupper = [];
  for (const a of artiklar) {
    const sista = grupper[grupper.length - 1];
    if (sista && sista.id === a.prisgrupp) sista.artiklar.push(a);
    else grupper.push({ ...katalog.grupper.find(g => g.id === a.prisgrupp), artiklar: [a] });
  }
  const motiv = [];
  for (const a of artiklar) for (const v of synligaVarianter(a)) if (!motiv.includes(v.motiv)) motiv.push(v.motiv);
  // Beskrivningarna står redan på korten ovanför; här bara det som gäller priset.
  const note = grupper.map(g => esc(blandtext(g, g.artiklar, katalog.nivaer.filter(n => n.prisgrupp === g.id)))).filter(Boolean).join(" ")
    + " Välj motiv med plusknapparna.";
  const rader = motiv.map(m => {
    const celler = grupper.map((g, gi) => g.artiklar.map((a, ai) => {
      const v = katalog.varianter.find(x => x.artikel_id === a.id && x.motiv === m && x.synlig);
      const klass = "cell" + (gi > 0 && ai === 0 ? " ny-grupp" : "");
      if (!v) return `<td class="${klass}" data-kol="${esc(a.id)}"><span class="mlabel">${esc(a.namn)}</span><span class="hint">–</span></td>`;
      return `<td class="${klass}" data-kol="${esc(a.id)}" data-v="${esc(v.id)}"><span class="mlabel">${esc(a.namn)}</span>${stepper(v)}${kvar(v.id) ? `<span class="kvar">${kvar(v.id)} kvar</span>` : ""}</td>`;
    }).join("")).join("");
    // Radens bild: första fotot av motivet i någon kolumn, annars platshållaren.
    const iRaden = artiklar.map(a => katalog.varianter.find(x => x.artikel_id === a.id && x.motiv === m)).filter(Boolean);
    const forsta = iRaden.find(v => v.bild) || iRaden[0];
    const forstaArt = artiklar.find(a => a.id === forsta.artikel_id);
    return `<tr><td class="img">${bildTagg(forstaArt, forsta)}</td><th scope="row">${esc(m)}</th>${celler}</tr>`;
  }).join("");
  const huvud1 = grupper.map((g, gi) => `<th colspan="${g.artiklar.length}" class="cell ghead${gi > 0 ? " ny-grupp" : ""}">${esc(g.namn)}<span class="gpris">${esc(pristext(katalog.nivaer.filter(n => n.prisgrupp === g.id)))}</span></th>`).join("");
  const huvud2 = grupper.map((g, gi) => g.artiklar.map((a, ai) => `<th class="cell${gi > 0 && ai === 0 ? " ny-grupp" : ""}" data-kol="${esc(a.id)}" title="${esc(a.namn)}">${g.artiklar.length > 1 ? esc(kortNamn(a, g)) : ""}</th>`).join("")).join("");
  return `<section class="block" id="matris">
    <div class="block-head"><h2>Vasastansmotiven</h2><p class="note">${note}</p></div>
    ${grupper.some(g => g.bild) ? `<div class="gruppbilder">${grupper.map(gruppBild).join("")}</div>` : ""}
    <div class="scroll"><table class="grid matris"><thead><tr><th class="img" rowspan="2"></th><th rowspan="2">Motiv</th>${huvud1}</tr><tr>${huvud2}</tr></thead>
    <tbody>${rader}</tbody><tfoot>${summa(grupper)}</tfoot></table></div></section>`;
}

// Summarader under matrisen: valt antal per kolumn och pris per prisgrupp.
function summa(grupper) {
  const p = prisaKorg(katalog, korg);
  const antal = a => katalog.varianter.filter(v => v.artikel_id === a.id).reduce((n, v) => n + (korg[v.id] || 0), 0);
  const rad1 = grupper.map((g, gi) => g.artiklar.map((a, ai) => {
    const n = antal(a);
    return `<td class="cell${gi > 0 && ai === 0 ? " ny-grupp" : ""}"><span class="mlabel">${esc(a.namn)}</span>${n ? `<b>${n} st</b>` : '<span class="hint">0</span>'}</td>`;
  }).join("")).join("");
  const rad2 = grupper.map((g, gi) => {
    const r = p.grupper.find(x => x.id === g.id);
    let txt = '<span class="hint">–</span>';
    if (r) {
      txt = r.pris == null ? `<span class="err">${esc(r.fel)}</span>`
        : `<b>${kr(r.pris)}</b>${r.brutto > r.pris ? ` <s class="hint">${kr(r.brutto)}</s>` : ""}${r.tips ? `<span class="tips">${esc(r.tips)}</span>` : ""}`;
    }
    return `<td colspan="${g.artiklar.length}" class="cell gsum${gi > 0 ? " ny-grupp" : ""}"><span class="mlabel">${esc(g.namn)}</span>${txt}</td>`;
  }).join("");
  return `<tr class="tot"><td class="img"></td><th scope="row">Valt</th>${rad1}</tr>`
    + `<tr class="tot"><td class="img"></td><th scope="row">Pris</th>${rad2}</tr>`;
}

// Artiklar utan motiv samlas i en egen tabell med en rad per artikel.
function ovrigt(artiklar) {
  const rader = artiklar.flatMap(a => synligaVarianter(a).map(v => {
    const nivaer = katalog.nivaer.filter(n => n.prisgrupp === a.prisgrupp);
    return `<tr class="${kvar(v.id) || korg[v.id] ? "" : "slut"}" id="art-${esc(a.id)}" data-v="${esc(v.id)}">
      <td class="img stor">${bildTagg(a, v, 56)}</td>
      <td><b>${esc(a.namn)}${v.motiv ? ", " + esc(v.motiv.toLowerCase()) : ""}</b> <b class="show-sm-inline">${esc(pristext(nivaer))}</b><br><span class="hint">${esc(a.beskrivning)}</span></td>
      <td class="num hide-sm">${esc(pristext(nivaer))}</td>
      <td class="num hide-sm">${kvar(v.id)}</td>
      <td class="num">${stepper(v)}<span class="kvar show-sm">${kvar(v.id)} kvar</span></td></tr>`;
  })).join("");
  return `<section class="block" id="ovrigt"><div class="block-head"><h2>Till paketen och granen</h2></div>
    <table class="grid"><thead><tr><th class="img stor"></th><th>Vara</th><th class="num hide-sm">Pris</th><th class="num hide-sm">Kvar</th><th class="num">Antal</th></tr></thead>
    <tbody>${rader}</tbody></table></section>`;
}

// Startsidan: en introduktion och ett kort per artikel. Korten leder ner till beställningen.
function landning(artiklar) {
  const kort = artiklar.map(a => {
    // Kortets bild: artikelns egen, annars första motivet som har foto och finns kvar.
    const foto = a.bild || (synligaVarianter(a).find(v => v.bild && kvar(v.id)) || synligaVarianter(a).find(v => v.bild))?.bild;
    const nivaer = katalog.nivaer.filter(n => n.prisgrupp === a.prisgrupp);
    const kvarTot = synligaVarianter(a).reduce((n, v) => n + kvar(v.id), 0);
    const motiv = synligaVarianter(a).filter(v => v.motiv && kvar(v.id)).length;
    const info = a.matris ? `${motiv} motiv kvar` : synligaVarianter(a).length > 1 ? `${synligaVarianter(a).length} varianter` : `${kvarTot} kvar`;
    return `<button type="button" class="kort" data-a="gatill" data-id="${esc(a.id)}">
      <img src="${esc(foto || kortPlatshallare(a))}" alt="" loading="lazy">
      <span class="kort-text"><b>${esc(a.namn)}</b><span class="kort-pris">${esc(pristext(nivaer))}</span>
      <span class="hint">${esc(a.beskrivning)}</span><span class="kort-info">${esc(info)}</span></span></button>`;
  }).join("");
  return `<section class="hero"><h2>Julsaker med Vasastansmotiv</h2>
    <p>Julgranshängen, glasunderlägg och pepparkaksformar med byggnader från Vasastan, och lite till paketen och granen. Det här blev kvar efter 6C:s julmarknad, och allt överskott går till klassresan.</p>
    <ol class="sa-gar-det-till"><li><span><b>Välj</b> motiv och antal nedan.</span></li><li><span><b>Betala</b> med Swish när du har beställt.</span></li><li><span><b>Få varorna</b> med ditt barn till skolan.</span></li></ol>
    <p><button type="button" class="btn primary" data-a="gatill" data-id="bestall">Börja beställa</button></p></section>
    <div class="kort-grid">${kort}</div>`;
}

// Mobil: en flik per artikel och en kort lista med motiven.
function mobilMatris(artiklar) {
  if (!artiklar.some(a => a.id === mobilFlik)) mobilFlik = artiklar[0].id;
  const a = artiklar.find(x => x.id === mobilFlik);
  const g = katalog.grupper.find(x => x.id === a.prisgrupp);
  const nivaer = katalog.nivaer.filter(n => n.prisgrupp === g.id);
  const syskon = artiklar.filter(x => x.prisgrupp === a.prisgrupp);
  const valt = x => katalog.varianter.filter(v => v.artikel_id === x.id).reduce((n, v) => n + (korg[v.id] || 0), 0);
  const flikar = artiklar.map(x => `<button type="button" role="tab" data-a="flik" data-id="${esc(x.id)}" aria-selected="${x.id === a.id}">${esc(x.namn)}${valt(x) ? `<span class="badge">${valt(x)}</span>` : ""}</button>`).join("");
  const rader = synligaVarianter(a).map(v => `<tr class="${kvar(v.id) || korg[v.id] ? "" : "slut"}" data-v="${esc(v.id)}">
      <td class="img">${bildTagg(a, v)}</td><td>${esc(v.motiv)}<br><span class="hint">${kvar(v.id) ? kvar(v.id) + " kvar" : "Slut"}</span></td>
      <td class="num">${kvar(v.id) || korg[v.id] ? stepper(v) : ""}</td></tr>`).join("");
  const r = prisaKorg(katalog, korg).grupper.find(x => x.id === g.id);
  const pris = !r ? "" : r.pris == null ? `<p class="err">${esc(r.fel)}</p>`
    : `<p><b>${esc(g.namn)}: ${r.antal} st, ${kr(r.pris)}</b>${r.brutto > r.pris ? ` <s class="hint">${kr(r.brutto)}</s>` : ""}${r.tips ? `<br><span class="tips">${esc(r.tips)}</span>` : ""}</p>`;
  return `<section class="block" id="matris">
    <div class="block-head"><h2>Vasastansmotiven</h2></div>
    <div class="flikar" role="tablist" aria-label="Vara">${flikar}</div>
    <div class="flik-info">${gruppBild(g)}<p><b>${esc(a.namn)}</b> · ${esc(pristext(nivaer))}</p><p class="hint">${esc(a.beskrivning)} ${esc(blandtext(g, syskon, nivaer))}</p>${pris}</div>
    <table class="grid"><tbody>${rader}</tbody></table></section>`;
}

function vySortiment() {
  const synliga = sorterade(katalog.artiklar.filter(a => a.synlig && synligaVarianter(a).length));
  const medMotiv = synliga.filter(a => a.matris);
  const utanMotiv = synliga.filter(a => !a.matris);
  view.innerHTML = statusRad() + landning(synliga)
    + `<h2 class="sektion" id="bestall">Beställ</h2>`
    + (medMotiv.length ? (mobil.matches ? mobilMatris(medMotiv) : matris(medMotiv)) : "")
    + (utanMotiv.length ? ovrigt(utanMotiv) : "");
  // Visa den valda fliken även om den ligger utanför skärmen i sidled.
  const flik = view.querySelector('.flikar [aria-selected="true"]');
  if (flik) flik.parentElement.scrollLeft = flik.offsetLeft - flik.parentElement.offsetLeft - 10;
}

function ritaKorgrad() {
  const n = antalIKorg();
  const route = location.hash.replace(/^#\/?/, "").split("/")[0];
  if (!n || route !== "") { cartbar.innerHTML = ""; return; }
  const p = prisaKorg(katalog, korg);
  const rad2 = p.grupper.map(g => g.fel ? `<span class="err">${esc(g.fel)}</span>` : g.tips ? `<span class="tips">${esc(g.namn)}: ${esc(g.tips)}</span>` : "").filter(Boolean).join("");
  cartbar.innerHTML = `<div class="cartbar"><div class="wrap">
    <div class="sum"><span>${n} st i varukorgen${p.rabatt ? ` · rabatt ${kr(p.rabatt)}` : ""}</span><b>${p.ok ? kr(p.summa) : "–"}</b>${rad2}</div>
    <a class="btn primary" href="#/kassa">Till beställning</a></div></div>`;
}

function andraAntal(id, n) {
  const v = variant(id);
  if (!v) return;
  n = Math.max(0, Math.min(Number.isFinite(n) ? Math.floor(n) : 0, kvar(id)));
  if (n) korg[id] = n; else delete korg[id];
  sparaKorg();
  render();
}

// ---------------------------------------------------------------------------
// Inloggning och profil
// ---------------------------------------------------------------------------
function loginHtml(rubrik) {
  if (!login.skickad) {
    return `<form class="form" data-form="epost">
      ${rubrik ? `<p><strong>${esc(rubrik)}</strong></p>` : ""}
      <p class="hint">Vi skickar en kod till din e-post. Du behöver inget lösenord.</p>
      <div class="field"><label for="epost">E-postadress</label>
        <input id="epost" type="email" autocomplete="email" inputmode="email" required value="${esc(login.epost)}"></div>
      ${login.fel ? `<p class="err">${esc(login.fel)}</p>` : ""}
      <div><button class="btn primary" type="submit"${login.upptagen ? " disabled" : ""}>Skicka kod</button></div></form>`;
  }
  return `<form class="form" data-form="kod">
    <p>Vi har skickat en kod till <strong>${esc(login.epost)}</strong>. Hittar du den inte? Titta i skräpposten.</p>
    ${DEMO ? `<p class="msg warn">Demoläge: koden är ${DEMOKOD}.</p>` : ""}
    <div class="field"><label for="kod">Kod</label>
      <input id="kod" class="kod" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="10" required></div>
    ${login.fel ? `<p class="err">${esc(login.fel)}</p>` : ""}
    <div class="btns"><button class="btn primary" type="submit"${login.upptagen ? " disabled" : ""}>Logga in</button>
      <button class="btn" type="button" data-a="nykod">Skicka ny kod</button>
      <button class="btn" type="button" data-a="bytepost">Byt e-post</button></div></form>`;
}

function profilHtml(rubrik) {
  const barn = (profil?.barn || []).concat([""]);
  return `<form class="form" data-form="profil">
    ${rubrik ? `<p><strong>${esc(rubrik)}</strong></p>` : ""}
    <div class="field"><label for="namn">Ditt namn</label>
      <input id="namn" type="text" autocomplete="name" required value="${esc(profil?.namn || "")}"></div>
    <div class="field"><span class="label">Förälder till</span>
      <p class="hint">Barnets för- och efternamn. Har du flera barn i klassen, eller handlar du som släkting, skriv alla du kan skicka med.</p>
      <div class="rows" id="barnrader">${barn.map(b => `<div class="row-in"><input type="text" data-barn value="${esc(b)}" placeholder="Förnamn Efternamn" aria-label="Barnets namn"></div>`).join("")}</div>
      <div><button class="btn small" type="button" data-a="merbarn">+ Ett barn till</button></div></div>
    <div><button class="btn primary" type="submit">Spara</button></div></form>`;
}

async function laddaSession() {
  session = await api.session();
  profil = session ? await api.profil() : null;
  // Adminlänken syns bara för den som finns i admin-tabellen.
  admin = false;
  if (session) { try { admin = !!(await api.arAdmin()); } catch { admin = false; } }
  await laddaMina();
}

async function laddaMina() {
  mina = [];
  if (session) { try { mina = await api.minaBestallningar(); } catch { mina = []; } }
}

const pagaende = () => mina.filter(b => b.status === "ny" || b.status === "betald");
const forNamn = () => (profil?.namn || "").trim().split(/\s+/)[0] || "Konto";

// Ikoner i menyn (enkla linjeikoner).
const IKON = {
  korg: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 8H6.2"/><circle cx="9" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/></svg>',
  person: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></svg>',
};

// Menyn: antal pågående beställningar, varukorgen och vem som är inloggad, som i de flesta webbutiker.
function ritaMeny(aktiv) {
  const n = antalIKorg(), p = pagaende().length;
  const lank = (href, id, html, etikett) => `<a href="${href}"${aktiv === id ? ' aria-current="page"' : ""}${etikett ? ` aria-label="${esc(etikett)}"` : ""}>${html}</a>`;
  const rakn = (x, varnar) => x ? `<span class="rakn${varnar ? " varn" : ""}">${x}</span>` : "";
  const obetalda = mina.some(b => b.status === "ny");
  document.getElementById("nav").innerHTML = [
    lank("#/", "", "Sortiment"),
    lank("#/mina", "mina", `<span class="lang">Mina beställningar</span><span class="kort-etikett">Beställningar</span>${rakn(p, obetalda)}`,
      `Mina beställningar${p ? `, ${p} pågående` : ""}`),
    lank("#/kassa", "kassa", `${IKON.korg}<span class="lang">Varukorg</span>${rakn(n)}`, `Varukorg${n ? `, ${n} varor` : ", tom"}`),
    session ? lank("#/konto", "konto", `${IKON.person}<span class="namn">${esc(forNamn())}</span>`, `Konto, inloggad som ${profil?.namn || session.epost}`)
      : lank("#/konto", "konto", `${IKON.person}<span>Logga in</span>`),
    admin ? '<a href="admin.html">Admin</a>' : "",
  ].join("");
}

// Överst på startsidan för inloggade: hälsning och läget för deras beställningar.
function statusRad() {
  if (!session) return "";
  const namn = forNamn() === "Konto" ? "" : " " + esc(forNamn());
  const obet = mina.filter(b => b.status === "ny");
  const betalda = mina.filter(b => b.status === "betald");
  const delar = [];
  if (obet.length === 1) {
    const b = obet[0];
    delar.push(`Order <b>${esc(b.ordernummer)}</b> på ${kr(b.summa_ore)} väntar på betalning. <a class="btn small primary" href="#/order/${esc(b.ordernummer)}">Betala med Swish</a>`);
  } else if (obet.length > 1) {
    delar.push(`${obet.length} beställningar väntar på betalning, ${kr(obet.reduce((s, b) => s + b.summa_ore, 0))} totalt. <a class="btn small primary" href="#/mina">Visa och betala</a>`);
  }
  if (betalda.length) delar.push(`${betalda.length === 1 ? "En betald beställning packas" : betalda.length + " betalda beställningar packas"} och skickas med ${esc([...new Set(betalda.map(b => b.barn))].join(" och "))}.`);
  if (!delar.length) return `<p class="statusrad">Hej${namn}! Du är inloggad. ${mina.length ? `<a href="#/mina">Mina beställningar</a>` : ""}</p>`;
  return `<div class="statusrad aktiv${obet.length ? " varn" : ""}"><p><b>Hej${namn}!</b></p>${delar.map(d => `<p>${d}</p>`).join("")}</div>`;
}

// ---------------------------------------------------------------------------
// Kassan
// ---------------------------------------------------------------------------
function korgTabell(redigerbar) {
  const p = prisaKorg(katalog, korg);
  const perGrupp = {};
  for (const id of Object.keys(korg)) {
    const v = variant(id);
    (perGrupp[artikel(v.artikel_id).prisgrupp] ||= []).push(v);
  }
  let rader = "";
  for (const g of p.grupper) {
    const vs = perGrupp[g.id].sort((a, b) => artikel(a.artikel_id).sortering - artikel(b.artikel_id).sortering || a.sortering - b.sortering);
    rader += vs.map(v => {
      const over = korg[v.id] > kvar(v.id);
      return `<tr><td class="img"><img src="${esc(bild(artikel(v.artikel_id), v))}" alt="" width="38" height="38"></td>
        <td>${esc(artikel(v.artikel_id).namn)}${v.motiv ? `<br><span class="hint">${esc(v.motiv)}</span>` : ""}${over ? `<br><span class="err">Bara ${kvar(v.id)} kvar</span>` : ""}</td>
        <td class="num">${redigerbar ? stepper(v) : korg[v.id]}</td></tr>`;
    }).join("");
    const pris = g.pris == null ? "–" : g.brutto > g.pris ? `<s class="hint">${kr(g.brutto)}</s> ${kr(g.pris)}` : kr(g.pris);
    rader += `<tr class="sub"><td></td><td>${esc(g.namn)}, ${g.antal} st${g.fel ? `<br><span class="err">${esc(g.fel)}</span>` : g.tips ? `<br><span class="tips">${esc(g.tips)}</span>` : ""}</td><td class="num">${pris}</td></tr>`;
  }
  rader += `<tr class="sum"><td></td><td>Att betala${p.rabatt ? ` <span class="hint">(rabatt ${kr(p.rabatt)})</span>` : ""}</td><td class="num">${p.ok ? kr(p.summa) : "–"}</td></tr>`;
  return { html: `<table class="grid"><thead><tr><th class="img"></th><th>Vara</th><th class="num">Antal</th></tr></thead><tbody>${rader}</tbody></table>`, pris: p };
}

function vyKassa() {
  stadaKorg();
  if (!antalIKorg()) {
    view.innerHTML = `<div class="block"><div class="form"><p>Varukorgen är tom.</p><p><a class="btn primary" href="#/">Till sortimentet</a></p></div></div>`;
    return;
  }
  const t = korgTabell(true);
  const forMycket = Object.keys(korg).some(id => korg[id] > kvar(id));
  let steg;
  if (!session) steg = loginHtml("Logga in för att beställa");
  else if (!profil) steg = profilHtml("Vem är du?");
  else {
    const barn = profil.barn || [];
    if (valtBarn == null) valtBarn = barn[0] ?? "";
    const annat = !barn.includes(valtBarn);
    steg = `<form class="form" data-form="bestall">
      <p>Beställer som <strong>${esc(profil.namn)}</strong> (${esc(session.epost)}). <a href="#/konto">Ändra</a></p>
      <fieldset class="field" style="border:0;padding:0;margin:0"><legend class="label">Vilket barn ska varorna skickas med?</legend>
        ${barn.map(b => `<label class="radio"><input type="radio" name="barn" value="${esc(b)}"${valtBarn === b ? " checked" : ""}> ${esc(b)}</label>`).join("")}
        <label class="radio"><input type="radio" name="barn" value=""${annat ? " checked" : ""}> ${barn.length ? "Ett annat barn:" : "Barnets namn:"}</label>
        <input type="text" id="annat-barn" placeholder="Förnamn Efternamn" value="${esc(annatBarn)}" aria-label="Barnets namn" style="max-width:420px;min-height:40px;padding:6px 10px;border:1px solid var(--line);border-radius:5px">
      </fieldset>
      ${bestallFel ? `<p class="err">${esc(bestallFel)}</p>` : ""}
      <div><button class="btn primary" type="submit"${!t.pris.ok || forMycket || upptagen ? " disabled" : ""}>Lägg beställning${t.pris.ok ? ", " + kr(t.pris.summa) : ""}</button></div>
      ${!t.pris.ok ? `<p class="err">Rätta varukorgen ovanför först.</p>` : ""}
      <p class="hint">Efter beställningen får du ett ordernummer och en Swish-kod att betala med.</p></form>`;
  }
  view.innerHTML = `<section class="block"><div class="block-head"><h2>Varukorg</h2></div>${t.html}</section>
    <section class="block"><div class="block-head"><h2>Beställ</h2></div>${steg}</section>`;
}

// ---------------------------------------------------------------------------
// En beställning och betalningen
// ---------------------------------------------------------------------------
async function vyOrder(nr) {
  if (!session) { view.innerHTML = `<section class="block"><div class="block-head"><h2>Order ${esc(nr)}</h2></div>${loginHtml("Logga in för att se beställningen")}</section>`; return; }
  const b = await api.bestallning(nr);
  if (!b) { view.innerHTML = `<p class="msg bad">Hittar ingen beställning ${esc(nr)} på ditt konto.</p><p><a href="#/mina">Mina beställningar</a></p>`; return; }
  const rader = b.bestallning_rad.map(r => {
    const v = variant(r.variant_id), a = v && artikel(v.artikel_id);
    return `<tr><td class="img">${a ? `<img src="${esc(bild(a, v))}" alt="" width="38" height="38">` : ""}</td>
      <td>${a ? esc(a.namn) : "Okänd vara"}${v?.motiv ? `<br><span class="hint">${esc(v.motiv)}</span>` : ""}</td><td class="num">${r.antal}</td></tr>`;
  }).join("");
  const status = {
    ny: `Väntar på betalning. När betalningen är avprickad skickas varorna med <strong>${esc(b.barn)}</strong>.`,
    betald: `Betald ${datum(b.betald)}. Varorna packas och skickas med <strong>${esc(b.barn)}</strong>.`,
    skickad: `Skickad med <strong>${esc(b.barn)}</strong> ${datum(b.skickad)}.`,
    avbruten: `Beställningen är avbruten.`,
  }[b.status];
  let betala = "";
  if (b.status === "ny") {
    const lank = swishLank(b.ordernummer, b.summa_ore);
    betala = `<section class="block"><div class="block-head"><h2>Betala med Swish</h2></div>
      ${!CONFIG.swishNummer ? `<p class="msg warn" style="margin:10px">Swish-numret är inte inställt än. Koden nedan är bara ett exempel.</p>` : ""}
      <div class="pay"><div class="qr">${swishQrSvg(b.ordernummer, b.summa_ore)}</div>
      <div><p class="belopp">${kr(b.summa_ore)}</p>
        <dl><dt>Swish till</dt><dd>${esc(snyggtNummer(CONFIG.swishNummer) || "–")}${CONFIG.swishNamn ? `, ${esc(CONFIG.swishNamn)}` : ""}</dd>
          <dt>Meddelande</dt><dd>${esc(swishMeddelande(b.ordernummer))}</dd></dl>
        <p style="margin-top:10px"><a class="btn primary" href="${esc(lank)}">Öppna Swish</a></p>
        <ol><li>På mobilen: tryck <b>Öppna Swish</b>. På datorn: skanna koden med Swish-appen.</li>
          <li>Belopp och meddelande är redan ifyllda. Godkänn med BankID.</li>
          <li>Swishar du på annat sätt: skriv <b>${esc(b.ordernummer)}</b> i meddelandet.</li></ol></div></div></section>`;
  }
  view.innerHTML = `<section class="block"><div class="block-head"><h2>Order ${esc(b.ordernummer)}</h2>${statusPill(b.status)}<p class="note">Lagd ${datum(b.skapad)}</p></div>
    <div class="form" style="padding-bottom:4px"><p>${status}</p></div>
    <table class="grid"><thead><tr><th class="img"></th><th>Vara</th><th class="num">Antal</th></tr></thead><tbody>${rader}
    ${b.rabatt_ore ? `<tr class="sub"><td></td><td>Rabatt</td><td class="num">−${kr(b.rabatt_ore)}</td></tr>` : ""}
    <tr class="sum"><td></td><td>Summa</td><td class="num">${kr(b.summa_ore)}</td></tr></tbody></table></section>
    ${betala}
    <p class="btns"><a class="btn" href="#/mina">Mina beställningar</a>${b.status === "ny" ? `<button class="btn danger" type="button" data-a="avbryt" data-id="${esc(b.id)}">Avbryt beställningen</button>` : ""}</p>`;
}

async function vyMina() {
  if (!session) { view.innerHTML = `<section class="block"><div class="block-head"><h2>Mina beställningar</h2></div>${loginHtml("Logga in för att se dina beställningar")}</section>`; return; }
  await laddaMina();
  const lista = mina;
  if (!lista.length) { view.innerHTML = `<section class="block"><div class="form"><p>Du har inga beställningar än.</p><p><a class="btn primary" href="#/">Till sortimentet</a></p></div></section>`; return; }
  view.innerHTML = `<section class="block"><div class="block-head"><h2>Mina beställningar</h2></div><div class="scroll"><table class="grid">
    <thead><tr><th>Order</th><th class="hide-sm">Lagd</th><th>Barn</th><th class="hide-sm">Varor</th><th class="num">Summa</th><th>Status</th></tr></thead><tbody>
    ${lista.map(b => `<tr class="klick" data-order="${esc(b.ordernummer)}"><td><a href="#/order/${esc(b.ordernummer)}"><b>${esc(b.ordernummer)}</b></a></td>
      <td class="hide-sm">${datum(b.skapad)}</td><td>${esc(b.barn)}</td><td class="hide-sm varor">${esc(varuText(katalog, b.bestallning_rad))}</td>
      <td class="num">${kr(b.summa_ore)}</td><td>${statusPill(b.status)}</td></tr>`).join("")}
    </tbody></table></div></section>`;
}

function vyKonto() {
  if (!session) { view.innerHTML = `<section class="block"><div class="block-head"><h2>Logga in</h2></div>${loginHtml()}</section>`; return; }
  view.innerHTML = `<section class="block"><div class="block-head"><h2>Konto</h2><span class="hint">${esc(session.epost)}</span></div>
    ${profilHtml(profil ? "" : "Fyll i ditt namn innan du beställer.")}</section>
    <p><button class="btn" type="button" data-a="loggaut">Logga ut</button></p>`;
}

// ---------------------------------------------------------------------------
// Rendering och händelser
// ---------------------------------------------------------------------------
async function render() {
  const [route, arg] = location.hash.replace(/^#\/?/, "").split("/");
  const aktiv = route === "order" ? "mina" : route || "";
  try {
    if (route === "kassa") vyKassa();
    else if (route === "order") await vyOrder(decodeURIComponent(arg || ""));
    else if (route === "mina") await vyMina();
    else if (route === "konto") vyKonto();
    else vySortiment();
  } catch (e) {
    view.innerHTML = `<p class="msg bad">${esc(e.message)}</p>`;
  }
  ritaMeny(aktiv);
  ritaKorgrad();
}

async function uppdateraKatalog() { katalog = await api.katalog(); stadaKorg(); }

view.addEventListener("click", async e => {
  const el = e.target.closest("[data-a], tr[data-order]");
  if (!el) return;
  if (el.dataset.order && !e.target.closest("a")) { location.hash = "#/order/" + el.dataset.order; return; }
  const a = el.dataset.a, id = el.dataset.id;
  if (a === "visabild") { visaBild(el.dataset.src, el.dataset.alt); return; }
  if (a === "flik") { mobilFlik = id; render(); return; }
  if (a === "gatill") { gaTill(id); return; }
  if (a === "inc") andraAntal(id, (korg[id] || 0) + 1);
  else if (a === "dec") andraAntal(id, (korg[id] || 0) - 1);
  else if (a === "bytepost") { login.skickad = false; login.fel = ""; render(); }
  else if (a === "nykod") { await skickaKod(); }
  else if (a === "merbarn") {
    const d = document.createElement("div");
    d.className = "row-in";
    d.innerHTML = '<input type="text" data-barn placeholder="Förnamn Efternamn" aria-label="Barnets namn">';
    document.getElementById("barnrader").append(d);
    d.querySelector("input").focus();
  } else if (a === "loggaut") { await api.loggaUt(); await laddaSession(); login.skickad = false; location.hash = "#/"; render(); }
  else if (a === "avbryt") {
    if (!bekraftat(el, "Klicka igen för att avbryta")) return;
    try { await api.avbryt(id); await Promise.all([uppdateraKatalog(), laddaMina()]); toast("Beställningen är avbruten."); render(); }
    catch (err) { toast(err.message, true); }
  }
});

view.addEventListener("change", e => {
  const t = e.target;
  if (t.dataset.antal) andraAntal(t.dataset.antal, parseInt(t.value, 10));
  if (t.name === "barn") { valtBarn = t.value; if (t.value === "") document.getElementById("annat-barn")?.focus(); }
});
view.addEventListener("input", e => {
  if (e.target.id === "annat-barn") {
    annatBarn = e.target.value;
    const r = view.querySelector('input[name="barn"][value=""]');
    if (r && !r.checked) { r.checked = true; valtBarn = ""; }
  }
});

// Från ett kort på startsidan ner till rätt ställe i beställningen.
function gaTill(id) {
  const a = artikel(id);
  let mal = document.getElementById("bestall");
  if (a && a.matris) {
    if (mobil.matches) { mobilFlik = id; render(); }
    mal = document.getElementById("matris");
    const kol = document.querySelectorAll(`#matris [data-kol="${CSS.escape(id)}"]`);
    kol.forEach(el => { el.classList.remove("markerad"); void el.offsetWidth; el.classList.add("markerad"); });
  } else if (a) mal = document.getElementById("art-" + id) || mal;
  mal = document.getElementById(mal.id);
  if (mal) mal.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
}

function visaBild(src, alt) {
  const d = document.createElement("div");
  d.className = "bildvisning";
  d.setAttribute("role", "dialog");
  d.setAttribute("aria-label", alt);
  d.innerHTML = `<figure><img src="${esc(src)}" alt="${esc(alt)}"><figcaption>${esc(alt)}</figcaption></figure><button type="button" class="btn">Stäng</button>`;
  const stang = () => { d.remove(); document.removeEventListener("keydown", tangent); };
  const tangent = e => { if (e.key === "Escape") stang(); };
  d.addEventListener("click", stang);
  document.addEventListener("keydown", tangent);
  document.body.append(d);
  d.querySelector("button").focus();
}

async function skickaKod() {
  login.fel = ""; login.upptagen = true;
  try { await api.skickaKod(login.epost); login.skickad = true; toast("Koden är skickad."); }
  catch (err) { login.fel = /rate|seconds/i.test(err.message) ? "Vänta en liten stund innan du ber om en ny kod." : err.message; }
  login.upptagen = false;
  render();
}

function aktuellRoute() { return location.hash.replace(/^#\/?/, "").split("/")[0]; }
function gaVidare() { location.hash = Object.keys(korg).length ? "#/kassa" : "#/"; }

view.addEventListener("submit", async e => {
  e.preventDefault();
  const f = e.target.dataset.form;
  if (f === "epost") {
    login.epost = document.getElementById("epost").value.trim();
    await skickaKod();
  } else if (f === "kod") {
    const kod = document.getElementById("kod").value.replace(/\s/g, "");
    login.fel = ""; login.upptagen = true; render();
    try {
      await api.verifieraKod(login.epost, kod);
      login.skickad = false;
      await laddaSession();
      // Inloggning via menyn: den som redan har en profil vill till varorna, inte till kontosidan.
      if (aktuellRoute() === "konto" && profil) gaVidare();
    } catch (err) { login.fel = err.message; }
    login.upptagen = false;
    render();
  } else if (f === "profil") {
    const namn = document.getElementById("namn").value;
    const barn = [...view.querySelectorAll("[data-barn]")].map(i => i.value);
    try {
      const forsta = !profil;
      profil = await api.sparaProfil(namn, barn); toast("Sparat."); valtBarn = null;
      // Första gången man fyller i namnet: vidare till varorna eller kassan.
      if (forsta && aktuellRoute() === "konto") gaVidare(); else render();
    }
    catch (err) { toast(err.message, true); }
  } else if (f === "bestall") {
    const barn = (valtBarn || annatBarn).trim();
    bestallFel = "";
    if (!barn) { bestallFel = "Skriv vilket barn varorna ska skickas med."; render(); return; }
    upptagen = true; render();
    try {
      const rader = Object.entries(korg).map(([variant_id, antal]) => ({ variant_id, antal }));
      const b = await api.bestall(barn, rader);
      korg = {}; sparaKorg(); annatBarn = ""; valtBarn = null;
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
  if (DEMO) {
    const d = document.getElementById("demo");
    d.hidden = false;
    d.innerHTML = `<div class="wrap">Demoläge: inget skickas eller sparas på riktigt. Inloggningskoden är <b>${DEMOKOD}</b>. Antalen och bilderna är tillfälliga.</div>`;
  }
  await Promise.all([uppdateraKatalog(), laddaSession()]);
  api.onAuth(async () => { await laddaSession(); render(); });
  window.addEventListener("hashchange", () => { bestallFel = ""; render(); window.scrollTo(0, 0); });
  mobil.addEventListener("change", () => render());
  render();
}

start().catch(e => { view.innerHTML = `<p class="msg bad">Sidan kunde inte laddas: ${esc(e.message)}</p>`; });
