# TO-MiniCAD

Een eenvoudig overzicht van ploegen en meldingen voor de Terreinondersteuner (TO) van BelgiëPD. Gebouwd uit TO-MINICAD en BPD TO Overzicht.

## Starten

Dubbelklik op **`Start TO-MiniCAD.bat`**. De app opent in een eigen Edge-venster; je hoeft niets te installeren. In een andere browser open je `web/index.html`.

## Zo werkt het

- **Startscherm:** kies je laatst gebruikte profiel of **Zonder profiel** en klik op **Ga in dienst als TO**. Onder **Ander profiel** wissel je van profiel of maak je er een bij. Staan er nog meldingen op het bord, dan kan je kiezen voor een leeg bord. Teruggaan kan via **Menu > Beheer > Naar het startscherm**; het bord blijft staan.
- **Shiftklok:** rechtsboven, naast het uur, zie je hoelang je shift al bezig is. Ze begint opnieuw bij een nieuwe dienst, bij een ander profiel op het startscherm, of als de app meer dan 4 uur dicht was.
- **Ploegen:** wie in Astrid of ICK 1, 2 of 3 op de radio zit, verschijnt vanzelf. Zelf toevoegen kan ook via **Menu**: `SANTO-12, WYCAN-3 | Tom`.
- **Melding:** klik op **Nieuwe melding**, kies of typ wat er is, vul de postcode of het knooppunt in en vink ploegen aan. De melding komt vanzelf op de kaart.
- **Ploeg sturen:** sleep een ploeg op een melding, of klik op de ploeg. Ze komt vanzelf op *Niet beschikbaar*.
- **Status:** klik op een ploeg en kies Beschikbaar (groen), Niet beschikbaar (rood), Pauze (paars) of Transport (blauw). Pauze haalt een ploeg van haar melding; bij Transport blijft ze eraan gekoppeld. Sluit je de melding af, dan is iedereen op die melding terug Beschikbaar, ook wie op Transport stond. Pauze blijft Pauze.
- **Teller:** het cijfer rechtsboven bij een ploeg telt haar meldingen van deze dienst. Klik erop om het zelf aan te passen. **Nieuwe dienst starten** zet alle tellers op 0.
- **Voorgestelde ploegen:** elke melding stelt beschikbare ploegen voor van de juiste dienst, met wie het minste meldingen had eerst. De dienst volgt uit de titel (Brand = Brandweer, Medische melding = Ambulance). Klopt dat niet, vink dan bij de melding zelf de juiste dienst aan.
- **Ploeg vrijgeven:** sleep de ploeg van de melding af, of klik op × bij de melding. Ze is dan terug Beschikbaar.
- **Vanzelf afsluiten:** vertrekt de laatste ploeg van een melding, dan sluit die melding vanzelf. Je kan dat ongedaan maken of de melding heropenen onder **Afgesloten**.
- **Notitie bij een ploeg:** klik op de ploeg.
- **Kaart:** **Alle meldingen** brengt alle open meldingen samen in beeld, **Hele kaart** toont het volledige eiland. Beweeg met de muis over een icoon om te zien wat het doet.
- **Pin verplaatsen:** klik op het slotje op de kaart. Staat het open, dan versleep je een pin naar de juiste plek en bevestig je dat. Enkel die melding verandert, de postcodes zelf nooit. Het slotje is altijd dicht als je de app opent.
- **Vensters:** versleep een venster met de greep (stippen) in zijn hoek: naar de rand van een ander venster om het ernaast te zetten, naar het midden om te wisselen. Sleep de ruimte ertussen om de grootte te wijzigen. Onder **Menu > Beheer** staan vaste opstellingen.
- **Veel ploegen:** vanaf 24 ploegen worden de tegels vanzelf compact. Onder **Menu > Beheer** kan je dat uitzetten, of altijd compact kiezen.
- **Inzetschema:** boven de ploegen zie je hoeveel ploegen er van elke specialisatie rijden, bv. *WYCAN 1/2*. Zit een specialisatie vol, dan krijgt de chip een rode rand. Zijn het er te veel, dan is ze helemaal rood. Klik erop voor het volledige schema. Klik op een politieploeg om te zien waarnaar ze kan omschakelen. Uitzetten kan via **Menu > Beheer**.
- **Burgers:** voeg ze toe via **Menu > Burgers**. Daar zie je wie het meeste meldingen had en zet je iemand aan of uit. Bij elke melding duid je aan welke burgers betrokken zijn, of **Geen**. Burgers staan nooit tussen de ploegen.
- **Profiel (niet verplicht):** maak er een op het startscherm of via **Menu > Profiel**, met enkel een gebruikersnaam. Daarna kan je een foto kiezen, je Discord-naam invullen, een kleurthema nemen en een eigen achtergrond instellen: een kleur, of een foto die vervaagd wordt. Met meerdere mensen op dezelfde computer maak je elk een profiel en wissel je daar. Zonder profiel werkt alles gewoon verder.
- **Statistieken:** met een profiel zie je onder **Menu > Statistieken** je aantal diensten, minuten, meldingen en records. Een dienst telt vanaf **Ga in dienst als TO**, tot je **Nieuwe dienst starten** kiest of 4 uur niets doet. De tijd stopt als de app dicht is of je een uur niets doet.
- **Menu** (rechtsboven): het logboek, zelf een ploeg toevoegen, burgers, je profiel, statistieken, en **Beheer** met de weergave (compact, licht, groeperen per roepnaam, spelersnamen, volledig scherm), een nieuwe dienst en opruimen.
- **Einde van de dienst:** **Menu > Logboek > Verslag kopiëren** (klaar voor Discord), dan **Menu > Beheer > Nieuwe dienst starten**. De ploegen en burgers blijven staan.

Sneltoetsen: `N` nieuwe melding, `I` ploeg toevoegen, `/` zoeken, `K` kaart, `A` alle meldingen op de kaart, `L` logboek, `B` beheer, `Ctrl+Z` ongedaan maken.

Het bord en de profielen worden bewaard in je eigen browser. Op een andere computer begin je dus met een nieuw profiel. Twee TO's zien elkaars bord nog **niet**.

## Samenwerken aan de code

1. Haal eerst het laatste werk op: `git pull`
2. Doe je aanpassingen en test ze: `npm test` (hiervoor heb je [Node.js](https://nodejs.org) nodig)
3. Sla ze op: `git add .` en `git commit -m "Wat je hebt veranderd"`
4. Haal nog eens op en upload: `git pull` en daarna `git push`

Zet geen wachtwoorden of API-sleutels in deze map.
