We werken aan een systeem voor Tereinondersteuers binnen een belgische politie Fivem Roleplay community.

Wat zijn TO's: Tereinondersteuners zijn personen die een beetje het overzicht behouden over de ploegen op het terein, ze zijn eigenlijk de simpele versie van een dispatch.

Waarom dit systeem:
Als TO wordt het soms wat moeilijk om te weten welke meldingen er eigenlijk gaande zijn, en welke ploegen met wat bezig zijn. Daarom willen we dit hebben om het wat overzichtelijker te maken.

Belangrijke puntjes waar je doorheen het project rekening mee moet houden:
- SIMPEL systeem, het moet geen heel advanced discpatching systeem worden.
- een cleane lay-out met een beetje blauw/navy achtige stijl
- alles gaat over de Beligsche vlaamse politie!


## Techniek (voor Claude)

- Gewone HTML, CSS en JavaScript in `web/`, zonder pakketten of bouwstap. De app moet blijven werken door `web/index.html` rechtstreeks te openen (`file://`), dus geen ES-modules.
- `js/roepnummers.js`: radionaam naar roepnummer, speler en kenmerken (overgenomen uit TO-MINICAD).
- `js/bord.js`: alle regels van het bord, zonder scherm. Elke wijziging van het bord hoort hier, met een test in `test/`.
- `js/inzetschema.js`: het inzetschema van de politie (minimum en maximum per specialisatie) als tabel `SCHEMA`. Wijzigt het schema, pas dan enkel die tabel en `test/inzetschema.test.js` aan. Het is een hulp voor de TO: het blokkeert niets.
- `js/profiel.js`: profielen en statistieken, zonder scherm (tests in `test/profiel.test.js`). Een profiel is nooit verplicht: alles moet ook werken als `ik()` null is.
- `js/app.js`: het scherm. Acties van de TO lopen via `doe(...)`, dat regelt bewaren en ongedaan maken.
- `js/indeling.js`: de vensters verslepen en van grootte veranderen (een boom van verdelingen, zoals in TO-MINICAD).
- `js/kaart.js`, `js/radio.js`, `js/postcodes.js`: kaart met pins, radiolijst ophalen, plek per postcode.
- Het menu rechts (`#lade`): Logboek, Manueel ploeg toevoegen, Burgers, Profiel, Statistieken en Beheer, naar het voorbeeld van TO-MINICAD. Nieuwe instellingen horen onder Beheer, niet in de bovenbalk.
- De kaart vult altijd haar venster, zonder leeg vlak ernaast. Enkel Hele kaart en Alle meldingen mogen verder uitzoomen.
- Het startscherm (`#start`, `zetStart` in `app.js`) komt bij het openen van de app, niet na herladen (`sessionStorage`). De rest van het scherm is dan `inert`. De foto is `web/img/start.webp`, met altijd een navy waas.
- Iconen staan bovenaan in `index.html` als `<symbol>`; gebruik ze met `icoon("naam")`. Een knop met enkel een icoon krijgt `.icoonKnop`, een `title` en een `aria-label`.
- Een pin verplaatsen kan enkel met het slotje open (`zetSlot`) en vraagt een bevestiging. Het wijzigt `melding.pos`, nooit `postcodes.js`.
- Stijl: controlecentrum in dark mode. Navy `#071426` als grond, antraciet `#101B2B` voor panelen, cyaan `#00BFFF` als accent (tekst erop: `--opBlauw`), dunne blauwe randen (`--rand`), panelen van mat glas (`--glas`). Nieuwe onderdelen gebruiken die variabelen, geen losse kleuren.
- Kleuren staan bovenaan in `stijl.css`, met de lichte weergave eronder. Elke ploegstatus heeft één kleur. Een kleurthema (`[data-thema]`) wijzigt enkel vlakken en knoppen, nooit de kleuren van statussen, diensten of prioriteiten. Een nieuw thema staat in `stijl.css` én in `THEMAS` in `profiel.js`.
- Namen van de radio zijn tekst van buitenaf: altijd via `h(...)` tonen, nooit met `innerHTML`.
- Testen: `npm test`. Lokaal bekijken: `npm start`.

Statussen: enkel Beschikbaar (groen), Niet beschikbaar (rood), Pauze (oranje) en Transport (blauw). Een ploeg op een melding is automatisch niet beschikbaar. Transport blijft aan de melding gekoppeld (de ploeg vervoert meestal iemand van die melding). Bij het afsluiten wordt iedereen op de melding terug beschikbaar, ook wie op Transport staat. Een ploeg van een melding slepen maakt ze ook beschikbaar. Vertrekt de laatste ploeg, dan sluit de melding vanzelf; een melding die nog geen ploeg had, blijft open. Pauze haalt een ploeg van haar melding en blijft pauze.

Teller: `bord.tellingen` telt per roepnummer het aantal meldingen van de dienst (dezelfde melding telt één keer, de TO kan het aanpassen). Voorstellen: `Bord.voorstel` geeft enkel beschikbare ploegen van de diensten die bij de melding horen, minste meldingen eerst. Welke dienst bij welke titel hoort, staat in `DIENST_WOORDEN` in `bord.js`. Geen "onderweg" of "ter plaatse": dat volgt de dispatching en vraagt te veel van een TO.

Shiftklok: `bord.shift` (`{ wie, begin }`), werkt ook zonder profiel. Ze telt de gewone tijd; de minuten in de statistieken tellen enkel als de app open staat en gebruikt wordt.

Burgers: `bord.burgers` (`{ naam, aan, aantal }`), met de hand toegevoegd. Het zijn geen ploegen: ze staan enkel in het menu onder Burgers en bij een melding (`melding.burgers`, namen). Burgers op de radio worden overgeslagen.

Profielen staan in `localStorage`: `toMinicad.profielen`, en de achtergrondfoto apart in `toMinicad.beeld.<id>`. Foto's worden eerst verkleind. `tekenProfiel()` loopt niet mee in `teken()`, anders gaat verloren wat de TO aan het typen is. Discord is enkel een ingevulde naam, er is geen echte koppeling.

Bewust weggelaten uit de oude apps om het simpel te houden: events, eigen statussen, indelingen, chat, koppels, tekenen op de kaart. Eerst overleggen voor zoiets terugkomt.
