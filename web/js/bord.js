/* BORD.JS — de regels van het bord: ploegen, meldingen, logboek en radio.
   Hier staat niets over het scherm (dat is app.js), zodat dit apart getest
   kan worden met "npm test".

   Het bord is één gewoon object dat als JSON bewaard wordt. Dat maakt het later
   eenvoudig om hetzelfde bord met een andere TO te delen. */
(function(uit){
"use strict";

const R = (typeof module !== "undefined" ? require("./roepnummers.js") : window).Roepnummers;

const DIENSTEN = ["Politie", "Ambulance", "Brandweer", "Depannage"];

const STATUS = {
    vrij:       "Beschikbaar",
    onderweg:   "Onderweg",
    terplaatse: "Ter plaatse",
    nb:         "Niet beschikbaar"
};

const REDENEN = ["Pauze", "Transport", "Cellenblok", "PV schrijven", "Op het bureau"];

/* Snelkeuzes bij een nieuwe melding: [titel, prioriteit] */
const SJABLONEN = [
    ["Overval", 1], ["Achtervolging", 1], ["Schoten gehoord", 1], ["Vechtpartij", 1],
    ["Verkeersongeval", 2], ["Inbraak", 2], ["Winkeldiefstal", 2], ["Medische melding", 1],
    ["Brand", 1], ["Verdachte toestand", 3], ["Geluidsoverlast", 3], ["Verkeerscontrole", 3]
];

const AFLOPEN = ["Aanhouding", "PV opgesteld", "Boete", "Verwittiging", "Niets aangetroffen"];

/* Enkel wie in een van deze radiokanalen zit, komt als ploeg op het bord */
const RADIO_KANALEN = [
    { id: 52226, naam: "Meldkamer › Astrid" },
    { id: 53163, naam: "Incidenten › ICK 1" },
    { id: 53164, naam: "Incidenten › ICK 2" },
    { id: 53165, naam: "Incidenten › ICK 3" }
];

/* Zoveel keer na elkaar moet een ploeg ontbreken voor ze van het bord gaat:
   één haperend antwoord van de radio haalt zo niemand weg. */
const RADIO_MISSEN = 2;

const LOG_MAX = 1000;
const GESLOTEN_MAX = 200;


/* ---------- Basis ---------- */

function nieuwBord(){
    return { versie: 1, volgnr: 0, start: Date.now(), ploegen: [], meldingen: [], log: [] };
}

/* Herstelt een bewaard bord; een onleesbaar bord geeft null */
function lees(tekst){
    try{
        const b = JSON.parse(tekst);
        if(!b || !Array.isArray(b.ploegen) || !Array.isArray(b.meldingen)) return null;
        return Object.assign(nieuwBord(), b);
    }catch(e){ return null; }
}

function id(){
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function log(bord, soort, tekst){
    bord.log.unshift({ t: Date.now(), soort: soort, tekst: tekst });
    if(bord.log.length > LOG_MAX) bord.log.length = LOG_MAX;
}

const ploeg   = (bord, pid) => bord.ploegen.find(p => p.id === pid) || null;
const melding = (bord, mid) => bord.meldingen.find(m => m.id === mid) || null;
const ploegenVan = (bord, mid) => bord.ploegen.filter(p => p.meldingId === mid);
const open = (bord) => bord.meldingen.filter(m => !m.eind);
const kort = (m) => "#" + m.nr + " " + m.titel;

/* "7203" → "Postcode 7203", "B" → "Knooppunt B", al de rest blijft zoals getypt */
function plekTekst(plek){
    const t = String(plek || "").trim();
    if(/^\d{4,5}$/.test(t)) return "Postcode " + t;
    if(/^[A-Za-z]$/.test(t)) return "Knooppunt " + t.toUpperCase();
    return t;
}


/* ---------- Ploegen ---------- */

function maakPloeg(naam, extra){
    return Object.assign({
        id: id(), naam: naam,
        dienst: R.dienstVoor(naam, R.STANDAARD_DIENST),
        spelers: [], tags: [],
        status: "vrij", sinds: Date.now(), reden: "", notitie: "",
        meldingId: null, radio: false, radioWeg: false
    }, extra || {});
}

/* Meldt ploegen in vanuit de inmeldbalk: "SANTO-12, WYCAN-3 | Jan".
   Geeft { nieuw: [...], bestaand: [...] } met roepnummers. */
function inmelden(bord, tekst){

    const uitkomst = { nieuw: [], bestaand: [] };

    String(tekst || "").split(/[,;\n]+/).forEach(stuk => {

        if(!stuk.trim()) return;

        const r = R.parseRadioName(stuk);
        if(!r.roepnummer) return;

        if(bord.ploegen.some(p => p.naam === r.roepnummer)){
            uitkomst.bestaand.push(r.roepnummer);
            return;
        }

        bord.ploegen.push(maakPloeg(r.roepnummer, {
            spelers: r.speler ? [r.speler] : [], tags: r.kenmerken
        }));
        log(bord, "ploeg", r.roepnummer + " ingemeld");
        uitkomst.nieuw.push(r.roepnummer);
    });

    return uitkomst;
}

function uitmelden(bord, pid){
    const p = ploeg(bord, pid);
    if(!p) return;
    maakLos(bord, p);
    bord.ploegen = bord.ploegen.filter(x => x !== p);
    log(bord, "ploeg", p.naam + " uitgemeld");
}

/* Haalt een ploeg van haar melding, zonder de status te wijzigen */
function maakLos(bord, p){
    const m = p.meldingId && melding(bord, p.meldingId);
    p.meldingId = null;
    if(m) log(bord, "melding", p.naam + " vertrekt van " + kort(m));
}

function zetStatus(bord, pid, status, reden){

    const p = ploeg(bord, pid);
    if(!p || !STATUS[status]) return;

    /* Onderweg en ter plaatse bestaan enkel op een melding */
    const opMelding = status === "onderweg" || status === "terplaatse";
    if(opMelding && !p.meldingId) return;
    if(p.status === status && p.reden === (reden || "")) return;

    if(!opMelding) maakLos(bord, p);

    p.status = status;
    p.reden = status === "nb" ? (reden || "") : "";
    p.sinds = Date.now();

    const m = p.meldingId && melding(bord, p.meldingId);
    log(bord, "ploeg", p.naam + ": " + STATUS[status].toLowerCase() +
        (p.reden ? " (" + p.reden + ")" : "") + (m ? " bij " + kort(m) : ""));
}

function koppel(bord, pid, mid){

    const p = ploeg(bord, pid);
    const m = melding(bord, mid);
    if(!p || !m || m.eind || p.meldingId === mid) return;

    maakLos(bord, p);
    p.meldingId = mid;
    p.status = "onderweg";
    p.reden = "";
    p.sinds = Date.now();
    if(!m.betrokken.includes(p.naam)) m.betrokken.push(p.naam);
    log(bord, "melding", p.naam + " onderweg naar " + kort(m));
}


/* ---------- Meldingen ---------- */

function maakMelding(bord, g){

    const m = {
        id: id(), nr: ++bord.volgnr,
        titel: String(g.titel || "").trim() || "Melding",
        plek: String(g.plek || "").trim(),
        prio: [1, 2, 3].includes(g.prio) ? g.prio : 2,
        info: String(g.info || "").trim(),
        pos: null, start: Date.now(), eind: null,
        afloop: "", betrokken: [], notities: []
    };

    bord.meldingen.unshift(m);
    log(bord, "melding", kort(m) + " gestart" + (m.plek ? " · " + plekTekst(m.plek) : "") + " · P" + m.prio);
    (g.ploegen || []).forEach(pid => koppel(bord, pid, m.id));
    return m;
}

function wijzigMelding(bord, mid, g){

    const m = melding(bord, mid);
    if(!m) return;

    const plek = String(g.plek || "").trim();

    /* Andere plek: de pin die met de hand gezet was, klopt niet meer */
    if(plek !== m.plek) m.pos = null;

    m.titel = String(g.titel || "").trim() || m.titel;
    m.plek = plek;
    m.prio = [1, 2, 3].includes(g.prio) ? g.prio : m.prio;
    m.info = String(g.info || "").trim();
    log(bord, "melding", kort(m) + " aangepast");

    if(g.ploegen){
        ploegenVan(bord, mid).filter(p => !g.ploegen.includes(p.id)).forEach(p => zetStatus(bord, p.id, "vrij"));
        g.ploegen.forEach(pid => koppel(bord, pid, mid));
    }
}

function notitie(bord, mid, tekst){
    const m = melding(bord, mid);
    const t = String(tekst || "").trim();
    if(!m || !t) return;
    m.notities.push({ t: Date.now(), tekst: t });
    log(bord, "notitie", kort(m) + ": " + t);
}

function sluit(bord, mid, afloop){

    const m = melding(bord, mid);
    if(!m || m.eind) return;

    ploegenVan(bord, mid).forEach(p => {
        p.meldingId = null;
        p.status = "vrij";
        p.sinds = Date.now();
    });
    m.eind = Date.now();
    m.afloop = String(afloop || "").trim();
    log(bord, "melding", kort(m) + " afgesloten" + (m.afloop ? " · " + m.afloop : ""));

    /* Enkel de oudste afgesloten meldingen vallen weg */
    const oud = bord.meldingen.filter(x => x.eind).sort((a, b) => b.eind - a.eind).slice(GESLOTEN_MAX);
    if(oud.length) bord.meldingen = bord.meldingen.filter(x => !oud.includes(x));
}

function heropen(bord, mid){
    const m = melding(bord, mid);
    if(!m || !m.eind) return;
    m.eind = null;
    m.afloop = "";
    log(bord, "melding", kort(m) + " heropend");
}

/* Nieuwe dienst: meldingen en logboek leeg, ploegen op de radio blijven staan */
function nieuweDienst(bord){
    bord.ploegen = bord.ploegen.filter(p => p.radio && !p.radioWeg);
    bord.ploegen.forEach(p => Object.assign(p, {
        status: "vrij", reden: "", notitie: "", meldingId: null, sinds: Date.now()
    }));
    bord.meldingen = [];
    bord.log = [];
    bord.volgnr = 0;
    bord.start = Date.now();
    log(bord, "dienst", "Nieuwe dienst gestart");
}


/* ---------- Radio ---------- */

/* Zit deze gebruiker in een van onze kanalen? */
function inKanaal(gebruiker){
    const ruw = gebruiker.channels !== undefined ? gebruiker.channels : gebruiker.channel;
    return [].concat(ruw === undefined || ruw === null ? [] : ruw).some(k => {
        const kid = k && typeof k === "object" ? (k.id !== undefined ? k.id : k.channelId) : k;
        const naam = String(k && typeof k === "object" ? k.name || "" : k).replace(/\s+/g, " ").trim().toLowerCase();
        return RADIO_KANALEN.some(r => Number(kid) === r.id || naam === r.naam.toLowerCase());
    });
}

/* Trekt het bord gelijk met de gebruikers op de radio.
   Geeft true terug als er iets zichtbaars veranderde. */
function syncRadio(bord, gebruikers){

    const online = new Map();

    gebruikers.forEach(g => {

        if(!g || typeof g.name !== "string" || !inKanaal(g)) return;

        const r = R.parseRadioName(g.name);
        if(!r.roepnummer || R.dienstVoor(r.roepnummer, "") === "Burgers") return;

        const item = online.get(r.roepnummer) || { spelers: [], tags: [] };
        if(r.speler && !item.spelers.includes(r.speler)) item.spelers.push(r.speler);
        r.kenmerken.forEach(k => { if(!item.tags.includes(k)) item.tags.push(k); });
        online.set(r.roepnummer, item);
    });

    let gewijzigd = false;

    online.forEach((item, naam) => {

        let p = bord.ploegen.find(x => x.naam === naam);

        if(!p){
            p = maakPloeg(naam);
            bord.ploegen.push(p);
            log(bord, "ploeg", naam + " op de radio");
            gewijzigd = true;
        }

        if(!p.radio || p.radioWeg ||
           p.spelers.join() !== item.spelers.join() || p.tags.join() !== item.tags.join()){
            gewijzigd = true;
        }

        Object.assign(p, { radio: true, radioWeg: false, gemist: 0, spelers: item.spelers, tags: item.tags });
    });

    bord.ploegen = bord.ploegen.filter(p => {

        if(!p.radio || online.has(p.naam)) return true;

        p.gemist = (p.gemist || 0) + 1;
        if(p.gemist < RADIO_MISSEN) return true;

        /* Bezig of met een notitie: laten staan tot de TO beslist */
        if(p.status !== "vrij" || p.notitie){
            if(!p.radioWeg){ p.radioWeg = true; gewijzigd = true; }
            return true;
        }

        log(bord, "ploeg", p.naam + " van de radio");
        gewijzigd = true;
        return false;
    });

    return gewijzigd;
}


/* ---------- Verslag ---------- */

const uur = (t) => new Date(t).toLocaleTimeString("nl-BE", { hour: "2-digit", minute: "2-digit" });

function verslag(bord){

    const lijst = bord.meldingen.slice().sort((a, b) => a.nr - b.nr);
    const regels = [
        "**Dienstverslag TO** · " + new Date(bord.start).toLocaleDateString("nl-BE") + " vanaf " + uur(bord.start),
        "Meldingen: " + lijst.length + " (nog open: " + lijst.filter(m => !m.eind).length + ")"
    ];

    lijst.forEach(m => {
        regels.push("", "**" + kort(m) + "** · P" + m.prio + (m.plek ? " · " + plekTekst(m.plek) : "") +
            " · " + uur(m.start) + (m.eind ? " tot " + uur(m.eind) : " (nog open)"));
        if(m.info) regels.push(m.info);
        if(m.betrokken.length) regels.push("Ploegen: " + m.betrokken.join(", "));
        m.notities.forEach(n => regels.push("- " + uur(n.t) + " " + n.tekst));
        if(m.afloop) regels.push("Afloop: " + m.afloop);
    });

    return regels.join("\n");
}


uit.Bord = {
    DIENSTEN, STATUS, REDENEN, SJABLONEN, AFLOPEN,
    nieuwBord, lees, ploeg, melding, ploegenVan, open, kort, plekTekst, uur,
    inmelden, uitmelden, zetStatus, koppel,
    maakMelding, wijzigMelding, notitie, sluit, heropen, nieuweDienst,
    syncRadio, verslag
};

})(typeof module !== "undefined" ? module.exports : window);
