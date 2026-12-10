# Vogelapp

Web-app: welke vogels zie je vandaag in de Kennemerduinen, met daglijst en soortpagina's.
Gebouwd door Claude voor Jidde. Bouwplan: zie projectdocumentatie (claude/kopieen/bouwplan-web-app.md).

- Gewone HTML, CSS en JavaScript, geen bouwstap.
- `data/` krijgt het datapakket dat GitHub Actions elke nacht maakt (stap 2).
- Bronnen: eBird (CC BY 4.0) en Observation.org/Waarneming.nl (CC BY-NC 4.0), beide via GBIF. Foto's: iNaturalist (CC BY), met naamsvermelding.

## Proefkaart "Ontdek" (10 dec 2026)
- `kaart.html` + `kaart.js`: zoombare kaart met vogelgebieden (MapLibre, ondergrond OpenFreeMap: © OpenMapTiles, data van OpenStreetMap). Drie niveaus: heel Nederland (stippen), gebied (echte grens), paden en kijkhutten.
- Data in `data/kaart/` komt uit `scripts/maak_kaartdata.py` (workflow `kaart.yml`, elke nacht): Natura 2000-gebieden voor vogels (PDOK), nationale parken en vogelkijkhutten (OpenStreetMap), soorten per gebied (GBIF). Tot de eerste run staan er voorbeeldbestanden.
- `data/gevoelig.json`: conceptlijst soorten die nooit als "bijzonder" of precies getoond worden (naar NDFF Lijst Kwetsbare Soorten).
