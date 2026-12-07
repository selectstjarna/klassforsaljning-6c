// Små hjälpfunktioner som både föräldrasidan och adminsidan använder.
export { kr } from "./pricing.js";
import { VERSION } from "./version.js";

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const dtf = new Intl.DateTimeFormat("sv-SE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const datum = t => t ? dtf.format(new Date(t)) : "";

// En ny beställning håller varorna i så här många minuter. Har köparen inte anmält betalningen
// till dess släpps de. Samma tid står i supabase/migrations (reserverar).
export const RESERVATION_MIN = 60;
export const reservationSlut = b => new Date(new Date(b.skapad).getTime() + RESERVATION_MIN * 60e3);
export const utgangen = b => b.status === "ny" && reservationSlut(b) <= new Date();
// Status att visa: en ny beställning vars reservation gått ut visas som "utgangen".
export const visadStatus = b => (utgangen(b) ? "utgangen" : b.status);

// text: på adminsidan. kund: för köparen, om det ska stå något annat (vad som händer just nu).
export const STATUS = {
  ny: { text: "Väntar på betalning", klass: "warn" },
  utgangen: { text: "Reservationen har gått ut", klass: "off" },
  anmald: { text: "Betalning anmäld", kund: "Betalningen stäms av", klass: "done" },
  betald: { text: "Betald", kund: "Boka hämtning", klass: "good" },
  hamtad: { text: "Hämtad", klass: "good" },
  avbruten: { text: "Avbruten", klass: "off" },
};
// Svensk tid oavsett vilken tidszon webbläsaren har.
const sthlmf = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
export const sthlmDelar = t => {
  const p = Object.fromEntries(sthlmf.formatToParts(new Date(t)).map(x => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour };
};
// Tidpunkten för klockslaget h:00 svensk tid en viss dag.
export const sthlmTid = (y, m, d, h) => {
  const gissning = Date.UTC(y, m - 1, d, h);
  const p = sthlmDelar(gissning);
  return new Date(gissning - (Date.UTC(p.y, p.m - 1, p.d, p.h) - gissning));
};

// Bokad hämtningstid: hamttid är början på ett fönster om en timme. "tis 9 dec kl 19–20".
const dagf = new Intl.DateTimeFormat("sv-SE", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Stockholm" });
const timf = new Intl.DateTimeFormat("sv-SE", { hour: "numeric", timeZone: "Europe/Stockholm" });
export const hamtText = t => {
  const d = new Date(t);
  return `${dagf.format(d).replace(".", "")} kl ${timf.format(d)}–${timf.format(new Date(d.getTime() + 3600e3))}`;
};

// Tar en status eller en beställning. kund = texten köparen ser.
export const statusPill = (st, { kund = false } = {}) => {
  const k = typeof st === "string" ? st : visadStatus(st);
  let text = (kund && STATUS[k].kund) || STATUS[k].text, klass = STATUS[k].klass;
  // Betald: köparen ser om hämtningen är bokad eller om hen behöver boka.
  if (kund && k === "betald") st.hamttid ? (text = "Hämtas " + hamtText(st.hamttid).replace(" kl ", " ")) : (klass = "warn");
  return `<span class="pill ${klass}">${esc(text)}</span>`;
};

export const normNamn = s => String(s || "").trim().replace(/\s+/g, " ").toLowerCase();

// Tillfälliga bilder: en färgad ruta per artikel med motivets initialer.
const FARG = {
  ljusa: ["#EAD7B0", "#5B4325", "LJUS"], morka: ["#5A3E28", "#F3E6CF", "MÖRK"], kakformar: ["#C8553D", "#FFF4E8", "FORM"],
  "coasters-runda": ["#D8BE8E", "#3B2A16", "RUND"], "coasters-tak": ["#B98F5A", "#FFF8EC", "TAK"], etiketter: ["#FFFFFF", "#9B1C1C", "ETIKETT"], elefantstjarnor: ["#8C8C8C", "#FFFFFF", "STJÄRNA"], julstjarna: ["#B31B1B", "#FFFFFF", "STJÄRNA"],
  band: ["#C41E3A", "#FFFFFF", "LUCIA"],
};
export function platshallare(artikelId, motiv) {
  const [bg, fg, etikett] = FARG[artikelId] || ["#DDD", "#333", artikelId.toUpperCase().slice(0, 6)];
  const init = (motiv || "").replace(/S:t /, "").split(/[\s-]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase() || "★";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="6" fill="${bg}" stroke="#0002"/>`
    + `<text x="32" y="36" font-family="sans-serif" font-size="22" font-weight="700" fill="${fg}" text-anchor="middle">${esc(init)}</text>`
    + `<text x="32" y="55" font-family="sans-serif" font-size="9" fill="${fg}" text-anchor="middle" opacity=".85">${esc(etikett)}</text></svg>`;
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}
// Stor platshållare för korten på startsidan, tills det finns foton.
export function kortPlatshallare(a) {
  const [bg, fg] = FARG[a.id] || ["#DDD", "#333"];
  const ord = a.namn.split(" ");
  const rader = ord.length > 1 ? [ord.slice(0, Math.ceil(ord.length / 2)).join(" "), ord.slice(Math.ceil(ord.length / 2)).join(" ")] : [a.namn];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="${bg}"/>`
    + rader.map((r, i) => `<text x="200" y="${150 + (i - (rader.length - 1) / 2) * 40}" font-family="sans-serif" font-size="32" font-weight="700" fill="${fg}" text-anchor="middle" dominant-baseline="middle">${esc(r)}</text>`).join("")
    + `<text x="200" y="270" font-family="sans-serif" font-size="15" fill="${fg}" text-anchor="middle" opacity=".7">Foto kommer</text></svg>`;
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

export const bild = (artikel, variant) => (variant && variant.bild) || artikel.bild || platshallare(artikel.id, variant && variant.motiv);

// Kort text för varorna i en beställning: "2 Ljusa hängen Stadsbiblioteket, 6 Runda glasunderlägg Koppartälten"
export function varuText(katalog, rader) {
  return rader.map(r => {
    const v = katalog.varianter.find(x => x.id === r.variant_id);
    if (!v) return `${r.antal} okänd vara`;
    const a = katalog.artiklar.find(x => x.id === v.artikel_id);
    return `${r.antal} ${a.namn}${v.motiv ? " " + v.motiv : ""}`;
  }).join(", ");
}

export function toast(msg, fel) {
  let t = document.getElementById("toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; t.setAttribute("role", "status"); document.body.append(t); }
  t.textContent = msg;
  t.className = "show" + (fel ? " fel" : "");
  clearTimeout(t._timer);
  t._timer = setTimeout(() => { t.className = ""; }, fel ? 6000 : 3000);
}

// Bekräftelse utan webbläsarens confirm(): första klicket ändrar knappens text, andra klicket utför.
export function bekraftat(knapp, fraga) {
  if (knapp.dataset.armad) return true;
  knapp.dataset.armad = "1";
  knapp.dataset.text = knapp.textContent;
  knapp.textContent = fraga;
  setTimeout(() => { if (knapp.isConnected) { delete knapp.dataset.armad; knapp.textContent = knapp.dataset.text; } }, 4000);
  return false;
}


// Kort versionstext, till exempel "Version 3f9a2c1 · 7 dec 14:05".
export function versionText() {
  if (VERSION.commit === "lokal") return "Version: lokal";
  const tid = VERSION.byggd ? " · byggd " + VERSION.byggd : "";
  return `Version ${VERSION.commit}${tid}`;
}
