# Klassförsäljning 6C – instruktioner för Claude

Beställningssida där släkt, vänner och föräldrar köper 6C:s julsaker (Vasastansmotiv) som blev
kvar efter julmarknaden. Köparen skriver vilket barn den köper av (för att räkna vem som sålt)
och betalar med Swish. Joel stämmer av betalningar på adminsidan, packar en påse per order och
skickar med sin dotter till skolan, där hon lämnar påsen till barnet. Frågor: sms till Joel eller svar
på mejlet.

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
- Före varje ändring i produktionsdatabasen ska det finnas en färsk backup: be Joel köra
  `python3 backup.py` i Dropbox-mappen *Julmarknad 2026/Databasbackup* och kontrollera att filen
  kom (device_list_dir). Hämta filen med device_stage_files och kör
  `npm run provaterstall -- <fil>`: den ska säga OK. Backupfiler hör aldrig hemma i repot.
- Medan försäljningen pågår får migreringar i produktion bara lägga till (kolumner, tabeller,
  funktioner), aldrig ta bort eller döpa om.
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

`ny` (beställd; varorna hålls tills Joel har stämt av Swish) → `betald` (Joel har stämt av; köparen får mejl om att varorna skickas med barnet till skolan) →
`hamtad` (visas som *Lämnad*: påsen är lämnad till barnet i skolan; köparen får ett mejl till,
`mejl_lamnad`). Eller `avbruten`. Köparen kan avbryta tills beställningen är betald. Obetalda
släpps bara när Joel trycker *Släpp* på adminsidan (`slapp_obetalda()`, minst en timme gamla).
Statusen `anmald` (från när köparen själv anmälde betalningen) används inte längre och visas som obetald.
Packlistan har en påse per order, grupperad per barn.

Före den 7 december 2026 hämtade köparna hos Joel. Kvar i databasen från det, men oanvänt av
sidan: kolumnen `hamttid`, funktionen `boka_hamtning`, tabellen `installning` (hämtadressen) och
`hamtadress()`. Adressen står aldrig i repot.

Vasastansmotiven (`ljusa`, `morka`, `kakformar`, `coasters-runda`, `coasters-tak`) har
`artikel.efterbestallning`: köparen ser inget lager och kan beställa fler än som finns; admin ser
överbeställningen i rött. Övriga varor har lagerspärr.
