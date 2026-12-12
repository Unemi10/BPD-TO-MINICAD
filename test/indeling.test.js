const test = require("node:test");
const assert = require("node:assert/strict");
const { Indeling } = require("../web/js/indeling.js");

const naast = Indeling.OPSTELLINGEN.naast.boom;

test("elke verplaatsing geeft een geldige indeling met alle vensters", () => {
    const alle = ["ploegen", "kaart", "meldingen"];
    for(const { boom } of Object.values(Indeling.OPSTELLINGEN)){
        assert.ok(Indeling.geldig(boom));
        for(const id of alle) for(const doel of [null, ...alle.filter(a => a !== id)])
            for(const kant of ["links", "rechts", "boven", "onder", ...(doel ? ["wissel"] : [])])
                assert.ok(Indeling.geldig(Indeling.verplaats(boom, id, doel, kant)), [id, doel, kant].join());
    }
});

test("wisselen en naast een ander venster leggen", () => {
    assert.equal(Indeling.verplaats(naast, "ploegen", "meldingen", "wissel").a, "meldingen");
    assert.deepEqual(Indeling.verplaats(naast, "kaart", "ploegen", "onder"),
        { d: "h", r: .36, a: { d: "v", r: .5, a: "ploegen", b: "kaart" }, b: "meldingen" });
});

test("een kapotte bewaarde indeling wordt geweigerd", () => {
    for(const fout of [null, undefined, "ploegen", {}, { d: "h", r: .5, a: "ploegen", b: "ploegen" },
        { d: "h", r: 2, a: "ploegen", b: { d: "h", r: .5, a: "kaart", b: "meldingen" } }])
        assert.equal(Indeling.geldig(fout), false);
});
