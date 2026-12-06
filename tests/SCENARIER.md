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

### S01 · Ny förälder beställer för första gången
- **Enheter:** dator, mobil
- **Körs:** automatiskt

Steg
1. Öppnar sidan utan att vara inloggad.
2. Lägger tre hängen i varukorgen: två ljusa och ett mörkt.
3. Går till kassan, loggar in med e-post och kod och fyller i sitt namn och barnets namn.
4. Lägger beställningen.

Förväntat
- Menyn visar **Logga in** innan inloggningen och förälderns förnamn efteråt.
- Varukorgsikonen i menyn visar antalet varor.
- Varukorgen finns kvar efter inloggningen, och barnet är förvalt.
- Ordersidan visar ordernummer, QR-kod och knappen **Öppna Swish**. Swish-länken innehåller beloppet och ordernumret.
- Varukorgen är tom efteråt. Menyn visar en pågående beställning, och startsidan säger att den väntar på betalning.

### S02 · Återkommande förälder beställer till ett annat barn
- **Enheter:** dator, mobil
- **Körs:** automatiskt

Steg
1. En förälder med en tidigare beställning loggar in via menyn.
2. Lägger ett glasunderläggspaket (6 st) i korgen och går till kassan.
3. Väljer **Ett annat barn** och skriver ett nytt namn.

Förväntat
- Efter inloggningen hamnar föräldern bland varorna, inte på kontosidan.
- Startsidan hälsar med förnamnet och visar beställningen som väntar på betalning.
- Det förra barnet är förvalt i kassan.
- Efter beställningen finns båda barnen att välja nästa gång.

### S03 · Priser och paket
- **Enheter:** dator, mobil
- **Körs:** automatiskt

Steg
1. Lägger 3 hängen, ljusa och mörka blandade, och sedan ett fjärde.
2. Lägger glasunderlägg ett i taget upp till 6, runda och takformade blandat.
3. Lägger 2 hängen och 1 kakform.

Förväntat
- 3 hängen kostar 120 kr och 4 kostar 165 kr.
- Glasunderlägg kostar 45 kr styck, 4 för 150 kr och 6 för 180 kr, oavsett form. 5 kostar 195 kr, och då föreslår sidan ett sjätte eftersom det blir billigare.
- Kakformar räknas inte ihop med hängen: 2 hängen och 1 kakform kostar 90 + 45 kr.
- Ett tips visas när det lönar sig att ta ett till.

### S04 · Lager tar slut
- **Enheter:** dator, mobil
- **Körs:** automatiskt

Steg
1. Försöker lägga fler av ett motiv än det finns kvar.
2. Tittar på ett motiv som är slut.

Förväntat
- Plusknappen slutar öka vid det antal som finns kvar.
- Ett motiv som är slut har ingen plusknapp och visas som slut.

### S05 · Förälder avbryter sin beställning
- **Enheter:** dator, mobil
- **Körs:** automatiskt

Steg
1. Lägger en beställning.
2. Trycker **Avbryt beställningen** och sedan en gång till för att bekräfta.

Förväntat
- Första trycket frågar, och det andra avbryter.
- Statusen blir Avbruten och lagret räknas tillbaka.
- Räknaren i menyn och raden på startsidan försvinner.

### S06 · Admin bockar av betalning och leverans
- **Enheter:** dator, mobil
- **Körs:** automatiskt

Steg
1. En förälder lägger en beställning.
2. Admin markerar den som **Betald** och sedan som **Skickad**.
3. Föräldern tittar på startsidan och under **Mina beställningar** efter varje steg.

Förväntat
- Efter Betald står det på startsidan att beställningen packas och skickas med barnet.
- Efter Skickad står statusen Skickad, och menyn räknar den inte längre som pågående.

### S07 · Admin: översikt, packlista, lager och barn
- **Enheter:** dator
- **Körs:** automatiskt

Steg
1. Filtrerar och söker bland ordrarna.
2. Markerar en order som betald och ångrar.
3. Öppnar packlistan.
4. Ändrar ett lagersaldo och ett pris, och skriver sedan in ett felaktigt pris.
5. Stämmer av ett barn mot klasslistan.
6. Avbryter en order.

Förväntat
- Filtren och sökningen visar rätt rader.
- Ångra går tillbaka till Väntar på betalning.
- Packlistan är grupperad per barn.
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
3. Fyller i namn med å, ä och ö och två barn.
4. Loggar ut.

Förväntat
- Ogiltig e-post och fel kod ger tydliga felmeddelanden.
- Namnet med åäö visas rätt i menyn och i kassan, och båda barnen går att välja.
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

---

### SNN · Mall: kort beskrivning
- **Enheter:** dator, mobil
- **Körs:** ej klart

Steg
1. …

Förväntat
- …
