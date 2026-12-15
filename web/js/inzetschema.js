/* INZETSCHEMA.JS — hoeveel ploegen van elke specialisatie mogen er rijden?
   Verandert het inzetschema, dan moet je enkel SCHEMA hieronder aanpassen.

   Enkel politieploegen tellen mee:
     interventie = SANTO en REPA
     santo       = enkel SANTO
     eenheden    = alle politieploegen, behalve RAGO
     spelers     = alle spelers op de politieploegen

   Per regel:
     roep     roepnaam op de radio (letters voor het streepje)
     ook      andere roepnamen die hierbij horen
     kenmerk  telt ook mee met dit kenmerk in de radionaam, bv. "SANTO-12 SIGNA"
     min      wat er minstens moet zijn
     max      een vast getal, of { per, trap: [[vanaf, max], ...] }; weglaten = geen grens
     nodig    enkel ploegen met dit kenmerk kunnen omschakelen
     vast     true = geen omschakeling voorstellen
     tellen   false = niet te herkennen aan de radionaam, dus enkel het maximum tonen */
(function(uit){
"use strict";

const SCHEMA = [
    { roep: "SIV",    naam: "SIV (SANTO)",          min: { interventie: 3 }, max: { per: "santo", trap: [[3, 1], [7, 2]] }, tellen: false, vast: true },
    { roep: "WYCAN",  naam: "WPR",                  min: { interventie: 3 }, max: { per: "eenheden", trap: [[3, 2], [10, 4]] } },
    { roep: "MIKE",   naam: "Motorrijder",          min: { eenheden: 4 },    max: { per: "eenheden", trap: [[4, 2], [8, 4]] } },
    { roep: "SIGNA",  naam: "Signalisatievoertuig", min: { interventie: 3 }, max: 2, kenmerk: "SIGNA" },
    { roep: "SIGMA",  naam: "Semi-anoniem",         min: { interventie: 3, spelers: 8 }, max: { per: "spelers", trap: [[8, 1], [10, 2], [20, 3]] } },
    { roep: "CANINE", naam: "Hondengeleider",       min: { interventie: 3 }, max: { per: "eenheden", trap: [[3, 1], [8, 2]] } },
    { roep: "RAGO",   naam: "RAGO",                 min: { eenheden: 6 },    max: 1, nodig: "R" },
    { roep: "AE",     naam: "AE-I / AE-T (ook FALCON en EAGLE)", ook: ["FALCON", "EAGLE"], min: { interventie: 6, spelers: 8 }, max: 3 },
    { roep: "COBRA",  naam: "LRD",                  min: { spelers: 8 },     vast: true }
];

const INTERVENTIE = ["SANTO", "REPA"];
const WOORDEN = { interventie: "interventie-eenheden", santo: "SANTO-ploegen", eenheden: "eenheden", spelers: "spelers" };

/* "SANTO-12" → "SANTO", "AE-T 2" → "AE" */
const roepVan = (p) => ((/^[A-Z.]+/i.exec(p.naam) || [""])[0]).toUpperCase().replace(/\./g, "");

/* De kleine tags onder de naam van een ploeg: enkel de kenmerken van de radio (TO, R, SIGNA).
   De soort (SIGMA, MIKE, ...) staat er bewust niet bij: die staat al in de roepnaam. */
function tagsVan(p){
    return [...new Set(p.tags)];
}

const isVan = (p, regel) => roepVan(p) === regel.roep || (regel.ook || []).includes(roepVan(p)) || (!!regel.kenmerk && p.tags.includes(regel.kenmerk));

function stand(ploegen){
    const pol = ploegen.filter(p => p.dienst === "Politie");
    return {
        interventie: pol.filter(p => INTERVENTIE.includes(roepVan(p))).length,
        santo: pol.filter(p => roepVan(p) === "SANTO").length,
        eenheden: pol.filter(p => roepVan(p) !== "RAGO").length,
        spelers: pol.reduce((som, p) => som + Math.max(1, p.spelers.length), 0)
    };
}

/* Elke regel van het schema met de ploegen van nu:
   { roep, naam, n, max, tekort, over, vol }
     max     hoogste toegelaten aantal; null = geen grens, 0 = minimum niet gehaald
     tekort  ["2 van 3 interventie-eenheden"] als het minimum niet gehaald is
     over    hoeveel ploegen er te veel zijn
     vol     het maximum is precies bereikt */
function tel(ploegen){
    const nu = stand(ploegen);
    const pol = ploegen.filter(p => p.dienst === "Politie");
    return SCHEMA.map(regel => {
        const tekort = Object.keys(regel.min).filter(k => nu[k] < regel.min[k])
            .map(k => nu[k] + " van " + regel.min[k] + " " + WOORDEN[k]);
        const n = regel.tellen === false ? null : pol.filter(p => isVan(p, regel)).length;
        let max = null;
        if(tekort.length) max = 0;
        else if(typeof regel.max === "number") max = regel.max;
        else if(regel.max) max = regel.max.trap.reduce((m, [vanaf, aantal]) => nu[regel.max.per] >= vanaf ? aantal : m, 0);
        return { roep: regel.roep, naam: regel.naam, n: n, max: max, tekort: tekort, over: max === null || n === null ? 0 : Math.max(0, n - max), vol: n !== null && max > 0 && n === max };
    });
}

/* Naar welke roepnamen kan deze ploeg nu omschakelen? De ploeg gaat dan zelf weg
   bij haar oude roepnaam, dus dat mag nergens anders een overschrijding geven. */
function omschakelen(ploegen, p){
    if(p.dienst !== "Politie") return [];
    const voor = tel(ploegen);
    return SCHEMA.filter(regel => {
        if(regel.vast || isVan(p, regel) || (regel.nodig && !p.tags.includes(regel.nodig))) return false;
        const dan = regel.kenmerk
            ? Object.assign({}, p, { tags: p.tags.concat(regel.kenmerk) })
            : Object.assign({}, p, { naam: regel.roep + "-0" });
        return tel(ploegen.map(x => x === p ? dan : x)).every((r, i) =>
            r.roep === regel.roep ? !r.over : r.over <= voor[i].over);
    }).map(regel => regel.roep);
}

/* Het volledige overzicht; kan = er is een SANTO die nu kan omschakelen */
function overzicht(ploegen){
    const kan = new Set(ploegen.filter(p => roepVan(p) === "SANTO").flatMap(p => omschakelen(ploegen, p)));
    return tel(ploegen).map(r => Object.assign(r, { kan: kan.has(r.roep) }));
}

/* Hoeveel politieploegen kunnen omschakelen, volgens hun kenmerk op de radio: (R) en (LRD).
   Enkel wat er minstens één keer is: [{ code, naar, n, ploegen }] */
const OMSCHAKEL = [
    { code: "R",   naar: "RAGO" },
    { code: "LRD", naar: "LRD (COBRA)" }
];
function omschakelKlaar(ploegen){
    const pol = ploegen.filter(p => p.dienst === "Politie");
    return OMSCHAKEL.map(k => {
        const met = pol.filter(p => (p.tags || []).includes(k.code));
        return { code: k.code, naar: k.naar, n: met.length, ploegen: met.map(p => p.naam) };
    }).filter(k => k.n);
}

uit.Inzet = { SCHEMA, OMSCHAKEL, stand, tel, omschakelen, overzicht, omschakelKlaar, roepVan, tagsVan };

})(typeof module !== "undefined" ? module.exports : window);
