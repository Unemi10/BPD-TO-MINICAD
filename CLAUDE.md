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
- `js/inzetschema.js`: het inzetschema van de politie (minimum en maximum per specialisatie) als tabel `SCHEMA`. Wijzigt het schema, pas dan enkel die tabel en `test/inzetschema.test.js` aan. Het is een hulp voor de TO: het blokkeert niets. `tagsVan` geeft de kleine tags onder de ploegnaam: enkel de kenmerken van de radio (TO, R, LRD, SIGNA). (R) en (LRD) betekenen: kan omschakelen naar RAGO of LRD; hun aantal staat als knopje naast de inzetschema-knopjes (`omschakelKlaar`, `OMSCHAKEL`). Geen soort-tag (SIGMA, MIKE, ...): die staat al in de roepnaam. Alle ploegvakjes zijn even hoog: de regel met tags staat er altijd (ook leeg) en toont ook de notitie en "Niet op de radio".
- `js/profiel.js`: profielen en statistieken, zonder scherm (tests in `test/profiel.test.js`). Een profiel is nooit verplicht: alles moet ook werken als `ik()` null is.
- `js/acties.js`: elke actie van de TO met het recht dat erbij hoort. De app én de gastheer van een gedeeld bord gebruiken deze lijst.
- `js/app.js`: het scherm. Acties van de TO lopen via `doe("naam", ...args)` (zie `acties.js`), dat regelt bewaren, ongedaan maken en versturen. `doe` geeft `false` als het niet mocht. Wijzig het bord nooit rechtstreeks. Toon knoppen enkel als `mag("recht")` waar is.
- `js/indeling.js`: de vensters verslepen en van grootte veranderen (een boom van verdelingen, zoals in TO-MINICAD).
- `js/kaart.js`, `js/radio.js`, `js/postcodes.js`: kaart met pins, radiolijst ophalen, plek per postcode.
- Radio: de radio van BelgiëPD (`GET https://app.belgiepd.be/api/v1/radio/users`, Bearer-sleutel met recht `radio-users:read`). Er is enkel Main; Beta is weg. De sleutel vult de TO één keer in onder Beheer > Radio en staat enkel in `localStorage` (`toMinicad.radio`). Zet NOOIT een sleutel in de code of de repo: de repo is openbaar. Bij elk opstarten verbindt de radio vanzelf (ook als hij de vorige keer uit stond); zonder sleutel brengt de radioknop je naar het veld. Kanalen: het bord onthoudt de kanalen die de radio liet zien (`bord.kanalen`, met het aantal) en welke de TO uitvinkte (`bord.kanalenUit`, op id), onder Beheer > Radio (actie `zetKanaal`, recht `beheer`). Een nieuw kanaal staat vanzelf aan. Ploegen van een uitgevinkt kanaal verdwijnen zoals bij het verlaten van de radio; wie bezig is, blijft staan. Burgers en wie op geen kanaal zit, komen nooit op het bord.
- Het menu rechts (`#lade`): Logboek, Manueel ploeg toevoegen, Burgers, Profiel, Statistieken en Beheer, naar het voorbeeld van TO-MINICAD. Nieuwe instellingen horen onder Beheer, niet in de bovenbalk.
- De kaart heeft een lichte (`img/kaart.jpg`) en een donkere versie (`img/kaartdonker.jpg`), te kiezen met de knop op de kaart (`voorkeur.donkereKaart`, `zetKaartModus`). Beide beelden hebben dezelfde verhouding 2:3 en liggen exact op elkaar; een nieuwe kaart moet dat ook, anders kloppen de pins niet.
- De kaart vult altijd haar venster, zonder leeg vlak ernaast. Enkel Hele kaart en Alle meldingen mogen verder uitzoomen.
- Het startscherm (`#start`, `zetStart` in `app.js`) komt bij het openen van de app, niet na herladen (`sessionStorage`). De rest van het scherm is dan `inert`. De foto is `web/img/start.webp`, met altijd een navy waas.
- Iconen staan bovenaan in `index.html` als `<symbol>`; gebruik ze met `icoon("naam")`. Een knop met enkel een icoon krijgt `.icoonKnop`, een `title` en een `aria-label`.
- Een pin verplaatsen kan enkel met het slotje open (`zetSlot`) en vraagt een bevestiging. Het wijzigt `melding.pos`, nooit `postcodes.js`.
- Stijl: donkere controlekamer (marineblauw `#071426`, antraciet `#101b2b`, cyaan `#00bfff`). Kleuren staan bovenaan in `stijl.css`, met de lichte weergave eronder. Tekst op het accent is altijd `--opBlauw` (donker op cyaan, wit bij de andere thema's). Een ploeg en een rij ploeg hebben links een volle streep in de kleur van de status, een melding in die van haar prioriteit. Elke dienst is een eigen vak in haar kleur. Afgesloten meldingen hebben geen kleur. Elke ploegstatus heeft één kleur. Een kleurthema (`[data-thema]`) wijzigt enkel vlakken en knoppen, nooit de kleuren van statussen, diensten of prioriteiten. Een nieuw thema staat in `stijl.css` én in `THEMAS` in `profiel.js`.
- Namen van de radio zijn tekst van buitenaf: altijd via `h(...)` tonen, nooit met `innerHTML`.
- Testen: `npm test`. Lokaal bekijken: `npm start`.
- Online: `.github/workflows/pages.yml` zet `web/` bij elke push op main op GitHub Pages (eerst `npm test`; faalt een test, dan blijft de vorige versie online). Adres: `https://seda26fivem.github.io/BPD-TO-MINICAD/`. De app is installeerbaar (`manifest.json`, `sw.js`: altijd eerst de nieuwste versie, de bewaarde kopie is de terugval). De `.bat` blijft werken voor wie lokaal opent.

Statussen: enkel Beschikbaar (groen), Niet beschikbaar (rood), Pauze (oranje) en Transport (blauw). Ploegen staan op een vaste plaats, enkel gesorteerd op roepnummer (SANTO-2 voor SANTO-12): een andere status verandert de kleur, nooit de plek. Een ploeg op een melding is automatisch niet beschikbaar. Transport blijft aan de melding gekoppeld (de ploeg vervoert meestal iemand van die melding). Bij het afsluiten wordt iedereen op de melding terug beschikbaar, ook wie op Transport staat. Een ploeg van een melding slepen maakt ze ook beschikbaar. Vertrekt de laatste ploeg, dan sluit de melding vanzelf; een melding die nog geen ploeg had, blijft open. Pauze haalt een ploeg van haar melding en blijft pauze.

Teller: `bord.tellingen` telt per roepnummer het aantal meldingen van de dienst (dezelfde melding telt één keer, de TO kan het aanpassen). Voorstellen: `Bord.voorstel` geeft enkel beschikbare ploegen van de diensten die bij de melding horen, minste meldingen eerst. Welke dienst bij welke titel hoort, staat in `DIENST_WOORDEN` in `bord.js`. Geen "onderweg" of "ter plaatse": dat volgt de dispatching en vraagt te veel van een TO.

Shiftklok: `bord.shift` (`{ wie, begin, ploegen, open }`), werkt ook zonder profiel. `Bord.samenvatting` geeft de cijfers bij Dienst beëindigen; daarna is `bord.shift` null. Ze telt de gewone tijd; de minuten in de statistieken tellen enkel als de app open staat en gebruikt wordt.

Gedeeld bord, zonder eigen server (idee uit de app van Unemi): `js/gastheer.js` (regels: leden, rechten, uitvoeren, ongedaan maken), `js/net.js` (versleutelde berichten via openbare MQTT-servers) en `js/samen.js` (naam, uitnodigen, gastheer en gast); tests in `test/samen.test.js`, met een nagebootst net. De app van de eigenaar is de gastheer: zij heeft het echte bord, voert elke actie uit, controleert de rechten, haalt de radio op en stuurt het volledige bord terug. De app toont een eigen actie meteen en wacht dan op de gastheer. Wat van een ander binnenkomt, gaat altijd door `Gastheer.netjes`. Berichten kunnen verloren gaan of dubbel aankomen. Op een bericht aan een woord (naam of link) mag nooit iets van het bord staan. `deel` is null op het gewone eigen bord; `eigenBord` bewaart je eigen bord terwijl je op dat van een ander werkt. De shift blijft altijd van jezelf. Er is maar één naam: die van het profiel (`naamFout` in `profiel.js`: 3 tot 24 letters of cijfers). Daarmee werken delen en statistieken vanzelf; gebruik in de app nooit het woord account. `zetSamenNaam` in `app.js` geeft de naam door aan `samen.js`, dat er een sleutelpaar bij bewaart in `toMinicad.account`. Die sleutel hoort bij de browser: een andere naam of een ander profiel is voor de anderen dezelfde persoon. Zonder naam rust het delen; een profiel verwijderen stopt het. Heet iemand anders online ook zo (`bezet`), dan kan je enkel met een link of code meedoen. `voegAccountSamen` zet een account van vroeger over. De profielfoto gaat verkleind (80 px) mee met `mee` en `foto`, wordt bij de anderen nergens bewaard, en staat in `#deelKnop` (`tekenDeelKnop`). Zonder internet moet al de rest blijven werken.

Burgers: `bord.burgers` (`{ naam, aan, aantal }`), met de hand toegevoegd. Het zijn geen ploegen: ze staan enkel in het menu onder Burgers en bij een melding (`melding.burgers`, namen). Burgers op de radio worden overgeslagen.

Profielen staan in `localStorage`: `toMinicad.profielen`, en de achtergrondfoto apart in `toMinicad.beeld.<id>`. Foto's worden eerst verkleind. `tekenProfiel()` loopt niet mee in `teken()`, anders gaat verloren wat de TO aan het typen is. Discord is enkel een ingevulde naam, er is geen echte koppeling.

Bewust weggelaten uit de oude apps om het simpel te houden: events, eigen statussen, indelingen, chat, koppels, tekenen op de kaart. Eerst overleggen voor zoiets terugkomt.
