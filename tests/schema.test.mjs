// Kör migreringarna i supabase/migrations i ordning i PGlite (Postgres i Node), med en attrapp av
// Supabase auth, och testar priser, lager, betalflödet och radreglerna. Kör: npm install && npm test
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";

const db = new PGlite();
const mapp = process.argv[2] || "supabase/migrations";
const migreringar = readdirSync(mapp).filter(f => f.endsWith(".sql")).sort();
const schema = migreringar.map(f => readFileSync(`${mapp}/${f}`, "utf8")).join("\n");
let fel = 0;
const ok = (cond, msg) => { console.log((cond ? "OK   " : "FEL  ") + msg); if (!cond) fel++; };

await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on all functions in schema auth to anon, authenticated;
`);
await db.exec(schema);
ok((await db.query("select count(*)::int n from variant where bild is null")).rows[0].n === 0, "alla varianter har foto redan efter första körningen");
await db.exec(schema); // ska gå att köra två gånger
ok(true, `migreringarna (${migreringar.length} st) tål att köras två gånger`);
{
  const q = async sql => (await db.query(sql)).rows[0];
  ok((await q("select sum(antal_totalt)::int n from variant where artikel_id='morka'")).n === 68, "mörka hängen enligt inventeringen: 68");
  ok((await q("select sum(antal_totalt)::int n from variant where artikel_id like 'coasters%'")).n === 103, "coasters enligt inventeringen: 103");
  ok((await q("select sum(antal_totalt)::int n from variant where artikel_id='band'")).n === 13, "13 luciaband");
  ok((await q("select bild from prisgrupp where id = 'hangen'")).bild === "img/hangen-jamforelse.jpg", "jämförelsebild på hängena");
  ok((await q("select count(*)::int n from variant where bild is not null")).n === 50, "50 varianter har foto");
  ok((await q("select count(*)::int n from artikel where efterbestallning")).n === 5, "Vasastansmotiven (5 artiklar) går att efterbeställa");
  ok(!(await q("select efterbestallning e from artikel where id = 'etiketter'")).e, "etiketterna har lagerspärr");
  // Resten av testerna räknar med 100 av allt och med lagerspärr; efterbeställning testas för sig längre ned.
  await db.exec("update variant set antal_totalt = 100; update artikel set efterbestallning = false where true");
}

const U = { joel: "00000000-0000-0000-0000-000000000001", anna: "00000000-0000-0000-0000-000000000002", per: "00000000-0000-0000-0000-000000000003" };
await db.exec(`insert into auth.users values ('${U.joel}','joel@x.se'),('${U.anna}','anna@x.se'),('${U.per}','per@x.se');
  insert into admin values ('${U.joel}');`);

async function as(who, sql, params = []) {
  await db.exec("reset role");
  if (who === "anon") {
    await db.exec(`select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','',false); set role anon;`);
  } else {
    const email = who + "@x.se";
    await db.exec(`select set_config('request.jwt.claim.sub','${U[who]}',false), set_config('request.jwt.claims','{"email":"${email}"}',false); set role authenticated;`);
  }
  try { return { rows: (await db.query(sql, params)).rows }; }
  catch (e) { return { error: e.message }; }
  finally { await db.exec("reset role"); }
}
const err = r => r.error || "";

// Priser
const pris = async (g, n) => (await db.query("select gruppris($1,$2) p", [g, n])).rows[0].p;
ok(await pris("hangen", 1) === 4500, "1 hänge 45 kr");
ok(await pris("hangen", 3) === 12000, "3 hängen 120 kr");
ok(await pris("hangen", 4) === 16500, "4 hängen 165 kr");
ok(await pris("hangen", 6) === 24000, "6 hängen 240 kr");
ok(await pris("coasters", 1) === 3500, "1 glasunderlägg 35 kr");
ok(await pris("coasters", 4) === 12000, "4 glasunderlägg 120 kr");
ok(await pris("coasters", 5) === 15500, "5 glasunderlägg 120 + 35 = 155 kr");
ok(await pris("coasters", 6) === 19000, "6 glasunderlägg 120 + 70 = 190 kr (6 för 180 finns inte längre)");
ok(await pris("coasters", 8) === 24000, "8 glasunderlägg 2 × 120 = 240 kr");
ok(await pris("elefant", 1) === 4500, "stjärnhänge med elefant 45 kr");
ok(await pris("band", 1) === 1500, "luciaband 15 kr");
ok(await pris("kakformar", 3) === 12000, "3 kakformar 120 kr");
ok(await pris("etiketter", 2) === 13000, "två 10-pack etiketter 130 kr");

// Anonym läser sortiment och lager men inte ordrar
let r = await as("anon", "select count(*)::int n from variant");
ok(r.rows?.[0].n === 9 + 9 + 9 + 9 + 8 + 6, "anon ser alla varianter (" + (r.rows?.[0].n ?? r.error) + ")");
r = await as("anon", "select * from lager() where variant_id='ljusa-stadsbiblioteket'");
ok(r.rows?.[0]?.kvar === 100, "anon ser lagret");
r = await as("anon", "select * from bestallning");
ok(!!r.error, "anon kan inte läsa beställningar");
r = await as("anon", "select lagg_bestallning('Maja', '[]')");
ok(!!r.error, "anon kan inte beställa");

// Profil och beställning
r = await as("anna", "select lagg_bestallning('Maja', $1::jsonb)", [JSON.stringify([{ variant_id: "ljusa-stadsbiblioteket", antal: 1 }])]);
ok(/Konto/.test(err(r)), "kräver profil först: " + err(r));
r = await as("anna", "select * from spara_profil('Anna Ek', array['Maja Ek', ' '])");
ok(r.rows?.[0]?.epost === "anna@x.se" && r.rows[0].barn.length === 1, "profil sparad med e-post från inloggningen");
r = await as("anna", "select * from lagg_bestallning('Maja Ek', $1::jsonb)", [JSON.stringify([
  { variant_id: "ljusa-stadsbiblioteket", antal: 2 }, { variant_id: "kakformar-norra-tornen", antal: 2 }, { variant_id: "coasters-runda-koppartalten", antal: 4 }, { variant_id: "coasters-tak-koppartalten", antal: 2 }])]);
const o1 = r.rows?.[0];
ok(o1 && o1.summa_ore === 9000 + 9000 + 19000 && o1.rabatt_ore === 2000, "2 hängen + 2 kakformar blandas inte: 90 + 90 + 190 = 370 kr, rabatt 20 kr på glasunderläggen (" + (o1 ? o1.summa_ore + "/" + o1.rabatt_ore : r.error) + ")");
ok(/^[A-HJKMNP-Z2-9]{4}$/.test(o1?.ordernummer || ""), "ordernummer " + o1?.ordernummer);
// En prisgrupp som bara säljs i paket: tillfälligt bara 6-pack för glasunderläggen.
await db.exec("reset role; delete from prisniva where prisgrupp = 'coasters'; insert into prisniva values ('coasters', 6, 18000)");
r = await as("anna", "select * from lagg_bestallning('Maja Ek', $1::jsonb)", [JSON.stringify([{ variant_id: "coasters-runda-koppartalten", antal: 3 }, { variant_id: "coasters-tak-koppartalten", antal: 2 }])]);
ok(/Glasunderlägg går inte/.test(err(r)), "5 st nekas när bara 6-pack finns: " + err(r));
await db.exec("reset role; delete from prisniva where prisgrupp = 'coasters'; insert into prisniva (prisgrupp, antal, pris_ore) values ('coasters', 1, 3500), ('coasters', 4, 12000)");
r = await as("anna", "select * from lagg_bestallning('Maja Ek', $1::jsonb)", [JSON.stringify([{ variant_id: "ljusa-stadsbiblioteket", antal: 99 }])]);
ok(/bara 98 kvar/.test(err(r)), "överbeställning nekas: " + err(r));
await db.exec("reset role; update artikel set synlig = false where id = 'band'");
r = await as("anna", "select * from lagg_bestallning('Maja Ek', $1::jsonb)", [JSON.stringify([{ variant_id: "band-smalt", antal: 1 }])]);
ok(/säljs inte/.test(err(r)), "dold artikel nekas: " + err(r));

r = await as("anna", "select kvar from lager() where variant_id='ljusa-stadsbiblioteket'");
ok(r.rows?.[0]?.kvar === 98, "lagret minskade");

// Per ser inte Annas order
await as("per", "select spara_profil('Per', array['Olle'])");
r = await as("per", "select count(*)::int n from bestallning");
ok(r.rows?.[0].n === 0, "Per ser inte Annas beställning");
r = await as("per", "select count(*)::int n from profil");
ok(r.rows?.[0].n === 1, "Per ser bara sin egen profil");
r = await as("per", "select avbryt_bestallning($1)", [o1.id]);
ok(!!r.error, "Per kan inte avbryta Annas beställning");
r = await as("per", "select satt_status($1,'betald')", [o1.id]);
ok(/admin/.test(err(r)), "Per kan inte sätta status");
r = await as("per", "update variant set antal_totalt = 1 returning id");
ok(r.rows?.length === 0 || !!r.error, "Per kan inte ändra lagret");
r = await as("per", "insert into admin values ($1)", [U.per]);
ok(!!r.error, "Per kan inte göra sig till admin");

// Admin
r = await as("joel", "select count(*)::int n from bestallning");
ok(r.rows?.[0].n === 1, "Joel ser alla beställningar");
r = await as("joel", "select b.ordernummer, p.namn, p.epost from bestallning b join profil p using (user_id)");
ok(r.rows?.[0]?.epost === "anna@x.se", "Joel ser förälderns e-post");
r = await as("joel", "select status from satt_status($1,'betald')", [o1.id]);
ok(r.rows?.[0]?.status === "betald", "Joel markerar betald");
r = await as("anna", "select avbryt_bestallning($1)", [o1.id]);
ok(/redan avstämd/.test(err(r)), "Anna kan inte avbryta betald: " + err(r));
r = await as("joel", "select status from satt_status($1,'avbruten')", [o1.id]);
r = await as("anon", "select kvar from lager() where variant_id='ljusa-stadsbiblioteket'");
ok(r.rows?.[0]?.kvar === 100, "avbruten order ger tillbaka lagret");
r = await as("joel", "update variant set antal_totalt = 1 where id='ljusa-stadsbiblioteket' returning id");
ok(r.rows?.length === 1, "Joel ändrar lagret");
r = await as("joel", "select satt_status($1,'ny')", [o1.id]);
ok(/finns inte kvar/.test(err(r)), "återuppliva nekas när lagret är slut: " + err(r));
r = await as("joel", "insert into barn_avstamning values ('maja ek','ok','') returning *");
ok(r.rows?.length === 1, "Joel stämmer av barn");
r = await as("anna", "select * from barn_avstamning");
ok((r.rows?.length ?? 0) === 0, "Anna ser inte avstämningen");

// Samtidighet: två beställningar på sista varan
await db.exec("reset role; update variant set antal_totalt = 2 where id='morka-norra-tornen'");
const a = await as("anna", "select ordernummer from lagg_bestallning('Maja Ek', $1::jsonb)", [JSON.stringify([{ variant_id: "morka-norra-tornen", antal: 2 }])]);
const b = await as("per", "select ordernummer from lagg_bestallning('Olle', $1::jsonb)", [JSON.stringify([{ variant_id: "morka-norra-tornen", antal: 1 }])]);
ok(!a.error && /bara 0 kvar/.test(err(b)), "sista varorna går bara till den första");
r = await as("per", "select barn from profil");
ok(JSON.stringify(r.rows?.[0]?.barn) === '["Olle"]', "nytt barnnamn läggs inte till vid misslyckad order");

// Betalflödet: anmäld betalning, reservation som går ut, betald, klar att hämta, hämtad
await db.exec("reset role; update variant set antal_totalt = 3 where id='ljusa-matteuskyrkan'");
const kvar = async id => (await db.query("select kvar from lager() where variant_id=$1", [id])).rows[0].kvar;
r = await as("anna", "select * from lagg_bestallning('Maja', $1::jsonb)", [JSON.stringify([{ variant_id: "ljusa-matteuskyrkan", antal: 2 }])]);
const o3 = r.rows[0];
ok(await kvar("ljusa-matteuskyrkan") === 1, "ny beställning reserverar varorna");
// En obetald beställning släpps inte av sig själv, bara när Joel släpper den.
await db.exec(`reset role; update bestallning set skapad = now() - interval '5 hours' where id='${o3.id}'`);
ok(await kvar("ljusa-matteuskyrkan") === 1, "en obetald beställning håller varorna även efter flera timmar");
await db.exec("reset role; insert into installning values ('hamtadress', 'Testgatan 1') on conflict do nothing");
r = await as("anna", "select hamtadress() a");
ok(r.rows?.[0]?.a === null, "adressen visas inte innan betalningen är avstämd");
r = await as("anna", "select boka_hamtning($1, (current_date + 1 + time '19:00') at time zone 'Europe/Stockholm')", [o3.id]);
ok(/avstämd/.test(err(r)), "kan inte boka hämtning innan betalningen är avstämd");
r = await as("joel", "select status, betald is not null b from satt_status($1,'betald')", [o3.id]);
ok(r.rows?.[0]?.status === "betald" && r.rows[0].b, "Joel stämmer av betalningen");
r = await as("anna", "select avbryt_bestallning($1)", [o3.id]);
ok(/redan avstämd/.test(err(r)), "köparen kan inte avbryta efter att betalningen är avstämd: " + err(r));
r = await as("anna", "select hamtadress() a");
ok(r.rows?.[0]?.a === "Testgatan 1", "när betalningen är avstämd får köparen adressen");
r = await as("per", "select hamtadress() a");
ok(r.rows?.[0]?.a == null, "den som inte har en betald beställning får ingen adress");
r = await as("anna", "select * from installning");
ok(/permission denied/.test(err(r)), "tabellen med adressen går inte att läsa direkt");
// Nästa söndag–torsdag (testerna körs före 17 december; annars hoppas bokningstesterna över).
const bokdag = "(select d from generate_series(current_date + 1, current_date + 7, interval '1 day') d where extract(isodow from d) not in (5,6) limit 1)::date";
const fredag = "(select d from generate_series(current_date + 1, current_date + 7, interval '1 day') d where extract(isodow from d) = 5 limit 1)::date";
const fore17 = (await db.query("select current_date + 7 <= date '2026-12-17' ok")).rows[0].ok;
r = await as("anna", `select hamttid is not null h from boka_hamtning($1, (${bokdag} + time '19:00') at time zone 'Europe/Stockholm')`, [o3.id]);
ok(!fore17 || r.rows?.[0]?.h, "Anna bokar en tid en vardag kl 19");
r = await as("anna", `select boka_hamtning($1, (${fredag} + time '19:00') at time zone 'Europe/Stockholm')`, [o3.id]);
ok(!fore17 || /fredagar och lördagar/.test(err(r)), "fredagar nekas");
r = await as("anna", "select boka_hamtning($1, timestamp '2026-12-20 19:00' at time zone 'Europe/Stockholm')", [o3.id]);
ok(/17 december/.test(err(r)), "efter 17 december nekas");
r = await as("anna", `select boka_hamtning($1, (${bokdag} + time '17:00') at time zone 'Europe/Stockholm')`, [o3.id]);
ok(/mellan 18 och 21/.test(err(r)), "tider före 18 nekas");
r = await as("anna", `select boka_hamtning($1, (${bokdag} + time '21:00') at time zone 'Europe/Stockholm')`, [o3.id]);
ok(/mellan 18 och 21/.test(err(r)), "21 eller senare nekas");
r = await as("anna", "select boka_hamtning($1, ((select d from generate_series(current_date - 7, current_date - 1, interval '1 day') d where extract(isodow from d) not in (5,6) limit 1)::date + time '19:00') at time zone 'Europe/Stockholm')", [o3.id]);
ok(/redan varit/.test(err(r)), "en tid som har varit nekas");
r = await as("per", `select boka_hamtning($1, (${bokdag} + time '20:00') at time zone 'Europe/Stockholm')`, [o3.id]);
ok(/finns inte/.test(err(r)), "Per kan inte boka för Annas order");
r = await as("anna", "select satt_status($1,'hamtad')", [o3.id]);
ok(/Bara admin/.test(err(r)), "köparen kan inte själv markera hämtad");
r = await as("joel", "select status, hamtad is not null h from satt_status($1,'hamtad')", [o3.id]);
ok(r.rows?.[0]?.status === "hamtad" && r.rows[0].h, "Joel markerar hämtad");
r = await as("joel", "select status, hamtad is null h from satt_status($1,'betald')", [o3.id]);
ok(r.rows?.[0]?.status === "betald" && r.rows[0].h, "ångra hämtad");
r = await as("joel", "select mejl_lamnad from bestallning where id = $1", [o3.id]);
ok(r.rows?.length === 1 && r.rows[0].mejl_lamnad === null, "kolumnen mejl_lamnad finns (mejlet när påsen är lämnad i skolan)");
for (const gammal of ["skickad", "klar"]) {
  r = await as("joel", `select satt_status($1,'${gammal}')`, [o3.id]);
  ok(/Okänd status/.test(err(r)), `${gammal} finns inte längre`);
}
ok(await kvar("ljusa-matteuskyrkan") === 1, "en betald order håller fortfarande varorna");
// Joel släpper obetalda beställningar som är äldre än en timme
r = await as("per", "select * from lagg_bestallning('Olle', $1::jsonb)", [JSON.stringify([{ variant_id: "ljusa-matteuskyrkan", antal: 1 }])]);
const o4 = r.rows[0];
ok(await kvar("ljusa-matteuskyrkan") === 0, "den sista varan är upptagen av Pers obetalda beställning");
r = await as("per", "select slapp_obetalda(60)");
ok(/Bara admin/.test(err(r)), "bara admin kan släppa beställningar");
r = await as("joel", "select slapp_obetalda(30)");
ok(/minst en timme/.test(err(r)), "en beställning hålls minst en timme: " + err(r));
r = await as("joel", "select ordernummer from slapp_obetalda(60)");
ok(r.rows?.length === 0, "en beställning som är yngre än en timme släpps inte");
await db.exec(`reset role; update bestallning set skapad = now() - interval '61 minutes' where id='${o4.id}'`);
r = await as("joel", "select ordernummer from slapp_obetalda()");
ok(r.rows?.length === 1 && r.rows[0].ordernummer === o4.ordernummer, "Joel släpper den obetalda beställningen som är äldre än en timme: " + err(r));
ok(await kvar("ljusa-matteuskyrkan") === 1, "varan är ledig igen efter släppet");
r = await as("per", "select status from bestallning where id = $1", [o4.id]);
ok(r.rows?.[0]?.status === "avbruten", "den släppta beställningen är avbruten för köparen");
ok((await as("joel", "select ordernummer from slapp_obetalda()")).rows?.length === 0, "betalda beställningar släpps aldrig");
r = await as("anna", "select * from lagg_bestallning('Maja', $1::jsonb)", [JSON.stringify([{ variant_id: "ljusa-matteuskyrkan", antal: 1 }])]);
ok(!r.error, "den släppta varan gick att beställa igen");
r = await as("joel", "select satt_status($1,'betald')", [o4.id]);
ok(/inte kvar/.test(err(r)), "en släppt beställning kan inte markeras betald när varan har tagit slut");
// Kommentar till beställningen
r = await as("anna", "select kommentar from lagg_bestallning('Maja', $1::jsonb, $2)", [JSON.stringify([{ variant_id: "elefantstjarna", antal: 1 }]), "  Kan hämta på tisdag  "]);
ok(r.rows?.[0]?.kommentar === "Kan hämta på tisdag", "kommentaren sparas, utan mellanslag runt om: " + err(r));
r = await as("anna", "select kommentar from lagg_bestallning('Maja', $1::jsonb)", [JSON.stringify([{ variant_id: "elefantstjarna", antal: 1 }])]);
ok(!r.error && r.rows[0].kommentar === null, "utan kommentar går det också: " + err(r));
r = await as("anna", "select lagg_bestallning('Maja', $1::jsonb, $2)", [JSON.stringify([{ variant_id: "elefantstjarna", antal: 1 }]), "x".repeat(501)]);
ok(/500 tecken/.test(err(r)), "för lång kommentar nekas");
// Efterbeställning: Vasastansmotiven går att beställa fler än lagret, övriga varor inte.
await db.exec("reset role; update variant set antal_totalt = 1 where id in ('morka-koppartalten', 'etiketter'); update artikel set efterbestallning = true where id = 'morka'");
r = await as("anna", "select * from lagg_bestallning('Maja', $1::jsonb)", [JSON.stringify([{ variant_id: "morka-koppartalten", antal: 3 }])]);
ok(!r.error, "3 mörka Koppartälten går att beställa fast det bara finns 1: " + err(r));
const o5 = r.rows?.[0];
ok(await kvar("morka-koppartalten") === -2, "admin ser att det är beställt 2 fler än lagret");
r = await as("anna", "select * from lagg_bestallning('Maja', $1::jsonb)", [JSON.stringify([{ variant_id: "etiketter", antal: 2 }])]);
ok(/bara 1 kvar/.test(err(r)), "etiketter stoppas fortfarande vid slut: " + err(r));
r = await as("joel", "select status from satt_status($1, 'betald')", [o5.id]);
ok(r.rows?.[0]?.status === "betald", "efterbeställda varor kan markeras betalda fast lagret inte räcker: " + err(r));
await db.exec("reset role; update artikel set efterbestallning = false where id = 'morka'");
r = await as("per", "select * from lagg_bestallning('Olle', $1::jsonb)", [JSON.stringify([{ variant_id: "morka-koppartalten", antal: 1 }])]);
ok(/bara 0 kvar/.test(err(r)), "med efterbeställning avslagen stoppas mörka hängen igen: " + err(r));
// profilen: namn utan barn behåller tidigare barn
r = await as("anna", "select barn from spara_profil('Anna Ek', null)");
ok((r.rows?.[0]?.barn || []).includes("Maja"), "spara namn utan barn behåller barnen");

// Hjälpfunktionerna går inte att anropa utifrån
r = await as("anna", "select kontrollera_lager($1, 'x')", [o3.id]);
ok(/permission denied/.test(err(r)), "kontrollera_lager kan inte anropas av en inloggad");

console.log(fel ? `\n${fel} fel` : "\nAllt gick igenom");
process.exit(fel ? 1 : 0);
