"""Koden för scenarierna i tests/SCENARIER.md. Ett scenario = en funktion med @scenario("Snn").

Funktionen får t (se T i kor.py) och körs en gång per enhet. t.mobil säger vilken.
Demodata: se web/js/data.js. Påhittade beställningar finns redan (KQ7M, HX4T, RB9P, WN3F).
"""
import re
from kor import scenario

# Varianter som används i flera scenarier
LJUS = "ljusa-karlbergs-slott"
LJUS2 = "ljusa-matteuskyrkan"
MORK = "morka-sven-harrys"
RUND = "coasters-runda-bonniers-konsthall"
TAK = "coasters-tak-karlbergs-slott"
KAKA = "kakformar-sven-harrys"
LITE_KVAR = "julstjarna-sackvav"   # 2 kvar
LAGER = "elefantstjarna"           # 5 kvar; övriga varor har lagerspärr och visar lagret
SLUT_MOTIV = "morka-koppartalten"  # 0 i lager, men Vasastansmotiven går att efterbeställa


def ny_forälder_med_order(t, epost="ny@exempel.se", namn="Nora Nyberg", barn="Nils", vara=LJUS):
    """Loggar in en ny förälder, beställer en vara (ett ljust hänge) och returnerar ordernumret."""
    t.oppna("/")
    t.logga_in(epost, namn, [barn])
    t.oppna("/")
    t.plus(vara)
    t.till_kassan()
    return t.bestall()


@scenario("S01")
def s01(t):
    t.oppna("/")
    t.kolla("Logga in" in t.meny(), "menyn visar Logga in")
    t.kolla(t.page.locator(".statusrad").count() == 0, "ingen hälsning när man inte är inloggad")
    t.kolla("rödabergsskolan" in t.text(".logo").lower() and "klass 6c" in t.text(".logo").lower() and "Julförsäljning – klass 6C" in t.text("h1"), "sidhuvudet säger Rödabergsskolan – klass 6C och rubriken Julförsäljning – klass 6C")
    t.kolla("framtagna särskilt för klassen" in t.text(".intro"), "texten säger att motiven är framtagna för klassen")
    t.kolla(t.page.evaluate("document.documentElement.scrollWidth") <= t.page.viewport_size["width"], "sidan är inte bredare än skärmen")
    sort = t.text(".rutnat")
    t.kolla("19 kvar" not in sort and "Bara 3 kvar" in sort, "lagret visas bara när det är 5 eller färre kvar")
    bilder = t.page.locator(".intro-bilder img")
    t.kolla(bilder.count() == 2 and all(bilder.nth(i).evaluate("i => i.complete && i.naturalWidth > 0") for i in range(2)), "startsidan visar de två bilderna från granen")
    t.plus(LJUS, 2)
    t.plus(MORK)
    t.kolla(t.rakn("#/kassa") == 3, f"varukorgen i menyn visar 3 (visar {t.rakn('#/kassa')})")
    t.kolla("120 kr" in t.korgrad(), "raden längst ner visar 120 kr")
    t.bild("sortiment-med-korg")

    t.till_kassan()
    t.krav(t.page.locator('form[data-form="epost"]').count() == 1, "kassan ber om inloggning")
    t.logga_in("anna@exempel.se", via_meny=False)
    t.krav(t.page.locator('form[data-form="profil"]').count() == 1, "ny förälder får fylla i namn")
    t.bild("kassa-profil", hela=True)
    t.kolla(t.page.locator("#namn").count() == 1 and t.page.locator("#profil-barn").count() == 1,
            "profilen frågar efter köparens namn och barnets förnamn")
    t.fyll_profil("Anna Andersson")
    t.kolla(t.page.locator('form[data-form="profil"]').count() == 1 and "Anna" not in t.meny(),
            "det går inte att gå vidare utan barnets namn")
    t.fyll_profil("Anna Andersson", ["maja"])
    t.kolla("Anna" in t.meny() and "Logga in" not in t.meny(), "menyn visar förnamnet")
    t.kolla(t.rakn("#/kassa") == 3, "varukorgen finns kvar efter inloggningen")
    t.kolla("Vilket barn i 6C köper du av" in t.text(), "kassan frågar vilket barn man köper av")
    t.kolla(t.page.input_value("#barn-namn") == "Maja", "barnet från profilen är förifyllt med stor bokstav")
    t.kolla("120 kr" in t.text(), "kassan visar 120 kr")
    t.page.fill("#best-kommentar", "Vi hämtar efter jobbet")
    t.bild("kassa-bestall", hela=True)

    nr = t.bestall()
    t.kolla("Vi hämtar efter jobbet" in t.text(".kommentar"), "kommentaren syns på ordersidan")
    t.kolla(t.page.locator(".qr svg").count() == 1, f"ordersidan för {nr} har en QR-kod")
    href = t.page.get_attribute("text=Öppna Swish", "href") or ""
    t.kolla(href.startswith("https://app.swish.nu/1/p/sw/?sw=") and "amt=120" in href and nr in href, "Swish-länken har belopp och ordernummer")
    t.kolla(t.rakn("#/kassa") == 0, "varukorgen är tom efter beställningen")
    t.kolla(t.rakn("#/mina") == 1, "menyn visar en pågående beställning")
    t.kolla("Maja" in t.text() and "Vi mejlar när betalningen är avstämd" in t.text(".order-status") and "skräpposten" in t.text(".order-status"), "barnets namn med stor bokstav, att vi mejlar när betalningen är avstämd, och tipset om skräpposten")
    t.kolla(t.page.locator('[data-a="anmal"]').count() == 0 and "Jag har betalat" not in t.text(), "ingen knapp Jag har betalat")
    t.kolla(t.text("#view .pill") == "Beställd", "köparen ser statusen Beställd: " + t.text("#view .pill"))
    t.kolla(f"Står inte {nr} i meddelandet" in t.text(".betala"), "kort påminnelse om ordernumret i Swish-meddelandet")
    t.bild("order", hela=True)

    t.oppna("/")
    s = t.text(".statusrad")
    t.kolla("Hej Anna" in s and nr in s and "Beställd" in s, "startsidan säger kort att ordern är beställd")
    t.page.click(".statusrad >> text=Betala med Swish")
    t.page.wait_for_selector(".qr svg")
    t.kolla(nr in t.page.inner_text("#view h2"), "knappen leder till betalningen")
    t.oppna("/")
    t.bild("startsida-inloggad")


@scenario("S02")
def s02(t):
    nr1 = ny_forälder_med_order(t, "bo@exempel.se", "Bo Berg", "Bea")
    t.logga_ut()
    t.kolla("Logga in" in t.meny(), "utloggad")

    t.oppna("/")
    t.logga_in("bo@exempel.se")
    t.kolla(t.page.locator("#sortiment").count() == 1, "hamnar bland varorna efter inloggningen")
    s = t.text(".statusrad")
    t.kolla("Hej Bo" in s and nr1 in s, "startsidan hälsar och visar den obetalda ordern")
    t.kolla(t.rakn("#/mina") == 1, "menyn visar en pågående beställning")
    t.kolla(t.page.evaluate("document.documentElement.scrollWidth") <= t.page.viewport_size["width"], "menyn får plats även med knappen Admin")
    t.bild("inloggad-igen")

    t.plus(RUND, 3)
    t.plus(TAK, 3)
    t.kolla("190 kr" in t.korgrad(), "3 runda och 3 takformade blandas: 4 för 120 + 2 × 35 = 190 kr")
    t.till_kassan()
    t.kolla(t.page.input_value("#barn-namn") == "Bea", "förra barnet är förifyllt")
    nr2 = t.bestall("Bill")
    t.kolla(nr2 != nr1, "ny order " + nr2)
    t.kolla(t.rakn("#/mina") == 2, "menyn visar två pågående")

    t.oppna("/")
    t.kolla("2 beställningar" in t.text(".statusrad"), "startsidan sammanfattar två obetalda")
    t.plus(LJUS)
    t.till_kassan()
    t.kolla(t.page.input_value("#barn-namn") == "Bill", "senaste barnet är förifyllt")
    t.bild("kassa-senaste-barn", hela=True)


@scenario("S03")
def s03(t):
    t.oppna("/")
    t.plus(LJUS, 2)
    t.kolla("1 till kostar bara 30 kr" in t.korgrad(), "tips vid två hängen")
    t.plus(MORK)
    t.kolla("120 kr" in t.korgrad(), "3 blandade hängen = 120 kr")
    t.plus(LJUS2)
    t.kolla("165 kr" in t.korgrad(), "4 hängen = 165 kr")
    t.minus(LJUS, 2); t.minus(MORK); t.minus(LJUS2)
    t.kolla(t.rakn("#/kassa") == 0, "korgen tom igen")

    t.plus(RUND)
    t.kolla("35 kr" in t.korgrad(), "1 glasunderlägg = 35 kr")
    t.plus(TAK, 3)
    t.kolla("120 kr" in t.korgrad(), "4 glasunderlägg, runda och takformade = 120 kr")
    t.plus(RUND)
    t.kolla("155 kr" in t.korgrad(), "5 = 155 kr: " + t.korgrad().replace("\n", " | "))
    t.bild("fem-glasunderlagg")
    t.plus(RUND)
    t.kolla("190 kr" in t.korgrad(), "6 glasunderlägg = 190 kr")
    t.minus(RUND, 3); t.minus(TAK, 3)
    t.kolla(t.rakn("#/kassa") == 0, "korgen tom igen")

    t.plus(LJUS, 2)
    t.plus(KAKA)
    t.kolla("135 kr" in t.korgrad(), "2 hängen + 1 kakform = 135 kr, inte 120")
    t.bild("hangen-och-kakform")
    if not t.mobil:
        priser = t.page.locator("#cartbar .mk-grupp .gp-pris b").all_inner_texts()
        t.kolla(priser == ["90 kr", "45 kr"], f"varukorgen bredvid varorna visar 90 kr och 45 kr per grupp ({priser})")


@scenario("S04")
def s04(t):
    t.oppna("/")
    fore = t.kvar(LITE_KVAR)
    t.kolla(fore == 2, f"{LITE_KVAR} har 2 kvar (visar {fore})")
    t.plus(LITE_KVAR, 2)
    t.kolla(not t.kan_oka(LITE_KVAR), "plusknappen går inte att trycka på vid 2")
    t.kolla(t.rakn("#/kassa") == 2, "2 i korgen")
    t.visa_variant(SLUT_MOTIV)
    rad = t.page.locator(f'[data-v="{SLUT_MOTIV}"]').first.inner_text()
    t.kolla("kvar" not in rad and "slut" not in rad.lower(), "Vasastansmotiven visar inget lager: " + rad.replace("\n", " "))
    t.kolla(t.kan_oka(SLUT_MOTIV), "ett motiv som är slut i lager går ändå att beställa")
    t.plus(SLUT_MOTIV, 2)
    t.kolla(t.rakn("#/kassa") == 4, "2 till i korgen, 4 totalt")
    t.bild("lager-slut")


@scenario("S05")
def s05(t):
    fore = None
    t.oppna("/")
    fore = t.kvar(LAGER)
    nr = ny_forälder_med_order(t, "ida@exempel.se", "Ida Isaksson", "Ivar Isaksson", vara=LAGER)
    t.oppna("/")
    t.kolla(t.kvar(LAGER) == fore - 1, f"lagret minskade med 1 ({fore} → {t.kvar(LAGER)})")
    t.oppna("/order/" + nr)
    knapp = t.page.locator('[data-a="avbryt"]')
    knapp.click()
    t.kolla("igen" in knapp.inner_text().lower() or "säker" in knapp.inner_text().lower(), "första trycket frågar: " + knapp.inner_text())
    t.bild("avbryt-fraga")
    knapp.click()
    t.vanta(500)
    t.kolla("Avbruten" in t.text(), "statusen blir Avbruten")
    t.kolla(t.rakn("#/mina") == 0, "räknaren i menyn försvinner")
    t.oppna("/")
    t.kolla(t.page.locator(".statusrad.aktiv").count() == 0, "startsidan visar ingen obetald order")
    t.kolla(t.kvar(LAGER) == fore, "lagret är tillbaka")
    t.oppna("/")
    t.plus(LJUS)
    t.till_kassan()
    nr2 = t.bestall()
    t.admin()
    t.admin_status(nr2, "betald")
    t.oppna("/order/" + nr2)
    t.kolla(t.page.locator('[data-a="avbryt"]').count() == 0, "när betalningen är avstämd går det inte att avbryta själv")


@scenario("S06")
def s06(t):
    nr = ny_forälder_med_order(t, "olle@exempel.se", "Olle Olsson", "Otto")
    t.oppna("/order/" + nr)
    t.kolla("Vi mejlar när betalningen är avstämd" in t.text(".order-status"), "ordersidan säger att vi mejlar när betalningen är avstämd")
    t.kolla("skolan" in t.text(".order-status") and "Otto" in t.text(".order-status"), "ordersidan säger att varorna skickas med Otto till skolan")
    t.kolla("Vasastan" not in t.text("#view") and t.page.locator('form[data-form="boka"]').count() == 0, "ingen hämtning och ingen bokning")
    t.oppna("/")
    t.kolla("Beställd" in t.text(".statusrad") and nr in t.text(".statusrad"), "startsidan: ordern är beställd")
    t.kolla(t.page.locator("#nav .rakn.varn").count() == 0, "räknaren är inte orange")

    t.admin()
    rad = f'tr:has-text("{nr}")'
    t.krav(t.page.locator(rad).count() == 1, "admin ser ordern")
    t.page.click('[data-a="filter"][data-f="ny"]')
    t.vanta()
    t.kolla(t.page.locator(rad).count() == 1, "ordern syns under Obetalda")
    t.admin_status(nr, "betald")
    t.kolla("Mejl skickat" in t.page.inner_text("#toast"), "admin får besked om att mejlet gick iväg: " + t.page.inner_text("#toast"))
    t.page.click('[data-a="filter"][data-f="betald"]')
    t.vanta()
    t.kolla(t.page.locator(rad).count() == 1, "ordern syns under Att lämna")
    t.kolla("Mejlat: betalning" in t.text(rad), "raden visar att köparen är mejlad")
    t.kolla("Ingen tid" not in t.text(rad), "ingen bokad tid på raden")
    t.bild("admin-betald", hela=True)
    t.oppna("/")
    s = t.text(".statusrad")
    t.kolla("Betald" in s and "Otto till skolan" in s, "startsidan: betald, skickas med Otto till skolan")
    t.kolla(t.rakn("#/mina") == 1, "fortfarande en pågående")
    t.oppna("/order/" + nr)
    t.kolla("packas" in t.text("#view .pill"), "ordern visar Betald, packas: " + t.text("#view .pill"))
    t.kolla(nr in t.text(".leverans") and "Otto" in t.text(".leverans") and "skolan" in t.text(".leverans"), "leveransrutan: påsen märkt med ordernumret till Otto i skolan")
    t.kolla("070-441 91 04" in t.text(".leverans"), "ordersidan har numret att sms:a")
    t.kolla("Exempelgatan" not in t.text() and "Boka" not in t.text("#view"), "ingen adress och ingen bokning")
    t.bild("leverans-ordersida", hela=True)

    t.admin()
    t.admin_status(nr, "hamtad")
    t.kolla("Mejl skickat" in t.page.inner_text("#toast"), "Lämnad mejlar köparen: " + t.page.inner_text("#toast"))
    t.kolla("lämnad" in t.text(rad) and "Ångra lämnad" in t.text(rad), "raden visar Lämnad och att mejlet om det har gått")
    t.oppna("/order/" + nr)
    t.kolla("Lämnad i skolan" in t.text("#view .pill"), "ordern visar Lämnad i skolan")
    t.kolla(t.rakn("#/mina") == 0, "lämnad räknas inte som pågående")
    t.oppna("/")
    t.kolla("Du är inloggad" in t.text(".statusrad"), "startsidan har bara en enkel hälsning")
    t.bild("lamnad")


@scenario("S13")
def s13(t):
    t.oppna("/")
    fore = t.kvar(LAGER)
    nr = ny_forälder_med_order(t, "tid@exempel.se", "Tina Tid", "Tora", vara=LAGER)
    t.oppna("/")
    t.kolla(t.kvar(LAGER) == fore - 1, "beställningen reserverar varan")
    t.aldra_order(nr, 61)
    t.oppna("/")
    t.kolla(t.kvar(LAGER) == fore - 1, "efter en timme håller beställningen fortfarande varan")
    t.kolla(t.rakn("#/mina") == 1, "den obetalda beställningen räknas fortfarande som pågående")

    t.admin()
    rad = t.text(".slapp")
    t.kolla(nr in rad and "KQ7M" in rad, "admin ser vilka obetalda som är äldre än en timme: " + rad[:120])
    t.bild("slapp", hela=True)
    knapp = t.page.locator('[data-a="slapp"]')
    knapp.click()
    t.kolla("igen" in knapp.inner_text().lower(), "första trycket frågar: " + knapp.inner_text())
    knapp.click()
    t.page.wait_for_selector('#toast:has-text("släppt")')
    t.vanta()
    t.kolla("släppta" in t.page.inner_text("#toast"), "admin får besked om släppet: " + t.page.inner_text("#toast"))
    t.kolla(t.page.locator(".slapp").count() == 0, "raden om obetalda försvinner")
    t.page.click('[data-a="filter"][data-f="avbruten"]')
    t.vanta()
    t.kolla(t.page.locator(f'tr:has-text("{nr}")').count() == 1, "den släppta ordern finns under Avbrutna")

    t.oppna("/")
    t.kolla(t.kvar(LAGER) == fore, "varan är tillbaka i lagret")
    t.kolla(t.rakn("#/mina") == 0, "den släppta beställningen räknas inte som pågående")
    t.oppna("/order/" + nr)
    t.kolla("Avbruten" in t.text("#view .pill") and "070-441 91 04" in t.text(".order-status"), "köparen ser Avbruten och numret att sms:a om hen redan har swishat")
    t.bild("slappt", hela=True)


@scenario("S07")
def s07(t):
    nr = ny_forälder_med_order(t, "admin@exempel.se", "Ada Admin", "Alma Admin")
    t.oppna("/")
    t.krav(t.page.locator("#nav .nav-admin").count() == 1, "admin har knappen Admin i menyn")
    t.page.click("#nav .nav-admin")
    t.page.wait_for_selector(".tabs")
    t.kolla("admin.html" in t.page.url, "knappen Admin leder till adminsidan")
    t.admin()
    t.bild("ordrar", hela=True)
    t.page.click('[data-a="filter"][data-f="ny"]')
    t.vanta()
    t.kolla(t.page.locator(".grid tbody tr:has-text('Väntar på betalning')").count() == t.page.locator(".grid tbody tr").count(),
            "filtret Väntar på betalning visar bara obetalda")
    t.page.click('[data-a="filter"][data-f="aktiva"]')
    t.page.fill("#sok", "alma")
    t.vanta()
    t.kolla(t.page.locator(".grid tbody tr").count() == 1 and nr in t.text(".grid tbody"), "sökning på barnets namn hittar ordern")
    t.page.fill("#sok", "")
    t.vanta()

    rad = f'tr:has-text("{nr}")'
    t.page.click(f'{rad} [data-s="betald"]')
    t.page.wait_for_selector(f'{rad} [data-s="ny"]')
    t.page.click(f'{rad} [data-s="ny"]')
    t.page.wait_for_selector(f'{rad} [data-s="betald"]')
    t.kolla("Väntar på betalning" in t.text(rad), "Ångra betald går tillbaka")
    t.page.click(f'{rad} [data-s="betald"]')
    t.page.wait_for_selector(f'{rad} [data-s="hamtad"]')

    t.page.click('[data-f="packlista"]')
    t.page.wait_for_selector(".packlista")
    blk = t.text('section.block:has(h2:has-text("Alma"))')
    t.kolla(nr in blk and "Ljusa hängen" in blk and "1 påse" in blk, "packlistan har en påse märkt med ordernumret under Alma")
    t.bild("packlista", hela=True)

    t.page.click('[data-f="lager"]')
    falt = '[data-variant="ljusa-stadsbiblioteket"][data-falt="antal_totalt"]'
    t.page.wait_for_selector(falt)
    t.page.fill(falt, "12")
    t.page.dispatch_event(falt, "change")
    t.vanta(400)
    t.kolla(t.page.input_value(falt) == "12", "lagersaldot sparas")
    t.page.fill('[data-nivaer="etiketter"]', "1:65 abc")
    t.page.dispatch_event('[data-nivaer="etiketter"]', "change")
    t.vanta(300)
    t.kolla("Förstår inte" in t.page.inner_text("#toast"), "felaktiga prisnivåer nekas")
    t.bild("lager")

    t.page.click('[data-f="barn"]')
    t.page.wait_for_selector('select[data-avst="alma admin"]')
    t.page.select_option('select[data-avst="alma admin"]', "ok")
    t.vanta(400)
    t.page.click('[data-f="ordrar"]')
    t.vanta()
    t.kolla(t.page.locator(f"{rad} .mark.ok").count() == 1, "det avstämda barnet har en bock")

    t.page.click('tr:has-text("RB9P") [data-s="avbruten"]')
    t.kolla(t.page.inner_text('tr:has-text("RB9P") [data-s="avbruten"]') == "Säker?", "Avbryt frågar först")
    t.page.click('tr:has-text("RB9P") [data-s="avbruten"]')
    t.page.click('[data-a="filter"][data-f="avbruten"]')
    t.page.wait_for_selector('tr:has-text("RB9P")')
    t.kolla("Avbruten" in t.text('tr:has-text("RB9P")'), "andra klicket avbryter")


@scenario("S08")
def s08(t):
    # Flikarna är varans sorter (t.ex. Ljusa/Mörka) och korten är varorna i sortimentet.
    t.oppna("/")
    t.page.click('.ruta[data-id="morka"]')
    t.page.wait_for_selector('[data-a="sort"][data-id="morka"][aria-current]')
    t.plus("morka-bonniers-konsthall")
    t.kolla(t.page.inner_text('[data-a="sort"][data-id="morka"] .badge') == "1", "sorten Mörka visar 1")
    t.oppna("/")
    t.kolla("1 i korgen" in t.page.inner_text('.ruta[data-id="morka"]'), "kortet Mörka hängen visar 1 i korgen")
    t.page.click('.ruta[data-id="kakformar"]')
    t.vanta(600)
    t.kolla(t.page.evaluate("location.hash") == "#/vara/kakformar" and "Kakformar" in t.page.inner_text("#view h1"), "kortet Kakformar leder till kakformarna")
    t.bild("kakformar")

    t.page.locator('#motivtabell [data-a="visabild"]').first.click()
    t.page.wait_for_selector(".bildvisning")
    t.bild("bildvisning")
    t.page.click('.bildvisning [data-bv="stang"]')
    t.kolla(t.page.locator(".bildvisning").count() == 0, "bildvisningen stängs")

    for route in ["/", "/vara/ljusa", "/kassa"]:
        t.oppna(route)
        t.kolla(t.page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), f"ingen sidledsskroll på {route}")
    t.logga_in("mobil@exempel.se", "Mo Bil", ["Mi Bil"], via_meny=False)
    nr = t.bestall()
    href = t.page.get_attribute("text=Öppna Swish", "href") or ""
    t.kolla("amt=45" in href and nr in href, "Öppna Swish har belopp och ordernummer")
    t.kolla(t.page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "ingen sidledsskroll på ordersidan")
    t.bild("order-mobil", hela=True)


@scenario("S09")
def s09(t):
    t.oppna("/")
    t.menylank("#/konto").click()
    t.page.wait_for_selector('form[data-form="epost"]')
    t.skicka_epost("inte-en-adress")
    t.vanta(300)
    fel = t.page.locator("#view .err").all_inner_texts()
    giltig = t.page.evaluate("document.getElementById('epost')?.validity.valid ?? true")
    t.kolla(fel or not giltig, "ogiltig e-post stoppas")
    t.skicka_epost("asa.oberg@exempel.se")
    t.skriv_kod("000000")
    t.kolla("stämmer inte" in t.text(), "fel kod ger felmeddelande")
    t.bild("fel-kod")
    nykod = t.page.locator('[data-a="nykod"]')
    if nykod.count():
        nykod.click()
        t.vanta(300)
    t.skriv_kod()
    t.krav(t.page.locator('form[data-form="profil"]').count() == 1, "profilformuläret visas")
    t.fyll_profil("Åsa Öberg-Ärlig", ["Örjan"])
    t.kolla("Åsa" in t.meny(), "menyn visar Åsa")
    t.plus(LJUS)
    t.till_kassan()
    t.page.fill("#barn-namn", "älva")
    t.bestall()
    t.kolla("Älva" in t.text(), "barnnamnet med åäö får stor bokstav: Älva")
    t.plus(LJUS)
    t.till_kassan()
    t.kolla(t.page.input_value("#barn-namn") == "Älva", "nästa gång är Älva förifyllt")
    t.kolla("Åsa Öberg-Ärlig" in t.text(), "namnet med åäö visas i kassan")
    t.bild("kassa-aao", hela=True)

    t.logga_ut()
    t.oppna("/")
    t.kolla("Logga in" in t.meny() and "Åsa" not in t.meny(), "efter utloggning visar menyn Logga in")
    t.kolla(t.page.locator(".statusrad").count() == 0, "ingen hälsning efter utloggning")
    t.oppna("/mina")
    t.kolla(t.page.locator('form[data-form="epost"]').count() == 1, "Mina beställningar ber en logga in")


@scenario("S15")
def s15(t):
    t.oppna("/")
    t.logga_in("ny@exempel.se")
    t.krav(t.page.locator('form[data-form="profil"]').count() == 1, "första inloggningen leder till sidan med namnen")
    t.kolla("Välkommen" in t.text(), "sidan hälsar välkommen")
    t.oppna("/mina")
    t.kolla(t.page.locator('form[data-form="profil"]').count() == 1, "utan namn skickas man tillbaka till namnsidan")
    t.bild("namnsida", hela=True)
    t.fyll_profil("Nils Ny", ["nora"])
    t.vanta(300)
    t.kolla(t.page.locator('form[data-form="profil"]').count() == 0, "efter namnen går man vidare")
    t.kolla(t.page.locator(".kort, .matris, [data-variant]").count() > 0 or "Sortiment" in t.text(), "man hamnar bland varorna")

    t.logga_ut()
    t.oppna("/")
    t.logga_in("ny@exempel.se")
    t.vanta(300)
    t.kolla(t.page.locator('form[data-form="profil"]').count() == 0, "andra inloggningen går inte till namnsidan")
    t.kolla(t.page.evaluate("location.hash") in ("#/", ""), f"andra inloggningen leder till varorna (hash {t.page.evaluate('location.hash')})")
    t.bild("andra-inloggningen")

    t.menylank("#/konto").click()
    t.kolla(t.page.input_value("#profil-barn") == "Nora", "kontosidan visar barnet från profilen")

