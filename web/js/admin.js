// Adminsidan: ordrar, packlista per köpare, lager och priser, avstämning av barnnamn.
import { skapaApi, DEMO, DEMOKOD } from "./api.js";
import { esc, kr, datum, statusPill, varuText, toast, normNamn, STATUS, bekraftat, visadStatus, versionText } from "./ui.js";
import { CONFIG } from "./config.js";
import { pristext } from "./pricing.js";

const view = document.getElementById("view");
let api, katalog, ordrar = [], profiler = [], avstamning = [];
let flik = "ordrar", filter = "aktiva", sok = "", medObetalda = false;
const login = { epost: "", skickad: false, fel: "" };

const variant = id => katalog.varianter.find(v => v.id === id);
const artikel = id => katalog.artiklar.find(a => a.id === id);
const sorterade = lista => lista.slice().sort((a, b) => a.sortering - b.sortering);
const avst = namn => avstamning.find(a => a.namn_norm === normNamn(namn));

async function ladda() {
  [katalog, ordrar, profiler, avstamning] = await Promise.all([api.katalog(), api.admin.bestallningar(), api.admin.profiler(), api.admin.avstamningar()]);
}

// ---------------------------------------------------------------------------
// Ordrar
// ---------------------------------------------------------------------------
const st = b => visadStatus(b);  // "anmald" (från förr) visas som "ny"
const BETALD = ["betald", "hamtad"];
const FILTER = {
  aktiva: ["Alla aktiva", b => st(b) !== "avbruten"],
  ny: ["Obetalda", b => st(b) === "ny"],
  betald: ["Att lämna", b => st(b) === "betald"],
  hamtad: ["Lämnade", b => st(b) === "hamtad"],
  avbruten: ["Avbrutna", b => st(b) === "avbruten"],
  alla: ["Alla", () => true],
};

function barnMark(namn) {
  const a = avst(namn);
  if (!a) return "";
  return a.status === "ok" ? '<span class="mark ok" title="Avstämt mot klasslistan">✓</span>' : `<span class="mark oklart" title="${esc(a.anteckning || "Oklart")}">?</span>`;
}

function atgarder(b) {
  const knapp = (status, text, extra = "") => `<button class="btn small ${extra}" type="button" data-a="status" data-id="${esc(b.id)}" data-s="${status}">${text}</button>`;
  const mejl = typ => `<button class="btn small" type="button" data-a="mejl" data-id="${esc(b.id)}" data-typ="${typ}">Skicka mejlet</button>`;
  return {
    ny: knapp("betald", "Betald", "primary") + knapp("avbruten", "Avbryt", "danger"),
    betald: knapp("hamtad", "Lämnad", "primary") + knapp("ny", "Ångra betald") + (b.mejl_betald ? "" : mejl("betald")),
    hamtad: knapp("betald", "Ångra lämnad") + (b.mejl_lamnad ? "" : mejl("lamnad")),
    avbruten: knapp("ny", "Återställ"),
  }[st(b)];
}

// Mejlstatus under statusen: vilka mejl köparen har fått.
function mejlInfo(b) {
  const delar = [];
  if (b.mejl_betald) delar.push(`betalning ${datum(b.mejl_betald)}`);
  if (b.mejl_lamnad) delar.push(`lämnad ${datum(b.mejl_lamnad)}`);
  return delar.length ? `<br><span class="hint">Mejlat: ${esc(delar.join(", "))}</span>` : "";
}

// Mejlar köparen. Fel visas men stoppar inget: statusen är redan ändrad.
async function meddela(b, typ) {
  try {
    const svar = await api.admin.meddela(b.id, typ);
    return `Mejl skickat till ${svar?.till || "köparen"}.`;
  } catch (e) { toast(e.message, true); return ""; }
}

// Obetalda som är äldre än en timme kan släppas när Swish är avstämd. Raden visar vilka det gäller.
const SLAPP_MIN = 60;
const slappbara = () => ordrar.filter(b => st(b) === "ny" && Date.now() - new Date(b.skapad).getTime() > SLAPP_MIN * 60e3);
function slappRad() {
  const l = slappbara();
  if (!l.length) return "";
  return `<div class="slapp"><span><b>${l.length} obetalda äldre än en timme:</b> ${l.map(b => `${esc(b.ordernummer)} ${esc(b.profil?.namn || "")} ${kr(b.summa_ore)}`).join(" · ")}</span>
    <button class="btn small danger" type="button" data-a="slapp">Släpp ${l.length === 1 ? "den" : `alla ${l.length}`}</button></div>`;
}

function vyOrdrar() {
  const summa = f => ordrar.filter(f).reduce((n, b) => n + b.summa_ore, 0);
  const antal = f => ordrar.filter(f).length;
  const stats = [
    ["Obetalda", FILTER.ny[1]], ["Att lämna", FILTER.betald[1]],
  ].map(([t, f]) => `<div class="stat"><dt>${t}</dt><dd>${antal(f)} st · ${kr(summa(f))}</dd></div>`).join("")
    + `<div class="stat"><dt>Betalt totalt</dt><dd>${kr(summa(b => BETALD.includes(b.status)))}</dd></div>`;
  const q = sok.trim().toLowerCase();
  let lista = ordrar.filter(FILTER[filter][1]).filter(b => !q || [b.ordernummer, b.barn, b.profil?.namn, b.profil?.epost].some(x => String(x || "").toLowerCase().includes(q)));
  lista = ["ny", "aktiva"].includes(filter) ? lista : lista.slice().reverse();
  // Att lämna: i bokstavsordning efter barnet, som i packlistan.
  if (filter === "betald") lista = lista.slice().sort((a, b) => a.barn.localeCompare(b.barn, "sv"));
  const rader = lista.map(b => `<tr>
      <td><b>${esc(b.ordernummer)}</b></td>
      <td class="nowrap">${datum(b.skapad)}</td>
      <td>${esc(b.profil?.namn || "")}<br><a href="mailto:${esc(b.profil?.epost || "")}?subject=${encodeURIComponent("Julsaker 6C, order " + b.ordernummer)}">${esc(b.profil?.epost || "")}</a></td>
      <td>${esc(b.barn)}${barnMark(b.barn)}</td>
      <td class="varor">${esc(varuText(katalog, b.bestallning_rad))}${b.kommentar ? `<br><span class="kommentar" title="Kommentar från köparen">💬 ${esc(b.kommentar)}</span>` : ""}</td>
      <td class="num">${kr(b.summa_ore)}</td>
      <td>${statusPill(b)}${mejlInfo(b)}</td>
      <td><div class="btns">${atgarder(b)}</div></td></tr>`).join("");
  return `<dl class="stats">${stats}</dl>
    ${slappRad()}
    <div class="filter">${Object.entries(FILTER).map(([k, [t]]) => `<button class="btn small" type="button" data-a="filter" data-f="${k}" aria-pressed="${filter === k}">${t}</button>`).join("")}
      <input type="search" id="sok" placeholder="Sök order, namn, barn, e-post" value="${esc(sok)}"></div>
    <div class="block scroll"><table class="grid"><thead><tr><th>Order</th><th>Lagd</th><th>Köpare</th><th>Barn</th><th>Varor</th><th class="num">Summa</th><th>Status</th><th></th></tr></thead>
    <tbody>${rader || `<tr><td colspan="8" class="hint">Inga beställningar här.</td></tr>`}</tbody></table></div>
    <p class="hint">Jämför ordernumret i Swish-meddelandet med listan och tryck Betald, så får köparen ett mejl om att varorna skickas med barnet till skolan. Packa en påse per order (se Packlista) och tryck Lämnad när påsen har kommit fram, så får köparen ett mejl till. Obetalda beställningar håller varorna tills du släpper dem: stäm av Swish först och tryck sedan Släpp. Barn med ✓ är avstämda mot klasslistan under fliken Barn.</p>`;
}

// ---------------------------------------------------------------------------
// Packlista
// ---------------------------------------------------------------------------
function vyPacklista() {
  const aktuella = ordrar.filter(b => b.status === "betald" || (medObetalda && st(b) === "ny"));
  // En påse per order, märkt med ordernummer och barn. Påsarna grupperas per barn i bokstavsordning,
  // så att allt som ska till samma barn i skolan hamnar ihop.
  const perBarn = new Map();
  for (const b of aktuella) {
    const k = normNamn(b.barn);
    if (!perBarn.has(k)) perBarn.set(k, { barn: b.barn, ordrar: [] });
    perBarn.get(k).ordrar.push(b);
  }
  const sortera = rader => rader.map(r => ({ v: variant(r.variant_id), n: r.antal })).sort((x, y) =>
    artikel(x.v.artikel_id).sortering - artikel(y.v.artikel_id).sortering || x.v.sortering - y.v.sortering);
  const block = [...perBarn.values()].sort((a, b) => a.barn.localeCompare(b.barn, "sv")).map(g => {
    const rader = g.ordrar.map(b => sortera(b.bestallning_rad).map(({ v, n }, i) => {
      const over = katalog.kvar[v.id] < 0;
      const forsta = i === 0 ? `<td rowspan="${b.bestallning_rad.length}" class="pase"><b>${esc(b.ordernummer)}</b><br>${esc(b.profil?.namn || "")}${st(b) === "ny" ? '<br><span class="hint">obetald</span>' : ""}${b.kommentar ? `<br><span class="kommentar">💬 ${esc(b.kommentar)}</span>` : ""}</td>` : "";
      return `<tr class="${i === 0 ? "ny-pase" : ""}${over ? " over" : ""}"${over ? ' title="Beställt fler än lagret"' : ""}>${forsta}<td>${esc(artikel(v.artikel_id).namn)}</td><td>${esc(v.motiv)}${over ? ' <b class="over">saknas i lager</b>' : ""}</td><td class="num">${n}</td></tr>`;
    }).join("")).join("");
    return `<section class="block"><div class="block-head"><h2>${esc(g.barn)}${barnMark(g.barn)}</h2>
        <span class="hint">${g.ordrar.length} ${g.ordrar.length === 1 ? "påse" : "påsar"}</span></div>
      <table class="grid packlista"><thead><tr><th>Påse</th><th>Vara</th><th>Motiv</th><th class="num">Antal</th></tr></thead><tbody>${rader}</tbody></table>
      </section>`;
  }).join("");
  return `<div class="filter"><label class="radio"><input type="checkbox" id="medobetalda"${medObetalda ? " checked" : ""}> Ta med obetalda beställningar</label>
    <button class="btn small" type="button" data-a="skrivut">Skriv ut</button></div>
    ${block || '<p class="hint">Inget att packa just nu. Betalda beställningar som inte är lämnade hamnar här.</p>'}`;
}

// ---------------------------------------------------------------------------
// Lager och priser
// ---------------------------------------------------------------------------
function vyLager() {
  const bestallt = {};
  ordrar.filter(b => st(b) !== "avbruten").forEach(b => b.bestallning_rad.forEach(r => { bestallt[r.variant_id] = (bestallt[r.variant_id] || 0) + r.antal; }));
  const artiklar = sorterade(katalog.artiklar).map(a => {
    const rader = sorterade(katalog.varianter.filter(v => v.artikel_id === a.id)).map(v => `<tr${katalog.kvar[v.id] < 0 ? ' class="over"' : ""}>
        <td>${v.motiv ? `<input type="text" value="${esc(v.motiv)}" data-variant="${esc(v.id)}" data-falt="motiv" aria-label="Motiv">` : '<span class="hint">(inget motiv)</span>'}</td>
        <td class="num"><input type="number" min="0" value="${v.antal_totalt}" data-variant="${esc(v.id)}" data-falt="antal_totalt" aria-label="Totalt ${esc(v.motiv)}"></td>
        <td class="num">${bestallt[v.id] || 0}</td>
        <td class="num">${katalog.kvar[v.id] < 0 ? `<b class="over" title="Beställt ${-katalog.kvar[v.id]} fler än lagret">${katalog.kvar[v.id]}</b>` : `<b>${katalog.kvar[v.id]}</b>`}</td>
        <td><label class="radio"><input type="checkbox" data-variant="${esc(v.id)}" data-falt="synlig"${v.synlig ? " checked" : ""}> Visas</label></td></tr>`).join("");
    return `<section class="block"><div class="block-head">
        <h2>${esc(a.namn)}</h2><span class="hint">${esc(pristext(katalog.nivaer.filter(n => n.prisgrupp === a.prisgrupp)))}</span>
        <label class="radio" style="margin-left:auto" title="Köparen ser inte lagret och kan beställa fler än som finns. Slå av när lagret ska säljas slut."><input type="checkbox" data-artikel="${esc(a.id)}" data-falt="efterbestallning"${a.efterbestallning ? " checked" : ""}> Går att beställa fler än lagret</label>
        <label class="radio"><input type="checkbox" data-artikel="${esc(a.id)}" data-falt="synlig"${a.synlig ? " checked" : ""}> Visas på sidan</label></div>
      <div class="form" style="padding-bottom:0">
        <div class="field"><label>Namn</label><input type="text" value="${esc(a.namn)}" data-artikel="${esc(a.id)}" data-falt="namn"></div>
        <div class="field"><label>Beskrivning</label><input type="text" value="${esc(a.beskrivning)}" data-artikel="${esc(a.id)}" data-falt="beskrivning" style="max-width:none"></div></div>
      <table class="grid"><thead><tr><th>Motiv</th><th class="num">Totalt</th><th class="num">Beställt</th><th class="num">Kvar</th><th></th></tr></thead><tbody>${rader}</tbody></table>
      <div class="form"><div class="row-in"><input type="text" placeholder="Nytt motiv" data-nyttmotiv="${esc(a.id)}" style="min-height:32px;padding:3px 8px;border:1px solid var(--line);border-radius:4px">
        <button class="btn small" type="button" data-a="nyttmotiv" data-artikel="${esc(a.id)}">Lägg till motiv</button></div></div></section>`;
  }).join("");
  const priser = katalog.grupper.map(g => {
    const nivaer = katalog.nivaer.filter(n => n.prisgrupp === g.id).sort((a, b) => a.antal - b.antal);
    const medlemmar = katalog.artiklar.filter(a => a.prisgrupp === g.id).map(a => a.namn).join(", ");
    return `<tr data-grupp="${esc(g.id)}"><td><b>${esc(g.namn)}</b><br><span class="hint">${esc(medlemmar)}</span></td>
      <td><input type="text" value="${esc(nivaer.map(n => `${n.antal}:${n.pris_ore / 100}`).join(" "))}" data-nivaer="${esc(g.id)}" aria-label="Prisnivåer ${esc(g.namn)}" style="width:220px"></td>
      <td>${esc(pristext(nivaer))}</td></tr>`;
  }).join("");
  return `<p class="msg info">Ändringar sparas direkt när du lämnar fältet. <b>Totalt</b> är hur många som finns totalt, inklusive det som redan är beställt. <b>Kvar</b> är det som inte är beställt; rött betyder att det är beställt fler än som finns. Köparna ser bara lagret för artiklar där <i>Går att beställa fler än lagret</i> är avslaget.</p>
    ${artiklar}
    <section class="block"><div class="block-head"><h2>Priser</h2><p class="note">Skriv antal:pris i kronor, separerat med mellanslag. "1:45 3:120" betyder 45 kr styck eller 3 för 120 kr. Utan "1:" går det bara att köpa i de antal som anges, som glasunderlägg "6:180". Ändringar gäller nya beställningar.</p></div>
    <table class="grid"><thead><tr><th>Prisgrupp</th><th>Nivåer</th><th>Visas som</th></tr></thead><tbody>${priser}</tbody></table></section>`;
}

// ---------------------------------------------------------------------------
// Barn
// ---------------------------------------------------------------------------
function vyBarn() {
  const barn = new Map();
  const lagg = (namn, forälder, order) => {
    const k = normNamn(namn);
    if (!k) return;
    if (!barn.has(k)) barn.set(k, { namn: namn.trim(), varianter: new Set(), foraldrar: new Set(), ordrar: 0, betalt: 0 });
    const b = barn.get(k);
    b.varianter.add(namn.trim());
    if (forälder) b.foraldrar.add(forälder);
    if (order) { b.ordrar++; if (BETALD.includes(order.status)) b.betalt += order.summa_ore; }
  };
  profiler.forEach(p => (p.barn || []).forEach(n => lagg(n, p.namn, false)));
  ordrar.filter(b => st(b) !== "avbruten").forEach(b => lagg(b.barn, b.profil?.namn, b));
  const rader = [...barn.entries()].sort((a, b) => a[0].localeCompare(b[0], "sv")).map(([k, b]) => {
    const a = avstamning.find(x => x.namn_norm === k);
    const status = a ? a.status : "";
    return `<tr><td><b>${esc(b.namn)}</b>${b.varianter.size > 1 ? `<br><span class="hint">Även skrivet: ${esc([...b.varianter].filter(x => x !== b.namn).join(", "))}</span>` : ""}</td>
      <td>${esc([...b.foraldrar].join(", "))}</td><td class="num">${b.ordrar}</td><td class="num">${kr(b.betalt)}</td>
      <td><select data-avst="${esc(k)}" aria-label="Avstämning ${esc(b.namn)}">
        <option value=""${!status ? " selected" : ""}>Ej kollat</option><option value="ok"${status === "ok" ? " selected" : ""}>Finns i klassen</option>
        <option value="oklart"${status === "oklart" ? " selected" : ""}>Oklart, maila</option></select></td>
      <td><input type="text" value="${esc(a?.anteckning || "")}" data-avstnot="${esc(k)}" placeholder="Anteckning" aria-label="Anteckning ${esc(b.namn)}"></td></tr>`;
  }).join("");
  return `<p class="msg info">Barnnamnen som köparna skrivit, ihopslagna när bara stora och små bokstäver eller mellanslag skiljer. Stäm av mot klasslistan. Det här syns bara för dig.</p>
    <div class="block scroll"><table class="grid"><thead><tr><th>Barn</th><th>Köpare</th><th class="num">Ordrar</th><th class="num">Sålt, betalt</th><th>Avstämning</th><th>Anteckning</th></tr></thead>
    <tbody>${rader || '<tr><td colspan="6" class="hint">Inga barn än.</td></tr>'}</tbody></table></div>`;
}

// Varning överst på alla flikar när något är beställt i fler exemplar än som finns.
function overVarning() {
  const over = katalog.varianter.filter(v => katalog.kvar[v.id] < 0);
  if (!over.length) return "";
  const namn = v => artikel(v.artikel_id).namn + (v.motiv ? ", " + v.motiv : "");
  return `<p class="msg bad"><b>Beställt fler än lagret:</b> ${over.map(v => `${esc(namn(v))} (${-katalog.kvar[v.id]} st till)`).join(" · ")}. Se fliken Lager och priser.</p>`;
}

// ---------------------------------------------------------------------------
function render() {
  const flikar = { ordrar: "Ordrar", packlista: "Packlista", lager: "Lager och priser", barn: "Barn" };
  const fokus = document.activeElement?.id;
  view.innerHTML = `<div class="tabs" role="tablist">${Object.entries(flikar).map(([k, t]) => `<button type="button" role="tab" data-a="flik" data-f="${k}" aria-selected="${flik === k}">${t}</button>`).join("")}
      <button class="btn small" type="button" data-a="ladda" style="margin-left:auto">Uppdatera</button></div>`
    + overVarning()
    + { ordrar: vyOrdrar, packlista: vyPacklista, lager: vyLager, barn: vyBarn }[flik]();
  if (fokus === "sok") { const s = document.getElementById("sok"); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
}

function loginVy(fel) {
  view.innerHTML = `<section class="block"><div class="block-head"><h2>Logga in</h2></div>
    ${fel ? `<p class="msg bad" style="margin:10px">${esc(fel)}</p>` : ""}
    <form class="form" id="loginform">
      ${!login.skickad
        ? `<div class="field"><label for="epost">E-postadress</label><input id="epost" type="email" autocomplete="email" required value="${esc(login.epost)}"></div><div><button class="btn primary">Skicka kod</button></div>`
        : `<p>Koden är skickad till <b>${esc(login.epost)}</b>.${DEMO ? ` Demoläge: koden är ${DEMOKOD}.` : ""}</p><div class="field"><label for="kod">Kod</label><input id="kod" class="kod" type="text" inputmode="numeric" autocomplete="one-time-code" required></div><div><button class="btn primary">Logga in</button></div>`}
      ${login.fel ? `<p class="err">${esc(login.fel)}</p>` : ""}</form></section>`;
}

async function sparaFalt(el) {
  try {
    if (el.dataset.variant) {
      const f = el.dataset.falt;
      const varde = f === "synlig" ? el.checked : f === "antal_totalt" ? parseInt(el.value, 10) : el.value.trim();
      if (f === "antal_totalt" && !(varde >= 0)) throw new Error("Skriv ett antal, 0 eller mer.");
      await api.admin.sparaVariant(el.dataset.variant, { [f]: varde });
    } else if (el.dataset.artikel) {
      const f = el.dataset.falt;
      await api.admin.sparaArtikel(el.dataset.artikel, { [f]: el.type === "checkbox" ? el.checked : el.value.trim() });
    } else if (el.dataset.nivaer) {
      const delar = el.value.trim().split(/\s+/).filter(Boolean);
      const nivaer = delar.map(d => {
        const m = d.match(/^(\d+):(\d+(?:[.,]\d{1,2})?)$/);
        if (!m) throw new Error(`Förstår inte "${d}". Skriv till exempel 1:45 3:120.`);
        return { antal: +m[1], pris_ore: Math.round(parseFloat(m[2].replace(",", ".")) * 100) };
      });
      if (!nivaer.length) throw new Error("Prisgruppen behöver minst en nivå.");
      if (new Set(nivaer.map(n => n.antal)).size !== nivaer.length) throw new Error("Samma antal står två gånger.");
      await api.admin.sparaNivaer(el.dataset.nivaer, nivaer);
    } else if (el.dataset.avst != null || el.dataset.avstnot != null) {
      const k = el.dataset.avst ?? el.dataset.avstnot;
      const status = view.querySelector(`[data-avst="${CSS.escape(k)}"]`).value;
      const anteckning = view.querySelector(`[data-avstnot="${CSS.escape(k)}"]`).value.trim();
      if (!status && !anteckning) await api.admin.taBortAvstamning(k);
      else await api.admin.sparaAvstamning({ namn_norm: k, status: status || "oklart", anteckning });
    } else return;
    toast("Sparat.");
    await ladda();
    render();
  } catch (e) { toast(e.message, true); await ladda(); render(); }
}

view.addEventListener("change", e => {
  const el = e.target;
  if (el.id === "medobetalda") { medObetalda = el.checked; render(); return; }
  if (el.dataset.variant || el.dataset.artikel || el.dataset.nivaer || el.dataset.avst != null || el.dataset.avstnot != null) sparaFalt(el);
});
view.addEventListener("input", e => { if (e.target.id === "sok") { sok = e.target.value; render(); } });

view.addEventListener("click", async e => {
  const el = e.target.closest("[data-a]");
  if (!el) return;
  const a = el.dataset.a;
  try {
    if (a === "flik") { flik = el.dataset.f; render(); }
    else if (a === "filter") { filter = el.dataset.f; render(); }
    else if (a === "ladda") { await ladda(); render(); toast("Uppdaterat."); }
    else if (a === "skrivut") window.print();
    else if (a === "slapp") {
      const l = slappbara();
      if (!bekraftat(el, `Släpp ${l.length} st? Tryck igen`)) return;
      el.disabled = true;
      try {
        const slappta = await api.admin.slappObetalda(SLAPP_MIN);
        await ladda(); render();
        toast(`${slappta.length} ${slappta.length === 1 ? "beställning släppt" : "beställningar släppta"}. De finns under Avbrutna.`);
      } catch (e) { el.disabled = false; toast(e.message, true); }
    }
    else if (a === "status") {
      const b = ordrar.find(x => x.id === el.dataset.id);
      if (el.dataset.s === "avbruten" && !bekraftat(el, "Säker?")) return;
      el.disabled = true;
      await api.admin.sattStatus(el.dataset.id, el.dataset.s);
      // Framåt till betald eller lämnad: mejla köparen (inte när man ångrar bakåt).
      const typ = el.dataset.s === "betald" && !BETALD.includes(b.status) ? "betald"
        : el.dataset.s === "hamtad" && b.status === "betald" ? "lamnad" : "";
      const mejlat = typ ? await meddela(b, typ) : "";
      await ladda(); render();
      toast(`${b.ordernummer}: ${STATUS[el.dataset.s].text.toLowerCase()}. ${mejlat}`);
    } else if (a === "mejl") {
      const b = ordrar.find(x => x.id === el.dataset.id);
      el.disabled = true;
      const mejlat = await meddela(b, el.dataset.typ);
      await ladda(); render();
      if (mejlat) toast(mejlat);
    } else if (a === "nyttmotiv") {
      const inp = view.querySelector(`[data-nyttmotiv="${CSS.escape(el.dataset.artikel)}"]`);
      const motiv = inp.value.trim();
      if (!motiv) { inp.focus(); return; }
      const max = Math.max(0, ...katalog.varianter.filter(v => v.artikel_id === el.dataset.artikel).map(v => v.sortering));
      await api.admin.nyVariant({ artikel_id: el.dataset.artikel, motiv, antal_totalt: 0, sortering: max + 1 });
      await ladda(); render(); toast("Motivet är tillagt med 0 st. Fyll i antalet.");
    }
  } catch (err) { toast(err.message, true); await ladda(); render(); }
});

view.addEventListener("submit", async e => {
  if (e.target.id !== "loginform") return;
  e.preventDefault();
  login.fel = "";
  try {
    if (!login.skickad) { login.epost = document.getElementById("epost").value.trim(); await api.skickaKod(login.epost); login.skickad = true; }
    else { await api.verifieraKod(login.epost, document.getElementById("kod").value.trim()); login.skickad = false; await startInloggad(); return; }
  } catch (err) { login.fel = err.message; }
  loginVy();
});

document.getElementById("loggaut").addEventListener("click", async e => { e.preventDefault(); await api.loggaUt(); location.reload(); });

async function startInloggad() {
  const s = await api.session();
  if (!s) { loginVy(); return; }
  document.getElementById("loggaut").hidden = false;
  if (!(await api.arAdmin())) {
    loginVy(`${s.epost} är inte admin. Lägg till kontot i tabellen admin i Supabase (se README).`);
    return;
  }
  await ladda();
  render();
}

async function start() {
  api = await skapaApi();
  if (DEMO) {
    const d = document.getElementById("demo");
    d.hidden = false;
    d.innerHTML = `<div class="wrap">Demoläge: alla som loggar in är admin. Ordrarna från Eva, Omar och Lisa är påhittade. <button class="btn small" type="button" id="aterstall">Återställ demon</button></div>`;
    document.getElementById("aterstall").addEventListener("click", async () => { await api.admin.aterstallDemo(); location.reload(); });
  } else if (CONFIG.miljo === "test") {
    const d = document.getElementById("demo");
    d.hidden = false;
    d.innerHTML = `<div class="wrap">Testversion med en egen testdatabas. Mejl går bara till testadresser och är märkta [TEST].</div>`;
  }
  document.getElementById("version").textContent = versionText() + (CONFIG.miljo && CONFIG.miljo !== "produktion" ? " · " + CONFIG.miljo : "");
  await startInloggad();
}

start().catch(e => { view.innerHTML = `<p class="msg bad">${esc(e.message)}</p>`; });
