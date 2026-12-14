const test = require("node:test");
const assert = require("node:assert/strict");
const { Profiel } = require("../web/js/profiel.js");
const { Bord } = require("../web/js/bord.js");

const MIN = 60000;

/* Zelfde weg als doe(...) in app.js */
function opstelling(){
    const s = Profiel.lees(null), bord = Bord.nieuwBord();
    const p = Profiel.maak(s, "Tom");
    const doe = (nu, f) => { const voor = Profiel.merk(bord); f(bord); Profiel.actie(Profiel.actief(s), voor, bord, nu); };
    const melding = (nu, titel = "Brand") => doe(nu, b => Bord.maakMelding(b, { titel }));
    const wacht = (van, tot) => { for(let t = van + MIN; t <= tot; t += MIN) Profiel.tel(p, bord, t); };
    return { s, bord, p, doe, melding, wacht, cijfers: () => Profiel.statistiek(p) };
}

test("profiel maken, hernoemen, wisselen en verwijderen", () => {
    const s = Profiel.lees(null);
    assert.equal(Profiel.actief(s), null, "zonder profiel kan ook");
    assert.equal(Profiel.maak(s, "   "), null);
    assert.equal(Profiel.maak(s, "Jo"), null);
    assert.match(Profiel.naamFout(s, "T<b>m"), /3 tot 24/);
    const tom = Profiel.maak(s, "  Tom  Peeters ");
    assert.equal(tom.naam, "Tom Peeters");
    assert.equal(Profiel.maak(s, "tom peeters"), null, "een naam bestaat maar één keer");
    const els = Profiel.maak(s, "Els");
    assert.equal(Profiel.actief(s), els);
    assert.equal(Profiel.hernoem(s, els, "Tom Peeters"), false);
    assert.equal(Profiel.hernoem(s, els, "els"), true, "enkel een hoofdletter wijzigen mag");
    Profiel.kies(s, null);
    assert.equal(Profiel.actief(s), null);
    Profiel.kies(s, tom.id);
    Profiel.verwijder(s, tom.id);
    assert.deepEqual([Profiel.actief(s), s.lijst.length], [null, 1]);
});

test("een account van vroeger en een profiel worden één", () => {
    const naam = (s, account) => { Profiel.voegSamen(s, account); return Profiel.actief(s) && Profiel.actief(s).naam; };
    const oud = (...namen) => Profiel.lees(JSON.stringify({ actief: namen[0] && "0", lijst: namen.map((n, i) => ({ id: String(i), naam: n, diensten: [] })) }));
    assert.equal(naam(oud(), "Jan"), "Jan", "nog geen profiel: er komt er een met de naam van het account");
    assert.equal(naam(oud("Tom"), "Jan"), "Tom", "de naam van het profiel gaat voor");
    const kort = oud("Jo");
    assert.deepEqual([naam(kort, "Johan"), kort.lijst.length], ["Johan", 1], "een te korte naam wordt die van het account");
    const zonder = oud("Tom", "Jan");
    Profiel.kies(zonder, null);
    assert.equal(naam(zonder, "jan"), "Jan");
    Profiel.kies(zonder, null);
    assert.deepEqual([naam(zonder, "Els"), zonder.lijst.length], ["Jan", 2], "het laatst gebruikte profiel");
    assert.equal(naam(oud(), "x"), null);
});

test("het laatst gebruikte profiel blijft onthouden, ook zonder profiel", () => {
    let s = Profiel.lees(null);
    assert.equal(Profiel.laatst(s), null);
    const tom = Profiel.maak(s, "Tom");
    Profiel.maak(s, "Els");
    Profiel.kies(s, tom.id);
    Profiel.kies(s, null);
    s = Profiel.lees(JSON.stringify(s));
    assert.deepEqual([Profiel.actief(s), Profiel.laatst(s).naam], [null, "Tom"]);
    Profiel.verwijder(s, tom.id);
    assert.equal(Profiel.laatst(s).naam, "Els");
});

test("bewaarde profielen komen terug, en rommel wordt genegeerd", () => {
    const { s, p, melding } = opstelling();
    Profiel.wijzig(p, { discord: "@tom.p", foto: "data:image/webp;base64,AA", thema: "paars", achtergrond: { soort: "kleur", kleur: "#aa3300" } });
    melding(1000);
    assert.deepEqual(Profiel.lees(JSON.stringify(s)), s);
    assert.equal(p.discord, "tom.p");

    Profiel.wijzig(p, { foto: "https://voorbeeld.be/x.png", thema: "roze", achtergrond: { soort: "x", kleur: "red;}" } });
    assert.deepEqual([p.foto, p.thema, p.achtergrond], ["data:image/webp;base64,AA", "paars", { soort: "kleur", kleur: "#aa3300" }]);

    for(const t of ["", "{", "[]", '{"lijst":3}']) assert.deepEqual(Profiel.lees(t), { actief: null, laatst: null, lijst: [] });
    const half = Profiel.lees('{"actief":"weg","lijst":[null,{"id":"a","naam":"A","diensten":[null,{"ms":"x"}]}]}');
    assert.deepEqual([half.actief, half.lijst.length, half.lijst[0].diensten], [null, 1, []]);
});

test("een dienst begint bij de eerste actie en telt meldingen", () => {
    const { bord, p, doe, melding, cijfers } = opstelling();
    assert.equal(Profiel.tel(p, bord, 0), false, "enkel kijken is nog geen dienst");
    assert.equal(cijfers().diensten, 0);
    doe(0, b => Bord.inmelden(b, "SANTO-1, SANTO-2, WYCAN-1"));
    melding(1); melding(2); melding(3, "Overval");
    const c = cijfers();
    assert.deepEqual([c.diensten, c.meldingen, c.ploegen, c.open, c.vaakst], [1, 3, 3, 3, { titel: "Brand", aantal: 2 }]);
});

test("nieuwe dienst starten telt pas mee vanaf de volgende actie", () => {
    const { bord, doe, melding, cijfers } = opstelling();
    melding(0);
    doe(MIN, b => { Bord.nieuweDienst(b); b.start += 1; });
    assert.equal(cijfers().diensten, 1);
    melding(2 * MIN); melding(2 * MIN);
    const c = cijfers();
    assert.deepEqual([c.diensten, c.meldingen, c.drukste, c.gemiddeld], [2, 3, 2, 1.5]);
    assert.equal(c.laatste[0].meldingen, 2, "de laatste dienst staat eerst");
    assert.equal(bord.meldingen.length, 2);
});

test("de tijd loopt enkel als de app open staat, tot een uur na de laatste actie", () => {
    const { melding, wacht, cijfers } = opstelling();
    melding(0);
    wacht(0, 30 * MIN);
    assert.equal(cijfers().ms, 30 * MIN);
    /* App 90 minuten dicht */
    melding(120 * MIN);
    assert.deepEqual([cijfers().ms, cijfers().diensten], [30 * MIN, 1]);
    /* App open laten staan */
    wacht(120 * MIN, 350 * MIN);
    assert.equal(cijfers().ms, 90 * MIN);
    /* Meer dan 4 uur niets gedaan = een nieuwe dienst */
    melding(361 * MIN);
    assert.deepEqual([cijfers().diensten, cijfers().langste], [2, 90 * MIN]);
});

test("in dienst gaan start de dienst, of gaat verder met de dienst die loopt", () => {
    const { bord, p, melding, wacht, cijfers } = opstelling();
    Profiel.begin(p, bord, 0);
    wacht(0, 10 * MIN);
    melding(10 * MIN);
    Profiel.begin(p, bord, 60 * MIN);
    assert.deepEqual([cijfers().diensten, cijfers().meldingen, cijfers().ms], [1, 1, 10 * MIN]);
    Profiel.begin(p, bord, 301 * MIN);
    assert.equal(cijfers().diensten, 2, "na 4 uur is het een nieuwe dienst");
});

test("ongedaan maken telt de melding terug af, verwijderen niet", () => {
    const { s, bord, doe, melding, cijfers } = opstelling();
    melding(0);
    const foto = JSON.stringify(bord);
    melding(1);
    Profiel.ongedaan(s, Profiel.merk(bord), Bord.lees(foto));
    assert.equal(cijfers().meldingen, 1);
    doe(2, Bord.wisMeldingen);
    assert.equal(cijfers().meldingen, 1);
});

test("zonder profiel wordt er niets bijgehouden", () => {
    const { s, melding, cijfers } = opstelling();
    Profiel.kies(s, null);
    melding(0);
    assert.equal(cijfers().diensten, 0);
});

test("na beëindigen is het een nieuwe dienst, ook op hetzelfde bord", () => {
    const { bord, p, melding, cijfers } = opstelling();
    Profiel.begin(p, bord, 0);
    melding(MIN);
    Profiel.eindig(p, bord, 2 * MIN);
    assert.deepEqual([cijfers().diensten, cijfers().ms], [1, 2 * MIN]);
    assert.equal(Profiel.tel(p, bord, 3 * MIN), false, "de tijd loopt niet verder");
    Profiel.begin(p, bord, 4 * MIN);
    assert.deepEqual([cijfers().diensten, cijfers().meldingen], [2, 1]);
});
