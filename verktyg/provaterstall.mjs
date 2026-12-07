// Provar att en backupfil går att återställa: bygger en tom databas med alla migreringar (PGlite,
// samma som testerna), kör återställningen från filen två gånger, läser ut all data igen med
// verktyg/backup.sql och jämför med filen rad för rad. Rör inte Supabase.
//
//   node verktyg/provaterstall.mjs julsaker-6c-prod-2026-12-07_1624.json
//
// Skriver ut antal rader per tabell och OK, eller exakt vilka rader som skiljer.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { aterstallSql } from "./aterstall.mjs";

const ROT = new URL("..", import.meta.url).pathname;

export async function tomDatabas() {
  const db = new PGlite();
  await db.exec(`
    set timezone = 'UTC';
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as
      $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  `);
  const mapp = ROT + "supabase/migrations";
  for (const f of readdirSync(mapp).filter(f => f.endsWith(".sql")).sort()) await db.exec(readFileSync(`${mapp}/${f}`, "utf8"));
  return db;
}

export async function exportera(db) {
  const sql = readFileSync(ROT + "verktyg/backup.sql", "utf8");
  return (await db.query(sql)).rows[0].backup;
}

// Jämför filens tabeller med databasens. Bara kolumner som finns i filen jämförs.
export function jamfor(fil, db) {
  const fel = [], antal = {};
  for (const [t, rader] of Object.entries(fil.tabeller)) {
    const kol = [...new Set(rader.flatMap(r => Object.keys(r)))].sort();
    const nyckel = r => JSON.stringify(kol.map(k => r[k] ?? null));
    const a = rader.map(nyckel).sort(), b = (db.tabeller[t] || []).map(nyckel).sort();
    antal[t] = rader.length;
    if (a.length !== b.length) fel.push(`${t}: ${a.length} rader i filen, ${b.length} efter återställningen`);
    const bs = new Set(b);
    for (const r of a) if (!bs.has(r)) fel.push(`${t}: raden finns inte efter återställningen: ${r.slice(0, 200)}`);
  }
  return { fel, antal };
}

export async function prova(fil) {
  const backup = fil.backup || fil;
  const db = await tomDatabas();
  // Inloggningskontona finns inte i backupen (de ligger i Supabase auth). Skapa attrapper.
  const anv = new Set([...(backup.tabeller.profil || []), ...(backup.tabeller.admin || [])].map(r => r.user_id));
  for (const id of anv) await db.query("insert into auth.users (id) values ($1)", [id]);
  const sql = aterstallSql(backup);
  await db.exec(sql);
  await db.exec(sql);  // en andra gång ska ge samma resultat
  return jamfor(backup, await exportera(db));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const namn = process.argv[2];
  if (!namn) { console.error("Ange backupfilen: node verktyg/provaterstall.mjs <fil.json>"); process.exit(1); }
  const fil = JSON.parse(readFileSync(namn, "utf8"));
  const { fel, antal } = await prova(fil);
  console.log(`Backup tagen ${(fil.backup || fil).tagen}`);
  for (const [t, n] of Object.entries(antal)) console.log(`  ${t.padEnd(16)} ${n} rader`);
  if (fel.length) { console.log("\nSKILLNADER:"); fel.forEach(f => console.log("  " + f)); process.exit(1); }
  console.log("\nOK: allt kom tillbaka exakt likadant.");
}
