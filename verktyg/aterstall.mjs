// Gör om en backupfil (från verktyg/backup.py eller verktyg/backup.sql) till SQL som lägger
// tillbaka exakt den datan i databasen.
//
//   node verktyg/aterstall.mjs julsaker-6c-prod-2026-12-07_1624.json > aterstall.sql
//
// SQL:en körs i en transaktion: antingen kommer allt tillbaka, eller ingenting ändras. Den tömmer
// bara de tabeller som finns i filen och fyller dem sedan med filens rader. backup.py saknar
// admin och installning, så de lämnas orörda. Profiler pekar på inloggningskonton (auth.users);
// saknas ett konto avbryts hela återställningen med ett fel i stället för att något blir halvt.
// Prova alltid först med verktyg/provaterstall.mjs, som återställer i en tom databas och jämför.
import { readFileSync } from "node:fs";

// Ordningen när tabellerna fylls: de som andra pekar på först. Töms i omvänd ordning.
export const ORDNING = ["prisgrupp", "prisniva", "artikel", "variant", "profil", "admin", "installning",
  "bestallning", "bestallning_rad", "barn_avstamning"];

export function aterstallSql(fil) {
  const backup = fil.backup || fil;  // svaret från backup.sql har ett yttre "backup"
  const tabeller = backup.tabeller || {};
  const okanda = Object.keys(tabeller).filter(t => !ORDNING.includes(t));
  if (okanda.length) throw new Error("Okända tabeller i filen: " + okanda.join(", "));
  const med = ORDNING.filter(t => Array.isArray(tabeller[t]));
  // En dollar-citering som inte finns i datan.
  const text = JSON.stringify(tabeller);
  let tagg = "bk";
  while (text.includes(`$${tagg}$`)) tagg += "x";

  const rader = [`-- Återställning från backup tagen ${backup.tagen || "okänt när"} (${backup.kalla || "okänd källa"}).`, "begin;"];
  for (const t of [...med].reverse()) rader.push(`delete from ${t};`);
  for (const t of med) {
    const data = tabeller[t];
    if (!data.length) continue;
    // Kolumnerna som finns i filen. En kolumn som har tillkommit senare får sitt standardvärde.
    const kolumner = [...new Set(data.flatMap(r => Object.keys(r)))].map(k => `"${k.replace(/"/g, '""')}"`).join(", ");
    rader.push(`insert into ${t} (${kolumner}) select ${kolumner} from json_populate_recordset(null::${t}, $${tagg}$${JSON.stringify(data)}$${tagg}$::json);`);
  }
  rader.push("commit;");
  return rader.join("\n") + "\n";
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const fil = process.argv[2];
  if (!fil) { console.error("Ange backupfilen: node verktyg/aterstall.mjs <fil.json>"); process.exit(1); }
  process.stdout.write(aterstallSql(JSON.parse(readFileSync(fil, "utf8"))));
}
