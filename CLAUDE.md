# Klassförsäljning 6C – instruktioner för Claude

Beställningssida där släkt, vänner och föräldrar köper 6C:s julsaker (Vasastansmotiv) som blev
kvar efter julmarknaden. Köparen skriver vilket barn den köper av (för att räkna vem som sålt),
betalar med Swish och hämtar varorna hos Joel i Vasastan. Tiden bokar köparen i appen (18–19,
19–20 eller 20–21); passar ingen tid sms:ar hen Joel eller svarar på mejlet.
Joel stämmer av betalningar och packar på adminsidan.

## Miljöer

| | Webbadress | Git-gren | Supabase-projekt |
|---|---|---|---|
| Produktion | https://rodabergsskolan-6c.netlify.app | `main` | `qetugrmfhfwpbqnekmnj` |
| Test | https://utveckling--rodabergsskolan-6c.netlify.app | `utveckling` | `rsmnhnjrahduznszqghs` (klassforsaljning-6c-dev) |
| Demo | localhost, Claude-artefakter | – | ingen, allt i webbläsaren, koden 123456 |

`web/js/config.js` väljer databas efter adressen. Edge-funktionen `meddela` märker mejl från
testdatabasen med [TEST] och skickar dem bara till adresser i hemligheten `TESTADRESSER`, annars
till försäljningens egen Gmail.

## Arbetssätt

- Arbeta på grenen `utveckling`. Pushar dit kostar inga Netlify-krediter.
- Varje publicering till `main` kostar 15 krediter. Samla ändringar och publicera bara när Joel
  säger till. Följ rutinen under *Publicera* i README.
- Databasändringar görs som nya filer i `supabase/migrations/` (`ÅÅÅÅMMDDHHMMSS_namn.sql`), aldrig
  genom att ändra en fil som redan har körts. Testerna (`npm test`) kör alla filer i ordning.
  Kör migreringen på testprojektet med Supabase-verktyget `apply_migration` (samma namn som filen
  utan datum) och på produktion först vid publicering.
- Fråga Joel innan något ändras i produktionsdatabasen: ordrar, lager, priser, schema.
- Demodatan i `web/js/data.js` ska hållas i takt med startdatan i grundmigreringen.
- Designförslag visas som Claude-artefakter i demoläge innan de byggs in.
- Kör `npm test` och `python3 tests/webb/kor.py` före varje push. Nya flöden får ett scenario i
  `tests/SCENARIER.md`.

## Regler

- Alla texter på sidan och i mejl är på svenska, korta och vänliga.
- Joel vill ha kompakta, tabellartade vyer snarare än stora kort.
- Inga hemligheter i repot eller i chatten: inte Gmails applösenord, databaslösenord eller
  service_role-nycklar. Bara publika nycklar hör hemma i `config.js`. Hemligheter läggs in av Joel
  i Supabase (Edge Functions → Secrets).
- Ingen klasslista och inga barns namn i repot eller på sidan. Barnens förnamn skrivs bara av köparna.
- Repot är publikt.

## Betalflödet

`ny` (beställd, varorna hålls 60 minuter) → `anmald` (köparen trycker *Jag har betalat*) →
`betald` (Joel har stämt av; köparen får mejl med adressen och bokar en tid för hämtning,
`hamttid`) → `hamtad` (Joel markerar när köparen har varit där). Eller `avbruten`.
Köparen kan bara avbryta medan beställningen är `ny`.

Hämtning söndag–torsdag i fönstren 18–19, 19–20 och 20–21, sista dagen 17 december 2026
(`boka_hamtning` i databasen och `hamtSista`/`hamtInteDagar` i `config.js`).

Vasastansmotiven (`ljusa`, `morka`, `kakformar`, `coasters-runda`, `coasters-tak`) har
`artikel.efterbestallning`: köparen ser inget lager och kan beställa fler än som finns; admin ser
överbeställningen i rött. Övriga varor har lagerspärr.

Hämtadressen ligger i tabellen `installning` (nyckeln `hamtadress`) i varje Supabase-projekt och
läggs in med SQL. Funktionen `hamtadress()` lämnar bara ut den till admin och till den som har en
betald beställning. Den står aldrig i repot; på sidan står annars bara "hos oss i Vasastan".
