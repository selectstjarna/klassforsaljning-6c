# Förslag: ny layout för föräldrasidan

**Grundidén.** Sidan är byggd som en vanlig webbutik: sortiment, en sida per vara, varukorg, kassa och betalning. Varje vara har en kompakt motivtabell där man fyller i antal direkt, och varukorgen syns hela tiden bredvid, med priset per prisgrupp. Det ser ut och beter sig som i en butik folk känner igen, men själva valet görs i tabeller som i ett kalkylark.

**Välja motiv och antal.** Startsidan visar de nio varorna som kort med foto, pris, mängdpris ("3 för 120 kr") och hur många motiv som finns kvar. På varans sida finns en tabell med en rad per motiv: bild (klicka för att förstora), namn, antal kvar och fältet − [antal] +. I fältet kan man också skriva en siffra. Plus går inte längre än lagret. Slutsålda motiv står kvar på sin plats, gråa och märkta SLUT, så att alla varor har motiven i samma ordning. Varor i samma prisgrupp (ljusa och mörka hängen, runda och takformade glasunderlägg) visas som sorter med bild och antal valda, ungefär som färgval i en klädbutik. Varför så: produktsidan med variantval är det mönster folk känner igen, och tabellen gör det snabbt att välja flera motiv. För den som vill gå ännu fortare finns knappen **Lista** på startsidan. Den visar hela sortimentet i en enda tät tabell. Valet sparas.

**Blandpriserna.** Priserna förklaras på tre ställen, och allt räknas fram ur katalogen:
- **Varans sida** har en liten prisstege (antal, pris och pris per styck) med texten "Ljusa och mörka hängen räknas ihop i priset."
- **Under tabellen och i varukorgen** står hur priset blir för varje prisgrupp, till exempel "Glasunderlägg, 5 st: 4 för 150 kr + 1 × 45 kr", med det ordinarie priset överstruket bredvid. Sidan räknar fram uppdelningen ur samma prisnivåer som pricing.js.
- **Tipsen** från pricing.js visas med en stjärna under gruppen, till exempel "Ta 1 till, så blir det 15 kr billigare."

När varukorgen är tom visar datorn en liten prislista över mängdpriserna i stället.

**Dator och mobil.**
- **Datorn:** varukorgen ligger till höger på startsidan och varusidorna, med rader, priser, rabatt och Till kassan. Kassan har varukorgen till vänster och Att betala samt stegen till höger. På varusidan byter huvudbilden till det motiv man pekar på.
- **Mobilen:** varukorgen är en fast rad längst ner med antal, summa, tips och Till kassan. Menyn har ikoner med korta etiketter. Motivtabellen kommer före prisstegen. Ordersidan visar beloppet och Öppna Swish först och QR-koden under. Den som redan har beställt får en kortare introduktion.
- **Båda:** kassan visar stegen Logga in › Välj barn › Betala. Inloggningen sker direkt i kassan, och varukorgen finns kvar efteråt. Det barn som senast fick en beställning är förvalt.

**Tekniskt.** Den nya stilmallen heter `web/css/butik.css`. `style.css` har jag inte rört, eftersom adminsidan (som ska vara oförändrad) använder den. `index.html` och `app.js` är omskrivna. `api.js`, `pricing.js`, `swish.js`, `ui.js`, `data.js`, admin och databasen är orörda. Skärmbilderna tas om med `python3 forslag/skarmbilder.py`.

**Tester.** Alla scenarier S01–S09 går igenom på dator och mobil med `python3 tests/webb/kor.py`. Bara selektorerna i `tests/webb/kor.py` och `scenarier.py` är ändrade:
- Hjälpfunktionen `plus` går till varans sida via kortet.
- S08 kontrollerar sorterna och korten i stället för flikarna: antal valda på sorten och på kortet, och att kortet leder till rätt vara.
- S03 läser summorna per grupp ur varukorgen till höger i stället för under matrisen.

Texten i `SCENARIER.md` talar fortfarande om flikar och matris.

**Kända brister och beslut som behövs.**
- Den som vill ha ett hänge, ett underlägg och en kakform behöver besöka tre varusidor. Listvyn löser det, men den syns bara som en knapp. **Beslut:** ska listan vara förvald på datorn?
- På mobilen hamnar motivtabellen ungefär en skärmhöjd ner på varusidan, under bild, beskrivning och sorter.
- Gränsen för orange "Bara 2 kvar" är satt till 2 eller färre. Vill ni ha en annan gräns?
- Kort och listor väljer första motivet med foto som finns i lager som bild. En egen omslagsbild per vara (fältet `artikel.bild`) skulle ge ett lugnare rutnät.
- Adminlänken ligger i sidfoten. I demoläget visas den för alla.
- `SCENARIER.md` behöver nya ord för S08 om layouten väljs.
