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
- `js/app.js`: het scherm. Acties van de TO lopen via `doe(...)`, dat regelt bewaren en ongedaan maken.
- `js/kaart.js`, `js/radio.js`, `js/postcodes.js`: kaart met pins, radiolijst ophalen, plek per postcode.
- Kleuren staan bovenaan in `stijl.css`. Elke ploegstatus heeft één kleur.
- Namen van de radio zijn tekst van buitenaf: altijd via `h(...)` tonen, nooit met `innerHTML`.
- Testen: `npm test`. Lokaal bekijken: `npm start`.

Bewust weggelaten uit de oude apps om het simpel te houden: events, eigen statussen, indelingen, chat, koppels, tekenen op de kaart, burgers op het bord. Eerst overleggen voor zoiets terugkomt.
