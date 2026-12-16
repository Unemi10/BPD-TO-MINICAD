/* BORD.JS — de regels van het bord: ploegen, meldingen, logboek en radio.
   Hier staat niets over het scherm (dat is app.js), zodat dit apart getest
   kan worden met "npm test".

   Het bord is één gewoon object dat als JSON bewaard wordt. Dat maakt het later
   eenvoudig om hetzelfde bord met een andere TO te delen. */
(function(uit){
"use strict";

const R = (typeof module !== "undefined" ? require("./roepnummers.js") : window).Roepnummers;

const DIENSTEN = ["Politie", "Ambulance", "Brandweer", "Depannage"];

/* Bewust maar vier: onderweg en ter plaatse volgt de dispatching, niet de TO */
const STATUS = {
    vrij:      "Beschikbaar",
    nb:        "Niet beschikbaar",
    pauze:     "Pauze",
    transport: "Transport"
};

/* Snelkeuzes bij een nieuwe melding: [titel, prioriteit] */
const SJABLONEN = [
    ["Overval", 1], ["Achtervolging", 1], ["Schoten gehoord", 1], ["Vechtpartij", 1],
    ["Verkeersongeval", 2], ["Inbraak", 2], ["Winkeldiefstal", 2], ["Medische melding", 1],
    ["Brand", 1], ["Verdachte toestand", 3], ["Geluidsoverlast", 3], ["Verkeerscontrole", 3]
];

/* Welke diensten horen bij een melding? Elk woord telt overal in de titel.
   Past er niets, dan is het voor de politie. De TO kan het altijd aanpassen. */
const DIENST_WOORDEN = [
    { diensten: ["Politie", "Ambulance"], woorden: /ongeval|aanrijding|botsing/i },
    { diensten: ["Politie"],   woorden: /overval|diefstal|\bdief|inbraak|schoten|\bschot|schiet|steekpartij|vecht|achtervolging|verdacht|overlast|controle|gijzel|agressie|moord|wapen|drugs|vandalisme|politie/i },
    { diensten: ["Ambulance"], woorden: /medisch|gewond|ambulance|reanimatie|onwel|bewusteloos|slachtoffer|\bziek\b|overdosis|letsel|bevalling/i },
    { diensten: ["Brandweer"], woorden: /brand(?!stof)|\bvuur\b|\brook\b|rookontwikkeling|ontploffing|explosie|gaslek|gasgeur|bekneld/i },
    { diensten: ["Depannage"], woorden: /takel|\bpech|\bpanne\b|depannage|wegslepen|berging/i }
];

const AFLOPEN = ["Aanhouding", "PV opgesteld", "Boete", "Verwittiging", "Niets aangetroffen"];

/* Radiokanalen: bord.kanalen = wat de radio liet zien ({ id, naam, aantal }),
   bord.kanalenUit = de id's die de TO uitvinkte. Een nieuw kanaal staat vanzelf aan. */
const MAX_KANALEN = 60;

/* Zoveel keer na elkaar moet een ploeg ontbreken voor ze van het bord gaat:
   één haperend antwoord van de radio haalt zo niemand weg. */
const RADIO_MISSEN = 2;

const LOG_MAX = 1000;
const GESLOTEN_MAX = 200;


/* ---------- Basis ---------- */

function nieuwBord(){
    return { versie: 2, volgnr: 0, start: Date.now(), ploegen: [], meldingen: [], log: [], tellingen: {}, burgers: [], shift: null, kanalen: [], kanalenUit: [] };
}

/* De shift van de TO: { wie: id van het profiel of null, begin, ploegen, open }.
   ploegen en open = het meeste tegelijk, zie telShift. Na het beëindigen is ze null.
   Ze loopt door tot een nieuwe dienst, een andere TO, of als de app 4 uur dicht was.
   gezien = wanneer de app laatst open stond */
function beginShift(bord, wie, nu, gezien){
    if(!bord.shift || bord.shift.wie !== wie || nu - gezien > 4 * 3600000) bord.shift = { wie, begin: nu };
}

/* Herstelt een bewaard bord; een onleesbaar bord geeft null */
function lees(tekst){
    try{
        const b = JSON.parse(tekst);
        if(!b || !Array.isArray(b.ploegen) || !Array.isArray(b.meldingen)) return null;
        return zetOm(Object.assign(nieuwBord(), { tellingen: null }, b));
    }catch(e){ return null; }
}

/* Een bord uit versie 1 (met onderweg, ter plaatse en redenen) blijft bruikbaar */
function zetOm(b){
    b.ploegen.forEach(p => {
        if(p.reden){
            if(p.reden === "Pauze") p.status = "pauze";
            else if(p.reden === "Transport") p.status = "transport";
            else if(!p.notitie) p.notitie = p.reden;
        }
        delete p.reden;
        if(!STATUS[p.status]) p.status = p.meldingId ? "nb" : "vrij";
    });
    /* Borden van voor de teller: tellen wat er al gebeurd is */
    if(!b.tellingen){
        b.tellingen = {};
        b.meldingen.forEach(m => (m.betrokken || []).forEach(naam => zetTelling(b, naam, telling(b, naam) + 1)));
    }
    b.versie = 2;
    return b;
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
        status: "vrij", sinds: Date.now(), notitie: "",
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

        /* "BURG | Els" is geen ploeg maar een burger */
        if(R.dienstVoor(r.roepnummer, "") === "Burgers"){
            const u = burgersToevoegen(bord, r.speler || r.roepnummer);
            uitkomst.nieuw.push(...u.nieuw);
            uitkomst.bestaand.push(...u.bestaand);
            return;
        }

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

/* Haalt een ploeg van haar melding, zonder de status te wijzigen.
   Was het de laatste ploeg, dan sluit de melding vanzelf. */
function maakLos(bord, p){
    const m = p.meldingId && melding(bord, p.meldingId);
    p.meldingId = null;
    if(!m) return;
    log(bord, "melding", p.naam + " vertrekt van " + kort(m));
    if(!ploegenVan(bord, m.id).length) sluit(bord, m.id, "", true);
}

/* Ploeg van haar melding gesleept: terug beschikbaar, maar pauze blijft pauze */
function haalAf(bord, pid){
    const p = ploeg(bord, pid);
    if(!p) return;
    if(p.status === "pauze") maakLos(bord, p);
    else zetStatus(bord, pid, "vrij");
}

/* Beschikbaar en pauze halen een ploeg van haar melding. Bij transport blijft
   ze eraan hangen: ze vervoert meestal iemand van die melding. */
function zetStatus(bord, pid, status){

    const p = ploeg(bord, pid);
    if(!p || !STATUS[status] || p.status === status) return;

    if(status === "vrij" || status === "pauze") maakLos(bord, p);

    p.status = status;
    p.sinds = Date.now();

    const m = p.meldingId && melding(bord, p.meldingId);
    log(bord, "ploeg", p.naam + ": " + STATUS[status].toLowerCase() + (m ? " bij " + kort(m) : ""));
}

/* Hoeveel meldingen had deze ploeg al? Staat per roepnummer op het bord en niet
   bij de ploeg, zodat het blijft kloppen als ze even van de radio gaat. */
function telling(bord, naam){
    return Object.prototype.hasOwnProperty.call(bord.tellingen, naam) ? bord.tellingen[naam] : 0;
}
function zetTelling(bord, naam, n){
    n = Math.floor(Number(n));
    if(n >= 0) bord.tellingen[naam] = Math.min(999, n);
}

/* Een ploeg op een melding is altijd meteen niet beschikbaar */
function koppel(bord, pid, mid){

    const p = ploeg(bord, pid);
    const m = melding(bord, mid);
    if(!p || !m || m.eind || p.meldingId === mid) return;

    maakLos(bord, p);
    p.meldingId = mid;
    p.status = "nb";
    p.sinds = Date.now();
    /* Twee keer naar dezelfde melding telt maar één keer */
    if(!m.betrokken.includes(p.naam)){
        m.betrokken.push(p.naam);
        zetTelling(bord, p.naam, telling(bord, p.naam) + 1);
    }
    log(bord, "melding", p.naam + " naar " + kort(m));
}


/* ---------- Burgers ----------
   Geen ploegen: ze staan enkel in het menu en bij een melding. De naam is uniek.
   { naam, aan, aantal } — wie uit staat, wordt niet aangeboden bij een melding. */

const burger = (bord, naam) =>
    bord.burgers.find(x => x.naam.toLowerCase() === String(naam).toLowerCase()) || null;

/* "Jan, Els" → { nieuw: [...], bestaand: [...] } */
function burgersToevoegen(bord, tekst){
    const uitkomst = { nieuw: [], bestaand: [] };
    String(tekst || "").split(/[,;\n]+/).forEach(stuk => {
        const naam = stuk.replace(/\s+/g, " ").trim().slice(0, 40).trim();
        if(!naam) return;
        const al = burger(bord, naam);
        if(al){ uitkomst.bestaand.push(al.naam); return; }
        bord.burgers.push({ naam: naam, aan: true, aantal: 0 });
        log(bord, "burger", "Burger " + naam + " toegevoegd");
        uitkomst.nieuw.push(naam);
    });
    return uitkomst;
}

function zetBurger(bord, naam, aan){
    const x = burger(bord, naam);
    if(x) x.aan = !!aan;
}

function zetBurgerAantal(bord, naam, n){
    const x = burger(bord, naam);
    n = Math.floor(Number(n));
    if(x && n >= 0) x.aantal = Math.min(999, n);
}

/* Bij meldingen waar de burger al op staat, blijft de naam staan */
function burgerWeg(bord, naam){
    const x = burger(bord, naam);
    if(!x) return;
    bord.burgers = bord.burgers.filter(y => y !== x);
    log(bord, "burger", "Burger " + x.naam + " verwijderd");
}

const burgersVan = (m) => m.burgers || [];

/* Wie erbij komt krijgt een melding bij, wie er weer af gaat een melding minder */
function zetBurgersBij(bord, m, namen){
    const waren = burgersVan(m);
    m.burgers = [...new Set(namen)].filter(naam => waren.includes(naam) || burger(bord, naam));
    m.burgers.filter(naam => !waren.includes(naam)).forEach(naam => {
        burger(bord, naam).aantal++;
        log(bord, "melding", "Burger " + naam + " bij " + kort(m));
    });
    waren.filter(naam => !m.burgers.includes(naam)).forEach(naam => {
        const x = burger(bord, naam);
        if(x) x.aantal = Math.max(0, x.aantal - 1);
        log(bord, "melding", "Burger " + naam + " niet meer bij " + kort(m));
    });
}


/* ---------- Meldingen ---------- */

/* "Verkeersongeval" → ["Politie", "Ambulance"] */
function dienstenVoor(titel){
    const nodig = DIENST_WOORDEN.filter(d => d.woorden.test(titel)).flatMap(d => d.diensten);
    return nodig.length ? DIENSTEN.filter(d => nodig.includes(d)) : ["Politie"];
}

const dienstenVan = (m) => m.diensten && m.diensten.length ? m.diensten : dienstenVoor(m.titel);

/* Beschikbare ploegen van deze diensten: wie het minste meldingen had eerst,
   bij gelijke stand wie het langst beschikbaar is */
function voorstel(bord, diensten){
    return bord.ploegen
        .filter(p => p.status === "vrij" && !p.radioWeg && diensten.includes(p.dienst))
        .sort((a, b) => telling(bord, a.naam) - telling(bord, b.naam) || a.sinds - b.sinds);
}

function maakMelding(bord, g){

    const m = {
        id: g.id || id(), nr: ++bord.volgnr,
        titel: String(g.titel || "").trim() || "Melding",
        plek: String(g.plek || "").trim(),
        prio: [1, 2, 3].includes(g.prio) ? g.prio : 2,
        info: String(g.info || "").trim(),
        diensten: g.diensten || [],      /* leeg = volgt uit de titel */
        pos: null, start: Date.now(), eind: null,
        afloop: "", betrokken: [], burgers: [], notities: []
    };

    bord.meldingen.unshift(m);
    log(bord, "melding", kort(m) + " gestart" + (m.plek ? " · " + plekTekst(m.plek) : "") + " · P" + m.prio);
    (g.ploegen || []).forEach(pid => koppel(bord, pid, m.id));
    zetBurgersBij(bord, m, g.burgers || []);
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
    if(g.diensten) m.diensten = g.diensten;
    log(bord, "melding", kort(m) + " aangepast");
    if(g.burgers) zetBurgersBij(bord, m, g.burgers);

    if(g.ploegen){
        /* Eerst erbij, dan eraf: anders sluit de melding als ze even zonder ploeg zit */
        g.ploegen.forEach(pid => koppel(bord, pid, mid));
        ploegenVan(bord, mid).filter(p => !g.ploegen.includes(p.id)).forEach(p => haalAf(bord, p.id));
    }
}

function notitie(bord, mid, tekst){
    const m = melding(bord, mid);
    const t = String(tekst || "").trim();
    if(!m || !t) return;
    m.notities.push({ t: Date.now(), tekst: t });
    log(bord, "notitie", kort(m) + ": " + t);
}

/* vanzelf = gesloten omdat de laatste ploeg vertrok */
function sluit(bord, mid, afloop, vanzelf){

    const m = melding(bord, mid);
    if(!m || m.eind) return;

    /* Iedereen terug beschikbaar, ook wie op transport staat. Pauze blijft pauze. */
    ploegenVan(bord, mid).forEach(p => {
        p.meldingId = null;
        if(p.status === "pauze") return;
        p.status = "vrij";
        p.sinds = Date.now();
    });
    m.eind = Date.now();
    m.vanzelf = !!vanzelf;
    m.afloop = String(afloop || "").trim();
    log(bord, "melding", kort(m) + " afgesloten" + (vanzelf ? ", geen ploegen meer" : "") + (m.afloop ? " · " + m.afloop : ""));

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

/* Nieuwe dienst: meldingen, logboek en tellers leeg, nummering vanaf #1, ploegen en burgers blijven staan */
function nieuweDienst(bord){
    wisMeldingen(bord);
    bord.ploegen.forEach(p => Object.assign(p, { status: "vrij", notitie: "", sinds: Date.now() }));
    bord.log = [];
    bord.tellingen = {};
    bord.burgers.forEach(x => { x.aantal = 0; });
    bord.volgnr = 0;
    bord.start = Date.now();
    if(bord.shift) bord.shift = { wie: bord.shift.wie, begin: bord.start };
    log(bord, "dienst", "Nieuwe dienst gestart");
}

function wisMeldingen(bord){
    open(bord).forEach(m => sluit(bord, m.id));
    bord.meldingen = [];
    log(bord, "dienst", "Alle meldingen verwijderd");
}

function wisPloegen(bord){
    bord.ploegen = [];
    log(bord, "dienst", "Alle ploegen verwijderd");
}

function wisLog(bord){
    bord.log = [];
}


/* ---------- Radio ---------- */

/* Zit deze gebruiker in een van onze kanalen? */
/* Id en naam van elk kanaal van een gebruiker */
function kanalenVan(gebruiker){
    const ruw = gebruiker.channels !== undefined ? gebruiker.channels : gebruiker.channel;
    return [].concat(ruw === undefined || ruw === null ? [] : ruw).map(k => {
        const id = String(k && typeof k === "object" ? (k.id !== undefined ? k.id : k.channelId) : k).trim().slice(0, 60);
        const naam = String(k && typeof k === "object" ? k.name || "" : k).replace(/\s+/g, " ").trim().slice(0, 60);
        return { id, naam: naam || id };
    }).filter(k => k.id && k.id !== "undefined" && k.id !== "null");
}

/* Telt mee als de gebruiker op minstens één kanaal zit dat niet uitgevinkt is */
function inKanaal(bord, gebruiker){
    const uit = bord.kanalenUit || [];
    return kanalenVan(gebruiker).some(k => !uit.includes(k.id));
}

/* Zet een kanaal aan of uit. Ploegen die enkel daar zaten, verdwijnen bij de volgende ronde
   zoals bij het verlaten van de radio (wie bezig is, blijft staan). */
function zetKanaal(bord, id, aan){
    id = String(id);
    const uit = bord.kanalenUit.filter(x => x !== id);
    if(!aan) uit.push(id);
    bord.kanalenUit = uit;
    const k = bord.kanalen.find(x => x.id === id);
    log(bord, "radio", "Kanaal " + (k ? k.naam : id) + (aan ? " aan" : " uit"));
}

/* Onthoudt de kanalen die de radio liet zien, met hoeveel mensen erop. Geeft true bij een nieuw kanaal of naam. */
function bewaarKanalen(bord, gebruikers){
    const aantal = new Map();
    gebruikers.forEach(g => { if(g && typeof g === "object") kanalenVan(g).forEach(k => {
        const x = aantal.get(k.id) || { id: k.id, naam: k.naam, aantal: 0 };
        x.aantal++; aantal.set(k.id, x);
    }); });
    let nieuw = false;
    bord.kanalen.forEach(k => {
        const x = aantal.get(k.id), n = x ? x.aantal : 0;
        k.aantal = n;                      /* stil: een gemist antwoord mag niets doen hertekenen */
        if(x && x.naam !== k.naam){ k.naam = x.naam; nieuw = true; }
    });
    aantal.forEach(x => { if(!bord.kanalen.some(k => k.id === x.id)){ bord.kanalen.push(x); nieuw = true; } });
    bord.kanalen.sort((a, b) => a.naam.localeCompare(b.naam, "nl", { numeric: true }));
    if(bord.kanalen.length > MAX_KANALEN) bord.kanalen = bord.kanalen.filter(k => k.aantal || bord.kanalenUit.includes(k.id)).slice(0, MAX_KANALEN);
    return nieuw;
}

/* Trekt het bord gelijk met de gebruikers op de radio.
   Geeft true terug als er iets zichtbaars veranderde. */
function syncRadio(bord, gebruikers){

    const online = new Map();
    let gewijzigd = bewaarKanalen(bord, gebruikers);

    gebruikers.forEach(g => {

        if(!g || typeof g.name !== "string" || !inKanaal(bord, g)) return;

        const r = R.parseRadioName(g.name);
        if(!r.roepnummer || R.dienstVoor(r.roepnummer, "") === "Burgers") return;

        const item = online.get(r.roepnummer) || { spelers: [], tags: [] };
        if(r.speler && !item.spelers.includes(r.speler)) item.spelers.push(r.speler);
        r.kenmerken.forEach(k => { if(!item.tags.includes(k)) item.tags.push(k); });
        online.set(r.roepnummer, item);
    });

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

        /* De dienst volgt het roepnummer: komt er een voorvoegsel bij (zoals HVPK), dan verhuist de ploeg */
        const dienst = R.dienstVoor(naam, R.STANDAARD_DIENST);
        if(p.dienst !== dienst){ p.dienst = dienst; gewijzigd = true; }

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

/* Onthoudt het meeste ploegen en open meldingen tegelijk; na elke wijziging van het bord */
function telShift(bord){
    const s = bord.shift;
    if(!s) return;
    s.ploegen = Math.max(s.ploegen || 0, bord.ploegen.filter(p => !p.radioWeg).length);
    s.open = Math.max(s.open || 0, open(bord).length);
}

/* Wie of wat het vaakst voorkomt: { naam, aantal }, of null */
function vaakst(namen){
    const n = new Map();
    namen.forEach(x => n.set(x, (n.get(x) || 0) + 1));
    const top = [...n].sort((a, b) => b[1] - a[1])[0];
    return top ? { naam: top[0], aantal: top[1] } : null;
}

/* De cijfers van de shift, voor als de TO zijn dienst beëindigt.
   Enkel meldingen die tijdens de shift gestart zijn; nogOpen telt het hele bord. */
function samenvatting(bord, nu){
    if(!bord.shift) return null;
    const lijst = bord.meldingen.filter(m => m.start >= bord.shift.begin);
    const dicht = lijst.filter(m => m.eind);
    return {
        begin: bord.shift.begin,
        ms: nu - bord.shift.begin,
        meldingen: lijst.length,
        nogOpen: open(bord).length,
        ploegen: bord.shift.ploegen || 0,
        open: bord.shift.open || 0,
        gemiddeld: dicht.length ? dicht.reduce((som, m) => som + m.eind - m.start, 0) / dicht.length : null,
        ploeg: vaakst(lijst.flatMap(m => m.betrokken)),
        melding: vaakst(lijst.map(m => m.titel))
    };
}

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
        if(burgersVan(m).length) regels.push("Burgers: " + m.burgers.join(", "));
        m.notities.forEach(n => regels.push("- " + uur(n.t) + " " + n.tekst));
        if(m.afloop) regels.push("Afloop: " + m.afloop);
    });

    return regels.join("\n");
}


uit.Bord = {
    DIENSTEN, STATUS, SJABLONEN, AFLOPEN,
    id, nieuwBord, lees, beginShift, telShift, samenvatting, ploeg, melding, ploegenVan, open, kort, plekTekst, uur,
    inmelden, uitmelden, zetStatus, haalAf, koppel, telling, zetTelling, dienstenVoor, dienstenVan, voorstel,
    burger, burgersToevoegen, zetBurger, zetBurgerAantal, burgerWeg, burgersVan,
    maakMelding, wijzigMelding, notitie, sluit, heropen, nieuweDienst, wisMeldingen, wisPloegen, wisLog,
    syncRadio, zetKanaal, verslag
};

})(typeof module !== "undefined" ? module.exports : window);
