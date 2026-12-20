#!/usr/bin/env python3
"""
FireOps VVF — costruisce db/adr.json (ONU -> classe, Kemler, ecc.) dalla Tabella A dell'ADR
e ricontrolla gli abbinamenti ONU di db/sostanzepericolose.json.

Fonte: BAM (Bundesanstalt für Materialforschung und -prüfung), Datenbank GEFAHRGUT,
"Dangerous Goods Dataservice", sistema UN No., file dgg-daten-adr-un.zip
https://tes.bam.de/en/dangerous-goods-database/products/dangerous-goods-dataservice
Uso gratuito dal 23/07/2025 nel rispetto della Legal Notice della BAM.

Uso:  python3 script/adr.py <cartella o zip BAM>
      (il CSV usato è "ADR27_csv.txt", o il più recente "ADRnn_csv.txt" presente)
Quando la BAM pubblica un aggiornamento: riscaricare lo zip e rilanciare lo script.
"""
import collections
import csv
import io
import json
import re
import sys
import zipfile
from pathlib import Path

RADICE = Path(__file__).resolve().parent.parent


def leggi_csv(origine):
    p = Path(origine)
    if p.is_file() and zipfile.is_zipfile(p):
        z = zipfile.ZipFile(p)
        nomi = sorted(n for n in z.namelist() if re.search(r"ADR\d+_csv\.txt$", n))
        if not nomi:
            sys.exit("Nello zip non c'è ADRnn_csv.txt")
        nome = nomi[-1]
        testo = z.read(nome).decode("latin-1")
    else:
        file = sorted(p.rglob("ADR*_csv.txt"))
        file = [f for f in file if re.search(r"ADR\d+_csv\.txt$", f.name)]
        if not file:
            sys.exit("Non trovo ADRnn_csv.txt")
        nome = file[-1].name
        testo = file[-1].read_text(encoding="latin-1")
    edizione = "ADR 20" + re.search(r"ADR(\d+)_csv", nome).group(1)
    return edizione, list(csv.DictReader(io.StringIO(testo), delimiter="\t"))


def pulisci(s):
    return re.sub(r"\s+", " ", (s or "").strip())


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    edizione, righe = leggi_csv(sys.argv[1])

    voci, viste = [], set()
    for r in righe:
        nome = pulisci(f"{r['S_VORSILBE_E']} {r['S_NAME_E']}") or pulisci(r["S_NAME_FR"]) or pulisci(r["S_NAME"])
        etichette = " ".join(e for e in (pulisci(r[f"S_KENN{i}"]) for i in range(1, 5)) if e)
        stato = {"0": "vietato", "2": "non soggetto"}.get(r["N_VERBOT"], "")
        v = [
            r["S_UNNR"],                    # 0 numero ONU (4 cifre)
            pulisci(r["S_KLASSE"]),         # 1 classe
            pulisci(r["S_KLASSIFIZIERUNGSCODE"]),  # 2 codice di classificazione
            pulisci(r["S_VP_GRUPPE"]),      # 3 gruppo d'imballaggio
            etichette,                      # 4 etichette di pericolo
            pulisci(r["S_GEFAHRNR"]),       # 5 Kemler (n° identificazione pericolo, col. 20)
            nome,                           # 6 denominazione (inglese)
            pulisci(r["S_SPEZIFIKATION_E"]),  # 7 descrizione
            pulisci(r["S_TUNNEL_CODE"]),    # 8 codice gallerie
            pulisci(r["S_KENNZ_N"]),        # 9 pericolo per l'ambiente (+, -, E)
            stato,                          # 10 "vietato" / "non soggetto" / ""
        ]
        chiave = tuple(v)
        if chiave in viste:
            continue
        viste.add(chiave)
        voci.append(v)
    voci.sort(key=lambda v: (v[0], v[6]))

    uscita = {
        "fonte": "BAM — Datenbank GEFAHRGUT (Dangerous Goods Dataservice), Tabella A ADR",
        "edizione": edizione,
        "colonne": ["onu", "classe", "codice", "gruppo", "etichette", "kemler", "nome", "descrizione",
                    "gallerie", "ambiente", "stato"],
        "voci": voci,
    }
    dest = RADICE / "db" / "adr.json"
    with open(dest, "w", encoding="utf-8") as f:
        f.write("{\n")
        for k in ("fonte", "edizione", "colonne"):
            f.write(f' {json.dumps(k)}: {json.dumps(uscita[k], ensure_ascii=False)},\n')
        f.write(' "voci": [\n')
        f.write(",\n".join("  " + json.dumps(v, ensure_ascii=False, separators=(",", ":")) for v in voci))
        f.write("\n ]\n}\n")
    print(f"{dest.name}: {len(voci)} voci, {len({v[0] for v in voci})} numeri ONU, {edizione}")

    # Ricontrollo degli abbinamenti ONU delle schede ICSC: il numero esiste in ADR e il nome inglese
    # dell'abbinamento compare fra le denominazioni ADR di quel numero?
    per_onu = collections.defaultdict(list)
    for v in voci:
        per_onu[v[0]].append(v)
    norm = lambda s: re.sub(r"[^A-Z0-9]", "", (s or "").upper())
    p = RADICE / "db" / "sostanzepericolose.json"
    grezzo = p.read_bytes()
    a_capo = "\r\n" if b"\r\n" in grezzo else "\n"  # mantiene i fine riga del file (oggi CRLF)
    schede = json.loads(grezzo.decode("utf-8"))
    conta = collections.Counter()
    for s in schede:
        o = s.get("onu")
        if not o:
            continue
        righe_onu = per_onu.get(o["numero"], [])
        nomi = {norm(v[6]) for v in righe_onu}
        cercati = {norm(o.get("nome_adr_en")), norm(o.get("nome_icsc_en"))} - {""}
        if not righe_onu:
            esito = "onu inesistente"
        elif cercati & nomi:
            esito = "confermato"
        else:
            esito = "nome diverso"
        o["controllo_adr"] = esito
        o["edizione_adr"] = edizione
        if esito == "confermato":
            kem = sorted({v[5] for v in righe_onu if norm(v[6]) in cercati and v[5]})
            classi = sorted({v[1] for v in righe_onu if norm(v[6]) in cercati})
            o["kemler"] = " / ".join(kem) if kem else None
            if len(classi) == 1:
                o["classe_adr"] = classi[0]
        conta[esito] += 1
    with open(p, "w", encoding="utf-8", newline=a_capo) as f:
        json.dump(schede, f, ensure_ascii=False, indent=1)
    print(f"{p.name}: controllo abbinamenti ONU {dict(conta)}")


if __name__ == "__main__":
    main()
