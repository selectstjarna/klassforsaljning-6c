// Swish-länk och QR-kod med mottagare, belopp och meddelande ifyllda och låsta.
// Formatet är Swish egen länk (app.swish.nu). Samma adress fungerar som QR-kod
// och som knapp på mobilen, där den öppnar Swish-appen.
import { CONFIG } from "./config.js";
import qrcode from "../vendor/qrcode.mjs";

export const swishMeddelande = nr => `Julsaker ${CONFIG.klass} order ${nr}`;

export function swishLank(nr, summaOre) {
  const p = new URLSearchParams({
    sw: CONFIG.swishNummer || "0700000000",
    amt: String(summaOre / 100),
    cur: "SEK",
    msg: swishMeddelande(nr),
    src: "qr",
  });
  return "https://app.swish.nu/1/p/sw/?" + p.toString().replace(/\+/g, "%20");
}

export function swishQrSvg(nr, summaOre) {
  const qr = qrcode(0, "M");
  qr.addData(swishLank(nr, summaOre));
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true, alt: "Swish-QR för order " + nr });
}

export function snyggtNummer(nr) {
  const d = String(nr || "").replace(/\D/g, "");
  return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)} ${d.slice(6, 8)} ${d.slice(8)}` : d;
}
