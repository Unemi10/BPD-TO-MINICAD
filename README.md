# TO-MiniCAD

Een eenvoudig overzicht van ploegen en meldingen voor de Terreinondersteuner (TO) van BelgiëPD. Gebouwd uit TO-MINICAD en BPD TO Overzicht.

## Starten

Dubbelklik op **`Start TO-MiniCAD.bat`**. De app opent in een eigen Edge-venster; je hoeft niets te installeren. In een andere browser open je `web/index.html`.

## Zo werkt het

- **Ploegen:** wie in Astrid of ICK 1, 2 of 3 op de radio zit, verschijnt vanzelf. Zelf inmelden kan ook: `SANTO-12, WYCAN-3 | Tom`.
- **Melding:** klik op **Nieuwe melding**, kies of typ wat er is, vul de postcode of het knooppunt in en vink ploegen aan. De melding komt vanzelf op de kaart.
- **Ploeg sturen:** sleep een ploeg op een melding, of klik op de ploeg. Ze staat eerst op *Onderweg*; klik op **Is ter plaatse** zodra ze er is.
- **Ploeg vrijgeven:** klik op × bij de melding, of sleep de ploeg terug naar het ploegenvak.
- **Niet beschikbaar of notitie:** klik op de ploeg.
- **Einde van de dienst:** **Logboek**, dan **Verslag kopiëren** (klaar voor Discord), dan **Nieuwe dienst**.

Sneltoetsen: `N` nieuwe melding, `I` inmelden, `/` zoeken, `K` kaart, `L` logboek, `Ctrl+Z` ongedaan maken.

Het bord wordt bewaard in je eigen browser. Twee TO's zien elkaars bord nog **niet**.

## Samenwerken aan de code

1. Haal eerst het laatste werk op: `git pull`
2. Doe je aanpassingen en test ze: `npm test` (hiervoor heb je [Node.js](https://nodejs.org) nodig)
3. Sla ze op: `git add .` en `git commit -m "Wat je hebt veranderd"`
4. Haal nog eens op en upload: `git pull` en daarna `git push`

Zet geen wachtwoorden of API-sleutels in deze map.
