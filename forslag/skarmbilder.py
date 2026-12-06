"""Tar skärmbilderna till förslaget. Kör: python3 forslag/skarmbilder.py

Sidan körs lokalt i demoläge (samma knep som tests/webb/kor.py): config.js byts mot en
config utan Supabase-adress, så allt sparas i webbläsaren och koden är 123456.
"""
import functools, http.server, socketserver, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROT = Path(__file__).resolve().parents[1]
UT = Path(__file__).resolve().parent
DEMO_CONFIG = ('export const CONFIG = { supabaseUrl: "", supabaseAnonKey: "", '
               'swishNummer: "0704419104", swishNamn: "Joel Wikström", klass: "6C" };')
ENHETER = {
    "dator": dict(viewport={"width": 1280, "height": 860}),
    "mobil": dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True),
}

class Tyst(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def server():
    socketserver.TCPServer.allow_reuse_address = True
    s = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(Tyst, directory=str(ROT / "web")))
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s, f"http://127.0.0.1:{s.server_address[1]}/"

def kor(p, bas, enhet, endast):
    ctx = p.chromium.launch().new_context(**ENHETER[enhet], locale="sv-SE")
    ctx.route("**/js/config.js", lambda r: r.fulfill(status=200, content_type="text/javascript", body=DEMO_CONFIG))
    sida = ctx.new_page()
    fel = []
    sida.on("pageerror", lambda e: fel.append(str(e)))
    sida.on("console", lambda m: fel.append(m.text) if m.type == "error" else None)
    nr = [0]

    def bild(namn, hela=False, till=None):
        nr[0] += 1
        if endast and not any(e in namn for e in endast):
            return
        sida.evaluate("document.getElementById('toast')?.remove()")
        if hela and enhet == "mobil":
            hela = False  # mobilen: en skärm längre ner i stället för hela sidan (raden längst ner är fast)
            till = till or "footer"
        if till:
            sida.locator(till).first.evaluate("e => e.scrollIntoView({block: 'end'})")
        else:
            sida.evaluate("window.scrollTo(0, 0)")
        sida.wait_for_timeout(250)
        sida.screenshot(path=str(UT / f"{enhet}-{nr[0]:02d}-{namn}.png"), full_page=hela)
        assert sida.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), f"sidledsskroll: {namn}"

    def gaa(route):
        sida.goto(f"{bas}index.html#{route}")
        sida.wait_for_selector("#view > :not(.hint)")
        sida.wait_for_timeout(300)

    def plus(vid, n=1):
        for _ in range(n):
            sida.click(f'#view [data-a="inc"][data-id="{vid}"]')
            sida.wait_for_timeout(60)

    gaa("/")
    bild("start-utloggad")
    bild("start-utloggad-hela", hela=True)
    sida.click('[data-a="vy"][data-id="lista"]')
    bild("start-lista", hela=enhet == "dator")
    sida.click('[data-a="vy"][data-id="bilder"]')

    gaa("/vara/coasters-runda"); plus("coasters-runda-koppartalten", 3)
    gaa("/vara/coasters-tak"); plus("coasters-tak-gustav-vasa-kyrka", 2)
    gaa("/vara/morka"); plus("morka-sven-harrys")
    gaa("/vara/ljusa"); plus("ljusa-karlbergs-slott", 2)
    bild("vara-med-valda")
    bild("vara-med-valda-tabell", hela=True, till="#view .gruppsumma")
    sida.click('#view [data-a="visabild"] >> nth=2')
    sida.wait_for_selector(".bildvisning")
    bild("bildvisning")
    sida.click(".bildvisning .bv-stang")

    gaa("/kassa")
    bild("kassa-utloggad", hela=True)
    sida.click('#nav a[href="#/konto"]')
    sida.wait_for_selector("#view .smal #epost")
    sida.fill("#epost", "anna.andersson@exempel.se")
    sida.click('form[data-form="epost"] button[type="submit"]')
    sida.wait_for_selector("#kod")
    bild("inloggning-kod")
    sida.fill("#kod", "123456")
    sida.click('form[data-form="kod"] button[type="submit"]')
    sida.wait_for_selector("#namn")
    sida.fill("#namn", "Anna Andersson")
    sida.locator("[data-barn]").first.fill("Maja Andersson")
    sida.click('[data-a="merbarn"]')
    sida.locator("[data-barn]").nth(1).fill("Elis Andersson")
    bild("inloggning-profil")
    sida.click('form[data-form="profil"] button[type="submit"]')
    sida.wait_for_selector('form[data-form="bestall"]')
    bild("kassa-inloggad", hela=True)
    if enhet == "mobil":
        bild("kassa-inloggad-overst")
    sida.click('form[data-form="bestall"] button[type="submit"]')
    sida.wait_for_selector(".qr svg")
    bild("order-swish")
    bild("order-swish-hela", hela=True)
    gaa("/")
    bild("start-inloggad-obetald")
    gaa("/mina")
    bild("mina-bestallningar")
    ctx.close()
    if fel:
        print(enhet, "konsolfel:", fel)

def main():
    endast = sys.argv[1:]
    s, bas = server()
    with sync_playwright() as p:
        for enhet in ENHETER:
            kor(p, bas, enhet, endast)
    s.shutdown()
    print("Klart:", UT)

if __name__ == "__main__":
    main()
