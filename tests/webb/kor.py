"""Kör scenarierna i tests/SCENARIER.md i en riktig webbläsare (Playwright, Chromium).

Sidan körs lokalt i demoläge: data i webbläsarens localStorage, inloggningskoden 123456.
Varje scenario körs i ett nytt, tomt webbläsarfönster per enhet (dator 1280x800, mobil 390x844).

    python3 tests/webb/kor.py              # alla automatiska scenarier
    python3 tests/webb/kor.py S03 S05      # bara några
    python3 tests/webb/kor.py --enhet mobil

Kräver: pip install playwright && playwright install chromium
"""
import argparse, functools, http.server, re, shutil, socketserver, sys, threading, time, traceback
from pathlib import Path

from playwright.sync_api import sync_playwright

ROT = Path(__file__).resolve().parents[2]
WEBB = ROT / "web"
UT = Path(__file__).resolve().parent / "resultat"
SCENARIER_MD = ROT / "tests" / "SCENARIER.md"

ENHETER = {
    "dator": dict(viewport={"width": 1280, "height": 800}),
    "mobil": dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True),
}
DEMO_CONFIG = ('export const CONFIG = { supabaseUrl: "", supabaseAnonKey: "", '
               'swishNummer: "0704419104", swishNamn: "Joel Wikström", klass: "6C", avsandare: "rodabergsskolan6c@gmail.com", '
               'hamtstalle: "hos oss i Vasastan", hamttid: "mellan 18 och 21", hamtSista: "2026-12-17", hamtInteDagar: [5, 6], smsNummer: "0704419104", smsNamn: "Joel" };')

# Artiklar med motiv i matrisen. Variant-id börjar med artikelns id.
MATRISARTIKLAR = ["coasters-runda", "coasters-tak", "kakformar", "ljusa", "morka"]


# ---------------------------------------------------------------------------
# Scenarier: läses från SCENARIER.md, koden registreras med @scenario
# ---------------------------------------------------------------------------
REGISTER = {}

def scenario(sid):
    def dekorera(f):
        REGISTER[sid] = f
        return f
    return dekorera

def las_scenarier():
    text = SCENARIER_MD.read_text(encoding="utf-8")
    lista = []
    for m in re.finditer(r"^### (S\d+) · (.+?)\n(.*?)(?=^### |\Z)", text, re.S | re.M):
        sid, titel, kropp = m.groups()
        enh = re.search(r"\*\*Enheter:\*\*\s*(.+)", kropp)
        kors = re.search(r"\*\*Körs:\*\*\s*(.+)", kropp)
        lista.append(dict(id=sid, titel=titel.strip(),
                          enheter=[e.strip() for e in enh.group(1).split(",") if e.strip() in ENHETER] if enh else [],
                          kors=kors.group(1).strip() if kors else "ej klart"))
    return lista


# ---------------------------------------------------------------------------
# Hjälpmedel som scenarierna använder
# ---------------------------------------------------------------------------
class Fel(Exception):
    pass

class T:
    """Ett scenario på en enhet: sidan, kontroller och skärmbilder."""

    def __init__(self, sid, enhet, sida, bas, mapp):
        self.sid, self.enhet, self.page, self.bas, self.mapp = sid, enhet, sida, bas, mapp
        self.mobil = enhet == "mobil"
        self.kontroller, self.bilder, self.konsolfel = [], [], []
        self._nr = 0
        sida.on("pageerror", lambda e: self.konsolfel.append(str(e)))
        sida.on("console", lambda m: self.konsolfel.append(m.text) if m.type == "error" else None)

    # Kontroller -----------------------------------------------------------
    def kolla(self, villkor, text):
        self.kontroller.append((bool(villkor), text))
        print(f"    {'OK ' if villkor else 'FEL'}  {text}")
        return bool(villkor)

    def krav(self, villkor, text):
        """Som kolla, men avbryter scenariot om det inte stämmer."""
        if not self.kolla(villkor, text):
            raise Fel(text)

    def bild(self, namn, hela=False):
        self._nr += 1
        fil = self.mapp / f"{self._nr:02d}-{namn}.png"
        self.page.screenshot(path=str(fil), full_page=hela)
        self.bilder.append(fil)

    # Navigering -----------------------------------------------------------
    def oppna(self, route="/"):
        self.page.goto(f"{self.bas}index.html#{route}")
        self.page.wait_for_selector("#view > :not(.hint)")
        self.vanta()

    def admin(self):
        self.page.goto(f"{self.bas}admin.html")
        self.page.wait_for_selector(".tabs")
        self.vanta()

    def vanta(self, ms=250):
        self.page.wait_for_timeout(ms)

    def meny(self):
        return self.page.inner_text("#nav")

    def menylank(self, href):
        return self.page.locator(f'#nav a[href="{href}"]')

    def rakn(self, href):
        """Räknaren på en menylänk, 0 om den saknas."""
        r = self.menylank(href).locator(".rakn")
        return int(r.inner_text()) if r.count() else 0

    def korgrad(self):
        """Varukorgen bredvid varorna: till höger på datorn, raden längst ner på mobilen."""
        k = self.page.locator("#cartbar .minikorg:not(.tom)")
        return k.inner_text() if k.count() else ""

    def text(self, sel="#view"):
        return self.page.inner_text(sel)

    # Varukorgen -----------------------------------------------------------
    def visa_variant(self, vid):
        """Går till varans sida om varianten inte redan syns (sortimentet är ett rutnät med en sida per vara)."""
        if self.page.locator(f'#view [data-v="{vid}"]').count():
            return
        if not self.page.locator("#view .ruta[data-id]").count():
            self.oppna("/")
        if self.page.locator(f'#view [data-v="{vid}"]').count():  # listvyn visar allt
            return
        ids = self.page.locator("#view .ruta[data-id]").evaluate_all("els => els.map(e => e.dataset.id)")
        art = max((a for a in ids if vid == a or vid.startswith(a + "-")), key=len)
        self.page.click(f'#view .ruta[data-id="{art}"]')
        self.page.wait_for_selector(f'#view [data-v="{vid}"]')
        self.vanta(150)

    def plus(self, vid, n=1):
        self.visa_variant(vid)
        for _ in range(n):
            knapp = self.page.locator(f'[data-a="inc"][data-id="{vid}"]').first
            knapp.scroll_into_view_if_needed()
            knapp.click()
            self.vanta(80)

    def minus(self, vid, n=1):
        self.visa_variant(vid)
        for _ in range(n):
            self.page.locator(f'[data-a="dec"][data-id="{vid}"]').first.click()
            self.vanta(80)

    def till_kassan(self):
        self.page.locator('[data-a="till-kassan"]:visible').first.click()
        self.page.wait_for_selector("#view .kassa-korg")

    # Inloggning -----------------------------------------------------------
    def skicka_epost(self, epost):
        self.page.fill("#epost", epost)
        self.page.click('form[data-form="epost"] button[type="submit"]')

    def skriv_kod(self, kod="123456"):
        self.page.wait_for_selector("#kod")
        self.page.fill("#kod", kod)
        self.page.click('form[data-form="kod"] button[type="submit"]')
        self.vanta(400)

    def logga_in(self, epost, namn=None, barn=(), via_meny=True):
        """Loggar in. Med via_meny=False fylls formuläret på den sida man redan är (t.ex. kassan)."""
        if via_meny:
            self.menylank("#/konto").click()
        self.page.wait_for_selector('form[data-form="epost"]')
        self.skicka_epost(epost)
        self.skriv_kod()
        if self.page.locator('form[data-form="profil"]').count() and namn:
            self.fyll_profil(namn, barn)

    def fyll_profil(self, namn, barn=()):
        """Profilen har köparens namn och barnets förnamn (barn[0]). Barnet blir förval i kassan."""
        self.page.fill("#namn", namn)
        if barn:
            self.barn = barn[0]
            self.page.fill("#profil-barn", barn[0])
        self.page.click('form[data-form="profil"] button[type="submit"]')
        self.vanta(400)

    def logga_ut(self):
        self.menylank("#/konto").click()
        self.page.click('[data-a="loggaut"]')
        self.vanta(400)

    # Beställning ----------------------------------------------------------
    def bestall(self, barn=None):
        """I kassan: skriv barnets förnamn (annars behålls förvalet) och lägg beställningen. Returnerar ordernumret."""
        falt = self.page.locator("#barn-namn")
        if barn is not None:
            falt.fill(barn)
        elif not falt.input_value() and getattr(self, "barn", None):
            falt.fill(self.barn)
        self.page.click('form[data-form="bestall"] button[type="submit"]')
        self.page.wait_for_selector("#view .ordernr")
        self.vanta()
        return re.search(r"Order (\w{4})", self.page.inner_text("#view .ordernr")).group(1)

    def anmal_betalning(self, nr):
        self.oppna("/order/" + nr)
        self.page.click('[data-a="anmal"]')
        self.page.wait_for_selector("#view .pill:has-text('Betalningen stäms av')")
        self.vanta()

    def admin_status(self, nr, status):
        """På adminsidan: tryck knappen som sätter ordern till status."""
        self.page.click(f'tr:has-text("{nr}") [data-s="{status}"]')
        self.page.wait_for_selector(f'#toast:has-text("{nr}")')
        self.vanta(200)

    def aldra_order(self, nr, minuter):
        """Demoläget: flytta beställningens tid bakåt, som om den lades för länge sedan."""
        self.page.evaluate("""([nr, min]) => {
            const k = Object.keys(localStorage).find(x => x.startsWith("klassforsaljning-6c-demo"));
            const s = JSON.parse(localStorage.getItem(k));
            const b = s.bestallningar.find(x => x.ordernummer === nr);
            b.skapad = new Date(Date.now() - min * 60e3).toISOString();
            localStorage.setItem(k, JSON.stringify(s));
        }""", [nr, minuter])
        self.page.reload()
        self.page.wait_for_selector("#view > :not(.hint)")

    def kvar(self, vid):
        """Antal kvar som sortimentet visar för en variant (0 om slut)."""
        self.visa_variant(vid)
        el = self.page.locator(f'[data-v="{vid}"]').first
        t = el.inner_text()
        m = re.search(r"(\d+) kvar", t)
        if m:
            return int(m.group(1))
        if "slut" in t.lower():
            return 0
        raise Fel(f"hittar inte lagret för {vid}: {t!r}")

    def kan_oka(self, vid):
        """Finns en plusknapp som går att trycka på?"""
        self.visa_variant(vid)
        b = self.page.locator(f'[data-a="inc"][data-id="{vid}"]')
        return b.count() > 0 and b.first.is_enabled()


# ---------------------------------------------------------------------------
# Lokal server och körning
# ---------------------------------------------------------------------------
class TystHanterare(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

def starta_server():
    hanterare = functools.partial(TystHanterare, directory=str(WEBB))
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), hanterare)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}/"

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("id", nargs="*", help="scenario-id, t.ex. S01")
    ap.add_argument("--enhet", choices=list(ENHETER))
    arg = ap.parse_args()

    import scenarier  # noqa: F401  registrerar @scenario-funktionerna (i modulen kor, inte __main__)
    import kor
    REGISTER.update(kor.REGISTER)
    alla = las_scenarier()
    valda = [s for s in alla if not arg.id or s["id"] in arg.id]

    if UT.exists():
        shutil.rmtree(UT)
    UT.mkdir(parents=True)
    srv, bas = starta_server()
    rader, antal_fel = [], 0
    start = time.time()

    with sync_playwright() as p:
        webblasare = p.chromium.launch()
        for s in valda:
            if s["kors"] != "automatiskt":
                rader.append((s, "–", s["kors"], [], [], []))
                continue
            f = REGISTER.get(s["id"])
            if not f:
                rader.append((s, "–", "SAKNAR KOD", [], [], []))
                antal_fel += 1
                continue
            for enhet in s["enheter"]:
                if arg.enhet and enhet != arg.enhet:
                    continue
                print(f"{s['id']} {s['titel']} [{enhet}]")
                mapp = UT / f"{s['id']}-{enhet}"
                mapp.mkdir()
                ctx = webblasare.new_context(**ENHETER[enhet], locale="sv-SE")
                ctx.route("**/js/config.js", lambda r: r.fulfill(status=200, content_type="text/javascript", body=DEMO_CONFIG))
                t = T(s["id"], enhet, ctx.new_page(), bas, mapp)
                undantag = None
                try:
                    f(t)
                except Fel:
                    pass
                except Exception as e:  # ett oväntat fel: spara en bild och gå vidare
                    undantag = f"{type(e).__name__}: {str(e).splitlines()[0]}"
                    print("    FEL  " + undantag)
                    traceback.print_exc(limit=2)
                    try:
                        t.bild("fel")
                    except Exception:
                        pass
                if t.konsolfel:
                    t.kolla(False, "fel i webbläsarens konsol: " + "; ".join(t.konsolfel[:3]))
                if undantag:
                    t.kontroller.append((False, undantag))
                ok = all(k[0] for k in t.kontroller) and t.kontroller
                antal_fel += 0 if ok else 1
                rader.append((s, enhet, "OK" if ok else "FEL", t.kontroller, t.bilder, t.konsolfel))
                ctx.close()
        webblasare.close()
    srv.shutdown()

    # Rapport
    md = [f"# Testkörning {time.strftime('%Y-%m-%d %H:%M')}", "",
          f"{sum(1 for r in rader if r[2] == 'OK')} OK, {antal_fel} fel, {round(time.time() - start)} s.", "",
          "| Scenario | Enhet | Resultat | Kontroller |", "|---|---|---|---|"]
    for s, enhet, res, kontroller, _, _ in rader:
        okk = sum(1 for k in kontroller if k[0])
        md.append(f"| {s['id']} {s['titel']} | {enhet} | {res} | {f'{okk}/{len(kontroller)}' if kontroller else ''} |")
    for s, enhet, res, kontroller, bilder, _ in rader:
        if not kontroller:
            continue
        md += ["", f"## {s['id']} · {s['titel']} [{enhet}]: {res}", ""]
        md += [f"- {'✓' if k[0] else '✗ **FEL**'} {k[1]}" for k in kontroller]
        md += [""] + [f"![{b.stem}]({b.relative_to(UT).as_posix()})" for b in bilder]
    (UT / "rapport.md").write_text("\n".join(md) + "\n", encoding="utf-8")

    print()
    for s, enhet, res, kontroller, _, _ in rader:
        print(f"{res:12} {s['id']} [{enhet}] {s['titel']}")
    print(f"\n{'Allt gick igenom' if not antal_fel else f'{antal_fel} fel'}. Rapport: {UT / 'rapport.md'}")
    sys.exit(1 if antal_fel else 0)

if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    main()
