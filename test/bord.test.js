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

test("melding: koppelen, afsluiten en heropenen", () => {
    const b = Bord.nieuwBord();
    Bord.inmelden(b, "SANTO-12, SANTO-13");
    const [p] = b.ploegen;
    const m = Bord.maakMelding(b, { titel: "Overval", plek: "7203", prio: 1, ploegen: [p.id] });
    assert.deepEqual([p.status, p.meldingId], ["nb", m.id], "koppelen zet meteen op niet beschikbaar");
    Bord.sluit(b, m.id, "Aanhouding");
    assert.deepEqual([p.status, p.meldingId], ["vrij", null]);
    assert.deepEqual(m.betrokken, ["SANTO-12"]);
    Bord.heropen(b, m.id);
    assert.equal(Bord.open(b).length, 1);
});

test("een ploeg zit op hoogstens één melding en pauze haalt ze eraf", () => {
    const b = Bord.nieuwBord();
    Bord.inmelden(b, "SANTO-12");
    const p = b.ploegen[0];
    const m1 = Bord.maakMelding(b, { titel: "A", ploegen: [p.id] });
    const m2 = Bord.maakMelding(b, { titel: "B", ploegen: [p.id] });
    assert.equal(Bord.ploegenVan(b, m1.id).length, 0);
    assert.equal(Bord.ploegenVan(b, m2.id).length, 1);
    Bord.zetStatus(b, p.id, "pauze");
    assert.deepEqual([p.meldingId, p.status], [null, "pauze"]);
});

test("transport blijft bij de melding en is na het afsluiten terug beschikbaar, pauze blijft pauze", () => {
    const b = Bord.nieuwBord();
    Bord.inmelden(b, "SANTO-12, SANTO-13, SANTO-14");
    const [p, q, r] = b.ploegen;
    const m = Bord.maakMelding(b, { titel: "A", ploegen: [p.id, q.id, r.id] });
    Bord.zetStatus(b, p.id, "transport");
    Bord.zetStatus(b, q.id, "pauze");
    assert.equal(p.meldingId, m.id);
    Bord.sluit(b, m.id);
    assert.deepEqual([p.status, p.meldingId, q.status, r.status], ["vrij", null, "pauze", "vrij"]);
});

test("een melding sluit vanzelf als de laatste ploeg vertrekt", () => {
    const b = Bord.nieuwBord();
    Bord.inmelden(b, "SANTO-1, SANTO-2");
    const [p, q] = b.ploegen;
    const leeg = Bord.maakMelding(b, { titel: "Leeg" });
    const m = Bord.maakMelding(b, { titel: "A", ploegen: [p.id, q.id] });
    Bord.zetStatus(b, p.id, "transport");
    Bord.haalAf(b, p.id);
    assert.deepEqual([p.status, p.meldingId, m.eind], ["vrij", null, null], "er is nog een ploeg");
    Bord.zetStatus(b, q.id, "pauze");
    assert.ok(m.eind && m.vanzelf);
    assert.equal(leeg.eind, null, "een melding die nog geen ploeg had, blijft open");
    Bord.haalAf(b, q.id);
    assert.equal(q.status, "pauze");

    /* Naar een andere melding sturen en uitmelden sluiten de oude melding ook */
    const m2 = Bord.maakMelding(b, { titel: "B", ploegen: [p.id] });
    Bord.koppel(b, p.id, leeg.id);
    assert.ok(m2.eind);
    Bord.uitmelden(b, p.id);
    assert.ok(leeg.eind);

    /* Heropend blijft ze open, en van ploeg wisselen sluit niet */
    Bord.heropen(b, m.id);
    assert.equal(m.eind, null);
    Bord.inmelden(b, "SANTO-3");
    Bord.koppel(b, q.id, m.id);
    Bord.wijzigMelding(b, m.id, { titel: "A", ploegen: [b.ploegen[1].id] });
    assert.deepEqual([m.eind, Bord.ploegenVan(b, m.id).map(x => x.naam)], [null, ["SANTO-3"]]);
});

test("teller: telt elke melding één keer, blijft na het verlaten van de radio, stopt bij nieuwe dienst", () => {
    const b = Bord.nieuwBord();
    Bord.syncRadio(b, [op("SANTO-1 | A")]);
    const p = b.ploegen[0];
    const m = Bord.maakMelding(b, { titel: "A", ploegen: [p.id] });
    Bord.zetStatus(b, p.id, "vrij");
    Bord.heropen(b, m.id);
    Bord.koppel(b, p.id, m.id);
    assert.equal(Bord.telling(b, "SANTO-1"), 1);
    Bord.sluit(b, m.id);
    Bord.syncRadio(b, []); Bord.syncRadio(b, []);
    assert.equal(b.ploegen.length, 0);
    Bord.syncRadio(b, [op("SANTO-1 | A")]);
    assert.equal(Bord.telling(b, "SANTO-1"), 1);
    Bord.zetTelling(b, "SANTO-1", "4");
    Bord.zetTelling(b, "SANTO-1", -1);
    Bord.zetTelling(b, "SANTO-1", "x");
    assert.equal(Bord.telling(b, "SANTO-1"), 4);
    Bord.nieuweDienst(b);
    assert.equal(Bord.telling(b, "SANTO-1"), 0);
});

test("teller: een bord van voor de teller telt de oude meldingen", () => {
    const b = Bord.lees(JSON.stringify({ versie: 2, ploegen: [], meldingen: [{ betrokken: ["SANTO-1", "ZW-01"] }, { betrokken: ["SANTO-1"] }] }));
    assert.deepEqual(b.tellingen, { "SANTO-1": 2, "ZW-01": 1 });
    b.tellingen = { "SANTO-1": 7 };
    assert.equal(Bord.telling(Bord.lees(JSON.stringify(b)), "SANTO-1"), 7);
});

test("diensten volgen uit de titel", () => {
    const gevallen = [
        ["Overval juwelier", "Politie"], ["Medische melding", "Ambulance"], ["Brand", "Brandweer"], ["Woningbrand", "Brandweer"],
        ["Verkeersongeval", "Politie+Ambulance"], ["Voertuig takelen", "Depannage"], ["Iets anders", "Politie"],
        ["Schietpartij met gewonden", "Politie+Ambulance"], ["Diefstal brandstof", "Politie"], ["Vuurwapen gezien", "Politie"],
        ["Ongeval, persoon bekneld", "Politie+Ambulance+Brandweer"], ["Overval ziekenhuis", "Politie"]
    ];
    for(const [titel, diensten] of gevallen) assert.equal(Bord.dienstenVoor(titel).join("+"), diensten, titel);
});

test("voorstel: juiste dienst, enkel beschikbaar, minste meldingen eerst", () => {
    const b = Bord.nieuwBord();
    Bord.inmelden(b, "SANTO-1, SANTO-2, SANTO-3, SANTO-4, ZW-1, OFF-1");
    b.ploegen.forEach((p, i) => { p.sinds = 1000 - i; });
    Bord.zetTelling(b, "SANTO-3", 2);
    Bord.zetStatus(b, b.ploegen[3].id, "pauze");
    assert.deepEqual(Bord.voorstel(b, ["Politie"]).map(p => p.naam), ["SANTO-2", "SANTO-1", "SANTO-3"]);
    assert.deepEqual(Bord.voorstel(b, Bord.dienstenVoor("Medische melding")).map(p => p.naam), ["ZW-01"]);
    const m = Bord.maakMelding(b, { titel: "Brand" });
    assert.deepEqual(Bord.dienstenVan(m), ["Brandweer"]);
    Bord.wijzigMelding(b, m.id, { titel: "Brand", diensten: ["Brandweer", "Politie"] });
    assert.deepEqual(Bord.dienstenVan(m), ["Brandweer", "Politie"]);
});

test("een bewaard bord met de oude statussen wordt omgezet", () => {
    const oud = { versie: 1, meldingen: [], ploegen: [
        { naam: "A", status: "onderweg", meldingId: "x", reden: "" },
        { naam: "B", status: "nb", meldingId: null, reden: "Pauze" },
        { naam: "C", status: "nb", meldingId: null, reden: "Transport" },
        { naam: "D", status: "nb", meldingId: null, reden: "Cellenblok", notitie: "" },
        { naam: "E", status: "vrij", meldingId: null, reden: "" }
    ] };
    const b = Bord.lees(JSON.stringify(oud));
    assert.deepEqual(b.ploegen.map(p => p.status), ["nb", "pauze", "transport", "nb", "vrij"]);
    assert.equal(b.ploegen[3].notitie, "Cellenblok");
});

test("nieuwe dienst en opruimen", () => {
    const b = Bord.nieuwBord();
    Bord.inmelden(b, "SANTO-12");
    Bord.maakMelding(b, { titel: "A", ploegen: [b.ploegen[0].id] });
    Bord.nieuweDienst(b);
    assert.deepEqual([b.meldingen.length, b.ploegen.length, b.ploegen[0].status, b.ploegen[0].meldingId], [0, 1, "vrij", null]);
    assert.equal(Bord.maakMelding(b, { titel: "B", ploegen: [b.ploegen[0].id] }).nr, 1);
    Bord.wisPloegen(b);
    assert.equal(b.ploegen.length, 0);
    assert.equal(Bord.open(b).length, 1);
});

test("burgers: los van de ploegen, tellen mee per melding", () => {
    const b = Bord.nieuwBord();
    assert.deepEqual(Bord.burgersToevoegen(b, " Jan  Peeters, Els,, els "), { nieuw: ["Jan Peeters", "Els"], bestaand: ["Els"] });
    assert.deepEqual(Bord.inmelden(b, "BURG | Tom, SANTO-1").nieuw, ["Tom", "SANTO-1"]);
    assert.deepEqual(b.ploegen.map(p => p.naam), ["SANTO-1"]);
    const tel = () => b.burgers.map(x => x.naam + x.aantal).join(" ");

    const m = Bord.maakMelding(b, { titel: "A", burgers: ["Els", "Tom", "Onbekend"] });
    assert.deepEqual(m.burgers, ["Els", "Tom"]);
    assert.equal(tel(), "Jan Peeters0 Els1 Tom1");
    Bord.wijzigMelding(b, m.id, { titel: "A", burgers: ["Els", "Jan Peeters"] });
    assert.equal(tel(), "Jan Peeters1 Els1 Tom0");
    Bord.wijzigMelding(b, m.id, { titel: "A" });
    assert.deepEqual(m.burgers, ["Els", "Jan Peeters"], "zonder keuze verandert er niets");
    assert.match(Bord.verslag(b), /Burgers: Els, Jan Peeters/);

    Bord.zetBurger(b, "Tom", false);
    Bord.zetBurgerAantal(b, "Tom", 4);
    assert.deepEqual(Bord.burger(b, "tom"), { naam: "Tom", aan: false, aantal: 4 });
    Bord.burgerWeg(b, "Els");
    Bord.wijzigMelding(b, m.id, { titel: "A", burgers: ["Els"] });
    assert.deepEqual(m.burgers, ["Els"], "een verwijderde burger blijft op zijn melding staan");
    Bord.nieuweDienst(b);
    assert.equal(tel(), "Jan Peeters0 Tom0");
});

test("een bord van voor de burgers blijft werken", () => {
    const b = Bord.lees(JSON.stringify({ versie: 2, ploegen: [], meldingen: [{ id: "x", nr: 1, titel: "A", betrokken: [], notities: [] }] }));
    assert.deepEqual(b.burgers, []);
    assert.deepEqual(Bord.burgersVan(b.meldingen[0]), []);
    Bord.verslag(b);
});

test("radio: elk kanaal telt mee, koppels samen, geen burgers, zonder kanaal niet", () => {
    const b = Bord.nieuwBord();
    Bord.syncRadio(b, [
        op("SANTO-12 | Jan"), op("SANTO 12 | Piet"), op("BURG | Els"),
        op("WYCAN-3 | Tom", [{ id: "01xyz", name: "Ander kanaal" }]), op("SANTO-5 | Bo", []), { name: null }
    ]);
    assert.deepEqual(b.ploegen.map(p => [p.naam, p.spelers.join("+")]), [["SANTO-12", "Jan+Piet"], ["WYCAN-3", "Tom"]]);
});

test("radiokanalen: het bord onthoudt ze met het aantal, uitvinken haalt vrije ploegen weg", () => {
    const b = Bord.nieuwBord();
    const A = [{ id: "01a", name: "BPD Algemeen" }], C = [{ id: "01c", name: "CIC" }];
    const lijst = [op("SANTO-4 | An", A), op("INP-12 | Peeters", C), op("SANTO-7 | Bo", C)];
    Bord.syncRadio(b, lijst);
    assert.deepEqual(b.kanalen, [{ id: "01a", naam: "BPD Algemeen", aantal: 1 }, { id: "01c", naam: "CIC", aantal: 2 }]);
    Bord.koppel(b, Bord.ploeg(b, b.ploegen.find(p => p.naam === "SANTO-7").id).id, Bord.maakMelding(b, { titel: "Test" }).id);
    Bord.zetKanaal(b, "01c", false);
    for(let i = 0; i < 5; i++) Bord.syncRadio(b, lijst);
    assert.deepEqual(b.ploegen.map(p => [p.naam, !!p.radioWeg]).sort(), [["SANTO-4", false], ["SANTO-7", true]]);
    assert.equal(b.kanalen.length, 2, "een uitgevinkt kanaal blijft in de lijst");
    Bord.zetKanaal(b, "01c", true);
    Bord.syncRadio(b, lijst);
    assert.deepEqual(b.ploegen.map(p => p.naam).sort(), ["INP-12", "SANTO-4", "SANTO-7"]);
    assert.deepEqual(b.kanalenUit, []);
});

test("radio: een ploeg verhuist naar de juiste dienst als het voorvoegsel gekend wordt", () => {
    const b = Bord.nieuwBord();
    Bord.syncRadio(b, [op("HVPK | Stan")]);
    b.ploegen[0].dienst = "Politie";              /* zoals voor HVPK bij Ambulance hoorde */
    assert.equal(Bord.syncRadio(b, [op("HVPK | Stan")]), true);
    assert.equal(b.ploegen[0].dienst, "Ambulance");
    assert.equal(Bord.syncRadio(b, [op("HVPK | Stan")]), false, "daarna niets meer te doen");
});

test("radiokanalen: een oud bord zonder kanalen blijft werken", () => {
    const b = Bord.lees(JSON.stringify({ versie: 2, ploegen: [], meldingen: [] }));
    assert.deepEqual([b.kanalen, b.kanalenUit], [[], []]);
    Bord.syncRadio(b, [op("SANTO-1 | X")]);
    assert.equal(b.ploegen.length, 1);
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

test("de shift loopt door, tot een nieuwe dienst, een andere TO of 4 uur dicht", () => {
    const UUR = 3600000;
    const b = Bord.nieuwBord();
    Bord.beginShift(b, null, UUR, 0);
    Bord.beginShift(b, null, 4 * UUR, 3 * UUR);
    assert.equal(b.shift.begin, UUR, "app even dicht: zelfde shift");
    assert.deepEqual(Bord.lees(JSON.stringify(b)).shift, b.shift);
    Bord.beginShift(b, "tom", 5 * UUR, 5 * UUR);
    assert.deepEqual(b.shift, { wie: "tom", begin: 5 * UUR });
    Bord.beginShift(b, "tom", 10 * UUR, 5 * UUR);
    assert.equal(b.shift.begin, 10 * UUR);
    Bord.nieuweDienst(b);
    assert.deepEqual(b.shift, { wie: "tom", begin: b.start });
});

test("samenvatting van de shift", () => {
    const MINUUT = 60000;
    const b = Bord.nieuwBord();
    assert.equal(Bord.samenvatting(b, 0), null);
    Bord.inmelden(b, "SANTO-1, SANTO-2, WYCAN-1");
    const [s1, s2] = b.ploegen;
    const oud = Bord.maakMelding(b, { titel: "Van voor de shift" });
    Bord.beginShift(b, null, Date.now(), 0);
    const begin = b.shift.begin;
    oud.start = begin - MINUUT;
    assert.deepEqual(Object.values(Bord.samenvatting(b, begin)), [begin, 0, 0, 1, 0, 0, null, null, null], "lege shift");

    const a = Bord.maakMelding(b, { titel: "Brand", ploegen: [s1.id] });
    const c = Bord.maakMelding(b, { titel: "Brand", ploegen: [s2.id] });
    Bord.telShift(b);
    Bord.sluit(b, a.id);
    Bord.sluit(b, c.id);
    a.eind = a.start + 10 * MINUUT;
    c.eind = c.start + 20 * MINUUT;
    Bord.maakMelding(b, { titel: "Overval", ploegen: [s1.id] });
    Bord.wisPloegen(b);
    Bord.telShift(b);

    const u = Bord.samenvatting(b, begin + 90 * MINUUT);
    assert.deepEqual([u.ms, u.meldingen, u.nogOpen, u.ploegen, u.open, u.gemiddeld], [90 * MINUUT, 3, 2, 3, 3, 15 * MINUUT]);
    assert.deepEqual([u.ploeg, u.melding], [{ naam: "SANTO-1", aantal: 2 }, { naam: "Brand", aantal: 2 }]);
});
