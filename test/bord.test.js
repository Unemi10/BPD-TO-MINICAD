const test = require("node:test");
const assert = require("node:assert/strict");
const { Roepnummers } = require("../web/js/roepnummers.js");
const { Bord } = require("../web/js/bord.js");

const ASTRID = [{ id: 52226, name: "Meldkamer › Astrid" }];
const op = (name, channels = ASTRID) => ({ name, channels });

test("radionamen worden herkend", () => {
    const gevallen = [
        ["SANTO-112| Owen", "SANTO-112", "Owen", []],
        ["[NB] MIKE-600 | J.Eclaire", "MIKE-600", "J.Eclaire", []],
        ["SANTO - 408* NASEEM", "SANTO-408", "NASEEM", []],
        ["SANTO 195 louis", "SANTO-195", "louis", []],
        ["🔴DEP2K-212| Owen", "DEP2K-212", "Owen", []],
        ["SANTO-600 TO | J.Eclaire", "SANTO-600", "J.Eclaire", ["TO"]],
        ["SANTO-120 [R] | Kai", "SANTO-120", "Kai", ["R"]],
        ["SANTO-130 | Ben SIGNA", "SANTO-130", "Ben", ["SIGNA"]],
        ["MUG-1 | Sam", "MUG-01", "Sam", []],
        ["Jules SANTO-120", "SANTO-120", "Jules", []]
    ];
    for(const [naam, roep, speler, tags] of gevallen){
        const r = Roepnummers.parseRadioName(naam);
        assert.deepEqual([r.roepnummer, r.speler, r.kenmerken], [roep, speler, tags], naam);
    }
});

test("inmelden: meerdere ploegen, geen dubbele, juiste dienst", () => {
    const b = Bord.nieuwBord();
    assert.deepEqual(Bord.inmelden(b, "santo 12, ZW-1 | Sam, SANTO-12").nieuw, ["SANTO-12", "ZW-01"]);
    assert.deepEqual(b.ploegen.map(p => p.dienst), ["Politie", "Ambulance"]);
});

test("melding: koppelen, ter plaatse, afsluiten en heropenen", () => {
    const b = Bord.nieuwBord();
    Bord.inmelden(b, "SANTO-12, SANTO-13");
    const [p, q] = b.ploegen;
    const m = Bord.maakMelding(b, { titel: "Overval", plek: "7203", prio: 1, ploegen: [p.id] });
    assert.equal(p.status, "onderweg");
    Bord.zetStatus(b, p.id, "terplaatse");
    assert.equal(p.meldingId, m.id);
    Bord.zetStatus(b, q.id, "terplaatse");
    assert.equal(q.status, "vrij", "ter plaatse kan niet zonder melding");
    Bord.sluit(b, m.id, "Aanhouding");
    assert.deepEqual([p.status, p.meldingId], ["vrij", null]);
    assert.deepEqual(m.betrokken, ["SANTO-12"]);
    Bord.heropen(b, m.id);
    assert.equal(Bord.open(b).length, 1);
});

test("een ploeg zit op hoogstens één melding en nb haalt ze eraf", () => {
    const b = Bord.nieuwBord();
    Bord.inmelden(b, "SANTO-12");
    const p = b.ploegen[0];
    const m1 = Bord.maakMelding(b, { titel: "A", ploegen: [p.id] });
    const m2 = Bord.maakMelding(b, { titel: "B", ploegen: [p.id] });
    assert.equal(Bord.ploegenVan(b, m1.id).length, 0);
    assert.equal(Bord.ploegenVan(b, m2.id).length, 1);
    Bord.zetStatus(b, p.id, "nb", "Pauze");
    assert.deepEqual([p.meldingId, p.reden], [null, "Pauze"]);
});

test("radio: enkel onze kanalen, koppels samen, geen burgers", () => {
    const b = Bord.nieuwBord();
    Bord.syncRadio(b, [
        op("SANTO-12 | Jan"), op("SANTO 12 | Piet"), op("BURG | Els"),
        op("WYCAN-3 | Tom", [{ id: 999, name: "Ander kanaal" }]), { name: null }
    ]);
    assert.deepEqual(b.ploegen.map(p => [p.naam, p.spelers.join("+")]), [["SANTO-12", "Jan+Piet"]]);
});

test("radio: één gemist antwoord haalt niemand weg, bezige ploegen blijven", () => {
    const b = Bord.nieuwBord();
    const lijst = [op("SANTO-1 | A"), op("SANTO-2 | B")];
    Bord.syncRadio(b, lijst);
    Bord.maakMelding(b, { titel: "X", ploegen: [b.ploegen[1].id] });
    assert.equal(Bord.syncRadio(b, []), false);
    assert.equal(b.ploegen.length, 2);
    Bord.syncRadio(b, []);
    assert.deepEqual(b.ploegen.map(p => [p.naam, p.radioWeg]), [["SANTO-2", true]]);
    Bord.syncRadio(b, lijst);
    assert.equal(b.ploegen.find(p => p.naam === "SANTO-2").radioWeg, false);
});

test("radio neemt een manueel ingemelde ploeg over", () => {
    const b = Bord.nieuwBord();
    Bord.inmelden(b, "SANTO-12");
    Bord.syncRadio(b, [op("SANTO-12 | Jan")]);
    assert.equal(b.ploegen.length, 1);
    assert.equal(b.ploegen[0].radio, true);
});

test("andere plek wist de handmatige pin; kapotte opslag geeft null", () => {
    const b = Bord.nieuwBord();
    const m = Bord.maakMelding(b, { titel: "X", plek: "7203" });
    m.pos = { x: .5, y: .5 };
    Bord.wijzigMelding(b, m.id, { titel: "X", plek: "7203", prio: 1 });
    assert.ok(m.pos);
    Bord.wijzigMelding(b, m.id, { titel: "X", plek: "B", prio: 1 });
    assert.equal(m.pos, null);
    assert.equal(Bord.lees("{kapot"), null);
});
