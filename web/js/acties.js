/* ACTIES.JS — alles wat een TO op het bord kan doen, met het recht dat erbij hoort.
   De app en de gastheer (gastheer.js) gebruiken allebei deze lijst: zo gelden op een gedeeld bord
   dezelfde regels, en kan niemand meer dan hij mag.
   Nieuwe actie? Voeg ze toe aan ACTIES en roep ze in app.js op met doe("naam", ...). */
(function(uit){
"use strict";

const Bord = (typeof module !== "undefined" ? require("./bord.js") : window).Bord;

/* aan = standaard aangevinkt bij het delen */
const RECHTEN = [
    { id: "meldingen", naam: "Meldingen maken en bewerken", aan: true },
    { id: "sluiten",   naam: "Meldingen afsluiten en heropenen", aan: true },
    { id: "slepen",    naam: "Ploegen slepen en hun status wijzigen", aan: true },
    { id: "inmelden",  naam: "Ploegen in- en uitmelden", aan: true },
    { id: "notities",  naam: "Notities schrijven", aan: true },
    { id: "burgers",   naam: "Burgers en tellers aanpassen", aan: true },
    { id: "beheer",    naam: "Nieuwe dienst starten, alles wissen en radiokanalen kiezen", aan: false }
];

/* Wat binnenkomt kan van iemand anders zijn: enkel gewone, korte waarden */
const tekst = (v, max) => typeof v === "string" ? v.slice(0, max) : "";
const namen = (v) => Array.isArray(v) ? v.filter(x => typeof x === "string").slice(0, 100) : [];

function gegevens(g, mag){
    g = g && typeof g === "object" ? g : {};
    const schoon = {
        titel: tekst(g.titel, 80), plek: tekst(g.plek, 60), info: tekst(g.info, 500), prio: g.prio,
        diensten: namen(g.diensten).filter(d => Bord.DIENSTEN.includes(d)), burgers: namen(g.burgers)
    };
    if(Array.isArray(g.ploegen) && mag("slepen")) schoon.ploegen = namen(g.ploegen);
    return schoon;
}

/* b = het bord, mag(recht) = heeft deze persoon dat recht? */
const ACTIES = {
    maakMelding:      { recht: "meldingen", doe: (b, mag, g) => {
        const nieuw = gegevens(g, mag);
        /* De app kiest het id zelf, zodat ze de melding kan volgen voor ze bij de gastheer staat */
        if(g && /^[a-z0-9]{8,24}$/.test(g.id) && !Bord.melding(b, g.id)) nieuw.id = g.id;
        Bord.maakMelding(b, nieuw);
    } },
    wijzigMelding:    { recht: "meldingen", doe: (b, mag, mid, g) => Bord.wijzigMelding(b, mid, gegevens(g, mag)) },
    zetPin:           { recht: "meldingen", doe: (b, mag, mid, pos) => {
        const m = Bord.melding(b, mid);
        if(m && pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)) m.pos = { x: pos.x, y: pos.y };
    } },
    sluit:            { recht: "sluiten",  doe: (b, mag, mid, afloop) => Bord.sluit(b, mid, tekst(afloop, 300)) },
    heropen:          { recht: "sluiten",  doe: (b, mag, mid) => Bord.heropen(b, mid) },
    koppel:           { recht: "slepen",   doe: (b, mag, pid, mid) => Bord.koppel(b, pid, mid) },
    haalAf:           { recht: "slepen",   doe: (b, mag, pid) => Bord.haalAf(b, pid) },
    zetStatus:        { recht: "slepen",   doe: (b, mag, pid, status) => { if(Object.hasOwn(Bord.STATUS, status)) Bord.zetStatus(b, pid, status); } },
    inmelden:         { recht: "inmelden", doe: (b, mag, t) => Bord.inmelden(b, tekst(t, 1000)) },
    uitmelden:        { recht: "inmelden", doe: (b, mag, pid) => Bord.uitmelden(b, pid) },
    notitie:          { recht: "notities", doe: (b, mag, mid, t) => Bord.notitie(b, mid, tekst(t, 300)) },
    ploegNotitie:     { recht: "notities", doe: (b, mag, pid, t) => { const p = Bord.ploeg(b, pid); if(p) p.notitie = tekst(t, 80); } },
    burgersToevoegen: { recht: "burgers",  doe: (b, mag, t) => Bord.burgersToevoegen(b, tekst(t, 1000)) },
    zetBurger:        { recht: "burgers",  doe: (b, mag, naam, aan) => Bord.zetBurger(b, naam, aan) },
    zetBurgerAantal:  { recht: "burgers",  doe: (b, mag, naam, n) => Bord.zetBurgerAantal(b, naam, n) },
    burgerWeg:        { recht: "burgers",  doe: (b, mag, naam) => Bord.burgerWeg(b, naam) },
    zetKanaal:        { recht: "beheer",   doe: (b, mag, id, aan) => { if(typeof id === "string" && id.length <= 60) Bord.zetKanaal(b, id, !!aan); } },
    zetTelling:       { recht: "burgers",  doe: (b, mag, naam, n) => { if(b.ploegen.some(p => p.naam === naam)) Bord.zetTelling(b, naam, n); } },
    nieuweDienst:     { recht: "beheer",   doe: b => Bord.nieuweDienst(b) },
    wisPloegen:       { recht: "beheer",   doe: b => Bord.wisPloegen(b) },
    wisMeldingen:     { recht: "beheer",   doe: b => Bord.wisMeldingen(b) },
    wisLog:           { recht: "beheer",   doe: b => Bord.wisLog(b) }
};

const recht = (naam) => Object.hasOwn(ACTIES, naam) ? ACTIES[naam].recht : null;
const schoonRechten = (lijst) => RECHTEN.map(r => r.id).filter(r => namen(lijst).includes(r));

/* rechten = lijst van wat mag, of null = alles (je eigen bord) */
function voer(bord, naam, args, rechten){
    const mag = r => !rechten || rechten.includes(r);
    const nodig = recht(naam);
    if(!nodig) throw new Error("Onbekende actie");
    if(!mag(nodig)) throw new Error("Dit mag je niet op dit bord");
    return ACTIES[naam].doe(bord, mag, ...args);
}

uit.Acties = { RECHTEN, recht, schoonRechten, voer };

})(typeof module !== "undefined" ? module.exports : window);
