const test = require("node:test");
const assert = require("node:assert/strict");
const { Samen } = require("../web/js/samen.js");
const { Gastheer } = require("../web/js/gastheer.js");
const { Bord } = require("../web/js/bord.js");
const { Acties } = require("../web/js/acties.js");

const ALLES = Acties.RECHTEN.map(r => r.id);
const TIJD = { antwoord: 80, zoek: 60, hoi: 50, kwijt: 400, bewaar: 1 };
const TRAAG = { ...TIJD, hoi: 60000, kwijt: 60000 };       /* zonder de herhaling: het moet meteen lukken */

/* Een nagebootst internet: geeft elk bericht twee keer door, zoals met meerdere servers */
function maakNet(){
    const apps = new Set(), alles = [];
    return { alles, vervoer(bij){
        /* Zoals in het echt komt de verbinding er pas even later */
        const app = { bij, adressen: new Set(), aan: false };
        apps.add(app);
        setTimeout(() => { app.aan = true; bij.stand(); }, 20);
        return {
            leeft: () => app.aan, abonneer: a => app.adressen.add(a), af: a => app.adressen.delete(a), stop: () => apps.delete(app), app,
            stuur(adres, t){
                alles.push({ adres, t });
                if(app.aan) [0, 1].forEach(() => setImmediate(() => apps.forEach(x => { if(x.aan && x.adressen.has(adres)) x.bij.bericht(adres, t); })));
            }
        };
    } };
}

/* Iemand met zijn eigen app */
function persoon(t, net, opslag = new Map(), radio = null, tijd = TIJD){
    const berichten = [], wachters = new Set();
    let vervoer;
    const samen = Samen.maak({
        opslag: { getItem: k => opslag.has(k) ? opslag.get(k) : null, setItem: (k, v) => opslag.set(k, v), removeItem: k => opslag.delete(k) },
        vervoer: bij => (vervoer = net.vervoer(bij)), radio, tijd
    });
    const log = soort => data => { berichten.push({ soort, data: structuredClone(data) }); wachters.forEach(w => w()); };
    const bij = Object.fromEntries(["open", "dicht", "ik", "info", "bord", "weg"].map(s => [s, log(s)]));
    t.after(() => samen.stop());
    return {
        ...samen, opslag, berichten, kijk: bord => samen.live(bord, bij), net: aan => { vervoer.app.aan = aan; vervoer.app.bij.stand(); },
        /* Het eerste passende bericht vanaf nu of al binnen */
        wacht: (soort, proef = () => true) => new Promise((klaar, mis) => {
            const zoek = () => {
                const b = berichten.find(x => x.soort === soort && proef(x.data));
                if(b){ clearTimeout(op); wachters.delete(zoek); klaar(b.data); }
            };
            const op = setTimeout(() => mis(new Error("geen bericht: " + soort)), 3000);
            wachters.add(zoek);
            zoek();
        })
    };
}
async function metNaam(t, net, naam, radio, tijd){
    const p = persoon(t, net, new Map(), radio, tijd);
    await p.start(naam);
    await nagekeken(p);
    p.kijk(null);
    return p;
}
/* Wacht tot nagekeken is of iemand anders ook zo heet */
async function nagekeken(p){
    for(let i = 0; i < 200; i++){
        const a = JSON.parse(p.opslag.get("toMinicad.account"));
        if(!a.nog) return a;
        await new Promise(r => setTimeout(r, 10));
    }
    throw new Error("de naam werd niet nagekeken");
}

function testBord(){
    const b = Bord.nieuwBord();
    Bord.inmelden(b, "SANTO-12 | Tom, WYCAN-3");
    Bord.maakMelding(b, { titel: "Overval", plek: "7203", ploegen: [b.ploegen[0].id] });
    return b;
}

test("zonder recht gebeurt er niets", () => {
    const b = testBord(), foto = JSON.stringify(b);
    assert.throws(() => Acties.voer(b, "maakMelding", [{ titel: "X" }], ["slepen"]), /mag je niet/);
    assert.throws(() => Acties.voer(b, "constructor", [], null), /Onbekende/);
    assert.equal(JSON.stringify(b), foto);
    /* Wel meldingen, geen ploegen slepen: de ploeg blijft waar ze is */
    Acties.voer(b, "maakMelding", [{ titel: "Brand", ploegen: [b.ploegen[1].id] }], ["meldingen"]);
    assert.equal(b.meldingen[0].titel, "Brand");
    assert.equal(b.ploegen[1].meldingId, null);
    assert.deepEqual(Acties.schoonRechten(["beheer", "x", "slepen", 3]), ["slepen", "beheer"]);
});

test("naam: delen kan zodra je er een hebt, ook als iemand anders zo heet", async t => {
    const net = maakNet(), jan = await metNaam(t, net, "Jan"), els = persoon(t, net);
    await els.start("");
    assert.equal(await els.vraag("ik"), null);
    await assert.rejects(els.vraag("naam", { naam: "ab" }), /3 tot 24/);
    await assert.rejects(els.vraag("deel", { inhoud: testBord() }), /eerst een naam/);
    assert.equal((await els.vraag("naam", { naam: " JAN " })).naam, "JAN");
    assert.equal((await nagekeken(els)).bezet, true);
    assert.equal((await els.vraag("ik")).bezet, true);
    await els.vraag("naam", { naam: "Els" });
    assert.equal((await nagekeken(els)).bezet, false);
    assert.equal((await jan.vraag("ik")).naam, "Jan");
});

test("een andere naam is nog altijd dezelfde persoon op het bord", async t => {
    const net = maakNet(), jan = await metNaam(t, net, "Jan"), els = await metNaam(t, net, "Els");
    const { id } = await jan.vraag("deel", { inhoud: testBord() });
    jan.kijk(id);
    await jan.vraag("uitnodigen", { naam: "Els", rechten: ALLES });
    await els.wacht("ik", d => d.uitnodigingen.length);
    els.kijk((await els.vraag("mee", { bord: id })).id);
    await els.wacht("bord");

    await els.vraag("naam", { naam: "Elske" });
    const leden = (await jan.wacht("info", d => d.leden[1] && d.leden[1].naam === "Elske")).leden;
    assert.deepEqual([leden.length, leden[1].rechten], [2, ALLES]);
    await jan.vraag("naam", { naam: "Janne" });
    await els.wacht("info", d => d.van === "Janne");
    await jan.vraag("actie", { bord: id, naam: "inmelden", args: ["MIKE-1"] });
    assert.equal((await els.wacht("bord", d => d.bord.ploegen.length === 3)).bord.log[0].door, "Janne");
    /* Anderen vinden je nu met de nieuwe naam */
    await nagekeken(jan);
    const piet = persoon(t, net);
    await piet.start("Janne");
    assert.equal((await nagekeken(piet)).bezet, true);
});

test("zonder naam rust het delen, en daarna is alles er nog; vergeten wist het", async t => {
    const net = maakNet(), jan = await metNaam(t, net, "Jan");
    const { id } = await jan.vraag("deel", { inhoud: testBord() });
    assert.equal(await jan.vraag("naam", { naam: "" }), null);
    await assert.rejects(jan.vraag("link", {}), /eerst een naam/);
    jan.nuBewaren();
    assert.deepEqual((await jan.vraag("naam", { naam: "Jan" })).borden, [{ id, van: "Jan", eigen: true }]);
    await jan.vraag("vergeet");
    assert.equal(await jan.vraag("ik"), null);
    assert.deepEqual([...jan.opslag.keys()], []);
    assert.deepEqual((await jan.vraag("naam", { naam: "Jan" })).borden, []);
});

test("een account van vroeger krijgt de naam van het profiel en houdt zijn sleutel", async t => {
    const net = maakNet(), oud = await metNaam(t, net, "Jan");
    oud.stop();
    const { naam, pub, priv, borden } = JSON.parse(oud.opslag.get("toMinicad.account"));
    const jan = persoon(t, net, new Map([["toMinicad.account", JSON.stringify({ naam, pub, priv, borden })]]));
    await jan.start("Jan Peeters");
    const a = await nagekeken(jan);
    assert.deepEqual([a.naam, a.pub, a.profiel, a.bezet], ["Jan Peeters", pub, true, false]);
});

test("uitnodigen per naam: de ander krijgt een melding en werkt live mee", async t => {
    const net = maakNet(), jan = await metNaam(t, net, "Jan"), els = await metNaam(t, net, "Els");
    const { id } = await jan.vraag("deel", { inhoud: testBord() });
    jan.kijk(id);
    await assert.rejects(jan.vraag("uitnodigen", { naam: "jan", rechten: ALLES }), /ben je zelf/);
    await jan.vraag("uitnodigen", { naam: "els", rechten: ["meldingen", "notities"] });
    assert.deepEqual((await els.wacht("ik", d => d.uitnodigingen.length)).uitnodigingen, [{ bord: id, van: "Jan" }]);

    assert.deepEqual(await els.vraag("mee", { bord: id }), { id, eigen: false });
    els.kijk(id);
    assert.deepEqual((await els.wacht("info")).rechten, ["meldingen", "notities"]);
    await els.wacht("bord");
    await els.vraag("actie", { bord: id, naam: "maakMelding", args: [{ titel: "Brand" }] });
    const bord = (await jan.wacht("bord", d => d.bord.meldingen.length === 2)).bord;
    assert.equal(bord.meldingen[0].titel, "Brand");
    assert.equal(bord.log[0].door, "Els");

    /* Iedereen ziet elkaars foto, en enkel een echte afbeelding */
    const foto = "data:image/jpeg;base64,AAAA", andere = "data:image/png;base64,BBBB";
    await els.vraag("foto", { foto });
    await jan.wacht("info", d => d.leden[1] && d.leden[1].foto === foto);
    await jan.vraag("foto", { foto: andere });
    assert.equal((await els.wacht("info", d => d.leden[0].foto === andere)).leden[1].foto, foto);
    await els.vraag("foto", { foto: "https://spion.example/x.png" });
    await jan.wacht("info", d => d.leden[0].foto === andere && d.leden[1].foto === "");

    /* Geen recht om te slepen; na een wijziging van Jan wel */
    const sleep = { bord: id, naam: "koppel", args: [bord.ploegen[1].id, bord.meldingen[0].id] };
    await assert.rejects(els.vraag("actie", sleep), /mag je niet/);
    const lid = (await jan.wacht("info", d => d.leden[1] && !d.leden[1].wacht)).leden[1];
    await jan.vraag("rechten", { id: lid.id, rechten: ["slepen"] });
    await els.vraag("actie", sleep);
    await jan.wacht("bord", d => d.bord.ploegen[1].meldingId === bord.meldingen[0].id);

    /* Enkel je eigen laatste actie ongedaan maken */
    await assert.rejects(jan.vraag("ongedaan", { bord: id }), /iemand anders/);
    await els.vraag("ongedaan", { bord: id });

    await jan.vraag("lidweg", { id: lid.id });
    assert.equal((await els.wacht("weg")).reden, "verwijderd");
    await assert.rejects(els.vraag("actie", sleep));
    assert.deepEqual((await els.vraag("ik")).borden, []);
});

test("wie offline is, krijgt de uitnodiging zodra de app opent", async t => {
    const net = maakNet(), jan = await metNaam(t, net, "Jan");
    const { id } = await jan.vraag("deel", { inhoud: testBord() });
    await jan.vraag("uitnodigen", { naam: "Els", rechten: ALLES });
    const els = await metNaam(t, net, "Elske");
    await new Promise(r => setTimeout(r, 120));
    assert.deepEqual((await els.vraag("ik")).uitnodigingen, []);
    const echt = persoon(t, net);
    await echt.start("Els");
    echt.kijk(null);
    assert.equal((await echt.wacht("ik", d => d.uitnodigingen.length)).uitnodigingen[0].bord, id);
    /* Weigeren: weg bij Jan */
    jan.kijk(id);
    await echt.vraag("verlaat", { bord: id });
    const n = jan.berichten.length;
    await new Promise(r => setTimeout(r, 60));
    assert.ok(jan.berichten.slice(n).some(b => b.soort === "info" && b.data.leden.length === 1));
});

test("link: meedoen met de gekozen rechten, tot de link ingetrokken is", async t => {
    const net = maakNet(), jan = await metNaam(t, net, "Jan"), els = persoon(t, net), piet = await metNaam(t, net, "Piet");
    const { id } = await jan.vraag("deel", { inhoud: testBord() });
    jan.kijk(id);
    await jan.vraag("link", { rechten: ["notities"] });
    const { code } = (await jan.wacht("info", d => d.link)).link;
    assert.equal(Samen.codeUit("https://x.be/app/?a=1#deel=" + code), code);
    assert.equal(Samen.codeUit("web+tominicad:" + code), code);
    assert.equal(Samen.codeUit("hallo"), "");

    /* Zien van wie de link is kan zonder naam, meedoen niet */
    await els.start("");
    assert.equal((await els.vraag("linkinfo", { code })).van, "Jan");
    await assert.rejects(els.vraag("mee", { code }), /eerst een naam/);
    await els.vraag("naam", { naam: "Els" });
    els.kijk((await els.vraag("mee", { code })).id);
    const info = await els.wacht("info");
    assert.deepEqual([info.rechten, info.link], [["notities"], null], "een lid ziet de link niet");

    await jan.vraag("link", {});
    await assert.rejects(piet.vraag("mee", { code }), /Niemand antwoordt/);
    await jan.vraag("stop");
    assert.equal((await els.wacht("weg")).reden, "gestopt");
    assert.equal((await jan.wacht("weg")).reden, "zelf");
});

test("verbinding even weg, en de app van de eigenaar opnieuw geopend", async t => {
    const net = maakNet(), jan = await metNaam(t, net, "Jan", null, TRAAG), els = await metNaam(t, net, "Els", null, TRAAG);
    const { id } = await jan.vraag("deel", { inhoud: testBord() });
    await jan.vraag("link", { rechten: ALLES });
    jan.kijk(id);
    const { code } = (await jan.wacht("info", d => d.link)).link;
    els.kijk((await els.vraag("mee", { code })).id);
    await els.wacht("bord");

    els.net(false);
    await els.wacht("dicht");
    await assert.rejects(els.vraag("actie", { bord: id, naam: "wisLog", args: [] }), /Geen verbinding/);
    await jan.vraag("actie", { bord: id, naam: "inmelden", args: ["MIKE-1"] });
    els.net(true);
    await els.wacht("bord", d => d.bord.ploegen.length === 3);

    jan.stop();
    const jan2 = persoon(t, net, jan.opslag, null, TRAAG);
    await jan2.start("Jan");
    jan2.kijk(id);
    await jan2.wacht("bord", d => d.bord.ploegen.length === 3);
    const n = els.berichten.length;
    await jan2.wacht("info", d => d.leden[1] && d.leden[1].online);
    await jan2.vraag("actie", { bord: id, naam: "inmelden", args: ["MIKE-2"] });
    await els.wacht("bord", d => d.bord.ploegen.length === 4);
    assert.ok(els.berichten.length > n);
});

test("onderweg is niets leesbaar, en een herhaald of vervalst bericht doet niets", async t => {
    const net = maakNet(), jan = await metNaam(t, net, "Jan"), els = await metNaam(t, net, "Els");
    const { id } = await jan.vraag("deel", { inhoud: testBord() });
    jan.kijk(id);
    await jan.vraag("uitnodigen", { naam: "Els", rechten: ALLES });
    await els.wacht("ik", d => d.uitnodigingen.length);
    els.kijk((await els.vraag("mee", { bord: id })).id);
    await els.wacht("bord");
    const van = net.alles.length;
    await els.vraag("actie", { bord: id, naam: "inmelden", args: ["MIKE-1"] });
    const alles = net.alles.map(x => x.t).join();
    assert.ok(!/SANTO|Tom|Overval|Jan|Els|MIKE/.test(alles.replace(/"(iv|d|van)":"[^"]*"/g, "")));

    const bord = () => JSON.parse(jan.opslag.get("toMinicad.gastheer")).rev;
    await new Promise(r => setTimeout(r, 30));
    const rev = bord(), spion = net.vervoer({ bericht(){}, stand(){} });
    for(const { adres, t: tekst } of net.alles.slice(van, van + 3)){
        spion.stuur(adres, tekst);
        const e = JSON.parse(tekst);
        spion.stuur(adres, JSON.stringify({ ...e, iv: btoa("twaalftekens") }));
        spion.stuur(adres, "rommel");
    }
    await new Promise(r => setTimeout(r, 60));
    assert.equal(bord(), rev);
    spion.stop();
});

test("de radio werkt het gedeelde bord bij, tot de eigenaar ze uitzet", async t => {
    let bij = null;
    const radio = { start: b => { bij = b; }, stop: () => { bij = null; } };
    const net = maakNet(), jan = await metNaam(t, net, "Jan", radio);
    const { id } = await jan.vraag("deel", { inhoud: testBord(), radio: true });
    jan.kijk(id);
    bij.gebruikers([{ name: "SANTO-99 | Kai", channel: 52226 }]);
    assert.equal((await jan.wacht("bord", d => d.bord.ploegen.some(p => p.naam === "SANTO-99"))).radio, "ok");
    await jan.vraag("radio", { aan: false });
    assert.equal(bij, null);
    await jan.wacht("bord", d => d.radio === "uit");
});

test("netjes: rommel in een gedeeld bord valt weg", () => {
    const b = Gastheer.netjes({ ploegen: [{ id: "a", naam: "SANTO-1", status: "constructor", dienst: "x", spelers: [1, "Tom"], meldingId: "weg" }, null, { naam: 3 }],
        meldingen: [{ id: "m", titel: { x: 1 }, pos: { x: "1" } }], log: "x", tellingen: { "SANTO-1": 2, Z: "x" } });
    assert.deepEqual([b.ploegen.length, b.ploegen[0].status, b.ploegen[0].dienst, b.ploegen[0].meldingId], [1, "vrij", "Politie", null]);
    assert.deepEqual(b.ploegen[0].spelers, ["Tom"]);
    assert.deepEqual([b.meldingen[0].titel, b.meldingen[0].pos, b.meldingen[0].betrokken], ["Melding", null, []]);
    assert.equal(Bord.telling(b, "SANTO-1"), 2);
    const goed = testBord();
    assert.equal(Gastheer.netjes(goed).ploegen[0].meldingId, goed.meldingen[0].id);
});
