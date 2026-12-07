# Julsaker från 6C

En beställningssida för 6C:s julsaker med Vasastansmotiv. Föräldrar, släkt och vänner loggar in med en kod från e-posten, beställer och betalar med Swish. Joel prickar av betalningarna på adminsidan, packar en påse per order och skickar med sin dotter till skolan, där hon lämnar påsen till barnet. Köparen anger vilket barn i klassen hen köper av, så att det går att räkna vem som sålt och vem påsen ska till.

- `web/index.html` – sidan för föräldrarna
- `web/admin.html` – adminsidan: ordrar, packlista, lager och priser, avstämning av barnnamn
- `supabase/migrations/` – databasen: tabeller, regler, priser och startdata, en fil per ändring i den ordning de körs
- `supabase/functions/meddela/` – edge-funktionen som mejlar köparen när betalningen är avstämd och när påsen är lämnad i skolan
- `CLAUDE.md` – miljöer, arbetssätt och regler för den som utvecklar sidan
- `tests/schema.test.mjs` – testar databasen lokalt (`npm install && npm test`)
- `tests/SCENARIER.md` – testscenarier i klartext; `tests/webb/` kör dem i en webbläsare på dator- och mobilstorlek (`npm run scenarier`, kräver Python och Playwright)

## Miljöer

| | Adress | Gren | Databas (Supabase) |
|---|---|---|---|
| Produktion | rodabergsskolan-6c.netlify.app | `main` | `qetugrmfhfwpbqnekmnj` |
| Test | utveckling--rodabergsskolan-6c.netlify.app | `utveckling` | `rsmnhnjrahduznszqghs` |
| Demo | localhost och andra adresser | – | ingen |

`web/js/config.js` väljer databas efter adressen. Testversionen har en gul rad överst. Mejl från testdatabasen får `[TEST]` i ämnet och går bara till adresser i hemligheten `TESTADRESSER` (kommaseparerad). Övriga skickas till försäljningens Gmail i stället.

Versionen (commit och byggtid) står i sidfoten och längst ner på adminsidan. Netlify skriver den med `verktyg/version.sh` vid varje bygge.

## Demoläge

På andra adresser än de två ovan körs sidan i demoläge. Allt sparas då bara i webbläsaren och inloggningskoden är `123456`. På adminsidan är alla som loggar in admin.

Prova lokalt: `npm run serve` och öppna http://localhost:8765.

## Sätta upp på riktigt

### 1. E-postkonto för koderna

Skapa ett eget Gmail-konto för försäljningen, slå på tvåstegsverifiering och skapa ett *applösenord* (Google-konto → Säkerhet → Applösenord). Applösenordet används bara av Supabase för att skicka koderna.

### 2. Supabase

1. Skapa ett gratis projekt på supabase.com. Välj region Stockholm eller Frankfurt.
2. Kör filerna i `supabase/migrations/` i ordning (SQL Editor, eller Supabase-verktyget `apply_migration`).
3. **Authentication → Sign In / Providers → Email**: se till att e-post är påslaget.
4. **Authentication → Emails → SMTP Settings**: slå på egen SMTP.
   - Host `smtp.gmail.com`, port `465`
   - Användarnamn: Gmail-adressen. Lösenord: applösenordet.
   - Avsändare: samma Gmail-adress. Avsändarnamn: `Julsaker 6C`.
5. **Authentication → Emails → Templates**: ändra både *Confirm signup* och *Magic Link* så att de skickar koden i stället för en länk, till exempel:
   - Ämne: `Din kod till julsakerna från 6C`
   - Text: `<p>Din kod är <b>{{ .Token }}</b></p><p>Skriv in den på beställningssidan. Den gäller i en timme.</p>`
6. **Project Settings → API**: kopiera *Project URL* och *publishable key* in i `web/js/config.js` under rätt adress.
7. **Authentication → Rate Limits**: höj gränsen för mejl från 30 i timmen.
8. **Edge Functions → Secrets**: lägg in `GMAIL_APP_PASSWORD` (applösenordet) och, i testprojektet, `TESTADRESSER`. Publicera funktionen `meddela`.
9. (Behövs inte längre.) Hämtadressen från när köparna hämtade själva ligger i tabellen `installning`; sidan använder den inte.

### 3. Webbsidan

Koppla repot till Netlify (eller Cloudflare Pages). Netlifys gratisplan bygger inte privata repon som ägs av en organisation, så repot är publikt. Där finns inga hemligheter: adressen och den publika nyckeln i `config.js` syns ändå på sidan. Publiceringsmappen är `web` (står redan i `netlify.toml`). Byggkommandot `sh verktyg/version.sh` skriver bara versionsnumret. Sidan publiceras om varje gång något pushas till `main`, och grenen `utveckling` publiceras på testadressen utan kostnad.

Lägg sedan sidans adress under **Authentication → URL Configuration → Site URL** i Supabase.

### 4. Göra dig själv till admin

Logga in en gång på sidan med din egen e-post. Kör sedan i SQL Editor:

```sql
insert into admin (user_id) select id from auth.users where email = 'din@adress.se';
```

Adminsidan ligger på `/admin.html`.

## Hur det fungerar

- **Lager:** varje variant (artikel + motiv) har ett *totalt* antal. *Kvar* räknas fram som totalt minus det som är reserverat. En beställning håller varorna tills Joel har stämt av Swish: antingen markerar han den betald, eller så trycker han *Släpp* på adminsidan, som avbryter alla obetalda som är äldre än en timme. Inget släpps automatiskt, och köparen behöver inte göra något efter Swish. En avbruten beställning lämnar tillbaka varorna. Vasastansmotiven (hängen, glasunderlägg och kakformar) har *Går att beställa fler än lagret* påslaget: köparen ser inget lager och kan beställa fler än som finns. Adminsidan visar då med rött vad som är beställt utöver lagret. Slå av inställningen per artikel under *Lager och priser* när lagret ska säljas slut. Övriga varor stoppas när de tar slut.
- **Priser:** varje artikel hör till en prisgrupp med prisnivåer. Ett köp får den billigaste kombinationen för antalet i gruppen. Ljusa och mörka hängen delar grupp, så de går att blanda i "3 för 120 kr". Kakformar har en egen grupp med samma priser. Runda och takformade glasunderlägg delar gruppen 35 kr eller "4 för 120 kr". Priset räknas i databasen när beställningen läggs, inte i webbläsaren.
- **Swish:** beställningssidan visar en QR-kod och en Öppna Swish-knapp med Swish egen länk (`app.swish.nu`). Belopp och meddelandet `Julsaker 6C order XXXX` är ifyllda och låsta. Ordernumret är fyra tecken utan sådana som går att blanda ihop (inga O/0 eller I/1).
- **Leverans via skolan:** när Joel har stämt av betalningen trycker han *Betald*. Köparen får ett mejl om att varorna packas i en påse märkt med ordernumret och skickas med barnet till skolan inom några dagar. Packlistan har en påse per order, grupperad per barn. När påsen är lämnad trycker Joel *Lämnad* (statusen `hamtad` i databasen), och köparen får ett mejl till. Frågor går till Joel på sms eller som svar på mejlet.
- **Barnen:** köparna skriver barnets namn själva. Klasslistan finns aldrig på sidan. På adminsidans flik *Barn* stämmer Joel av namnen och kan markera dem som *Finns i klassen* eller *Oklart, maila*.
- **Behörighet:** sortiment och lager kan läsas av alla. En förälder ser bara sina egna beställningar och sin egen profil. Allt annat kräver att kontot finns i tabellen `admin`. Det styrs av radregler i databasen, inte bara av sidan.

## Bilder

Tills riktiga bilder finns visas färgade rutor med motivets initialer. Lägg bilderna i `web/img/` (kvadratiska, cirka 600 × 600 px) och fyll i kolumnen `bild` på artikeln eller varianten med sökvägen, till exempel `img/julstjarna-sackvav.jpg`. Foton går att klicka upp i större format på sidan.

Artiklar med `matris = true` visas som kolumner i motivtabellen. Övriga får en egen rad per variant under *Till paketen och granen*.

## Ändra databasen

Varje ändring blir en ny fil i `supabase/migrations/` med datum och tid först i namnet, till exempel `20261210120000_rabattkod.sql`. En fil som redan har körts ändras aldrig. Filerna ska tåla att köras två gånger (`if not exists`, `create or replace`). `npm test` bygger upp databasen från alla filer i ordning och kör dem en gång till.

## Publicera

Ändringar görs och testas på grenen `utveckling` och testadressen. Varje publicering till `main` kostar 15 Netlify-krediter, så flera ändringar samlas till en publicering.

1. **Tester:** `npm test` och `python3 tests/webb/kor.py` går igenom lokalt, och GitHub Actions är grön för `utveckling`.
2. **Testadressen:** det nya är provat där mot testdatabasen.
3. **Backup:** Joel kör `python3 backup.py` i Dropbox-mappen *Julmarknad 2026/Databasbackup* (se *Backup* nedan). Kontrollera att en ny fil har kommit innan något körs i produktion.
4. **Databasen:** kör de migreringar som inte har körts i produktion (jämför `list_migrations` med mappen). Gör det strax före steg 6, eftersom den nuvarande sidan måste tåla den nya databasen en kort stund.
5. **Edge-funktionen:** om `supabase/functions/` har ändrats, publicera den i produktionsprojektet.
6. **Sidan:** slå ihop `utveckling` till `main` och pusha. Netlify publicerar på någon minut.
7. **Kontroll:** öppna den riktiga adressen, kolla att versionen i sidfoten är den nya, logga in, lägg en beställning och se den på adminsidan.
8. **Städa:** avbryt testbeställningen.

## Backup

`verktyg/backup.py` sparar all data i databasen till en JSON-fil: artiklar, lager, priser, profiler, beställningar och avstämningen av barn. Joels exemplar ligger i Dropbox, *Julmarknad 2026/Databasbackup*, och filerna hamnar bredvid det. Dropbox ger en kopia utanför Supabase.

```
python3 backup.py          # den riktiga databasen
python3 backup.py --test   # testdatabasen
```

Första gången loggar man in med e-post och engångskod som admin. Inloggningen sparas sedan i `~/.config/klassforsaljning-6c/`. Skriptet behöver inga hemligheter, bara de publika nycklarna, och läser det som admin får se. Filerna innehåller köparnas namn och e-post och ska aldrig in i repot (`.gitignore` stoppar `julsaker-6c-*.json`).

`verktyg/backup.sql` gör samma sak som en enda fråga, med admin-listan och hämtadressen också. Den kan köras i SQL Editor i Supabase.

Ta en backup före varje ändring i produktion: publicering, migrering, lager eller rättning av ordrar.

**Återställa:** `node verktyg/aterstall.mjs <fil.json> > aterstall.sql` gör SQL som tömmer tabellerna i filen och fyller dem med filens rader, i en transaktion (allt eller inget). Kör den i SQL Editor i Supabase. Tabeller som inte finns i filen rörs inte. Profilerna pekar på inloggningskontona; saknas ett konto avbryts allt.

**Prova att backupen går att återställa:** `npm run provaterstall -- <fil.json>` bygger en tom databas med alla migreringar (PGlite, inget i Supabase), återställer filen två gånger, läser ut allt igen och jämför rad för rad. `npm test` gör samma prov med påhittade beställningar.

**Medan försäljningen pågår** får migreringar i produktion bara lägga till: nya kolumner, tabeller och funktioner. Inget tas bort eller döps om förrän försäljningen är slut. Då klarar både den gamla och den nya sidan databasen under minuterna mellan migreringen och publiceringen.

## Att tänka på

- Supabases gratisprojekt pausas efter en vecka utan aktivitet. Det går att starta igen från Supabase.
- Startdatan i grundmigreringen och demodatan i `web/js/data.js` ska hållas lika.
- Radera uppgifterna när försäljningen är klar och redovisad.
