const test = require("node:test");
const assert = require("node:assert/strict");
const { Inzet } = require("../web/js/inzetschema.js");
const { Bord } = require("../web/js/bord.js");
const { Roepnummers } = require("../web/js/roepnummers.js");

/* "SANTO*3 WYCAN*2" → ploegen */
function maak(tekst, spelers = 1){
    const b = Bord.nieuwBord();
    tekst.split(" ").forEach(stuk => {
        const [roep, n] = stuk.split("*");
        for(let i = 1; i <= (+n || 1); i++) Bord.inmelden(b, roep + "-" + i);
    });
    b.ploegen.forEach(p => { p.spelers = Array.from({ length: spelers }, (_, i) => "S" + i); });
    return b.ploegen;
}
const regel = (ploegen, roep) => Inzet.overzicht(ploegen).find(r => r.roep === roep);

test("stand: enkel politie, RAGO telt niet als eenheid", () => {
    assert.deepEqual(Inzet.stand(maak("SANTO*3 REPA WYCAN RAGO ZW OFF", 2)), { interventie: 4, santo: 3, eenheden: 5, spelers: 12 });
});

test("maxima volgen het inzetschema", () => {
    const gevallen = [
        ["SANTO*3", "WYCAN", 2], ["SANTO*2", "WYCAN", 0], ["SANTO*10", "WYCAN", 4], ["SANTO*9", "WYCAN", 2],
        ["SANTO*3", "MIKE", 0], ["SANTO*4", "MIKE", 2], ["SANTO*8", "MIKE", 4],
        ["SANTO*3", "SIGNA", 2], ["SANTO*3", "CANINE", 1], ["SANTO*8", "CANINE", 2],
        ["SANTO*7", "SIGMA", 0], ["SANTO*8", "SIGMA", 1], ["SANTO*10", "SIGMA", 2], ["SANTO*20", "SIGMA", 3],
        ["SANTO*5", "RAGO", 0], ["SANTO*6", "RAGO", 1], ["SANTO*8", "AE", 3], ["SANTO*6", "AE", 0],
        ["SANTO*3", "SIV", 1], ["SANTO*7", "SIV", 2], ["SANTO*8", "COBRA", null]
    ];
    for(const [ploegen, roep, max] of gevallen) assert.equal(regel(maak(ploegen), roep).max, max, ploegen + " " + roep);
});

test("te veel ploegen en een minimum dat niet gehaald is", () => {
    const r = regel(maak("SANTO*4 WYCAN*3"), "WYCAN");
    assert.deepEqual([r.n, r.max, r.over, r.kan], [3, 2, 1, false]);
    const t = regel(maak("SANTO*2 WYCAN"), "WYCAN");
    assert.deepEqual([t.over, t.tekort], [1, ["2 van 3 interventie-eenheden"]]);
});

test("omschakelen kan enkel als het schema daarna nog klopt", () => {
    const drie = maak("SANTO*3");
    assert.deepEqual(Inzet.omschakelen(drie, drie[0]), ["SIGNA"], "met 3 SANTO's blijft er na omschakelen maar 2 interventie over");
    const vier = maak("SANTO*4");
    assert.deepEqual(Inzet.omschakelen(vier, vier[0]), ["WYCAN", "MIKE", "SIGNA", "CANINE"]);
    const vol = maak("SANTO*4 WYCAN*2");
    assert.ok(!Inzet.omschakelen(vol, vol[0]).includes("WYCAN"));
    /* Met 3 interventie en een WYCAN mag er geen SANTO meer weg */
    const net = maak("SANTO*3 WYCAN");
    assert.deepEqual(Inzet.omschakelen(net, net[0]), ["SIGNA"]);
    /* RAGO enkel met (R) in de naam */
    const acht = maak("SANTO*8");
    assert.ok(!Inzet.omschakelen(acht, acht[0]).includes("RAGO"));
    acht[0].tags = ["R"];
    assert.ok(Inzet.omschakelen(acht, acht[0]).includes("RAGO"));
    const zw = maak("SANTO*8 ZW");
    assert.deepEqual(Inzet.omschakelen(zw, zw[8]), []);
});

test("FALCON en EAGLE tellen als AE, en vol is precies het maximum", () => {
    const r = regel(maak("SANTO*6 FALCON EAGLE AE", 1), "AE");
    assert.deepEqual([r.n, r.max, r.over, r.vol], [3, 3, 0, true]);
    const t = regel(maak("SANTO*6 FALCON*2 EAGLE*2", 1), "AE");
    assert.deepEqual([t.n, t.over, t.vol], [4, 1, false]);
    const p = maak("SANTO*8 FALCON");
    assert.ok(!Inzet.omschakelen(p, p[8]).includes("AE"));
    assert.equal(regel(maak("SANTO*2"), "WYCAN").vol, false, "0 van 0 is niet vol");
});

test("tags: enkel de kenmerken van de radio, nooit de soort die al in de roepnaam staat", () => {
    const tags = (naam, ...kenmerken) => Inzet.tagsVan({ naam, dienst: Roepnummers.dienstVoor(naam, "Politie"), tags: kenmerken });
    for(const naam of ["SANTO-12", "WYCAN-3", "SIGMA-406", "MIKE-426", "CANINE-450", "BLAINE-570", "JEF_KLAK2", "COBRA", "ZW-01", "12"])
        assert.deepEqual(tags(naam), [], naam);
    assert.deepEqual(tags("SANTO-12", "TO", "SIGNA"), ["TO", "SIGNA"]);
    assert.deepEqual(tags("SIGMA-550", "R"), ["R"]);
    assert.deepEqual(tags("SIGNA-1", "SIGNA", "SIGNA"), ["SIGNA"], "nooit dubbel");
});

test("omschakelen: telt de politieploegen met (R) en (LRD)", () => {
    const p = (naam, ...tags) => ({ naam, dienst: Roepnummers.dienstVoor(naam, "Politie"), tags, spelers: [] });
    const lijst = [p("SANTO-1", "R"), p("SANTO-2", "R", "LRD"), p("SIGMA-3", "LRD"), p("SANTO-4", "TO"), p("ZW-01", "R")];
    assert.deepEqual(Inzet.omschakelKlaar(lijst).map(k => [k.code, k.n, k.ploegen]),
        [["R", 2, ["SANTO-1", "SANTO-2"]], ["LRD", 2, ["SANTO-2", "SIGMA-3"]]]);
    assert.deepEqual(Inzet.omschakelKlaar([p("SANTO-9")]), [], "niets als niemand kan omschakelen");
    assert.deepEqual(Roepnummers.parseRadioName("SANTO-12 (LRD) | Jan").kenmerken, ["LRD"]);
    assert.equal(Roepnummers.parseRadioName("SANTO-12 (LRD) | Jan").roepnummer, "SANTO-12");
    assert.deepEqual(Roepnummers.parseRadioName("LRD-1 | Piet").kenmerken, [], "LRD als roepnummer is geen kenmerk");
    for(const naam of ["HVPK", "HVPK-1", "HVPK 2"]) assert.equal(Roepnummers.dienstVoor(naam, "Politie"), "Ambulance", naam);
    for(const naam of ["WYCAN-426 | Stan (signal)", "WYCAN-426 (SIGNAL) | Stan", "WYCAN-426 | Stan signal", "WYCAN-426 [Signalisatie] | Stan"]){
        const r = Roepnummers.parseRadioName(naam);
        assert.deepEqual([r.roepnummer, r.speler, r.kenmerken], ["WYCAN-426", "Stan", ["SIGNA"]], naam);
    }
});

test("SIGNA telt ook als kenmerk achter een ander roepnummer", () => {
    const p = maak("SANTO*4");
    p[0].tags = ["SIGNA"];
    assert.equal(regel(p, "SIGNA").n, 1);
});
