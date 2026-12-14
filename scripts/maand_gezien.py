"""Soortpagina-blok 'Wanneer zie je de <soort>?' (wens Jidde 14 dec 2026).

Per soort met een soortpagina: gemiddeld aantal waarnemingen per maand in Nederland, over 2021-2025,
uit Waarneming.nl (Observation.org) en eBird, via GBIF.org. Eén verzoek per soort (facet=month).
Draait in GitHub Actions (daar is GBIF bereikbaar). Eens per jaar opnieuw is genoeg.
Gebruik: python scripts/maand_gezien.py  ->  data/maand-gezien.json
"""
import json, sys, time, urllib.parse, urllib.request
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
API = "https://api.gbif.org/v1"
OBS_ORG = "8a863029-f435-446a-821e-275f4f641165"  # Observation.org (Waarneming.nl), CC BY-NC 4.0
EBIRD = "4fa7b334-ce0d-4e88-aaae-2e0c138d049e"    # EOD eBird Observation Dataset, CC BY 4.0
VAN, TOT = 2021, 2025
# Soorten met een pagina die (nog) niet in soortnamen.json / nederlandse_namen.json staan
EXTRA = {
    "Rietzanger": "Acrocephalus schoenobaenus", "Koekoek": "Cuculus canorus", "Grauwe vliegenvanger": "Muscicapa striata",
    "Bonte vliegenvanger": "Ficedula hypoleuca", "Casarca": "Tadorna ferruginea", "Spotvogel": "Hippolais icterina",
    "Wielewaal": "Oriolus oriolus", "Bosrietzanger": "Acrocephalus palustris", "Snor": "Locustella luscinioides",
    "Reuzenstern": "Hydroprogne caspia", "Grote alexanderparkiet": "Psittacula eupatria", "Sprinkhaanzanger": "Locustella naevia",
    "Kwak": "Nycticorax nycticorax", "Porseleinhoen": "Porzana porzana", "Grauwe kiekendief": "Circus pygargus",
    "Dwergstern": "Sternula albifrons", "Roodpootvalk": "Falco vespertinus", "Grote karekiet": "Acrocephalus arundinaceus",
    "Fluiter": "Phylloscopus sibillatrix", "Duinpieper": "Anthus campestris", "Ortolaan": "Emberiza hortulana",
    "Nachtzwaluw": "Caprimulgus europaeus", "Roodmus": "Carpodacus erythrinus", "Orpheusspotvogel": "Hippolais polyglotta",
    "Kleine vliegenvanger": "Ficedula parva", "Kleinste jager": "Stercorarius longicaudus", "Krekelzanger": "Locustella fluviatilis",
    "Waterrietzanger": "Acrocephalus paludicola",
}

# GBIF telt waarnemingen van sommige soorten onder een nieuwere naam dan de sleutel in soortnamen.json (gecontroleerd 14 dec 2026)
SLEUTEL = {"Havik": 3242735, "Kleine plevier": 2480339}  # Astur gentilis, Thinornis dubius


def haal(pad, params):
    url = f"{API}/{pad}?" + urllib.parse.urlencode(params, doseq=True, safe=",")
    for poging in range(6):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "vogelapp-data/1.0"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except Exception as fout:
            print(f"  opnieuw ({fout})", file=sys.stderr)
            time.sleep(4 * (poging + 1))
    raise RuntimeError(f"GBIF gaf geen antwoord: {url}")


def lees(naam):
    return json.loads((DATA / naam).read_text("utf-8"))


def main():
    soorten = [p["naam"] for p in lees("soorten.json").values()]
    sleutel = {v: k for k, v in lees("soortnamen.json")["namen"].items()}
    wet = {v: k for k, v in lees("nederlandse_namen.json")["namen"].items()}
    wet.update(EXTRA)
    uit, mis = {}, []
    for naam in sorted(soorten):
        key = SLEUTEL.get(naam) or sleutel.get(naam)
        if not key and naam in wet:
            m = haal("species/match", {"name": wet[naam], "class": "Aves", "strict": "true"})
            if m.get("rank") == "SPECIES" and m.get("matchType") == "EXACT":
                key = m["usageKey"]
        if not key:
            mis.append(naam); continue
        # Oude sleutels (bijv. Havik na de naamswijziging naar Astur) wijzen naar een synoniem; tel dan de geaccepteerde soort.
        info = haal(f"species/{key}", {})
        if info.get("taxonomicStatus") != "ACCEPTED" and info.get("acceptedKey"):
            print(f"  {naam}: {key} is synoniem, gebruik {info['acceptedKey']}")
            key = info["acceptedKey"]
        j = haal("occurrence/search", {"country": "NL", "taxonKey": key, "year": f"{VAN},{TOT}",
                                         "datasetKey": [OBS_ORG, EBIRD], "occurrenceStatus": "PRESENT",
                                         "limit": 0, "facet": "month", "month.facetLimit": 12})
        rij = [0] * 12
        for c in j["facets"][0]["counts"] if j.get("facets") else []:
            rij[int(c["name"]) - 1] = round(c["count"] / (TOT - VAN + 1))
        uit[naam] = rij
        print(naam, key, rij)
        time.sleep(0.4)
    (DATA / "maand-gezien.json").write_text(json.dumps({
        "let_op": "Gemiddeld aantal waarnemingen per maand in Nederland (per jaar), uit Waarneming.nl (Observation.org, CC BY-NC 4.0) "
                  "en eBird (CC BY 4.0) via GBIF.org. Aantal meldingen, geen getelde vogels. Script: scripts/maand_gezien.py.",
        "jaren": f"{VAN}-{TOT}", "gemaakt": time.strftime("%Y-%m-%d"), "ontbreekt": mis, "soorten": uit,
    }, ensure_ascii=False, separators=(",", ":")), "utf-8")
    print(f"{len(uit)} soorten, ontbreekt: {mis}")
    if mis:
        sys.exit(1)


if __name__ == "__main__":
    main()
