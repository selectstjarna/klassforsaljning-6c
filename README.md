# Julsaker från 6C

En beställningssida för det som blev kvar efter 6C:s julmarknad. Föräldrar loggar in med en kod från e-posten, beställer, betalar med Swish och får varorna med sitt barn till skolan. Joel prickar av betalningarna och packar per barn på adminsidan.

- `web/index.html` – sidan för föräldrarna
- `web/admin.html` – adminsidan: ordrar, packlista, lager och priser, avstämning av barnnamn
- `supabase/schema.sql` – databasen: tabeller, regler, priser och startdata
- `tests/schema.test.mjs` – testar databasen lokalt (`npm install && npm test`)
- `tests/SCENARIER.md` – testscenarier i klartext; `tests/webb/` kör dem i en webbläsare på dator- och mobilstorlek (`npm run scenarier`, kräver Python och Playwright)

## Demoläge

Så länge `supabaseUrl` i `web/js/config.js` är tom körs sidan i demoläge. Allt sparas då bara i webbläsaren och inloggningskoden är `123456`. På adminsidan är alla som loggar in admin.

Prova lokalt: `npm run serve` och öppna http://localhost:8765.

## Sätta upp på riktigt

### 1. E-postkonto för koderna

Skapa ett eget Gmail-konto för försäljningen, slå på tvåstegsverifiering och skapa ett *applösenord* (Google-konto → Säkerhet → Applösenord). Applösenordet används bara av Supabase för att skicka koderna.

### 2. Supabase

1. Skapa ett gratis projekt på supabase.com. Välj region Stockholm eller Frankfurt.
2. **SQL Editor → New query**: klistra in hela `supabase/schema.sql` och tryck Run.
3. **Authentication → Sign In / Providers → Email**: se till att e-post är påslaget.
4. **Authentication → Emails → SMTP Settings**: slå på egen SMTP.
   - Host `smtp.gmail.com`, port `465`
   - Användarnamn: Gmail-adressen. Lösenord: applösenordet.
   - Avsändare: samma Gmail-adress. Avsändarnamn: `Julsaker 6C`.
5. **Authentication → Emails → Templates**: ändra både *Confirm signup* och *Magic Link* så att de skickar koden i stället för en länk, till exempel:
   - Ämne: `Din kod till julsakerna från 6C`
   - Text: `<p>Din kod är <b>{{ .Token }}</b></p><p>Skriv in den på beställningssidan. Den gäller i en timme.</p>`
6. **Project Settings → API**: kopiera *Project URL* och *anon public key* in i `web/js/config.js`, tillsammans med ditt Swish-nummer och namn.

### 3. Webbsidan

Koppla repot till Netlify (eller Cloudflare Pages). Netlifys gratisplan bygger inte privata repon som ägs av en organisation, så repot är publikt. Där finns inga hemligheter: adressen och den publika nyckeln i `config.js` syns ändå på sidan. Inget byggkommando behövs, publiceringsmappen är `web` (står redan i `netlify.toml`). Sidan publiceras om varje gång något pushas till `main`.

Lägg sedan sidans adress under **Authentication → URL Configuration → Site URL** i Supabase.

### 4. Göra dig själv till admin

Logga in en gång på sidan med din egen e-post. Kör sedan i SQL Editor:

```sql
insert into admin (user_id) select id from auth.users where email = 'din@adress.se';
```

Adminsidan ligger på `/admin.html`.

## Hur det fungerar

- **Lager:** varje variant (artikel + motiv) har ett *totalt* antal. *Kvar* räknas fram som totalt minus allt i beställningar som inte är avbrutna. Lagret minskar alltså direkt när någon beställer, och en avbruten beställning lämnar tillbaka varorna.
- **Priser:** varje artikel hör till en prisgrupp med prisnivåer. Ett köp får den billigaste kombinationen för antalet i gruppen. Ljusa och mörka hängen delar grupp, så de går att blanda i "3 för 120 kr". Kakformar har en egen grupp med samma priser. Runda och takformade glasunderlägg delar gruppen "6 för 180 kr" och går därför bara att köpa sex åt gången. Priset räknas i databasen när beställningen läggs, inte i webbläsaren.
- **Swish:** beställningssidan visar en QR-kod och en Öppna Swish-knapp med Swish egen länk (`app.swish.nu`). Belopp och meddelandet `Julsaker 6C order XXXX` är ifyllda och låsta. Ordernumret är fyra tecken utan sådana som går att blanda ihop (inga O/0 eller I/1).
- **Barnen:** föräldrarna skriver barnets namn själva. Klasslistan finns aldrig på sidan. På adminsidans flik *Barn* stämmer Joel av namnen och kan markera dem som *Finns i klassen* eller *Oklart, maila*.
- **Behörighet:** sortiment och lager kan läsas av alla. En förälder ser bara sina egna beställningar och sin egen profil. Allt annat kräver att kontot finns i tabellen `admin`. Det styrs av radregler i databasen, inte bara av sidan.

## Bilder

Tills riktiga bilder finns visas färgade rutor med motivets initialer. Lägg bilderna i `web/img/` (kvadratiska, cirka 600 × 600 px) och fyll i kolumnen `bild` på artikeln eller varianten med sökvägen, till exempel `img/julstjarna-sackvav.jpg`. Foton går att klicka upp i större format på sidan.

Artiklar med `matris = true` visas som kolumner i motivtabellen. Övriga får en egen rad per variant under *Till paketen och granen*.

## Att tänka på

- Supabases gratisprojekt pausas efter en vecka utan aktivitet. Det går att starta igen från Supabase.
- Startdatan i `schema.sql` och demodatan i `web/js/data.js` ska hållas lika.
- Radera uppgifterna när försäljningen är klar och redovisad.
