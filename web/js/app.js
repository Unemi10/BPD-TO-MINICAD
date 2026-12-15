/* APP.JS — het scherm. De regels van het bord zelf staan in bord.js. */
(function(){
"use strict";

const $ = s => document.querySelector(s);
const OPSLAG = "toMinicad.bord";
const VOORKEUR = "toMinicad.voorkeur";
const PROFIELEN = "toMinicad.profielen";
const GEZIEN = "toMinicad.gezien";          /* wanneer de app laatst open stond, voor de shiftklok */
const GEDEELD = "toMinicad.gedeeld";        /* { id, eigen } van het gedeelde bord dat open staat */
const BEELD = "toMinicad.beeld.";           /* + id van het profiel: de achtergrondfoto */

let bord = Bord.lees(localStorage.getItem(OPSLAG)) || Bord.nieuwBord();
/* Samenwerken, zie verder. account: waarmee je deelt, met de naam van je profiel; null = (nog) niet klaar.
   deel: null = gewoon je eigen bord */
let account = null, deel = null, eigenBord = null;
/* Keuzes van deze gebruiker, los van het bord. indeling: zie indeling.js */
let voorkeur = {
    radio: true, kaart: true, indeling: null,
    compact: false, autoCompact: true, licht: false, perRoepnaam: false, spelers: true, inzet: true,
    donkereKaart: false
};
const COMPACT_VANAF = 24;
try{ Object.assign(voorkeur, JSON.parse(localStorage.getItem(VOORKEUR))); }catch(e){}

let profielen = Profiel.lees(localStorage.getItem(PROFIELEN));
const ik = () => Profiel.actief(profielen);          /* null = zonder profiel */

let radioStand = { soort: "wacht", tekst: "Radio verbinden…" };
let filter = null;                 /* enkel ploegen met deze status tonen */
let sleept = null;                 /* ploeg die nu versleept wordt */
let vanMelding = false;            /* begon het slepen op de melding zelf? */
let wachtOpSleep = false;          /* hertekenen zodra het slepen klaar is */
let geslotenOpen = false;
let vorige = [];                   /* eerdere borden, voor ongedaan maken */


/* ---------- Hulpjes ---------- */

/* h("button.hoofd", { onclick }, "tekst", kind, ...) — tekst wordt nooit als HTML gelezen */
function h(soort, props, ...kinderen){
    const [tag, ...klassen] = soort.split(".");
    const e = document.createElement(tag);
    if(klassen.length) e.className = klassen.join(" ");
    for(const [k, v] of Object.entries(props || {})){
        if(v === undefined || v === null || v === false) continue;
        if(k === "data") Object.assign(e.dataset, v);
        else if(k in e) e[k] = v;
        else e.setAttribute(k, v);
    }
    e.append(...kinderen.flat().filter(x => x !== null && x !== undefined && x !== false && x !== ""));
    return e;
}

/* Een icoon uit de lijst bovenaan in index.html */
function icoon(naam){
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", "#i-" + naam);
    svg.setAttribute("class", "ic");
    svg.setAttribute("aria-hidden", "true");
    svg.append(use);
    return svg;
}

function duur(sinds){
    const sec = Math.max(0, Math.floor((Date.now() - sinds) / 1000));
    const u = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60;
    return u ? u + "u" + String(m).padStart(2, "0") : m + ":" + String(sec % 60).padStart(2, "0");
}
const teller = sinds => h("span.duur", { data: { sinds: sinds } }, duur(sinds));

const opNaam = (a, b) => a.naam.localeCompare(b.naam, "nl", { numeric: true });

/* Werk je op het bord van iemand anders, dan blijft je eigen bord apart bewaard */
function bewaar(){
    if(eigenBord) eigenBord.shift = bord.shift;
    try{ localStorage.setItem(OPSLAG, JSON.stringify(eigenBord || bord)); }
    catch(e){ toast("Bewaren mislukt: de opslag van je browser is vol."); }
}
function bewaarVoorkeur(){
    try{ localStorage.setItem(VOORKEUR, JSON.stringify(voorkeur)); }catch(e){}
}
function bewaarProfielen(){
    try{ localStorage.setItem(PROFIELEN, JSON.stringify(profielen)); }
    catch(e){ toast("Profiel bewaren mislukt: de opslag van je browser is vol."); }
}

/* Elke actie van de TO loopt hierlangs: onthouden, uitvoeren, bewaren, tekenen.
   naam en args: zie acties.js. Op een gedeeld bord gaat ze ook naar de gastheer.
   Geeft false als het niet mocht of niet kon. */
function doe(naam, ...args){
    const nietMogelijk = deel && (!deel.klaar ? "Nog geen verbinding met het gedeelde bord" : !mag(Acties.recht(naam)) ? "Dit mag je niet op het bord van " + deel.info.van : "");
    if(nietMogelijk){
        toast(nietMogelijk);
        teken();
        return false;
    }
    if(naam === "maakMelding") args[0].id = Bord.id();
    const foto = JSON.stringify(bord);
    const voor = Profiel.merk(bord);
    const waren = Bord.open(bord);
    const uitkomst = Acties.voer(bord, naam, args, deel ? deel.info.rechten : null);
    if(JSON.stringify(bord) !== foto){
        Bord.telShift(bord);
        if(deel) stuurActie("actie", { bord: deel.id, naam, args });
        else{
            vorige.push(foto);
            if(vorige.length > 30) vorige.shift();
        }
        bewaar();
        if(ik()){ Profiel.actie(ik(), voor, bord, Date.now()); bewaarProfielen(); }
    }
    teken();
    const vanzelf = waren.filter(m => m.eind && m.vanzelf);
    if(vanzelf.length) toast(vanzelf.map(Bord.kort).join(", ") + " vanzelf afgesloten: geen ploegen meer", true);
    return uitkomst === undefined ? true : uitkomst;
}

function ongedaan(){
    if(deel){
        if(deel.klaar) stuurActie("ongedaan", { bord: deel.id }, true);
        return;
    }
    const foto = vorige.pop();
    if(!foto) return;
    const voor = Profiel.merk(bord);
    bord = Bord.lees(foto);
    bewaar();
    if(profielen.lijst.length){ Profiel.ongedaan(profielen, voor, bord); bewaarProfielen(); }
    teken();
    toast("Laatste actie ongedaan gemaakt");
}

let toastTimer;
function toast(tekst, metUndo){
    const t = $("#toast");
    t.replaceChildren(tekst, metUndo ? h("button", { type: "button", onclick: () => { t.hidden = true; ongedaan(); } }, "Ongedaan maken") : "");
    t.hidden = false;
    /* Als popover staat de melding ook boven een open venster */
    if(t.showPopover){ if(t.matches(":popover-open")) t.hidePopover(); t.showPopover(); }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, metUndo ? 7000 : 3500);
}


/* ---------- Menu bij een knop of kaartje ---------- */

function menu(anker, ...inhoud){
    const m = $("#menu");
    m.replaceChildren(...inhoud.flat().filter(Boolean));
    m.hidden = false;
    const r = anker.getBoundingClientRect(), b = m.getBoundingClientRect();
    const onder = r.bottom + 6, boven = r.top - b.height - 6;
    m.style.left = Math.max(8, Math.min(r.left, innerWidth - b.width - 8)) + "px";
    m.style.top = Math.max(8, onder + b.height <= innerHeight - 8 ? onder : boven >= 8 ? boven : innerHeight - b.height - 8) + "px";
    const eerste = m.querySelector("button, input");
    if(eerste) eerste.focus({ preventScroll: true });
}
const sluitMenu = () => { $("#menu").hidden = true; };
const keuze = (tekst, actie, klasse) =>
    h("button" + (klasse ? "." + klasse : ""), { type: "button", onclick: () => { sluitMenu(); actie(); } }, tekst);

function omschakelHint(p){
    const kan = voorkeur.inzet ? Inzet.omschakelen(bord.ploegen, p) : [];
    return kan.length ? h("p.hint", null, "Kan omschakelen naar ", h("b", null, kan.join(", "))) : null;
}

function ploegMenu(p, anker){

    const naarMelding = Bord.open(bord).filter(m => m.id !== p.meldingId);

    const notitie = h("input", {
        value: p.notitie, maxLength: 80, placeholder: "bv. met K9", "aria-label": "Notitie bij " + p.naam,
        onkeydown: e => {
            if(e.key !== "Enter") return;
            const waarde = notitie.value.trim();
            sluitMenu();
            doe("ploegNotitie", p.id, waarde);
        }
    });

    menu(anker,
        h("strong.menuKop", null, p.naam),
        p.spelers.length ? h("p.hint", null, p.spelers.join(", ")) : null,
        omschakelHint(p),
        h("div.statusKeuze", null, Object.entries(Bord.STATUS).map(([status, naam]) => {
            const k = keuze(naam, () => doe("zetStatus", p.id, status), status);
            k.setAttribute("aria-pressed", String(p.status === status));
            return k;
        })),
        h("span.menuTitel", null, "Naar melding"),
        naarMelding.map(m => keuze(Bord.kort(m), () => doe("koppel", p.id, m.id), "menuItem")),
        keuze("Nieuwe melding met deze ploeg", () => openMelding(null, [p.id]), "menuItem"),
        h("span.menuTitel", null, "Notitie, bewaar met Enter"),
        notitie,
        !p.radio || p.radioWeg || !radioAan()
            ? keuze("Uitmelden", () => { if(doe("uitmelden", p.id)) toast(p.naam + " uitgemeld", true); }, "menuItem") : null
    );
}


/* ---------- Tekenen ---------- */

function teken(){

    if(sleept){ wachtOpSleep = true; return; }

    /* Getypte tekst en cursor overleven het hertekenen */
    const typend = document.activeElement;
    const houd = typend && typend.dataset.houd;
    const cursor = houd ? [typend.selectionStart, typend.selectionEnd] : null;
    const teksten = {};
    document.querySelectorAll("[data-houd]").forEach(i => { if(i.value) teksten[i.dataset.houd] = i.value; });

    tekenTellers();
    tekenPloegen();
    tekenMeldingen();
    tekenKaart();
    tekenBalk();
    tekenLade();

    document.querySelectorAll("[data-houd]").forEach(i => {
        if(teksten[i.dataset.houd]) i.value = teksten[i.dataset.houd];
        if(i.dataset.houd === houd){ i.focus({ preventScroll: true }); i.setSelectionRange(...cursor); }
    });
}

function tekenTellers(){
    $("#tellers").replaceChildren(...Object.entries(Bord.STATUS).map(([status, naam]) => {
        const n = bord.ploegen.filter(p => p.status === status).length;
        return h("button." + status, {
            type: "button", "aria-pressed": String(filter === status), title: "Toon enkel: " + naam,
            onclick: () => { filter = filter === status ? null : status; teken(); }
        }, h("b", null, String(n)), h("span", null, naam));
    }));
}

const VOLGORDE = { vrij: 0, nb: 1, transport: 2, pauze: 3 };

const compact = () => voorkeur.compact || (voorkeur.autoCompact && bord.ploegen.length >= COMPACT_VANAF);

/* "SANTO-12" → "SANTO" */
const roepnaam = p => p.naam.replace(/-?\d[^-]*$/, "") || p.naam;

function tekenPloegen(){

    const zoek = $("#zoek").value.trim().toLowerCase();
    const past = p => (!filter || p.status === filter) &&
        (!zoek || [p.naam, p.notitie, ...p.spelers].join(" ").toLowerCase().includes(zoek));

    const lijst = bord.ploegen.filter(past).sort((a, b) => VOLGORDE[a.status] - VOLGORDE[b.status] || opNaam(a, b));

    /* Per dienst, of per roepnaam in de volgorde van de diensten */
    const namen = voorkeur.perRoepnaam
        ? [...new Set(Bord.DIENSTEN.flatMap(d => lijst.filter(p => p.dienst === d).map(roepnaam).sort()))]
        : Bord.DIENSTEN;

    const groepen = namen.map(naam => {
        const leden = lijst.filter(p => (voorkeur.perRoepnaam ? roepnaam(p) : p.dienst) === naam);
        return leden.length ? h("section.groep.dienst" + leden[0].dienst, null,
            h("h3", null, icoon(leden[0].dienst), naam, h("span", null, String(leden.length))),
            h("div.kaartjes", null, leden.map(ploegKaartje))) : null;
    }).filter(Boolean);

    $("#ploegen").classList.toggle("compact", compact());
    $("#ploegen").replaceChildren(inzetRij(), ...(groepen.length ? groepen : [leegPloegen()]));
}

/* Boven de ploegen: welke specialisaties rijden er, en zijn het er te veel? */
function inzetRij(){
    if(!voorkeur.inzet || !bord.ploegen.some(p => p.dienst === "Politie")) return "";
    const rijdt = Inzet.overzicht(bord.ploegen).filter(r => r.n).sort((a, b) => (b.over > 0) - (a.over > 0) || b.vol - a.vol);
    const klaar = Inzet.omschakelKlaar(bord.ploegen);
    if(!rijdt.length && !klaar.length) return "";
    /* Een klik op een knopje toont het hele inzetschema */
    return h("div.inzetRij", null,
        rijdt.map(r => h("button.inzetChip" + (r.over ? ".over" : r.vol ? ".vol" : ""), { type: "button", title: inzetTekst(r) + ". Klik voor het hele inzetschema.", onclick: e => inzetMenu(e.currentTarget) },
            r.roep + " " + r.n + (r.max && !r.tekort.length ? "/" + r.max : ""),
            r.over ? h("b", null, r.tekort.length ? "te weinig ploegen" : r.over + " te veel") : r.vol ? h("b", null, "vol") : null)),
        /* Wie kan omschakelen: (R) en (LRD) met hun aantal */
        klaar.map(k => h("button.inzetChip.kenmerk", { type: "button", title: omschakelTekst(k) + ". Klik voor het hele inzetschema.", onclick: e => inzetMenu(e.currentTarget) },
            "(" + k.code + ") " + k.n)));
}

const omschakelTekst = k => (k.n === 1 ? "1 ploeg kan" : k.n + " ploegen kunnen") + " omschakelen naar " + k.naar + ": " + k.ploegen.join(", ");

const inzetTekst = r =>
    r.tekort.length ? "Nog niet toegelaten: " + r.tekort.join(", ")
    : r.over ? r.over + " te veel, maximum is " + r.max
    : r.max === null ? "Geen maximum"
    : r.n === null ? "Maximum " + r.max
    : r.vol ? "Vol"
    : r.kan ? "Nog plaats voor " + (r.max - r.n)
    : "Plaats vrij, maar geen SANTO kan omschakelen";

function inzetMenu(anker){
    const nu = Inzet.stand(bord.ploegen);
    menu(anker,
        h("strong.menuKop", null, "Inzetschema"),
        h("p.hint", null, nu.interventie + " interventie-eenheden, " + nu.eenheden + " eenheden, " + nu.spelers + " spelers"),
        ...Inzet.omschakelKlaar(bord.ploegen).map(k => h("p.hint.omschakel", null, h("b", null, "(" + k.code + ") " + k.n), " " + omschakelTekst(k))),
        h("ul.inzetLijst", null, Inzet.overzicht(bord.ploegen).map(r =>
            h("li" + (r.over || r.vol ? ".vol" : r.kan ? ".kan" : ""), null,
                h("b", { title: r.naam }, r.roep),
                h("span.inzetTel", null, r.n === null ? "" : r.n + (r.max === null || r.tekort.length ? "" : "/" + r.max)),
                h("span", null, inzetTekst(r))))));
}

/* Een lege plek: icoon, titel, uitleg en eventueel één knop. Rustig en in het midden. */
function legeStaat(soort, naam, titel, tekst, knop){
    return h("div.legeStaat." + soort, null,
        h("span.legeIcoon", null, icoon(naam)),
        h("b.legeTitel", null, titel),
        h("p", null, tekst),
        knop ? h("button.hoofd", { type: "button", onclick: knop.doe }, knop.tekst) : "");
}

function leegPloegen(){
    if(bord.ploegen.length) return legeStaat("klein", "zoek", "Geen ploeg gevonden", "Niets past bij deze zoekopdracht of filter.");
    if(!deel && !Radio.heeftSleutel())
        return legeStaat("", "radio", "Nog geen ploegen in dienst",
            "Vul één keer je radiosleutel in, dan verschijnen de ploegen op de radio hier vanzelf.",
            { tekst: "Radiosleutel invullen", doe: toonRadioSleutel });
    return legeStaat("", "radio", "Nog geen ploegen in dienst",
        voorkeur.radio || deel
            ? "Ploegen verschijnen vanzelf zodra ze op de radio zitten. Of voeg er zelf een toe."
            : "De radio staat uit. Zet hem aan in de bovenbalk, of voeg zelf een ploeg toe.",
        mag("inmelden") ? { tekst: "Zelf een ploeg toevoegen", doe: () => openLade("ladePloeg") } : null);
}

function ploegKaartje(p){

    const m = p.meldingId && Bord.melding(bord, p.meldingId);
    const klein = compact();
    const naam = Bord.STATUS[p.status];
    const tags = Inzet.tagsVan(p);
    const spelers = voorkeur.spelers && p.spelers.length ? h("span.spelers", null, p.spelers.join(", ")) : null;

    /* Op een melding zegt de melding genoeg; enkel transport staat er nog bij */
    const status = klein
        ? [p.status === "transport" || p.status === "pauze" ? naam : !m && p.status === "nb" ? "N/B" : "", m ? "#" + m.nr : ""].filter(Boolean).join(" ")
        : m ? (p.status === "nb" ? "" : naam + " · ") + Bord.kort(m) : naam;

    const kaartje = h("button.ploeg." + p.status, {
        type: "button",
        title: [p.naam, p.spelers.join(", "), naam, m && Bord.kort(m), p.notitie, p.radioWeg && "Niet meer op de radio"].filter(Boolean).join(" · "),
        onclick: e => ploegMenu(p, e.currentTarget),
        ...sleepbaar(p, false)
    },
        h("span.ploegKop", null, h("b", null, p.naam)),
        /* Deze regel staat er altijd, ook leeg: zo zijn alle vakjes even groot */
        h("span.ploegTags", null, tags.map(t => h("small", null, t)),
            p.radioWeg ? h("span.ploegWeg", null, "Niet op de radio") : null,
            p.notitie ? h("span.ploegNotitie", null, p.notitie) : null,
            klein ? null : teller(p.sinds)),
        ...(klein
            ? [h("span.ploegInfo", null, spelers, h("span.statusTekst", null, status), teller(p.sinds))]
            : [voorkeur.spelers ? spelers || h("span.spelers") : null, h("span.statusTekst", null, status)]));

    /* De teller is een eigen knop naast het kaartje: een knop in een knop kan niet */
    const n = Bord.telling(bord, p.naam), uitleg = p.naam + " had " + aantalMeldingen(n) + ". Klik om aan te passen.";
    return h("div.ploegVak", null, kaartje,
        h("button.telling", { type: "button", title: uitleg, "aria-label": uitleg, onclick: e => tellingMenu(e.currentTarget, p.naam,
            () => Bord.telling(bord, p.naam), "zetTelling") }, String(n)));
}

const aantalMeldingen = n => n + (n === 1 ? " melding" : " meldingen");

/* Het aantal meldingen van een ploeg of burger met de hand aanpassen.
   nu() geeft het aantal, actie (zie acties.js) zet het. */
function tellingMenu(anker, naam, nu, actie){
    const zet = n => doe(actie, naam, n);
    const stap = d => { zet(Math.max(0, nu() + d)); veld.value = nu(); };
    const veld = h("input", {
        type: "number", min: 0, max: 999, value: nu(), "aria-label": "Aantal meldingen van " + naam,
        oninput: () => { if(veld.value !== "") zet(veld.value); },
        onkeydown: e => { if(e.key === "Enter") sluitMenu(); }
    });
    menu(anker,
        h("strong.menuKop", null, naam),
        h("p.hint", null, "Aantal meldingen deze dienst"),
        h("div.tellingKeuze", null,
            h("button", { type: "button", "aria-label": "Eén minder", onclick: () => stap(-1) }, "−"),
            veld,
            h("button", { type: "button", "aria-label": "Eén meer", onclick: () => stap(1) }, "+")));
    veld.select();
}

/* Een ploeg vastnemen, op haar kaartje of op de melding */
function sleepbaar(p, opMelding){
    return {
        draggable: mag("slepen"),
        ondragstart: e => {
            sleept = p.id;
            vanMelding = opMelding;
            e.dataTransfer.setData("text/plain", p.naam);
            e.dataTransfer.effectAllowed = "move";
            sluitMenu();
            document.body.classList.add("sleept");
        },
        ondragend: () => {
            sleept = null;
            document.body.classList.remove("sleept");
            if(wachtOpSleep){ wachtOpSleep = false; teken(); }
        }
    };
}

/* Maakt van een element een plek waar je een ploeg op kan laten vallen */
function dropDoel(e, actie, mag = () => true){
    e.addEventListener("dragover", ev => { if(sleept && mag()){ ev.preventDefault(); e.classList.add("boven"); } });
    e.addEventListener("dragleave", ev => { if(!e.contains(ev.relatedTarget)) e.classList.remove("boven"); });
    e.addEventListener("drop", ev => {
        ev.preventDefault();
        e.classList.remove("boven");
        const pid = sleept;
        sleept = null;
        wachtOpSleep = false;
        document.body.classList.remove("sleept");
        if(pid) actie(pid);
    });
    return e;
}

function tekenMeldingen(){

    const open = Bord.open(bord).sort((a, b) => a.prio - b.prio || b.nr - a.nr);
    const dicht = bord.meldingen.filter(m => m.eind).sort((a, b) => b.eind - a.eind);

    /* Breed venster: om de beurt over de kolommen verdeeld, zodat de volgorde van
       links naar rechts blijft kloppen en er geen gaten vallen */
    const n = Math.max(1, Math.min(kolommenNu = kolommen(), open.length));
    const rijen = Array.from({ length: n }, () => h("div.meldingKolom"));
    open.forEach((m, i) => rijen[i % n].append(meldingKaart(m)));

    $("#meldingen").replaceChildren(
        open.length ? h("div.meldingKolommen", null, rijen) : legeStaat("", "vink", "Geen open meldingen",
            dicht.length ? "Alles is afgehandeld. Een nieuwe melding maak je met de knop hierboven of met de toets N."
                         : "Een nieuwe melding maak je met de knop hierboven of met de toets N."),
        dicht.length ? h("details.gesloten", { open: geslotenOpen, ontoggle: e => { geslotenOpen = e.target.open; } },
            h("summary", null, "Afgesloten (" + dicht.length + ")"),
            h("div.geslotenLijst", null, dicht.map(m => h("div.geslotenRij", null,
                h("div", null, h("b", null, Bord.kort(m)),
                    h("span", null, [Bord.uur(m.start) + " tot " + Bord.uur(m.eind), m.betrokken.join(", "), Bord.burgersVan(m).length && "Burgers: " + m.burgers.join(", "), m.afloop].filter(Boolean).join(" · "))),
                h("button.icoonKnop", { type: "button", title: "Heropenen", "aria-label": Bord.kort(m) + " heropenen", disabled: !mag("sluiten"), onclick: () => doe("heropen", m.id) }, icoon("heropen")))))) : "");
}

/* Hoeveel meldingen passen er naast elkaar? */
const MELDING_BREED = 290;
let kolommenNu = 1;
const kolommen = () => Math.max(1, Math.floor(($("#meldingen").clientWidth + 10) / (MELDING_BREED + 10)));

const plaatsVan = m => m.pos || Kaart.zoekPlek(m.plek);

function meldingKaart(m){

    const ploegen = Bord.ploegenVan(bord, m.id);
    const plek = plaatsVan(m);

    const kaart = h("article.melding.p" + m.prio, { id: "m-" + m.id },
        h("header", null,
            h("span.prioLabel", null, "P" + m.prio),
            h("h3", null, m.titel),
            h("span.nr", null, "#" + m.nr),
            teller(m.start)),
        m.plek || plek ? h("p.plek", null, plek
            ? h("button", { type: "button", title: "Toon op de kaart", onclick: () => toonOpKaart(plek) }, icoon("pin"), h("span", null, Bord.plekTekst(m.plek) || "Toon op de kaart"))
            : Bord.plekTekst(m.plek)) : null,
        m.info ? h("p.info", null, m.info) : null,
        h("div.ploegRijen", null,
            ploegen.map(p => h("div.ploegRij." + p.status, sleepbaar(p, true),
                h("b", null, p.naam),
                p.status === "transport" ? h("span", null, "Transport") : null, teller(p.sinds),
                mag("slepen") ? h("button.kruis", { type: "button", title: p.naam + " van deze melding halen", "aria-label": p.naam + " van deze melding halen",
                    onclick: () => doe("haalAf", p.id) }, icoon("kruis")) : null)),
            mag("slepen") && h("button.ploegBij" + (ploegen.length ? "" : ".nodig"), { type: "button", onclick: e => kiesPloeg(m, e.currentTarget) }, icoon("ploegbij"),
                ploegen.length ? "Ploeg toevoegen" : "Nog geen ploeg. Ploeg toevoegen")),
        mag("slepen") && voorstelRij(m, ploegen),
        Bord.burgersVan(m).length ? h("p.burgersBij", { title: "Betrokken burgers" }, icoon("burgers"), h("span", null, m.burgers.join(", "))) : null,
        m.notities.length ? h("ul.notities", null, m.notities.map(n => h("li", null, h("time", null, Bord.uur(n.t)), n.tekst))) : null,
        mag("notities") && h("input.notitieIn", {
            data: { houd: "notitie-" + m.id }, maxLength: 300, autocomplete: "off",
            placeholder: "Notitie toevoegen", "aria-label": "Notitie bij " + Bord.kort(m),
            onkeydown: e => {
                if(e.key !== "Enter" || !e.target.value.trim()) return;
                const t = e.target.value;
                e.target.value = "";
                doe("notitie", m.id, t);
            }
        }),
        h("footer", null,
            !mag("meldingen") ? null : plek ? pinKnop(m) : h("button", { type: "button", onclick: () => plaatsOpKaart(m) }, icoon("pin"), "Zet op kaart"),
            mag("meldingen") && h("button.icoonKnop", { type: "button", title: "Bewerken", "aria-label": Bord.kort(m) + " bewerken", onclick: () => openMelding(m) }, icoon("potlood")),
            mag("sluiten") && h("button.sluit", { type: "button", onclick: () => openSluit(m) }, icoon("vink"), "Afsluiten")));

    return dropDoel(kaart, pid => doe("koppel", pid, m.id));
}

/* Voorgestelde ploegen onder een melding, voor elke dienst die er nog niet is */
function voorstelRij(m, ploegen){
    const diensten = Bord.dienstenVan(m).filter(d => !ploegen.some(p => p.dienst === d));
    if(!diensten.length) return null;
    const perDienst = diensten.length === 1 ? 3 : 2;
    return h("div.voorstel", null, diensten.map(d => {
        const lijst = Bord.voorstel(bord, [d]).slice(0, perDienst);
        return h("div", null,
            h("span", null, d + (lijst.length ? "" : ": niemand beschikbaar")),
            lijst.map(p => h("button", {
                type: "button", title: p.naam + " naar deze melding sturen (had " + aantalMeldingen(Bord.telling(bord, p.naam)) + ")",
                onclick: () => doe("koppel", p.id, m.id)
            }, p.naam, h("i", null, String(Bord.telling(bord, p.naam))))));
    }));
}

function kiesPloeg(m, anker){
    const diensten = Bord.dienstenVan(m);
    const groep = (titel, lijst) => lijst.length ? [h("span.menuTitel", null, titel), lijst.map(p => {
        const k = keuze(p.naam, () => doe("koppel", p.id, m.id), "menuItem");
        k.append(h("i", null, aantalMeldingen(Bord.telling(bord, p.naam))));
        return k;
    })] : [];
    const passend = Bord.voorstel(bord, diensten);
    const andere = bord.ploegen.filter(p => p.status === "vrij" && !passend.includes(p))
        .sort((a, b) => Bord.DIENSTEN.indexOf(a.dienst) - Bord.DIENSTEN.indexOf(b.dienst) || opNaam(a, b));
    menu(anker,
        h("strong.menuKop", null, "Ploeg toevoegen"),
        ...(passend.length ? groep("Voorgesteld", passend) : [h("p.hint", null, "Geen passende ploeg beschikbaar (" + diensten.join(", ") + ").")]).flat(),
        ...groep("Andere ploegen", andere).flat());
}

let kaartWeg = null;               /* zoals de vensters nu getekend staan */
function tekenBalk(){
    const shift = $("#shift");
    shift.hidden = !bord.shift;
    if(bord.shift){
        shift.title = "Je shift begon om " + Bord.uur(bord.shift.begin);
        shift.querySelector("b").dataset.sinds = bord.shift.begin;
        shift.querySelector("b").textContent = duur(bord.shift.begin);
    }
    const r = $("#radioKnop"), aantal = Bord.open(bord).length;
    r.dataset.stand = radioAan() ? radioStand.soort : "uit";
    r.querySelector("span").textContent = radioAan() ? radioStand.tekst : "Radio uit";
    r.title = radioAan() && radioStand.soort === "fout" && radioStand.uitleg ? radioStand.uitleg + ". Klik om de radio uit te zetten." : "Radio aan of uit";
    r.setAttribute("aria-pressed", String(radioAan()));
    $("#undoKnop").disabled = deel ? !deel.klaar || !deel.undo : !vorige.length;
    $("#nieuwKnop").disabled = !mag("meldingen");
    tekenDeelKnop();
    $("#kaartKnop").setAttribute("aria-pressed", String(voorkeur.kaart));
    if(document.body.classList.toggle("zonderKaart", !voorkeur.kaart) !== kaartWeg){
        kaartWeg = !voorkeur.kaart;
        Indeling.teken();
    }
    document.querySelectorAll(".tabs button").forEach(b => {
        b.setAttribute("aria-pressed", String(b.dataset.tab === document.body.dataset.tab));
        if(b.dataset.tab === "meldingen") b.textContent = "Meldingen" + (aantal ? " (" + aantal + ")" : "");
    });
    document.title = (aantal ? "(" + aantal + ") " : "") + "TO-MiniCAD";
}


/* ---------- Kaart ---------- */

let pinsNu = "";
function tekenKaart(){
    const lijst = Bord.open(bord).map(m => {
        const pos = plaatsVan(m);
        return pos && { id: m.id, nr: m.nr, prio: m.prio, x: pos.x, y: pos.y,
            tekst: [Bord.kort(m), Bord.plekTekst(m.plek), Bord.ploegenVan(bord, m.id).map(p => p.naam).join(", ")].filter(Boolean).join(" · ") };
    }).filter(Boolean);
    const tekst = JSON.stringify(lijst);
    if(tekst === pinsNu) return;
    pinsNu = tekst;
    Kaart.zetPins(lijst);
    $("#allePins").disabled = !lijst.length;
}

function zetTab(tab){ document.body.dataset.tab = tab; tekenBalk(); }

function toonKaart(){
    if(!voorkeur.kaart){ voorkeur.kaart = true; bewaarVoorkeur(); }
    zetTab("kaart");
}

/* Alle open meldingen samen op de kaart */
function toonAlles(){
    toonKaart();
    setTimeout(() => { if(!Kaart.allePins()) toast("Er staat nog geen open melding op de kaart"); }, 60);
}

/* Even wachten: het kaartvak krijgt pas een grootte nadat het zichtbaar is */
function toonOpKaart(pos){
    toonKaart();
    setTimeout(() => Kaart.naar(pos), 60);
}

function toonMelding(mid){
    zetTab("meldingen");
    const e = document.getElementById("m-" + mid);
    if(!e) return;
    e.scrollIntoView({ block: "nearest" });
    e.classList.remove("flikker");
    void e.offsetWidth;
    e.classList.add("flikker");
}

/* Het slotje: enkel als het open staat, kan een pin van plaats veranderen.
   Het wordt niet bewaard, dus na het openen van de app is het altijd dicht. */
let slotOpen = false;

function zetSlot(open){
    slotOpen = open;
    Kaart.zetLos(open);
    stopPlaatsen();
    const k = $("#slotKnop");
    k.title = open ? "Pins staan los: versleep ze naar de juiste plek. Klik om te vergrendelen." : "Pins staan vast. Klik om ze te kunnen verplaatsen.";
    k.setAttribute("aria-label", "Pins verplaatsen toestaan");
    k.setAttribute("aria-pressed", String(open));
    k.replaceChildren(icoon(open ? "open" : "dicht"));
    teken();
}

/* Lichte of donkere kaart. Beide beelden zijn even groot en liggen precies op elkaar,
   dus de pins blijven op hun plek. Het nieuwe beeld wordt eerst geladen: geen flits. */
const KAART_BEELD = { licht: "img/kaart.jpg", donker: "img/kaartdonker.jpg" };
function zetKaartModus(){
    const donker = !!voorkeur.donkereKaart;
    const k = $("#kaartModus");
    k.title = donker ? "Donkere kaart. Klik voor de lichte kaart." : "Lichte kaart. Klik voor de donkere kaart.";
    k.setAttribute("aria-label", "Donkere kaart");
    k.setAttribute("aria-pressed", String(donker));
    k.replaceChildren(icoon(donker ? "zon" : "maan"));
    const beeld = $("#kaartBeeld"), bron = KAART_BEELD[donker ? "donker" : "licht"];
    if(beeld.getAttribute("src") === bron) return;
    const laad = new Image();
    laad.onload = laad.onerror = () => { if(!!voorkeur.donkereKaart === donker) beeld.src = bron; };
    laad.src = bron;
}

function pinKnop(m){
    const uitleg = slotOpen ? "Pin verplaatsen" : "Pin staat vast. Open eerst het slotje op de kaart.";
    return h("button.icoonKnop" + (slotOpen ? "" : ".vast"), { type: "button", title: uitleg, "aria-label": uitleg,
        onclick: () => slotOpen ? plaatsOpKaart(m) : toast(uitleg) }, icoon(slotOpen ? "verplaats" : "dicht"));
}

/* Verplaatsen vraagt altijd een bevestiging; bij annuleren springt de pin terug */
function vraagPin(mid, pos){
    const m = Bord.melding(bord, mid);
    if(!m) return;
    vraag("Pin verplaatsen?", Bord.kort(m) + " krijgt een nieuwe plek op de kaart. Dit geldt enkel voor deze melding: de postcodes zelf veranderen niet.",
        "Pin verplaatsen", ["zetPin", mid, pos],
        () => { pinsNu = ""; tekenKaart(); });
}

function stopPlaatsen(){
    Kaart.kiesPlek(null);
    $("#kaartHint").hidden = true;
}

function plaatsOpKaart(m){
    toonKaart();
    $("#kaartHint span").textContent = "Klik op de kaart waar " + Bord.kort(m) + " is.";
    $("#kaartHint").hidden = false;
    Kaart.kiesPlek(pos => {
        stopPlaatsen();
        if(plaatsVan(m)) vraagPin(m.id, pos);
        else doe("zetPin", m.id, pos);
    });
}


/* ---------- Het menu rechts: logboek, ploeg toevoegen, beheer ---------- */

/* deel: het id van een stuk, bv. "ladeLog" of "ladeProfiel"; leeg = wat laatst open stond */
function openLade(deel){
    sluitMenu();
    $("#lade").hidden = false;
    $("#ladeKnop").setAttribute("aria-expanded", "true");
    if(deel || !$("#lade details[open]")) $("#" + (deel || "ladeBeheer")).open = true;
    tekenLade();
    tekenProfiel();
    tekenSamen();
    if(deel === "ladePloeg") $("#inmeld").focus();
}
function sluitLade(){
    $("#lade").hidden = true;
    $("#ladeKnop").setAttribute("aria-expanded", "false");
}

function tekenLade(){
    if($("#lade").hidden) return;
    $("#logAantal").textContent = "(" + bord.log.length + ")";
    $("#log").replaceChildren(...(bord.log.length
        ? bord.log.map(l => h("li.log-" + l.soort, null, h("time", null, Bord.uur(l.t)), l.tekst, l.door ? h("span.logDoor", null, l.door) : null))
        : [h("li", null, "Nog niets gebeurd in deze dienst.")]));
    tekenBurgers();
    tekenStatistiek();
    tekenBeheer();
}

/* Beheer > Radio: de sleutel. Hij blijft op deze computer (localStorage), nooit in de code. */
function tekenRadioBeheer(){
    const heeft = Radio.heeftSleutel();
    return [
        h("h3", null, "Radio"),
        h("p.hint", null, heeft
            ? "De radio verbindt vanzelf bij het opstarten. De sleutel blijft enkel op deze computer."
            : "Plak hier één keer de sleutel van BelgiëPD. Daarna verbindt de radio vanzelf bij elk opstarten."),
        h("label.radioSleutel", null, "Radiosleutel",
            h("input", {
                id: "radioSleutel", type: "password", autocomplete: "off", spellcheck: false,
                placeholder: heeft ? "Sleutel ingevuld. Plak een nieuwe om te vervangen" : "Plak hier de sleutel",
                data: { beheer: "radioSleutel", houd: "radioSleutel" },
                onchange: e => {
                    const nieuw = e.target.value.trim();
                    if(!nieuw) return;
                    e.target.value = "";
                    zetRadioAan();
                    Radio.zetSleutel(nieuw);
                    toast("Radiosleutel bewaard");
                    tekenBeheer();
                }
            })),
        heeft ? h("button.breed", {
            type: "button", data: { beheer: "radioWis" },
            onclick: () => { Radio.zetSleutel(""); toast("Radiosleutel gewist"); tekenBeheer(); }
        }, "Radiosleutel wissen") : "",
        radioStand.soort === "fout" && radioStand.uitleg ? h("p.hint.radioFout", null, radioStand.uitleg) : "",
        ...tekenKanalen()
    ];
}

/* Welke radiokanalen op het bord komen. Het bord onthoudt de kanalen die de radio liet zien;
   een nieuw kanaal staat vanzelf aan. */
function tekenKanalen(){
    const lijst = bord.kanalen || [], uit = bord.kanalenUit || [];
    const kan = mag("beheer");
    return [
        h("h4.kanaalTitel", null, "Kanalen op het bord"),
        lijst.length
            ? h("p.hint", null, kan
                ? "Vink een kanaal uit om de ploegen ervan van het bord te houden. Wie op dat kanaal met een melding bezig is, blijft staan. Een nieuw kanaal staat vanzelf aan."
                : "Enkel wie Beheer mag, kan de kanalen kiezen.")
            : h("p.hint", null, "De kanalen verschijnen hier zodra de radio verbonden is."),
        lijst.length ? h("div.kanalen", null, lijst.map(k => {
            const aan = !uit.includes(k.id);
            return h("button.schakelaar" + (k.aantal ? "" : ".kanaalLeeg"), {
                type: "button", role: "switch", "aria-checked": String(aan), disabled: !kan,
                data: { beheer: "kanaal " + k.id },
                title: (aan ? "Uitvinken" : "Aanvinken") + ": " + k.naam,
                onclick: () => doe("zetKanaal", k.id, !aan)
            }, h("span", null, k.naam, h("small", null, k.aantal ? k.aantal + " op de radio" : "niemand")), h("i"));
        })) : "",
        lijst.length > 1 && kan ? h("div.kanaalKnoppen", null,
            h("button", { type: "button", data: { beheer: "kanalenAlle" },
                onclick: () => lijst.filter(k => uit.includes(k.id)).forEach(k => doe("zetKanaal", k.id, true)) }, "Alle aan"),
            h("button", { type: "button", data: { beheer: "kanalenGeen" },
                onclick: () => lijst.filter(k => !uit.includes(k.id)).forEach(k => doe("zetKanaal", k.id, false)) }, "Alle uit")) : ""
    ];
}

/* Wie het meeste meldingen had, staat bovenaan */
function tekenBurgers(){
    const actief = document.activeElement && document.activeElement.dataset.burger;
    const lijst = bord.burgers.slice().sort((a, b) => b.aantal - a.aantal || opNaam(a, b));
    $("#burgerAantal").textContent = "(" + lijst.length + ")";
    $("#burgers").replaceChildren(...(lijst.length ? lijst.map(x => {
        const bij = Bord.open(bord).filter(m => Bord.burgersVan(m).includes(x.naam)).map(m => "#" + m.nr).join(", ");
        const uitleg = x.naam + " had " + aantalMeldingen(x.aantal) + ". Klik om aan te passen.";
        return h("li" + (x.aan ? "" : ".uit"), null,
            h("div", null, h("b", null, x.naam), bij ? h("span", null, "bij " + bij) : null),
            h("button.burgerTelling", { type: "button", title: uitleg, "aria-label": uitleg,
                onclick: e => tellingMenu(e.currentTarget, x.naam, () => (Bord.burger(bord, x.naam) || x).aantal, "zetBurgerAantal") }, String(x.aantal)),
            h("button.schakelaar", { type: "button", role: "switch", "aria-checked": String(x.aan), data: { burger: x.naam },
                title: x.aan ? "Uitzetten" : "Aanzetten", "aria-label": x.naam + " beschikbaar",
                onclick: () => doe("zetBurger", x.naam, !x.aan) }, h("i")),
            h("button.kruis", { type: "button", title: "Verwijderen", "aria-label": x.naam + " verwijderen",
                onclick: () => { if(doe("burgerWeg", x.naam)) toast("Burger " + x.naam + " verwijderd", true); } }, icoon("vuilbak")));
    }) : [h("li.hint", null, "Nog geen burgers toegevoegd.")]));
    if(actief){
        const e = [...$("#burgers").querySelectorAll("[data-burger]")].find(k => k.dataset.burger === actief);
        if(e) e.focus({ preventScroll: true });
    }
}

/* Tekeningetje van een opstelling, zodat je ziet wat je kiest */
function schets(n){
    if(typeof n === "string") return h("i");
    const a = schets(n.a), b = schets(n.b);
    a.style.flexGrow = n.r;
    b.style.flexGrow = 1 - n.r;
    return h("span.schets." + (n.d === "h" ? "hor" : "ver"), null, a, b);
}

function tekenBeheer(){

    const actief = document.activeElement && document.activeElement.dataset.beheer;

    const schakelaar = (naam, aan, wissel) => h("button.schakelaar", {
        type: "button", role: "switch", "aria-checked": String(aan), onclick: wissel, data: { beheer: naam }
    }, h("span", null, naam), h("i"));

    const voorkeurKnop = (naam, sleutel) => schakelaar(naam, voorkeur[sleutel], () => {
        voorkeur[sleutel] = !voorkeur[sleutel];
        bewaarVoorkeur();
        pasThemaToe();
        teken();
    });

    const stand = Indeling.stand();
    const opstelling = (sleutel, naam, uitleg, beeld) => h("button" + (sleutel ? "" : ".auto"), {
        type: "button", title: uitleg, "aria-pressed": String(stand === sleutel), data: { beheer: "indeling " + naam },
        onclick: () => { Indeling.zet(sleutel); tekenBeheer(); }
    }, beeld, h("span", null, naam));

    const gevaar = (naam, titel, tekst, actie) => h("button.gevaar.breed", {
        type: "button", disabled: !mag("beheer"), onclick: () => vraag(titel, tekst, naam, actie)
    }, naam);

    $("#beheer").replaceChildren(
        h("h3", null, "Weergave"),
        voorkeurKnop("Compacte weergave", "compact"),
        voorkeurKnop("Vanzelf compact vanaf " + COMPACT_VANAF + " ploegen", "autoCompact"),
        voorkeurKnop("Lichte weergave", "licht"),
        voorkeurKnop("Groeperen per roepnaam", "perRoepnaam"),
        voorkeurKnop("Spelersnamen", "spelers"),
        voorkeurKnop("Inzetschema", "inzet"),
        ...(innerWidth > 900 ? [
            h("div.indelingKop", null, "Indeling", stand && typeof stand === "object" ? h("span", null, "Eigen") : null),
            h("div.opstellingen", null,
                opstelling(null, "Auto", "Past zich aan je scherm aan", schets(Indeling.OPSTELLINGEN.naast.boom)),
                Object.entries(Indeling.OPSTELLINGEN).map(([sleutel, o]) => opstelling(sleutel, o.naam, o.uitleg, schets(o.boom))))
        ] : []),
        document.fullscreenEnabled ? schakelaar("Volledig scherm", !!document.fullscreenElement, () =>
            (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})) : "",
        h("hr"),
        ...tekenRadioBeheer(),
        h("hr"),
        h("h3", null, "Dienst"),
        h("p.hint", null, "Wist de meldingen, de notities, het logboek en de tellers. De ploegen en burgers blijven staan en de nummering begint opnieuw bij #1."),
        h("button.breed", { type: "button", onclick: () => zetStart(true) }, "Naar het startscherm"),
        gevaar("Nieuwe dienst starten", "Nieuwe dienst starten?", "Alle meldingen, notities, het logboek en de tellers worden gewist. Kopieer eerst je verslag als je het nog nodig hebt.", ["nieuweDienst"]),
        h("hr"),
        h("h3", null, "Opruimen"),
        h("p.hint", null, "Elke knop vraagt eerst om een bevestiging."),
        gevaar("Ploegen verwijderen", "Alle ploegen verwijderen?", "Wie nog op de radio zit, komt vanzelf terug.", ["wisPloegen"]),
        gevaar("Alle meldingen verwijderen", "Alle meldingen verwijderen?", "Open en afgesloten meldingen verdwijnen. Ploegen op een melding worden terug beschikbaar.", ["wisMeldingen"]),
        gevaar("Logboek verwijderen", "Logboek verwijderen?", "Alle regels in het logboek verdwijnen. De meldingen blijven staan.", ["wisLog"])
    );

    /* Met het toetsenbord verder kunnen na een wijziging */
    if(actief){
        const e = [...$("#beheer").querySelectorAll("[data-beheer]")].find(k => k.dataset.beheer === actief);
        if(e) e.focus({ preventScroll: true });
    }
}

/* Licht of donker is van de app; thema en achtergrond zijn van het profiel */
function pasThemaToe(){
    const wortel = document.documentElement, p = ik();
    const a = p ? p.achtergrond : { soort: "geen" };
    const beeld = a.soort === "foto" ? localStorage.getItem(BEELD + p.id) : null;
    wortel.classList.toggle("licht", voorkeur.licht);
    wortel.classList.toggle("metKleur", a.soort === "kleur");
    wortel.classList.toggle("metFoto", !!beeld);
    if(p && p.thema !== "navy") wortel.dataset.thema = p.thema; else delete wortel.dataset.thema;
    wortel.style.setProperty("--eigen", a.kleur || "");
    wortel.style.setProperty("--beeld", /^data:image\/[a-z+]+;base64,[\w+/=]+$/.test(beeld || "") ? "url(" + beeld + ")" : "");
}


/* ---------- Profiel en statistieken ---------- */

const gezicht = p => h("span.gezicht", { "aria-hidden": "true" }, p.foto ? h("img", { src: p.foto, alt: "" }) : p.naam[0].toUpperCase());

function tekenProfielKnop(){
    const p = ik(), k = $("#profielKnop");
    k.hidden = !p;
    deelFoto();
    if(!p) return;
    k.title = "Profiel van " + p.naam;
    k.setAttribute("aria-label", k.title);
    k.replaceChildren(gezicht(p));
}

/* Na elke wijziging aan een profiel */
function profielGewijzigd(){
    bewaarProfielen();
    /* Wisselen tijdens een shift: de klok loopt door */
    if(bord.shift && $("#start").hidden){ bord.shift.wie = profielen.actief; bewaar(); }
    pasThemaToe();
    tekenProfielKnop();
    tekenProfiel();
    tekenLade();
    zetSamenNaam();
}

/* Maakt een profiel, of zegt wat er mis is met de naam. De statistieken lopen meteen. */
function maakProfiel(naam){
    const p = Profiel.maak(profielen, naam);
    if(!p){
        toast(Profiel.naamFout(profielen, naam));
        return null;
    }
    if(bord.shift && $("#start").hidden) Profiel.begin(p, bord, Date.now());
    profielGewijzigd();
    return p;
}

/* Op een gedeeld bord heb je een naam nodig */
function kiesProfiel(pid){
    const p = profielen.lijst.find(x => x.id === pid);
    if(deel && !(p && Profiel.goedeNaam(p.naam))){
        toast(p ? "Deze naam kan je niet gebruiken op een gedeeld bord: kies er een van 3 tot 24 letters of cijfers" : "Je werkt op een gedeeld bord. Stop daar eerst mee via Menu > Deel bord.");
        return false;
    }
    Profiel.kies(profielen, pid);
    profielGewijzigd();
    return true;
}

/* Een foto van de computer, verkleind: zo blijft er plaats in de opslag van de browser */
function kiesFoto(klaar, max, vierkant){
    const veld = h("input", { type: "file", accept: "image/*" });
    veld.onchange = () => {
        if(!veld.files[0]) return;
        const lezer = new FileReader();
        const mis = () => toast("Deze foto kan niet geopend worden. Probeer een jpg of png.");
        lezer.onerror = mis;
        lezer.onload = () => {
            const beeld = new Image();
            beeld.onerror = mis;
            beeld.onload = () => {
                let b = beeld.naturalWidth, l = beeld.naturalHeight;
                if(!b || !l) return mis();
                const kort = Math.min(b, l);
                const x = vierkant ? (b - kort) / 2 : 0, y = vierkant ? (l - kort) / 2 : 0;
                if(vierkant) b = l = kort;
                const schaal = Math.min(1, max / Math.max(b, l));
                const doek = h("canvas", { width: Math.max(1, Math.round(b * schaal)), height: Math.max(1, Math.round(l * schaal)) });
                const c = doek.getContext("2d");
                c.fillStyle = "#182a47";             /* achter een doorzichtige png */
                c.fillRect(0, 0, doek.width, doek.height);
                c.drawImage(beeld, x, y, b, l, 0, 0, doek.width, doek.height);
                klaar(doek.toDataURL("image/jpeg", .8));
            };
            beeld.src = lezer.result;
        };
        lezer.readAsDataURL(veld.files[0]);
    };
    veld.click();
}

function kiesAchtergrond(p){
    kiesFoto(beeld => {
        try{ localStorage.setItem(BEELD + p.id, beeld); }
        catch(e){ return toast("Deze foto past niet meer in de opslag van je browser."); }
        Profiel.wijzig(p, { achtergrond: { soort: "foto" } });
        profielGewijzigd();
    }, 1280);
}

function nieuwProfiel(uitleg){
    return h("form.burgerForm", { onsubmit: e => {
        e.preventDefault();
        if(maakProfiel(e.target.naam.value)) toast("Profiel gemaakt");
    } },
        h("label", null, uitleg, h("input", { name: "naam", autocomplete: "off", maxLength: 24, required: true, placeholder: "Naam" })),
        h("button.hoofd", { type: "submit" }, "Maken"));
}

function tekenProfiel(){

    if($("#lade").hidden) return;
    const p = ik();
    const actief = document.activeElement && document.activeElement.dataset.profiel;
    const knop = (soort, naam, actie, meer) => h("button" + soort, Object.assign({ type: "button", onclick: actie, data: { profiel: naam } }, meer), naam);

    const anderen = profielen.lijst.filter(x => x !== p).sort(opNaam);
    const keuze = anderen.length ? [
        h("h3", null, p ? "Wisselen naar" : "Kies je profiel"),
        h("div.profielLijst", null, anderen.map(x => h("button", { type: "button", onclick: () => kiesProfiel(x.id) }, gezicht(x), h("span", null, x.naam))))
    ] : [];

    if(!p){
        $("#profiel").replaceChildren(
            h("p.hint", null, "Kies een naam. Dan werken je statistieken en het delen van je bord vanzelf, en kan je een eigen foto en kleuren instellen. Het is niet verplicht."),
            ...keuze,
            nieuwProfiel(anderen.length ? "Nieuw profiel" : "Je naam"));
        return;
    }

    const a = p.achtergrond;
    const zet = w => { Profiel.wijzig(p, w); profielGewijzigd(); };
    const soort = (id, naam, actie) => knop("", naam, actie || (() => zet({ achtergrond: { soort: id } })), { "aria-pressed": String(a.soort === id) });

    $("#profiel").replaceChildren(
        h("div.profielKop", null, gezicht(p),
            h("div", null, h("strong", null, p.naam), h("span.hint", null, p.discord ? "Discord: " + p.discord : "")),
            knop("", p.foto ? "Andere foto" : "Foto kiezen", () => kiesFoto(foto => zet({ foto }), 160, true)),
            p.foto ? h("button.icoonKnop", { type: "button", title: "Foto verwijderen", "aria-label": "Foto verwijderen", onclick: () => zet({ foto: "" }) }, icoon("vuilbak")) : null),
        /* Niet alles hertekenen: anders ben je het volgende veld kwijt als je Tab gebruikt */
        h("label", null, "Naam", h("input", { value: p.naam, maxLength: 24, autocomplete: "off", spellcheck: false, onchange: e => {
            if(!Profiel.hernoem(profielen, p, e.target.value)) toast(Profiel.naamFout(profielen, e.target.value, p));
            e.target.value = p.naam;
            $("#profiel .profielKop strong").textContent = p.naam;
            bewaarProfielen();
            tekenProfielKnop();
            tekenStatistiek();
            zetSamenNaam();
        } })),
        h("p.hint", null, "Met deze naam kunnen andere TO's je uitnodigen op hun bord."),
        h("label", null, "Discord-naam (mag leeg blijven)", h("input", { value: p.discord, maxLength: 38, autocomplete: "off", spellcheck: false, placeholder: "bv. tom.peeters", onchange: e => {
            Profiel.wijzig(p, { discord: e.target.value });
            e.target.value = p.discord;
            $("#profiel .profielKop .hint").textContent = p.discord ? "Discord: " + p.discord : "";
            bewaarProfielen();
        } })),
        h("hr"),
        h("h3", null, "Kleurthema"),
        h("div.themas", null, Profiel.THEMAS.map(t => h("button.staal", {
            type: "button", "aria-pressed": String(p.thema === t.id), data: { thema: t.id, profiel: t.naam }, onclick: () => zet({ thema: t.id })
        }, h("i"), t.naam))),
        h("h3", null, "Achtergrond"),
        h("div.achtergronden", null,
            soort("geen", "Van het thema"),
            soort("kleur", "Eigen kleur"),
            soort("foto", "Eigen foto", localStorage.getItem(BEELD + p.id) ? null : () => kiesAchtergrond(p))),
        a.soort === "kleur" ? h("label.kleurKeuze", null, "Kleur", h("input", { type: "color", value: a.kleur, data: { profiel: "kleur" },
            oninput: e => { Profiel.wijzig(p, { achtergrond: { kleur: e.target.value } }); pasThemaToe(); },
            onchange: bewaarProfielen })) : "",
        a.soort === "kleur" ? h("p.hint", null, "De app maakt je kleur donkerder of lichter waar nodig, zodat alles leesbaar blijft.") : "",
        a.soort === "foto" ? knop("", "Andere achtergrond kiezen", () => kiesAchtergrond(p)) : "",
        h("hr"),
        ...keuze,
        nieuwProfiel("Nog een profiel maken"),
        knop(".breed", "Verder zonder naam", () => kiesProfiel(null)),
        knop(".gevaar.breed", "Profiel verwijderen", () => {
            vraag("Profiel " + p.naam + " verwijderen?", "Je naam, foto, achtergrond en statistieken zijn dan weg, en je deelt geen bord meer. Dit kan je niet ongedaan maken. Je eigen bord blijft staan.", "Profiel verwijderen");
            vraagActie = async () => {
                Profiel.verwijder(profielen, p.id);
                localStorage.removeItem(BEELD + p.id);
                if(samenKlaar) await vergeetSamen();
                profielGewijzigd();
                toast("Profiel verwijderd");
            };
        })
    );

    if(actief){
        const e = [...$("#profiel").querySelectorAll("[data-profiel]")].find(k => k.dataset.profiel === actief);
        if(e) e.focus({ preventScroll: true });
    }
}

/* ---------- Samenwerken op een gedeeld bord ----------
   De app van de eigenaar heeft het echte bord, zie samen.js. Een eigen actie tonen we meteen
   en sturen we op; daarna komt het echte bord terug. deel = { id, klaar, info, radio, undo, laatste, wacht, rev }
     klaar    er is verbinding en het bord is binnen
     laatste  het laatste echte bord, wacht = aantal acties onderweg
   eigenBord = je eigen bord, zolang je op dat van iemand anders werkt. */

const mag = r => !deel || !!deel.klaar && (!deel.info.rechten || deel.info.rechten.includes(r));
const eigenDeel = () => account && account.borden.find(b => b.eigen);

/* Vraagt iets aan samen.js; een fout komt als melding op het scherm en geeft null */
async function vraagSamen(naam, data){
    try{ return await Samen.vraag(naam, data); }
    catch(e){
        toast(e.message);
        return null;
    }
}

async function stuurActie(pad, data, undo){
    const d = deel;
    d.wacht++;
    const u = await vraagSamen(pad, data);
    d.wacht--;
    if(u) d.rev = u.rev;
    if(u && undo) d.undoVan = u.rev;
    if(d === deel) pasBordToe();
}

/* Zet het echte bord op het scherm, behalve als er nog eigen acties onderweg zijn */
function pasBordToe(){
    const l = deel.laatste;
    if(deel.wacht || !l || l.rev < deel.rev) return;
    const nieuw = Bord.lees(JSON.stringify(l.bord));
    if(!nieuw) return;
    nieuw.shift = bord.shift;
    if(l.rev === deel.undoVan && profielen.lijst.length) Profiel.ongedaan(profielen, Profiel.merk(bord), nieuw);
    if(bord.shift) Profiel.verhuis(ik(), bord, nieuw, Date.now());
    bord = nieuw;
    Bord.telShift(bord);
    deel.radio = l.radio;
    deel.undo = l.undo;
    radioStand = l.radio === "ok" ? radioOk() : l.radio === "fout" ? { soort: "fout", tekst: "Radio onbereikbaar" } : { soort: "wacht", tekst: "Radio verbinden…" };
    const eerste = !deel.klaar;
    deel.klaar = !!deel.info;
    bewaar();
    bewaarProfielen();
    if(eerste){ zetSlot(false); if(!$("#start").hidden) tekenStart(); }
    teken();
}

/* Van het bord van iemand anders terug naar je eigen bord; je shift loopt door */
function pakEigenBord(){
    if(!eigenBord) return;
    eigenBord.shift = bord.shift;
    if(bord.shift) Profiel.verhuis(ik(), bord, eigenBord, Date.now());
    bord = eigenBord;
    eigenBord = null;
}

/* Een gedeeld bord openen; eigen = is het mijn bord? */
function openDeel(id, eigen){
    if(eigen) pakEigenBord();
    else if(!eigenBord) eigenBord = bord;
    deel = { id, klaar: false, info: null, radio: "wacht", undo: null, laatste: null, wacht: 0, rev: 0 };
    vorige = [];
    localStorage.setItem(GEDEELD, JSON.stringify({ id, eigen }));
    Radio.stop();
    luister();
    teken();
    tekenSamen();
}

/* Terug naar je eigen bord */
function sluitDeel(tekst){
    if(!deel) return;
    pakEigenBord();
    deel = null;
    vorige = [];
    localStorage.removeItem(GEDEELD);
    bewaar();
    bewaarProfielen();
    if(voorkeur.radio) startRadio();
    /* Deelde je intussen je eigen bord, dan ga je daar terug naartoe */
    const mijn = eigenDeel();
    if(mijn) openDeel(mijn.id, true); else if(account) luister();
    if(!$("#start").hidden) tekenStart();
    teken();
    tekenSamen();
    if(tekst) toast(tekst);
}

function luister(){
    Samen.live(deel && deel.id, {
        open(){ if(deel) deel.rev = 0; },
        dicht(){
            if(!deel || !deel.klaar) return;
            deel.klaar = false;
            deel.laatste = null;
            teken();
        },
        ik(data){
            if(data.bezet && !(account && account.bezet)) toast("Iemand anders heet ook " + data.naam + ". Kies een andere naam om uitgenodigd te kunnen worden.");
            account = data;
            tekenUitnodigingen();
            tekenSamen();
            tekenBalk();
        },
        info(data){
            if(!deel || deel.id !== data.id) return;
            const rechten = deel.info && JSON.stringify(deel.info.rechten);
            deel.info = data;
            tekenSamen();
            /* Andere rechten: andere knoppen */
            if(deel.klaar && JSON.stringify(data.rechten) !== rechten) teken(); else tekenBalk();
        },
        bord(data){
            if(!deel || deel.id !== data.id) return;
            deel.laatste = data;
            pasBordToe();
        },
        weg(data){
            if(!deel || deel.id !== data.id) return;
            const van = "bord" + (data.van ? " van " + data.van : "");
            if(account) account.borden = account.borden.filter(b => b.id !== data.id);
            sluitDeel({ zelf: "", verwijderd: "Je werkt niet meer mee op het " + van, vol: "Er werken al te veel mensen op het " + van }[data.reden] ?? "Het " + van + " wordt niet meer gedeeld");
        }
    });
}

/* ---------- Samenwerken: je naam, uitnodigen en link ---------- */

let samenKlaar = false;            /* een tweede venster wacht tot het eerste sluit, zie samen.js */
let samenNaam = null, samenBezig = null;       /* de laatst doorgegeven naam, en of dat klaar is */
const NIET_KLAAR = "Het delen wordt klaargezet. Blijft dit staan, dan is de app nog open in een ander venster: deel je bord daar.";
const deelNaam = () => ik() && Profiel.goedeNaam(ik().naam) ? ik().naam : "";

/* Je naam op een gedeeld bord volgt altijd je profiel */
function zetSamenNaam(){
    const naam = deelNaam();
    if(!samenKlaar || naam === samenNaam) return samenBezig;
    samenNaam = naam;
    return samenBezig = (async () => {
        /* Verwijderd in een ander venster */
        if(!naam && deel) return vergeetSamen();
        const u = await vraagSamen("naam", { naam });
        if(naam !== samenNaam) return;         /* intussen alweer een andere */
        if(naam && !u){ samenNaam = null; return; }
        const had = account;
        account = u;
        if(account && !had) luister();
        tekenUitnodigingen();
        tekenSamen();
    })();
}

/* Het profiel is weg: niets meer delen */
async function vergeetSamen(){
    samenNaam = "";
    await vraagSamen("vergeet");
    account = null;
    sluitDeel();
    tekenUitnodigingen();
    tekenSamen();
}

/* na() wordt uitgevoerd zodra je een naam hebt */
function naamFormulier(na){
    const p = ik();
    return h("form.naamForm", { onsubmit: async e => {
        e.preventDefault();
        const naam = e.target.naam.value, al = Profiel.metNaam(profielen, naam);
        if(p){
            if(!Profiel.hernoem(profielen, p, naam)) return toast(Profiel.naamFout(profielen, naam, p));
            profielGewijzigd();
        }else if(al && Profiel.goedeNaam(al.naam)) kiesProfiel(al.id);
        else if(!maakProfiel(naam)) return;
        await zetSamenNaam();
        if(na) na(); else toast("Je naam is nu " + ik().naam);
    } },
        h("label", null, "Je naam", h("input", { name: "naam", value: p ? p.naam : "", maxLength: 24, required: true, autocomplete: "off", spellcheck: false })),
        h("p.hint", null, p ? "Om te delen heb je een naam van 3 tot 24 letters of cijfers nodig." : "Met deze naam kunnen anderen je uitnodigen. Je statistieken worden dan ook bijgehouden. Een wachtwoord is niet nodig."),
        h("button.hoofd", { type: "submit" }, "Verder"));
}

/* Voert iets uit, maar vraagt eerst een naam als je er nog geen hebt */
async function metNaam(uitleg, actie){
    if(deelNaam()) await zetSamenNaam();
    if(account) return actie();
    if(deelNaam()) return toast(NIET_KLAAR);
    const v = $("#naamVenster");
    v.querySelector(".hint").textContent = uitleg;
    v.querySelector("div").replaceChildren(naamFormulier(() => { v.close(); if(account) actie(); else toast(NIET_KLAAR); }));
    v.showModal();
}

const rechtenLijst = gekozen => h("fieldset.rechten", null, h("legend", null, "Wat mag deze persoon doen?"),
    Acties.RECHTEN.map(r => h("label", null, h("input", { type: "checkbox", name: "recht", value: r.id, checked: gekozen ? gekozen.includes(r.id) : r.aan }), r.naam)),
    h("p.hint", null, "Vink je niets aan, dan kan de persoon enkel meekijken."));

/* Het venster Deel bord; lid = de rechten van iemand aanpassen */
function openDeelVenster(lid){
    const f = $("#deelForm");
    let soort = lid ? "lid" : "naam";
    const rechten = rechtenLijst(lid && lid.rechten);
    const teken = () => {
        const naam = f.naam && f.naam.value || "";
        f.replaceChildren(
            h("h2", null, lid ? "Rechten van " + lid.naam : "Deel bord"),
            lid ? "" : h("div.deelSoort", null, [["naam", "profiel", "Naam", "Van zijn of haar profiel"], ["link", "link", "Link", "Werkt voor iedereen"]].map(([id, beeld, titel, uitleg]) =>
                h("button", { type: "button", "aria-pressed": String(soort === id), onclick: () => { soort = id; teken(); } }, icoon(beeld), h("b", null, titel), h("small", null, uitleg)))),
            soort === "naam" ? h("label", null, "Naam van de andere TO", h("input", { name: "naam", value: naam, maxLength: 24, required: true, autocomplete: "off", spellcheck: false })) : "",
            soort === "link" ? h("p.hint", null, "Iedereen met deze link kan meewerken met de rechten hieronder. Stuur ze dus enkel naar wie je vertrouwt. Een nieuwe link maakt de vorige ongeldig.") : "",
            rechten,
            h("div.knoppen", null, h("button", { type: "button", onclick: () => $("#deelVenster").close() }, "Annuleren"),
                h("button.hoofd", { type: "submit" }, lid ? "Bewaren" : soort === "naam" ? "Uitnodigen" : "Link maken")));
        if(f.naam) f.naam.focus();
    };
    f.onsubmit = async e => {
        e.preventDefault();
        const knop = f.querySelector("[type=submit]"), keuze = [...f.querySelectorAll("[name=recht]:checked")].map(i => i.value);
        const naam = f.naam && f.naam.value;
        knop.disabled = true;
        let u = null;
        if(lid) u = await vraagSamen("rechten", { id: lid.id, rechten: keuze });
        else if(await beginDelen()) u = soort === "naam" ? await vraagSamen("uitnodigen", { naam, rechten: keuze }) : await vraagSamen("link", { rechten: keuze });
        knop.disabled = false;
        if(!u) return;
        $("#deelVenster").close();
        if(soort === "naam") toast(u.naam + " krijgt je uitnodiging zodra zijn of haar app open is");
        if(soort === "link"){ openLade("ladeSamen"); toast("Gelukt. Je kan ze nu kopiëren."); }
    };
    teken();
    $("#deelVenster").showModal();
}

/* Begin je eigen bord te delen, als dat nog niet zo was */
async function beginDelen(){
    if(deel && deel.info && deel.info.eigen) return true;
    const u = await vraagSamen("deel", { inhoud: eigenBord || bord, radio: voorkeur.radio });
    if(u) openDeel(u.id, true);
    return !!u;
}

async function doeMee(wat){
    const u = await vraagSamen("mee", wat);
    if(!u) return;
    if(wat.code) vergeetLink();
    if(!deel || deel.id !== u.id) openDeel(u.id, u.eigen);
    /* Vanaf het startscherm meteen in dienst */
    if(!$("#start").hidden){ startShift(); naarBord(); }
    sluitLade();
}

/* Je profielfoto, klein, voor wie met jou op een bord werkt */
let gedeeldeFoto = "";
function deelFoto(){
    const foto = ik() && ik().foto || "";
    if(!Samen.kan || foto === gedeeldeFoto) return;
    gedeeldeFoto = foto;
    if(!foto) return vraagSamen("foto", { foto: "" });
    const beeld = new Image();
    beeld.onload = () => {
        if(foto !== gedeeldeFoto) return;          /* intussen alweer een andere */
        const doek = h("canvas", { width: 80, height: 80 });
        doek.getContext("2d").drawImage(beeld, 0, 0, 80, 80);
        vraagSamen("foto", { foto: doek.toDataURL("image/jpeg", .8) });
    };
    beeld.src = foto;
}

/* In de bovenbalk: van wie het bord is, en de foto's van iedereen die nu online is */
const GEZICHTEN_MAX = 5;
let gezichtenNu = "";
function tekenDeelKnop(){
    const k = $("#deelKnop");
    k.hidden = !deel;
    if(!deel) return;
    const leden = deel.klaar ? deel.info.leden.filter(l => l.online) : [];
    k.dataset.stand = deel.klaar ? "ok" : "wacht";
    k.title = deel.klaar ? (deel.info.eigen ? "Je deelt je bord" : "Bord van " + deel.info.van) + ". Nu online: " + leden.map(l => l.naam).join(", ") : "Verbinden met het gedeelde bord";
    k.querySelector("span").textContent = !deel.klaar ? "Verbinden…" : deel.info.eigen ? "Gedeeld" : "Bord van " + deel.info.van;
    /* Enkel hertekenen als er iets wijzigt, anders knipperen de foto's */
    const nu = JSON.stringify(leden.map(l => [l.naam, l.foto]));
    if(nu === gezichtenNu) return;
    gezichtenNu = nu;
    const past = leden.length > GEZICHTEN_MAX ? GEZICHTEN_MAX - 1 : leden.length;
    k.querySelector(".gezichten").replaceChildren(...leden.slice(0, past).map(l => {
        const g = gezicht(l);
        g.title = l.naam + (l.eigenaar ? " (eigenaar)" : "");
        return g;
    }), leden.length > past ? h("span.gezicht.meer", { title: leden.slice(past).map(l => l.naam).join(", ") }, "+" + (leden.length - past)) : "");
}

const isApp = () => matchMedia("(display-mode: standalone)").matches;

function tekenSamen(){

    if($("#lade").hidden) return;
    const vak = $("#samen");
    if(!Samen.kan) return vak.replaceChildren(h("p.hint", null, "Deze browser kan niet samenwerken. Gebruik een recente versie van Edge, Chrome of Firefox."));
    if(!account){
        if(deelNaam()) return vak.replaceChildren(h("p.hint", null, NIET_KLAAR));
        /* Niet hertekenen terwijl iemand aan het typen is */
        if(!vak.querySelector(".naamForm")) vak.replaceChildren(
            h("p.hint", null, "Werk met een andere TO op hetzelfde bord. Kies eerst een naam, zodat jullie elkaar kunnen vinden."),
            naamFormulier());
        return;
    }

    const info = deel && deel.info, knop = (tekst, actie, klasse) => h("button" + (klasse || ""), { type: "button", onclick: actie }, tekst);
    const code = info && info.link ? info.link.code : "", adres = code && (Samen.linkVan(code) || code), naam = adres === code ? "Code" : "Link";
    const andere = account.borden.filter(b => !deel || b.id !== deel.id);
    const rij = l => h("li", null,
        h("i" + (l.online ? ".online" : ""), { title: l.online ? "Online" : "Niet online" }),
        h("div", null, h("b", null, l.naam), h("span", null, l.eigenaar ? "Eigenaar" : l.wacht ? "Uitgenodigd" : !l.rechten ? "Werkt mee" : l.rechten.length ? l.rechten.length + " van " + Acties.RECHTEN.length + " rechten" : "Kijkt enkel mee")),
        info.eigen && !l.eigenaar ? [
            h("button.icoonKnop", { type: "button", title: "Rechten aanpassen", "aria-label": "Rechten van " + l.naam + " aanpassen", onclick: () => openDeelVenster(l) }, icoon("potlood")),
            h("button.icoonKnop", { type: "button", title: "Van je bord halen", "aria-label": l.naam + " van je bord halen", onclick: () => vraagSamen("lidweg", { id: l.id }) }, icoon("kruis"))] : null);

    vak.replaceChildren(...[
        deel && !info ? h("p.hint", null, "Verbinden met het gedeelde bord. Dat lukt enkel als de eigenaar zijn of haar app open heeft.") : null,
        info ? h("h3", null, info.eigen ? "Je deelt je bord" : "Bord van " + info.van) : null,
        info ? h("ul.leden", null, info.leden.map(rij)) : null,
        info && !info.eigen ? h("p.hint", null, info.rechten.length ? "Jij mag: " + Acties.RECHTEN.filter(r => info.rechten.includes(r.id)).map(r => r.naam.toLowerCase()).join(", ") + "." : "Je kan enkel meekijken.") : null,
        adres ? h("div.deelLink", null, h("label", null, naam + " om mee te werken", h("input", { value: adres, readOnly: true, onfocus: e => e.target.select() })),
            adres === code ? h("p.hint", null, "De ander vult deze code in bij Menu > Deel bord.") : null,
            h("div.knoppen", null, knop(naam + " intrekken", () => vraagSamen("link")),
                knop(naam + " kopiëren", async () => {
                    try{ await navigator.clipboard.writeText(adres); toast(naam + " gekopieerd"); }catch(e){ toast("Kopiëren mislukt. Selecteer de tekst en druk op Ctrl+C."); }
                }, ".hoofd"))) : null,
        !deel ? h("p.hint", null, "Nodig iemand uit met zijn of haar naam, of stuur een link. Je kiest zelf wat die persoon mag doen.") : null,
        !deel && !eigenDeel() || info && info.eigen ? knop(deel ? "Nog iemand toevoegen" : "Deel bord", () => openDeelVenster(), deel ? ".breed" : ".hoofd.breed") : null,
        info && info.eigen ? h("p.hint", null, "Hou je app open zolang jullie samenwerken. Sluit je ze, dan kunnen de anderen niets wijzigen tot je terug bent.") : null,
        info && info.eigen ? knop("Stoppen met delen", () => vraagVrij("Stoppen met delen?", "De anderen kunnen dan niet meer op je bord. Jij werkt gewoon verder met alles wat erop staat.", "Stoppen met delen", () => vraagSamen("stop")), ".gevaar.breed") : null,
        deel && !(info && info.eigen) ? knop("Dit bord verlaten", async () => {
            const id = deel.id;
            await vraagSamen("verlaat", { bord: id });
            if(deel && deel.id === id) sluitDeel();
        }, ".breed") : null,
        andere.length ? [h("h3", null, "Andere borden"), andere.map(b => knop(b.eigen ? "Je eigen bord" : "Bord van " + b.van, () => openDeel(b.id, b.eigen), ".breed"))] : null,
        h("form.burgerForm", { onsubmit: e => { e.preventDefault(); openCode(e.target.code.value); } },
            h("label", null, "Link of code gekregen?", h("input", { name: "code", autocomplete: "off", spellcheck: false, required: true, placeholder: "Plak ze hier" })),
            h("button", { type: "submit" }, "Openen")),
        h("hr"),
        h("div.naamRij", null, h("span", null, "Je naam: ", h("b", null, account.naam)), knop("Wijzigen", () => openLade("ladeProfiel"), ".tekstKnop")),
        account.bezet ? h("p.hint", null, "Iemand anders heet ook zo. Anderen kunnen je pas uitnodigen als je een andere naam kiest. Met een link of code lukt het wel.") : null
    ].flat(2).filter(Boolean));
}

/* Zoals vraag(), maar voor iets dat niet met het bord te maken heeft */
function vraagVrij(titel, tekst, knop, actie){
    vraag(titel, tekst, knop);
    vraagActie = actie;
}

/* ---------- Samenwerken: kaartjes rechtsboven ---------- */

let link = null;                   /* { code, van } van de link waarmee de app geopend is */
let installeer = null;             /* de browser kan de app installeren */
let appGeprobeerd = false;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); installeer = e; tekenUitnodigingen(); });

function vergeetLink(){
    link = null;
    appGeprobeerd = false;
    tekenUitnodigingen();
}

/* De link is .../#deel=CODE. De geïnstalleerde app krijgt ze als ?deel=web+tominicad:CODE */
async function leesLink(){
    const code = Samen.codeUit(new URLSearchParams(location.search).get("deel") || location.hash.slice(1));
    if(!code) return;
    history.replaceState(null, "", location.pathname);
    link = { code, van: "", fout: "" };
    tekenUitnodigingen();
    zoekLink();
}
async function zoekLink(){
    const l = link;
    l.fout = "";
    tekenUitnodigingen();
    try{ l.van = (await Samen.vraag("linkinfo", { code: l.code })).van; }catch(e){ l.fout = e.message; }
    tekenUitnodigingen();
}
/* Een link of code die met de hand geplakt is */
async function openCode(tekst){
    const code = Samen.codeUit(tekst);
    if(!code) return toast("Dit is geen goede link of code");
    toast("Even zoeken wie dit bord deelt…");
    await doeMee({ code });
}
addEventListener("hashchange", leesLink);

function tekenUitnodigingen(){
    const kaartje = (van, uitleg, ...knoppen) => h("div.uitnodiging", null, h("b", null, van ? van + " deelt een bord met je" : "Gedeeld bord"), h("p", null, uitleg), h("div.knoppen", null, knoppen));
    const knop = (tekst, actie, klasse) => h("button" + (klasse || ""), { type: "button", onclick: actie }, tekst);
    const mee = () => metNaam("Om mee te werken op het bord van " + link.van + " heb je een naam nodig.", () => doeMee({ code: link.code }));
    const lijst = [];
    if(link && !link.van) lijst.push(link.fout
        ? kaartje("", link.fout, knop("Sluiten", vergeetLink), knop("Opnieuw proberen", zoekLink, ".hoofd"))
        : kaartje("", "Even zoeken wie dit bord deelt…"));
    else if(link) lijst.push(isApp()
        ? kaartje(link.van, "Wil je het bord openen?", knop("Niet nu", vergeetLink), knop("Bord openen", mee, ".hoofd"))
        : kaartje(link.van, appGeprobeerd ? "Ging de app niet open? Dan staat ze nog niet op dit toestel." + (installeer ? "" : " Je kan gewoon verder in de browser.") : "Waar wil je het bord openen?",
            appGeprobeerd && installeer ? knop("App installeren", async () => { const i = installeer; installeer = null; await i.prompt(); tekenUitnodigingen(); })
                : knop("App openen", () => { appGeprobeerd = true; location.href = "web+tominicad:" + link.code; setTimeout(tekenUitnodigingen, 1500); }),
            knop("Verder in de browser", mee, ".hoofd")));
    if(account) account.uitnodigingen.forEach(u => lijst.push(kaartje(u.van, "Wil je samen op dit bord werken?",
        knop("Weigeren", () => vraagSamen("verlaat", { bord: u.bord })), knop("Bord openen", () => doeMee({ bord: u.bord }), ".hoofd"))));
    $("#uitnodigingen").replaceChildren(...lijst);
}

/* Bij het openen van de app: het delen klaarzetten en een gedeeld bord van vorige keer weer oppakken */
async function startSamen(){
    deelFoto();
    account = await Samen.start(() => samenNaam = deelNaam());
    samenKlaar = true;
    if(account) luister(); else if(deel) sluitDeel();
    leesLink();
    tekenUitnodigingen();
    tekenSamen();
    zetSamenNaam();                /* gewijzigd terwijl we bezig waren */
}

/* Vroeger hadden een account (om te delen) en een profiel elk hun eigen naam */
function voegAccountSamen(){
    let a = null;
    try{ a = JSON.parse(localStorage.getItem("toMinicad.account")); }catch(e){}
    if(!a || !a.naam || a.profiel) return;
    Profiel.voegSamen(profielen, a.naam);
    bewaarProfielen();
    if(!ik()) return;
    if(bord.shift && !bord.shift.wie) bord.shift.wie = profielen.actief;
    if(!Profiel.zelfde(ik().naam, a.naam)) toast("Je account en je profiel zijn nu één. Op een gedeeld bord heet je voortaan ook " + ik().naam + ".");
}

/* Stond er een gedeeld bord open? Dan meteen wachten op dat bord, niet eerst je eigen bord tonen */
function herstelDeel(){
    let g = null;
    try{ g = JSON.parse(localStorage.getItem(GEDEELD)); }catch(e){}
    if(!Samen.kan || !g || typeof g.id !== "string") return;
    if(!g.eigen){
        eigenBord = bord;
        bord = Bord.nieuwBord();
        bord.start = eigenBord.start;
        bord.shift = eigenBord.shift;
    }
    deel = { id: g.id, klaar: false, info: null, radio: "wacht", undo: null, laatste: null, wacht: 0, rev: 0 };
}


/* ---------- Startscherm ---------- */

/* Binnen hetzelfde venster onthouden: na herladen ben je nog in dienst */
const IN_DIENST = "toMinicad.inDienst";
let startMet = false;              /* met of zonder profiel */
let startAnder = false;            /* de lijst met andere profielen staat open */
let startNieuw = false;            /* het veld voor een nieuw profiel staat open */
let startLeeg = false;             /* eerst een nieuwe dienst, met een leeg bord */

function zetStart(open){
    $("#start").hidden = !open;
    document.querySelectorAll(".balk, .tabs, #scherm").forEach(e => { e.inert = open; });
    try{ if(open) sessionStorage.removeItem(IN_DIENST); else sessionStorage.setItem(IN_DIENST, "1"); }catch(e){}
    if(!open) return;
    sluitMenu();
    sluitLade();
    stopPlaatsen();
    startMet = standaardMet();
    startAnder = startNieuw = false;
    /* Na een beëindigde shift zonder open meldingen begin je normaal met een leeg bord */
    startLeeg = !deel && !bord.shift && !Bord.open(bord).length;
    tekenStart();
    ($("#startNaam") || $("#startForm [type=submit]")).focus();
}
/* Wie nog geen naam heeft, stellen we er een voor */
const standaardMet = () => !!ik() || !profielen.lijst.length;

function tekenStart(){

    const vorig = Profiel.laatst(profielen);
    const kies = (met, pid) => {
        if(!kiesProfiel(pid)) return;
        startMet = met;
        startAnder = startNieuw = false;
        tekenStart();
    };
    const optie = (met, beeld, naam, uitleg) => h("button", {
        type: "button", "aria-pressed": String(startMet === met && !startNieuw), onclick: () => kies(met, met && vorig ? vorig.id : null)
    }, beeld, h("b", null, naam), h("small", null, uitleg));

    const n = bord.meldingen.length;

    $("#startKeuze").replaceChildren(
        h("div.startSoort", null,
            vorig ? optie(true, gezicht(vorig), vorig.naam, "Laatst gebruikt") : optie(true, icoon("profiel"), "Met een naam", "Statistieken en delen"),
            deel ? "" : optie(false, icoon("kruis"), "Zonder naam", "Meteen beginnen")),
        vorig ? h("button.startAnder", { type: "button", "aria-expanded": String(startAnder), onclick: () => {
            startAnder = !startAnder;
            startNieuw = false;
            tekenStart();
            $(".startAnder").focus();
        } }, "Ander profiel") : "",
        startAnder ? h("div.profielLijst", null,
            profielen.lijst.filter(x => x !== vorig).sort(opNaam).map(x => h("button", { type: "button", onclick: () => kies(true, x.id) }, gezicht(x), h("span", null, x.naam))),
            h("button.nieuw", { type: "button", "aria-pressed": String(startNieuw), onclick: () => {
                startMet = startNieuw = true;
                tekenStart();
                $("#startNaam").focus();
            } }, icoon("plus"), "Nieuw profiel")) : "",
        startMet && (!vorig || startNieuw) ? h("label", null, "Je naam", h("input", { id: "startNaam", maxLength: 24, autocomplete: "off", spellcheck: false, required: true })) : "",
        deel ? h("p.hint", null, !deel.klaar ? "Je gedeelde bord wordt geopend." : deel.info.eigen ? "Je gedeelde bord staat klaar." : "Je werkt verder op het bord van " + deel.info.van + ".")
        : n ? h("button.schakelaar", { type: "button", role: "switch", "aria-checked": String(startLeeg), onclick: e => {
            startLeeg = !startLeeg;
            e.currentTarget.setAttribute("aria-checked", String(startLeeg));
        } }, h("span", null, "Begin met een leeg bord", h("small", null,
            "Er " + (n === 1 ? "staat nog 1 melding" : "staan nog " + n + " meldingen") + " op, gestart op "
            + new Date(bord.start).toLocaleDateString("nl-BE", { day: "numeric", month: "long" }) + " om " + Bord.uur(bord.start))), h("i")) : ""
    );
}

function startShift(){
    Bord.beginShift(bord, profielen.actief, Date.now(), +localStorage.getItem(GEZIEN));
    Bord.telShift(bord);
    bewaar();
    tekenBalk();
}

$("#startForm").addEventListener("submit", e => {
    e.preventDefault();
    const veld = $("#startNaam");
    if(veld && !maakProfiel(veld.value)) return veld.focus();
    startShift();
    if(startLeeg) doe("nieuweDienst");
    naarBord();
    toast(ik() ? "Goede dienst, " + ik().naam + "!" : "Goede dienst!", startLeeg);
});
function naarBord(){
    if(ik()){ Profiel.begin(ik(), bord, Date.now()); bewaarProfielen(); }
    zetStart(false);
}

const uren = ms => { const m = Math.floor(ms / 60000); return Math.floor(m / 60) + "u" + String(m % 60).padStart(2, "0"); };
const getal = (n, komma) => n.toLocaleString("nl-BE", { maximumFractionDigits: komma || 0 });

const tegel = (waarde, naam, extra) => h("div", null, h("dt", null, naam), h("dd", null, waarde, extra ? h("small", null, extra) : null));

/* ---------- Dienst beëindigen ---------- */

$("#eindKnop").onclick = () => {
    const s = Bord.samenvatting(bord, Date.now());
    if(!s) return;
    const p = ik();
    const keer = x => x.naam + " (" + x.aantal + "×)";
    $("#eindForm h2").textContent = p ? "Je shift, " + p.naam : "Je shift";
    $("#eindCijfers").replaceChildren(
        h("p.hint", null, "Van " + Bord.uur(s.begin) + " tot " + Bord.uur(Date.now())),
        h("dl.cijfers", null,
            tegel(uren(s.ms), "Duur van je shift"),
            tegel(getal(s.meldingen), s.meldingen === 1 ? "Melding" : "Meldingen"),
            tegel(getal(s.ploegen), "Meeste ploegen tegelijk"),
            tegel(getal(s.open), "Meeste meldingen tegelijk open"),
            s.gemiddeld !== null ? tegel(getal(s.gemiddeld / 60000) + " min", "Gemiddelde duur van een melding") : null),
        s.ploeg && s.ploeg.aantal > 1 ? h("p", null, "Meest ingezet: ", h("b", null, keer(s.ploeg))) : "",
        s.melding && s.melding.aantal > 1 ? h("p", null, "Vaakste melding: ", h("b", null, keer(s.melding))) : "",
        s.nogOpen ? h("p.eindOpen", null, s.nogOpen === 1 ? "Er staat nog 1 melding open. Ze blijft op het bord staan." : "Er staan nog " + s.nogOpen + " meldingen open. Ze blijven op het bord staan.") : "");
    $("#eindVenster").showModal();
    $("#eindForm [type=submit]").focus();
};
$("#eindForm").addEventListener("submit", () => {
    if(ik()){ Profiel.eindig(ik(), bord, Date.now()); bewaarProfielen(); }
    bord.shift = null;
    vorige = [];                   /* ongedaan maken zou de oude shift terugbrengen */
    bewaar();
    teken();
    zetStart(true);
    toast("Dienst beëindigd. Bedankt voor je inzet!");
});

function tekenStatistiek(){

    const p = ik();
    if(!p){
        $("#statistiek").replaceChildren(
            h("p.hint", null, "Kies een naam, dan worden je statistieken vanzelf bijgehouden."),
            h("button", { type: "button", onclick: () => openLade("ladeProfiel") }, "Naam kiezen"));
        return;
    }
    const s = Profiel.statistiek(p);

    $("#statistiek").replaceChildren(
        h("h3", null, "Totaal van " + p.naam),
        h("dl.cijfers", null,
            tegel(getal(s.diensten), "TO-diensten"),
            tegel(getal(Math.floor(s.ms / 60000)), "Minuten als TO", s.ms >= 3600000 ? uren(s.ms) : ""),
            tegel(getal(s.meldingen), "Meldingen"),
            tegel(getal(s.gemiddeld, 1), "Meldingen per dienst")),
        h("h3", null, "Records"),
        h("dl.cijfers", null,
            tegel(getal(s.ploegen), "Meeste ploegen in een dienst"),
            tegel(getal(s.drukste), "Meeste meldingen in een dienst"),
            tegel(getal(s.open), "Meeste meldingen tegelijk open"),
            tegel(uren(s.langste), "Langste dienst")),
        s.vaakst ? h("p", null, "Vaakste melding: ", h("b", null, s.vaakst.titel), " (" + s.vaakst.aantal + "×)") : "",
        s.laatste.length ? h("h3", null, "Laatste diensten") : "",
        h("ul.dienstLijst", null, s.laatste.map(d => h("li", null,
            h("b", null, new Date(d.begin).toLocaleDateString("nl-BE", { day: "numeric", month: "short", year: "numeric" })),
            h("span", null, uren(d.ms)),
            h("span", null, d.meldingen + (d.meldingen === 1 ? " melding" : " meldingen")),
            h("span", null, d.ploegen + (d.ploegen === 1 ? " ploeg" : " ploegen"))))),
        h("p.hint", null, "Een dienst telt vanaf Ga in dienst als TO. De tijd stopt als je een uur niets doet of de app sluit. Nieuwe dienst starten doe je onder Beheer.")
    );
}


/* ---------- Vensters ---------- */

let bewerkt = null;                /* id van de melding in het venster, of null = nieuw */
const form = $("#meldingForm");

function openMelding(m, ploegIds){

    sluitMenu();
    if(!mag("meldingen")) return toast("Dit mag je niet op het bord van " + deel.info.van);
    bewerkt = m ? m.id : null;
    form.reset();
    form.querySelector("h2").textContent = m ? Bord.kort(m) + " bewerken" : "Nieuwe melding";
    form.querySelector("[type=submit]").textContent = m ? "Wijzigingen bewaren" : "Melding starten";
    $("#sjablonen").hidden = !!m;
    $("#formPloegen").hidden = !!m || !mag("slepen");
    form.prio.value = String(m ? m.prio : 2);

    if(m){
        form.titel.value = m.titel;
        form.plek.value = m.plek;
        form.info.value = m.info;
    }else{
    }
    dienstenZelf = !!(m && m.diensten && m.diensten.length);
    zetDiensten(m ? Bord.dienstenVan(m) : Bord.dienstenVoor(""));
    tekenFormPloegen(ploegIds || []);
    tekenFormBurgers(m ? Bord.burgersVan(m) : []);
    plekHint();
    $("#meldingVenster").showModal();
    form.titel.focus();
}

/* De diensten volgen de titel, tot de TO ze zelf aanvinkt */
let dienstenZelf = false;
const aangevinkt = naam => [...form.querySelectorAll("[name=" + naam + "]:checked")].map(i => i.value);

function zetDiensten(diensten){
    form.querySelectorAll("[name=dienst]").forEach(i => { i.checked = diensten.includes(i.value); });
}
function titelGewijzigd(){
    if(dienstenZelf) return;
    zetDiensten(Bord.dienstenVoor(form.titel.value));
    tekenFormPloegen(aangevinkt("ploeg"));
}

/* Enkel ploegen van de gekozen diensten, en wie al aangevinkt was */
function tekenFormPloegen(gekozen){
    const passend = Bord.voorstel(bord, aangevinkt("dienst"));
    const keuzes = [...bord.ploegen.filter(p => gekozen.includes(p.id)), ...passend.filter(p => !gekozen.includes(p.id))];
    $("#formPloegen .chips").replaceChildren(...(keuzes.length
        ? keuzes.map(p => h("label.vink", null,
            h("input", { type: "checkbox", name: "ploeg", value: p.id, checked: gekozen.includes(p.id) }),
            h("span", { title: "Had " + aantalMeldingen(Bord.telling(bord, p.naam)) }, p.naam, h("i", null, String(Bord.telling(bord, p.naam))))))
        : [h("p.hint", null, "Er is nu geen passende ploeg beschikbaar.")]));
}

/* "Geen", of een of meer burgers die aan staan. Wie al op de melding stond, blijft kiesbaar. */
function tekenFormBurgers(gekozen){
    const namen = [...gekozen, ...bord.burgers.filter(x => x.aan && !gekozen.includes(x.naam))
        .sort((a, b) => a.aantal - b.aantal || opNaam(a, b)).map(x => x.naam)];
    const geen = h("input", { type: "checkbox", checked: !gekozen.length, onchange: () => {
        form.querySelectorAll("[name=burger]").forEach(i => { i.checked = false; });
        geen.checked = true;
    } });
    const bij = () => { geen.checked = !aangevinkt("burger").length; };
    $("#formBurgers .chips").replaceChildren(
        h("label.vink", null, geen, h("span", null, "Geen")),
        ...namen.map(naam => {
            const x = Bord.burger(bord, naam);
            return h("label.vink", null,
                h("input", { type: "checkbox", name: "burger", value: naam, checked: gekozen.includes(naam), onchange: bij }),
                h("span", { title: x ? "Had " + aantalMeldingen(x.aantal) : null }, naam, x ? h("i", null, String(x.aantal)) : null));
        }),
        namen.length ? "" : h("p.hint", null, "Burgers voeg je toe via Menu > Burgers."));
}

$("#formDiensten .chips").append(...Bord.DIENSTEN.map(d => h("label.vink.dienst" + d, null,
    h("input", { type: "checkbox", name: "dienst", value: d, onchange: () => { dienstenZelf = true; tekenFormPloegen(aangevinkt("ploeg")); } }),
    h("span", null, d))));
form.titel.addEventListener("input", titelGewijzigd);

function plekHint(){
    const t = form.plek.value.trim();
    $("#plekHint").textContent = /^(\d{4,5}|[A-Za-z])$/.test(t)
        ? Bord.plekTekst(t) + (Kaart.zoekPlek(t) ? " komt op de kaart." : " staat niet op de kaart. Je kan de pin daarna zelf zetten.")
        : "";
}

form.plek.addEventListener("input", plekHint);
form.addEventListener("submit", () => {
    const g = { titel: form.titel.value, plek: form.plek.value, info: form.info.value, prio: +form.prio.value,
        diensten: dienstenZelf ? aangevinkt("dienst") : [], burgers: aangevinkt("burger") };
    if(bewerkt){ doe("wijzigMelding", bewerkt, g); return; }
    g.ploegen = aangevinkt("ploeg");
    doe("maakMelding", g);
});

$("#sjablonen").append(...Bord.SJABLONEN.map(([titel, prio]) => h("button", { type: "button", onclick: () => {
    form.titel.value = titel;
    form.prio.value = String(prio);
    titelGewijzigd();
    form.plek.focus();
} }, titel)));

let sluitId = null;
const sluitForm = $("#sluitForm");

function openSluit(m){
    sluitId = m.id;
    sluitForm.reset();
    sluitForm.querySelector("h2").textContent = Bord.kort(m) + " afsluiten";
    $("#sluitVenster").showModal();
    sluitForm.afloop.focus();
}
$("#aflopen").append(...Bord.AFLOPEN.map(a => h("button", { type: "button", onclick: () => {
    const v = sluitForm.afloop.value.trim();
    if(!v.split(", ").includes(a)) sluitForm.afloop.value = v ? v + ", " + a : a;
    sluitForm.afloop.focus();
} }, a)));
sluitForm.addEventListener("submit", () => {
    const m = Bord.melding(bord, sluitId);
    if(!m) return;
    if(doe("sluit", sluitId, sluitForm.afloop.value)) toast(Bord.kort(m) + " afgesloten", true);
});

/* actie: [naam, ...args] voor doe(). na: wordt altijd uitgevoerd als het venster sluit, ook bij annuleren */
let vraagActie = null, vraagNa = null;
function vraag(titel, tekst, knop, actie, na){
    const f = $("#vraagForm");
    f.querySelector("h2").textContent = titel;
    f.querySelector("p").textContent = tekst;
    f.querySelector("[type=submit]").textContent = knop;
    vraagActie = () => { if(doe(...actie)) toast("Klaar: " + knop.toLowerCase(), true); };
    vraagNa = na;
    $("#vraagVenster").showModal();
}
$("#vraagForm").addEventListener("submit", () => vraagActie());
$("#vraagVenster").addEventListener("close", () => { if(vraagNa) vraagNa(); });

["#verslagKnop", "#eindVerslag"].forEach(k => { $(k).onclick = async () => {
    let tekst = "Gekopieerd";
    try{ await navigator.clipboard.writeText(Bord.verslag(bord)); }catch(e){ tekst = "Kopiëren mislukt"; }
    $(k + " span").textContent = tekst;
    setTimeout(() => { $(k + " span").textContent = "Verslag kopiëren"; }, 2000);
}; });

document.querySelectorAll("[data-sluit]").forEach(k => { k.onclick = () => k.closest("dialog").close(); });


/* ---------- Radio ---------- */

/* Op een gedeeld bord haalt de app van de eigenaar de radiolijst op, zie samen.js */
const radioAan = () => deel ? deel.radio !== "uit" : voorkeur.radio;
function radioOk(){
    const n = bord.ploegen.filter(p => p.radio && !p.radioWeg).length;
    return { soort: "ok", tekst: n ? n + (n === 1 ? " ploeg" : " ploegen") + " op de radio" : "Niemand op de radio" };
}

function startRadio(){
    radioStand = { soort: "wacht", tekst: "Radio verbinden…" };
    Radio.start({
        gebruikers: lijst => {
            const wijziging = Bord.syncRadio(bord, lijst);
            radioStand = radioOk();
            if(wijziging){ Bord.telShift(bord); bewaar(); teken(); } else tekenBalk();
        },
        fout: (uitleg, kort) => {
            console.warn("Radio:", uitleg);
            radioStand = { soort: "fout", tekst: kort || "Radio onbereikbaar", uitleg };
            tekenBalk();
        }
    });
}
/* Zonder sleutel brengt de radioknop je naar de plek om hem in te vullen */
function toonRadioSleutel(){
    openLade("ladeBeheer");
    setTimeout(() => { const v = $("#radioSleutel"); if(v){ v.scrollIntoView({ block: "center" }); v.focus(); } }, 60);
}
function zetRadioAan(){
    if(deel || voorkeur.radio) return;
    voorkeur.radio = true;
    bewaarVoorkeur();
    startRadio();
    teken();
}
$("#radioKnop").onclick = () => {
    if(!deel && !Radio.heeftSleutel()){ zetRadioAan(); toonRadioSleutel(); return; }
    if(deel){
        if(!deel.klaar || !deel.info.eigen) toast("Enkel de eigenaar van het bord kan de radio aan- of uitzetten");
        else vraagSamen("radio", { aan: !radioAan() });
        return;
    }
    voorkeur.radio = !voorkeur.radio;
    bewaarVoorkeur();
    if(voorkeur.radio) startRadio(); else Radio.stop();
    teken();
};


/* ---------- Bediening ---------- */

$("#inmeldForm").addEventListener("submit", e => {
    e.preventDefault();
    const u = doe("inmelden", $("#inmeld").value);
    if(!u) return;
    if(u.bestaand.length) toast(u.bestaand.join(", ") + (u.bestaand.length > 1 ? " staan" : " staat") + " al op het bord");
    $("#inmeld").value = "";
});
$("#burgerForm").addEventListener("submit", e => {
    e.preventDefault();
    const u = doe("burgersToevoegen", $("#burgerNaam").value);
    if(!u) return;
    if(u.bestaand.length) toast(u.bestaand.join(", ") + (u.bestaand.length > 1 ? " staan" : " staat") + " al bij de burgers");
    $("#burgerNaam").value = "";
});
$("#zoek").addEventListener("input", tekenPloegen);
$("#nieuwKnop").onclick = () => openMelding(null);
$("#undoKnop").onclick = ongedaan;
$("#ladeKnop").onclick = () => $("#lade").hidden ? openLade() : sluitLade();
$("#deelKnop").onclick = () => $("#lade").hidden || !$("#ladeSamen").open ? openLade("ladeSamen") : sluitLade();
$("#profielKnop").onclick = () => $("#lade").hidden || !$("#ladeProfiel").open ? openLade("ladeProfiel") : sluitLade();
document.addEventListener("fullscreenchange", tekenLade);
$("#allePins").onclick = toonAlles;
$("#slotKnop").onclick = () => zetSlot(!slotOpen);
$("#kaartModus").onclick = () => { voorkeur.donkereKaart = !voorkeur.donkereKaart; bewaarVoorkeur(); zetKaartModus(); };
$("#kaartKnop").onclick = () => { voorkeur.kaart = !voorkeur.kaart; bewaarVoorkeur(); stopPlaatsen(); tekenBalk(); };
$("#kaartHint button").onclick = stopPlaatsen;
document.querySelectorAll(".tabs button").forEach(b => { b.onclick = () => b.dataset.tab === "kaart" ? toonKaart() : zetTab(b.dataset.tab); });

/* Een ploeg terug op het bord laten vallen = beschikbaar (pauze blijft pauze).
   Van een melding afgesleept, dan mag je ze eender waar naast de melding laten vallen. */
dropDoel($("#ploegen"), pid => doe("haalAf", pid));
dropDoel($("#scherm"), pid => doe("haalAf", pid), () => vanMelding);
/* Op de kop "Meldingen" laten vallen = nieuwe melding met die ploeg */
dropDoel($("#meldingenKop"), pid => { teken(); openMelding(null, [pid]); });

document.addEventListener("pointerdown", e => {
    if(!$("#menu").hidden && !e.target.closest("#menu")) sluitMenu();
    if(!$("#lade").hidden && !e.target.closest("#lade, #ladeKnop, #profielKnop, #menu, dialog, #toast, #uitnodigingen")) sluitLade();
});

document.addEventListener("keydown", e => {

    if(e.key === "Escape"){
        if(!document.querySelector("dialog[open]")) sluitLade();
        sluitMenu();
        stopPlaatsen();
        return;
    }
    if(!$("#start").hidden || document.querySelector("dialog[open]") || e.target.matches("input, textarea")) return;

    if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z"){ e.preventDefault(); sluitMenu(); ongedaan(); return; }
    if(e.ctrlKey || e.metaKey || e.altKey) return;

    const acties = {
        n: () => openMelding(null), k: () => $("#kaartKnop").click(), l: () => openLade("ladeLog"), b: () => openLade("ladeBeheer"), a: toonAlles,
        i: () => openLade("ladePloeg"), "/": () => { zetTab("ploegen"); $("#zoek").focus(); }
    };
    const actie = acties[e.key.toLowerCase()];
    if(actie){ e.preventDefault(); sluitMenu(); actie(); }
});

/* Staat de app in een tweede venster open, dan blijven beide gelijk */
window.addEventListener("storage", e => {
    if(e.key === PROFIELEN){
        const toen = JSON.stringify([ik()].map(p => p && [p.id, p.naam, p.foto, p.discord, p.thema, p.achtergrond]));
        profielen = Profiel.lees(e.newValue);
        const nu = JSON.stringify([ik()].map(p => p && [p.id, p.naam, p.foto, p.discord, p.thema, p.achtergrond]));
        if(toen !== nu){ pasThemaToe(); tekenProfielKnop(); tekenProfiel(); }
        tekenLade();
        if(!$("#start").hidden){ startMet = standaardMet(); tekenStart(); }
        zetSamenNaam();
        return;
    }
    if(e.key === GEDEELD) return location.reload();
    if(deel || e.key !== OPSLAG || !e.newValue) return;
    const nieuw = Bord.lees(e.newValue);
    if(nieuw){ bord = nieuw; vorige = []; teken(); }
});

function tik(){
    $("#klok").textContent = new Date().toLocaleTimeString("nl-BE");
    document.querySelectorAll("[data-sinds]").forEach(t => { t.textContent = duur(+t.dataset.sinds); });
    if(!$("#start").hidden || Date.now() - geteld < 60000) return;
    geteld = Date.now();
    try{ localStorage.setItem(GEZIEN, geteld); }catch(e){}
    if(Profiel.tel(ik(), bord, geteld)){ bewaarProfielen(); tekenLade(); }
}
let geteld = 0;                    /* wanneer de tijd van de dienst laatst bijgeteld is */


/* ---------- Start ---------- */

voegAccountSamen();
herstelDeel();
Indeling.start({
    stand: voorkeur.indeling,
    zichtbaar: id => id !== "kaart" || voorkeur.kaart,
    gewijzigd: stand => { voorkeur.indeling = stand; bewaarVoorkeur(); tekenLade(); }
});
pasThemaToe();
tekenProfielKnop();
Kaart.start({ bijPin: toonMelding, bijSleep: vraagPin });
zetSlot(false);
zetKaartModus();
if(!sessionStorage.getItem(IN_DIENST)) zetStart(true);
else if(!bord.shift) startShift();
new ResizeObserver(() => { if(kolommen() !== kolommenNu) teken(); }).observe($("#meldingen"));
tik();
setInterval(tik, 1000);
/* Bij elk opstarten verbindt de radio vanzelf, ook als hij de vorige keer uit stond */
if(!voorkeur.radio){ voorkeur.radio = true; bewaarVoorkeur(); }
if(!deel) startRadio();
if(!Radio.heeftSleutel()) setTimeout(() => toast("Vul één keer je radiosleutel in onder Beheer > Radio"), 1500);
if(Samen.kan) startSamen();
if("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});

})();
