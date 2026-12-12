# TO-MiniCAD

Een eenvoudig overzicht van ploegen en meldingen voor de Terreinondersteuner (TO) van BelgiëPD. Gebouwd uit TO-MINICAD en BPD TO Overzicht.

## Starten

Dubbelklik op **`Start TO-MiniCAD.bat`**. De app opent in een eigen Edge-venster; je hoeft niets te installeren. In een andere browser open je `web/index.html`.

## Zo werkt het

- **Ploegen:** wie in Astrid of ICK 1, 2 of 3 op de radio zit, verschijnt vanzelf. Zelf toevoegen kan ook via **Menu**: `SANTO-12, WYCAN-3 | Tom`.
- **Melding:** klik op **Nieuwe melding**, kies of typ wat er is, vul de postcode of het knooppunt in en vink ploegen aan. De melding komt vanzelf op de kaart.
- **Ploeg sturen:** sleep een ploeg op een melding, of klik op de ploeg. Ze komt vanzelf op *Niet beschikbaar*.
- **Status:** klik op een ploeg en kies Beschikbaar (groen), Niet beschikbaar (rood), Pauze (paars) of Transport (blauw). Pauze haalt een ploeg van haar melding; bij Transport blijft ze eraan gekoppeld. Sluit je de melding af, dan zijn de ploegen terug Beschikbaar, maar wie op Transport staat blijft op Transport tot je dat zelf wijzigt. Pauze blijft Pauze.
- **Teller:** het cijfer rechtsboven bij een ploeg telt haar meldingen van deze dienst. Klik erop om het zelf aan te passen. **Nieuwe dienst starten** zet alle tellers op 0.
- **Voorgestelde ploegen:** elke melding stelt beschikbare ploegen voor van de juiste dienst, met wie het minste meldingen had eerst. De dienst volgt uit de titel (Brand = Brandweer, Medische melding = Ambulance). Klopt dat niet, vink dan bij de melding zelf de juiste dienst aan.
- **Ploeg vrijgeven:** klik op × bij de melding, of sleep de ploeg terug naar het ploegenvak.
- **Notitie bij een ploeg:** klik op de ploeg.
- **Kaart:** **Alle meldingen** brengt alle open meldingen samen in beeld, **Hele kaart** toont het volledige eiland.
- **Vensters:** versleep een venster met de greep (stippen) in zijn hoek: naar de rand van een ander venster om het ernaast te zetten, naar het midden om te wisselen. Sleep de ruimte ertussen om de grootte te wijzigen. Onder **Menu > Beheer** staan vaste opstellingen.
- **Veel ploegen:** vanaf 24 ploegen worden de tegels vanzelf compact. Onder **Menu > Beheer** kan je dat uitzetten, of altijd compact kiezen.
- **Menu** (rechtsboven): het logboek, zelf een ploeg toevoegen, en **Beheer** met de weergave (compact, licht, groeperen per roepnaam, spelersnamen, volledig scherm), een nieuwe dienst en opruimen.
- **Einde van de dienst:** **Menu > Logboek > Verslag kopiëren** (klaar voor Discord), dan **Menu > Beheer > Nieuwe dienst starten**. De ploegen blijven staan.

Sneltoetsen: `N` nieuwe melding, `I` ploeg toevoegen, `/` zoeken, `K` kaart, `A` alle meldingen op de kaart, `L` logboek, `B` beheer, `Ctrl+Z` ongedaan maken.

Het bord wordt bewaard in je eigen browser. Twee TO's zien elkaars bord nog **niet**.

## Samenwerken aan de code

1. Haal eerst het laatste werk op: `git pull`
2. Doe je aanpassingen en test ze: `npm test` (hiervoor heb je [Node.js](https://nodejs.org) nodig)
3. Sla ze op: `git add .` en `git commit -m "Wat je hebt veranderd"`
4. Haal nog eens op en upload: `git pull` en daarna `git push`

Zet geen wachtwoorden of API-sleutels in deze map.
