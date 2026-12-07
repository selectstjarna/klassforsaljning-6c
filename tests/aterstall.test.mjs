// Backup och återställning: lägg beställningar med de riktiga funktionerna, exportera med
// verktyg/backup.sql, återställ i en tom databas med verktyg/aterstall.mjs och jämför allt.
import { tomDatabas, exportera, jamfor, prova } from "../verktyg/provaterstall.mjs";
import { aterstallSql } from "../verktyg/aterstall.mjs";

let fel = 0;
const ok = (cond, msg) => { console.log((cond ? "OK   " : "FEL  ") + msg); if (!cond) fel++; };
const U = { joel: "00000000-0000-0000-0000-000000000001", anna: "00000000-0000-0000-0000-000000000002" };

const db = await tomDatabas();
await db.exec(`insert into auth.users values ('${U.joel}','joel@x.se'),('${U.anna}','anna@x.se');
  insert into admin values ('${U.joel}');
  insert into installning values ('hamtadress', 'Testgatan 1') on conflict (nyckel) do update set varde = excluded.varde;
  insert into profil (user_id, namn, epost, barn) values ('${U.anna}', 'Anna O''Brien 🎄', 'anna@x.se', '{"Maja","Åke"}'),
    ('${U.joel}', 'Joel', 'joel@x.se', '{}');
  insert into barn_avstamning values ('maja', 'ok', 'Kollat $bk$ mot listan');`);
async function som(vem, sql, p = []) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${U[vem]}', false);`);
  try { return await db.query(sql, p); } finally { await db.exec("reset role"); }
}
const b1 = (await som("anna", "select * from lagg_bestallning('Maja', $1::jsonb, $2)", [JSON.stringify([{ variant_id: "elefantstjarna", antal: 1 }, { variant_id: "ljusa-karlbergs-slott", antal: 3 }]), 'Med "citat" och \\ snedstreck'])).rows[0];
const b2 = (await som("anna", "select * from lagg_bestallning('Åke', $1::jsonb)", [JSON.stringify([{ variant_id: "etiketter", antal: 2 }])])).rows[0];
await som("joel", "select satt_status($1, 'betald')", [b1.id]);
await som("joel", "select satt_status($1, 'hamtad')", [b1.id]);
await db.exec(`update bestallning set mejl_betald = now(), mejl_lamnad = now() where id = '${b1.id}'; update variant set antal_totalt = 7 where id = 'etiketter';`);
ok(b1 && b2, "två beställningar lagda med de riktiga funktionerna");

const backup = await exportera(db);
ok(backup.tabeller.bestallning.length === 2 && backup.tabeller.bestallning_rad.length === 3, "exporten har beställningarna och raderna");

// Hela filen (som från backup.sql) i en tom databas.
let r = await prova(backup);
ok(r.fel.length === 0, "allt kommer tillbaka exakt likadant: " + r.fel.slice(0, 3).join("; "));

// Som från backup.py: utan admin och installning. De ska lämnas orörda.
const utan = { ...backup, tabeller: { ...backup.tabeller } };
delete utan.tabeller.admin; delete utan.tabeller.installning;
ok(!/admin|installning/.test(aterstallSql(utan).replace(/^--.*$/m, "")), "en fil utan admin och installning rör inte de tabellerna");
await db.exec("delete from bestallning_rad; delete from bestallning; update variant set antal_totalt = 0;");
await db.exec(aterstallSql(utan));
const efter = await exportera(db);
ok(jamfor(utan, efter).fel.length === 0, "återställning i samma databas efter att ordrarna raderats");
ok(efter.tabeller.admin.length === 1 && efter.tabeller.installning.length === 1, "admin och hämtadressen är kvar");

// Jämförelsen ska märka en ändring.
const andrad = JSON.parse(JSON.stringify(backup));
andrad.tabeller.variant.find(v => v.id === "etiketter").antal_totalt = 8;
ok(jamfor(andrad, backup).fel.length > 0, "jämförelsen upptäcker ett ändrat lagersaldo");

// Saknas ett inloggningskonto avbryts allt och inget ändras.
const db2 = await tomDatabas();
let felet = "";
try { await db2.exec(aterstallSql(backup)); } catch (e) { felet = e.message; }
await db2.exec("rollback").catch(() => {});
ok(/foreign key|violates/i.test(felet), "utan inloggningskonton avbryts återställningen: " + felet.slice(0, 80));
ok((await db2.query("select count(*)::int n from variant")).rows[0].n === 50, "och startdatan är orörd");

console.log(fel ? `\n${fel} fel` : "\nAllt gick igenom");
process.exit(fel ? 1 : 0);
