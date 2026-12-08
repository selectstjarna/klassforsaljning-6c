# Testscenarier

Ett scenario beskriver vad en förälder eller admin gör och vad som ska hända. De flesta körs automatiskt i en webbläsare, i datorstorlek och i mobilstorlek, mot en lokal kopia av sidan i demoläge. Inga mejl skickas och inloggningskoden är 123456. Övriga körs för hand mot den riktiga sidan, eller i databastesterna.

## Lägga till ett scenario

Kopiera mallen längst ner, ge den nästa lediga nummer och skriv med egna ord. Sätt **Körs** till `ej klart`. Claude skriver sedan koden i `tests/webb/scenarier.py` och ändrar till `automatiskt`.

Fälten:

- **Enheter:** `dator`, `mobil` eller båda.
- **Körs:** ett av följande värden.
  - `automatiskt`: webbläsartestet.
  - `databastest`: `npm test`.
  - `manuellt`: någon testar för hand på den riktiga sidan.
  - `ej klart`: väntar på kod.

## Köra

```
python3 tests/webb/kor.py              # alla automatiska scenarier
python3 tests/webb/kor.py S03 S05      # bara några
python3 tests/webb/kor.py --enhet mobil
```

Resultatet hamnar i `tests/webb/resultat/`. Där finns `rapport.md` och skärmbilder för varje scenario och enhet.

---

### S01 · Ny köpare beställer för första gången
- **Enheter:** dator, mobil
- **Körs:** automatiskt

Steg
1. Öppnar sidan utan att vara inloggad.
2. Lägger tre hängen i varukorgen: två ljusa och ett mörkt.
3. Går till kassan, loggar in med e-post och kod.
4. Försöker spara bara sitt eget namn, fyller sedan i förnamnet på barnet hen köper av, med liten bokstav.
5. Skriver en kommentar och lägger beställningen.

Förväntat
- Startsidan visar två stora bilder på hängen och en julstjärna i en julgran, under introtexten. Sidhuvudet säger "Rödabergsskolan – klass 6C" (på mobilen på två rader) och rubriken "Julförsäljning – klass 6C". Texten säger att motiven är framtagna särskilt för klassen. Sidan blir inte bredare än skärmen.
- Lagret visas på varukorten bara när det är 5 eller färre kvar ("Bara 3 kvar").
- Menyn visar **Logga in** innan inloggningen och köparens förnamn efteråt.
- Varukorgsikonen i menyn visar antalet varor.
- Profilen frågar efter köparens namn och barnets förnamn. Det går inte att gå vidare utan båda.
- Kassan frågar "Vilket barn i 6C köper du av?" och har barnet från profilen ifyllt.
- Varukorgen finns kvar efter inloggningen.
- Barnets namn får stor bokstav.
- Kommentaren syns på ordersidan (och för admin vid ordern och i packlistan).
- Ordersidan visar ordernummer, QR-kod och knappen **Öppna Swish**, och påminner kort om ordernumret i Swish-meddelandet. Swish-länken innehåller beloppet och ordernumret. Statusen heter **Beställd** för köparen (admin ser Väntar på betalning). Det finns ingen knapp **Jag har betalat**: ordersidan säger att man inte behöver göra något mer efter Swish.
- Varukorgen är tom efteråt. Menyn visar en pågående beställning, och startsidan säger att den väntar på betalning.

### S02 · Återkommande köpare köper av ett annat barn
- **Enheter:** dator, mobil
- **Körs:** automatiskt

Steg
1. En köpare med en tidigare beställning loggar in via menyn.
2. Lägger ett glasunderläggspaket (6 st) i korgen och går till kassan.
3. Byter barnets namn till ett annat barn och beställer.

Förväntat
- Efter inloggningen hamnar köparen bland varorna, inte på kontosidan.
- Startsidan hälsar med förnamnet och visar beställningen som väntar på betalning.
- Barnet från förra beställningen är förifyllt i kassan.
- Nästa gång är det senaste barnet förifyllt.

### S03 · Priser och paket
- **Enheter:** dator, mobil
- **Körs:** automatiskt

Steg
1. Lägger 3 hängen, ljusa och mörka blandade, och sedan ett fjärde.
2. Lägger glasunderlägg ett i taget upp till 6, runda och takformade blandat.
3. Lägger 2 hängen och 1 kakform.

Förväntat
- 3 hängen kostar 120 kr och 4 kostar 165 kr.
- Glasunderlägg kostar 45 kr styck, 4 för 140 kr och 6 för 180 kr, oavsett form. 5 kostar 185 kr, och då föreslår sidan ett sjätte eftersom det blir billigare.
- Kakformar räknas inte ihop med hängen: 2 hängen och 1 kakform kostar 90 + 45 kr.
- Ett tips visas när det lönar sig att ta ett till.

### S04 · Lager: övriga varor tar slut, Vasastansmotiven går att efterbeställa
- **Enheter:** dator, mobil
- **Körs:** automatiskt

Steg
1. Lägger alla julstjärnor av en sort i korgen (2 i lager).
2. Öppnar ett mörkt hänge som är slut i lager (Koppartälten) och lägger 2 i korgen.

Förväntat
- Julstjärnan visar hur många som finns kvar, och plusknappen går inte att trycka på när alla ligger i korgen.
- Vasastansmotiven (hängen, glasunderlägg, kakformar) visar inget lager och går att beställa även när lagret är slut.
- På adminsidan syns lagret fortfarande; motiv som är beställda i fler exemplar än som finns markeras med rött, och en varning står överst.

### S05 · Köparen avbryter sin beställning
- **Enheter:** dator, mobil
- **Körs:** automatiskt

Steg
1. Lägger en beställning.
2. Trycker **Avbryt beställningen** och sedan en gång till för att bekräfta.
3. Lägger en ny beställning, som admin markerar som betald.

Förväntat
- Första trycket frågar, och det andra avbryter.
- Statusen blir Avbruten och lagret räknas tillbaka.
- Räknaren i menyn och raden på startsidan försvinner.
- När betalningen är avstämd går beställningen inte längre att avbryta själv.

### S06 · Hela betalflödet: obetald, betald, lämnad i skolan
- **Enheter:** dator, mobil
- **Körs:** automatiskt

Steg
1. En köpare beställer och swishar.
2. Admin hittar ordern under **Obetalda** och trycker **Betald**.
3. Admin trycker **Lämnad** när påsen har lämnats till barnet i skolan.

Förväntat
- Ordersidan säger att Joel stämmer av Swish och att varorna sedan skickas med barnet till skolan. Startsidan säger att ordern väntar på betalning och att man inte behöver göra något mer om man har swishat. Räknaren i menyn är inte orange. Inget om hämtning, ingen adress och ingen tidsbokning.
- När admin trycker Betald mejlas köparen att varorna packas i en påse märkt med ordernumret och skickas med barnet till skolan. Admin får besked om att mejlet gick iväg, ordern syns under **Att lämna** och raden visar att köparen är mejlad. I demoläget skickas inga riktiga mejl.
- Efter Betald visar ordern **Betald, packas** och en leveransruta med ordernumret, barnets namn och numret 070-441 91 04.
- När admin trycker Lämnad mejlas köparen igen, och raden visar **Ångra lämnad** och när mejlet gick. Ordern visar **Lämnad i skolan** och räknas inte längre som pågående.

### S07 · Admin: översikt, packlista, lager och barn
- **Enheter:** dator
- **Körs:** automatiskt

Steg
0. Går till adminsidan med knappen **Admin** i menyn på köpsidan.
1. Filtrerar och söker bland ordrarna.
2. Markerar en order som betald och ångrar.
3. Öppnar packlistan.
4. Ändrar ett lagersaldo och ett pris, och skriver sedan in ett felaktigt pris.
5. Stämmer av ett barn mot klasslistan.
6. Avbryter en order.

Förväntat
- Den som är admin ser knappen Admin i menyn och kommer till adminsidan med den. Andra ser den inte.
- Filtren och sökningen visar rätt rader.
- Ångra går tillbaka till Väntar på betalning.
- Packlistan har en påse per order, märkt med ordernummer och köpare, grupperad per barn i bokstavsordning.
- Lagersaldot sparas. Felaktiga prisnivåer nekas med ett meddelande.
- Det avstämda barnet får en bock i orderlistan.
- Att avbryta kräver två klick.

### S08 · Mobilen: sorter, kort, bilder och Swish-knapp
- **Enheter:** mobil
- **Körs:** automatiskt

Steg
1. Väljer ett motiv på en vara som har flera sorter, till exempel mörka hängen.
2. Går tillbaka till sortimentet och trycker på ett annat kort.
3. Öppnar en produktbild.
4. Beställer och tittar på betalningen.

Förväntat
- Sorten och kortet visar hur många som valts.
- Kortet leder till rätt vara.
- Bilden visas stort och går att stänga.
- Sidan går aldrig att skrolla i sidled.
- **Öppna Swish** är en länk till Swish med beloppet och meddelandet.

### S09 · Inloggningens kantfall
- **Enheter:** dator, mobil
- **Körs:** automatiskt

Steg
1. Skriver en ogiltig e-postadress.
2. Skriver fel kod och ber om en ny kod.
3. Fyller i ett namn med å, ä och ö och köper av ett barn vars namn börjar på Ä.
4. Loggar ut.

Förväntat
- Ogiltig e-post och fel kod ger tydliga felmeddelanden.
- Namnet med åäö visas rätt i menyn och i kassan. Barnets namn får stor bokstav även när det börjar på Ä.
- Efter utloggningen visar menyn **Logga in**. Startsidan har ingen hälsning, och Mina beställningar ber en logga in.

### S10 · Riktig inloggning med mejl
- **Enheter:** dator, mobil
- **Körs:** manuellt

Steg
1. Loggar in på den riktiga sidan med en egen e-postadress.

Förväntat
- Koden kommer inom någon minut från rodabergsskolan6c@gmail.com och hamnar inte i skräpposten.
- Koden fungerar en gång. En gammal kod nekas.

### S11 · Riktig Swish-betalning
- **Enheter:** mobil
- **Körs:** manuellt

Steg
1. Beställer på den riktiga sidan.
2. Skannar QR-koden med en annan telefon, eller trycker **Öppna Swish** i mobilen.

Förväntat
- Swish visar mottagaren Joel Wikström, rätt belopp och meddelandet "Julsaker 6C order XXXX".
- Avbryt i Swish. Admin avbryter testordern.

### S12 · Två köper den sista varan samtidigt
- **Enheter:** –
- **Körs:** databastest

Förväntat
- Bara den första beställningen går igenom. Den andra får beskedet att varan är slut, och inget säljs i övertid.

### S13 · Obetalda hålls tills admin släpper dem
- **Enheter:** dator, mobil
- **Körs:** automatiskt

Steg
1. En köpare beställer en vara med begränsat lager men betalar inte.
2. Det går mer än en timme.
3. Admin trycker **Släpp alla** i raden om obetalda äldre än en timme, och en gång till för att bekräfta.

Förväntat
- Varan är reserverad även efter en timme, och beställningen räknas som pågående. Inget släpps av sig självt.
- Adminsidan visar en rad med de obetalda som är äldre än en timme: ordernummer, köpare och belopp. Yngre beställningar är inte med.
- Efter släppet får admin besked om hur många som släpptes, raden försvinner och ordrarna finns under **Avbrutna**. Varan är tillbaka i lagret.
- Köparen ser **Avbruten** och numret att sms:a om hen redan har swishat. Admin kan fortfarande markera en släppt order som betald om varorna finns kvar.

### S14 · Riktiga mejl när admin markerar betald och lämnad
- **Enheter:** dator
- **Körs:** manuellt

Steg
1. Lägg en testorder på testadressen med din egen e-post.
2. Markera den som **Betald** på adminsidan.
3. Markera den som **Lämnad**.

Förväntat
- Efter Betald kommer ett mejl från rodabergsskolan6c@gmail.com med ordernummer, varor, att påsen skickas med barnet till skolan, länken till ordern och sms-numret. På testadressen har ämnet [TEST] först.
- Efter Lämnad kommer ett mejl om att barnet har fått påsen i skolan.
- Adminsidan visar "Mejl skickat till …" och raden visar när köparen mejlades.

---

### SNN · Mall: kort beskrivning
- **Enheter:** dator, mobil
- **Körs:** ej klart

Steg
1. …

Förväntat
- …

### S15 · Första och andra inloggningen
- **Enheter:** dator, mobil
- **Körs:** automatiskt

Steg
1. En ny köpare loggar in via menyn.
2. Försöker gå till Mina beställningar utan att ha fyllt i namnen.
3. Fyller i sitt namn och barnets förnamn.
4. Loggar ut och loggar in igen.

Förväntat
- Första inloggningen leder till sidan där man skriver sitt namn och barnets förnamn.
- Så länge namnen inte är ifyllda skickas man tillbaka dit.
- Efter namnen, och vid nästa inloggning, hamnar man bland varorna.
- Kontosidan visar barnet med stor bokstav.

