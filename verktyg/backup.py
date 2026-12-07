#!/usr/bin/env python3
"""Sparar all data i försäljningens databas till en JSON-fil.

Kör:  python3 backup.py            (den riktiga databasen)
      python3 backup.py --test     (testdatabasen)

Du loggar in som admin med samma engångskod som på sidan. Inloggningen sparas i
~/.config/klassforsaljning-6c/ så att du inte behöver ny kod varje gång.

Filen hamnar i samma mapp som skriptet (byt med --mapp). Joels exemplar ligger i Dropbox,
Julmarknad 2026/Databasbackup. Filen innehåller köparnas namn och e-post: lägg den aldrig i repot,
som är publikt (.gitignore stoppar julsaker-6c-*.json).

Med i filen: artiklar, varianter (lager), prisgrupper, prisnivåer, profiler, beställningar,
beställningsrader och avstämningen av barn. Inte med: admin-listan och hämtadressen
(tabellen installning), som admin inte kan läsa via sidan. Bara Pythons standardbibliotek behövs.
"""
import argparse
import datetime
import json
import pathlib
import sys
import urllib.error
import urllib.request

# Samma publika nycklar som i web/js/config.js. De syns ändå för alla som öppnar sidan.
MILJOER = {
    "prod": ("https://qetugrmfhfwpbqnekmnj.supabase.co", "sb_publishable_vVvomFS8esch80BbkI25nw_qNLTUQ-W"),
    "test": ("https://rsmnhnjrahduznszqghs.supabase.co", "sb_publishable_ilBa-l3ljCwRyeA23QLmqw_XGfRetPb"),
}
TABELLER = ["artikel", "variant", "prisgrupp", "prisniva", "profil", "bestallning", "bestallning_rad", "barn_avstamning"]
SESSIONSMAPP = pathlib.Path.home() / ".config" / "klassforsaljning-6c"


def anrop(url, nyckel, metod="GET", data=None, token=None):
    huvud = {"apikey": nyckel, "Content-Type": "application/json"}
    if token:
        huvud["Authorization"] = "Bearer " + token
    req = urllib.request.Request(url, method=metod, headers=huvud,
                                 data=json.dumps(data).encode() if data is not None else None)
    try:
        with urllib.request.urlopen(req, timeout=30) as svar:
            text = svar.read().decode()
            return json.loads(text) if text else None
    except urllib.error.HTTPError as e:
        raise SystemExit(f"Fel från databasen ({e.code}): {e.read().decode()[:300]}")


def logga_in(bas, nyckel, miljo):
    """Returnerar en access token. Använder sparad inloggning om den finns, annars engångskod."""
    fil = SESSIONSMAPP / f"{miljo}.json"
    if fil.exists():
        try:
            refresh = json.loads(fil.read_text())["refresh_token"]
            s = anrop(f"{bas}/auth/v1/token?grant_type=refresh_token", nyckel, "POST", {"refresh_token": refresh})
            spara_session(fil, s)
            return s["access_token"]
        except SystemExit:
            print("Den sparade inloggningen har gått ut. Logga in igen.")
    epost = input("E-posten du loggar in med på sidan som admin: ").strip()
    anrop(f"{bas}/auth/v1/otp", nyckel, "POST", {"email": epost, "create_user": False})
    kod = input("Koden från mejlet: ").strip()
    s = anrop(f"{bas}/auth/v1/verify", nyckel, "POST", {"type": "email", "email": epost, "token": kod})
    spara_session(fil, s)
    return s["access_token"]


def spara_session(fil, s):
    fil.parent.mkdir(parents=True, exist_ok=True)
    fil.write_text(json.dumps({"refresh_token": s["refresh_token"]}))
    fil.chmod(0o600)


def main():
    p = argparse.ArgumentParser(description="Spara all data i försäljningens databas till en fil.")
    p.add_argument("--test", action="store_true", help="testdatabasen i stället för den riktiga")
    p.add_argument("--mapp", type=pathlib.Path, default=pathlib.Path(__file__).resolve().parent)
    a = p.parse_args()
    miljo = "test" if a.test else "prod"
    bas, nyckel = MILJOER[miljo]

    token = logga_in(bas, nyckel, miljo)
    if not anrop(f"{bas}/rest/v1/rpc/ar_admin", nyckel, "POST", {}, token):
        raise SystemExit("Kontot är inte admin, så det går inte att läsa alla beställningar.")

    tabeller = {}
    for t in TABELLER:
        tabeller[t] = anrop(f"{bas}/rest/v1/{t}?select=*", nyckel, token=token)
    nu = datetime.datetime.now()
    innehall = {"tagen": nu.isoformat(timespec="seconds"), "miljo": miljo, "kalla": "backup.py", "tabeller": tabeller}

    a.mapp.mkdir(parents=True, exist_ok=True)
    fil = a.mapp / f"julsaker-6c-{miljo}-{nu:%Y-%m-%d_%H%M}.json"
    fil.write_text(json.dumps(innehall, ensure_ascii=False, indent=1))
    print(f"Sparat: {fil}")
    print("  " + ", ".join(f"{t} {len(r)}" for t, r in tabeller.items()))


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(1)
