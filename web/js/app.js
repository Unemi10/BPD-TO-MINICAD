/* APP.JS — het scherm. De regels van het bord zelf staan in bord.js. */
(function(){
"use strict";

const $ = s => document.querySelector(s);
const OPSLAG = "toMinicad.bord";
const VOORKEUR = "toMinicad.voorkeur";

let bord = Bord.lees(localStorage.getItem(OPSLAG)) || Bord.nieuwBord();
/* Keuzes van deze gebruiker, los van het bord. indeling: zie indeling.js */
let voorkeur = {
    radio: true, kaart: true, indeling: null,
    compact: false, autoCompact: true, licht: false, perRoepnaam: false, spelers: true, inzet: true
};
const COMPACT_VANAF = 24;
try{ Object.assign(voorkeur, JSON.parse(localStorage.getItem(VOORKEUR))); }catch(e){}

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

function bewaar(){
    try{ localStorage.setItem(OPSLAG, JSON.stringify(bord)); }
    catch(e){ toast("Bewaren mislukt: de opslag van je browser is vol."); }
}
function bewaarVoorkeur(){
    try{ localStorage.setItem(VOORKEUR, JSON.stringify(voorkeur)); }catch(e){}
}

/* Elke actie van de TO loopt hierlangs: onthouden, uitvoeren, bewaren, tekenen */
function doe(actie){
    const foto = JSON.stringify(bord);
    const waren = Bord.open(bord);
    const uitkomst = actie(bord);
    if(JSON.stringify(bord) !== foto){
        vorige.push(foto);
        if(vorige.length > 30) vorige.shift();
        bewaar();
    }
    teken();
    const vanzelf = waren.filter(m => m.eind && m.vanzelf);
    if(vanzelf.length) toast(vanzelf.map(Bord.kort).join(", ") + " vanzelf afgesloten: geen ploegen meer", true);
    return uitkomst;
}

function ongedaan(){
    const foto = vorige.pop();
    if(!foto) return;
    bord = Bord.lees(foto);
    bewaar();
    teken();
    toast("Laatste actie ongedaan gemaakt");
}

let toastTimer;
function toast(tekst, metUndo){
    const t = $("#toast");
    t.replaceChildren(tekst, metUndo ? h("button", { type: "button", onclick: () => { t.hidden = true; ongedaan(); } }, "Ongedaan maken") : "");
    t.hidden = false;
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
            doe(b => { const x = Bord.ploeg(b, p.id); if(x) x.notitie = waarde; });
        }
    });

    menu(anker,
        h("strong.menuKop", null, p.naam),
        p.spelers.length ? h("p.hint", null, p.spelers.join(", ")) : null,
        omschakelHint(p),
        h("div.statusKeuze", null, Object.entries(Bord.STATUS).map(([status, naam]) => {
            const k = keuze(naam, () => doe(b => Bord.zetStatus(b, p.id, status)), status);
            k.setAttribute("aria-pressed", String(p.status === status));
            return k;
        })),
        h("span.menuTitel", null, "Naar melding"),
        naarMelding.map(m => keuze(Bord.kort(m), () => doe(b => Bord.koppel(b, p.id, m.id)), "menuItem")),
        keuze("Nieuwe melding met deze ploeg", () => openMelding(null, [p.id]), "menuItem"),
        h("span.menuTitel", null, "Notitie, bewaar met Enter"),
        notitie,
        !p.radio || p.radioWeg || !voorkeur.radio
            ? keuze("Uitmelden", () => { doe(b => Bord.uitmelden(b, p.id)); toast(p.naam + " uitgemeld", true); }, "menuItem") : null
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
    return h("div.inzetRij", null,
        rijdt.map(r => h("button.inzetChip" + (r.over ? ".over" : r.vol ? ".vol" : ""), { type: "button", title: inzetTekst(r), onclick: e => inzetMenu(e.currentTarget) },
            r.roep + " " + r.n + (r.max && !r.tekort.length ? "/" + r.max : ""),
            r.over ? h("b", null, r.tekort.length ? "te weinig ploegen" : r.over + " te veel") : r.vol ? h("b", null, "vol") : null)),
        h("button.inzetChip", { type: "button", title: "Wie kan omschakelen volgens het inzetschema?", onclick: e => inzetMenu(e.currentTarget) }, "Inzetschema"));
}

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
        h("ul.inzetLijst", null, Inzet.overzicht(bord.ploegen).map(r =>
            h("li" + (r.over || r.vol ? ".vol" : r.kan ? ".kan" : ""), null,
                h("b", { title: r.naam }, r.roep),
                h("span.inzetTel", null, r.n === null ? "" : r.n + (r.max === null || r.tekort.length ? "" : "/" + r.max)),
                h("span", null, inzetTekst(r))))));
}

function leegPloegen(){
    if(bord.ploegen.length) return h("p.leeg", null, "Geen ploeg gevonden met deze zoekopdracht of filter.");
    return h("div.leeg", null,
        h("p", null, voorkeur.radio ? "Nog geen ploegen. Wie op de radio zit, verschijnt hier vanzelf." : "Nog geen ploegen. De radio staat uit."),
        h("button", { type: "button", onclick: () => openLade("ladePloeg") }, "Zelf een ploeg toevoegen"));
}

function ploegKaartje(p){

    const m = p.meldingId && Bord.melding(bord, p.meldingId);
    const klein = compact();
    const naam = Bord.STATUS[p.status];
    const spelers = voorkeur.spelers && p.spelers.length ? h("span.spelers", null, p.spelers.join(", ")) : null;

    /* Op een melding zegt de melding genoeg; enkel transport staat er nog bij */
    const status = klein
        ? [p.status === "transport" || p.status === "pauze" ? naam : !m && p.status === "nb" ? "N/B" : "", m ? "#" + m.nr : ""].filter(Boolean).join(" ")
        : m ? (p.status === "nb" ? "" : naam + " · ") + Bord.kort(m) : naam;

    const kaartje = h("button.ploeg." + p.status, {
        type: "button",
        title: klein ? [p.naam, p.spelers.join(", "), naam, m && Bord.kort(m), p.notitie].filter(Boolean).join(" · ") : undefined,
        onclick: e => ploegMenu(p, e.currentTarget),
        ...sleepbaar(p, false)
    },
        h("span.ploegKop", null, h("b", null, p.naam)),
        h("span.ploegInfo", null, spelers, p.tags.map(t => h("small", null, t)),
            klein ? h("span.statusTekst", null, status) : null, teller(p.sinds)),
        klein ? null : h("span.statusTekst", null, status),
        p.notitie ? h("span.ploegNotitie", null, p.notitie) : null,
        p.radioWeg ? h("span.ploegWeg", null, "Niet meer op de radio") : null);

    /* De teller is een eigen knop naast het kaartje: een knop in een knop kan niet */
    const n = Bord.telling(bord, p.naam), uitleg = p.naam + " had " + aantalMeldingen(n) + ". Klik om aan te passen.";
    return h("div.ploegVak", null, kaartje,
        h("button.telling", { type: "button", title: uitleg, "aria-label": uitleg, onclick: e => tellingMenu(e.currentTarget, p.naam,
            () => Bord.telling(bord, p.naam), (b, aantal) => Bord.zetTelling(b, p.naam, aantal)) }, String(n)));
}

const aantalMeldingen = n => n + (n === 1 ? " melding" : " meldingen");

/* Het aantal meldingen van een ploeg of burger met de hand aanpassen.
   nu() geeft het aantal, bewaarAantal(bord, n) zet het. */
function tellingMenu(anker, naam, nu, bewaarAantal){
    const zet = n => doe(b => bewaarAantal(b, n));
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
        draggable: true,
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
        open.length ? h("div.meldingKolommen", null, rijen) : h("p.leeg", null, "Geen open meldingen. Maak er een met de knop hierboven of met de toets N."),
        dicht.length ? h("details.gesloten", { open: geslotenOpen, ontoggle: e => { geslotenOpen = e.target.open; } },
            h("summary", null, "Afgesloten (" + dicht.length + ")"),
            h("div.geslotenLijst", null, dicht.map(m => h("div.geslotenRij", null,
                h("div", null, h("b", null, Bord.kort(m)),
                    h("span", null, [Bord.uur(m.start) + " tot " + Bord.uur(m.eind), m.betrokken.join(", "), Bord.burgersVan(m).length && "Burgers: " + m.burgers.join(", "), m.afloop].filter(Boolean).join(" · "))),
                h("button.icoonKnop", { type: "button", title: "Heropenen", "aria-label": Bord.kort(m) + " heropenen", onclick: () => doe(b => Bord.heropen(b, m.id)) }, icoon("heropen")))))) : "");
}

/* Hoeveel meldingen passen er naast elkaar? */
const MELDING_BREED = 310;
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
                h("button.kruis", { type: "button", title: p.naam + " van deze melding halen", "aria-label": p.naam + " van deze melding halen",
                    onclick: () => doe(b => Bord.haalAf(b, p.id)) }, icoon("kruis")))),
            h("button.ploegBij" + (ploegen.length ? "" : ".nodig"), { type: "button", onclick: e => kiesPloeg(m, e.currentTarget) }, icoon("ploegbij"),
                ploegen.length ? "Ploeg toevoegen" : "Nog geen ploeg. Ploeg toevoegen")),
        voorstelRij(m, ploegen),
        Bord.burgersVan(m).length ? h("p.burgersBij", { title: "Betrokken burgers" }, icoon("burgers"), h("span", null, m.burgers.join(", "))) : null,
        m.notities.length ? h("ul.notities", null, m.notities.map(n => h("li", null, h("time", null, Bord.uur(n.t)), n.tekst))) : null,
        h("input.notitieIn", {
            data: { houd: "notitie-" + m.id }, maxLength: 300, autocomplete: "off",
            placeholder: "Notitie toevoegen", "aria-label": "Notitie bij " + Bord.kort(m),
            onkeydown: e => {
                if(e.key !== "Enter" || !e.target.value.trim()) return;
                const t = e.target.value;
                e.target.value = "";
                doe(b => Bord.notitie(b, m.id, t));
            }
        }),
        h("footer", null,
            plek ? pinKnop(m) : h("button", { type: "button", onclick: () => plaatsOpKaart(m) }, icoon("pin"), "Zet op kaart"),
            h("button.icoonKnop", { type: "button", title: "Bewerken", "aria-label": Bord.kort(m) + " bewerken", onclick: () => openMelding(m) }, icoon("potlood")),
            h("button", { type: "button", onclick: () => openSluit(m) }, icoon("vink"), "Afsluiten")));

    return dropDoel(kaart, pid => doe(b => Bord.koppel(b, pid, m.id)));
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
                onclick: () => doe(b => Bord.koppel(b, p.id, m.id))
            }, p.naam, h("i", null, String(Bord.telling(bord, p.naam))))));
    }));
}

function kiesPloeg(m, anker){
    const diensten = Bord.dienstenVan(m);
    const groep = (titel, lijst) => lijst.length ? [h("span.menuTitel", null, titel), lijst.map(p => {
        const k = keuze(p.naam, () => doe(b => Bord.koppel(b, p.id, m.id)), "menuItem");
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
    const r = $("#radioKnop"), aantal = Bord.open(bord).length;
    r.dataset.stand = voorkeur.radio ? radioStand.soort : "uit";
    r.querySelector("span").textContent = voorkeur.radio ? radioStand.tekst : "Radio uit";
    r.setAttribute("aria-pressed", String(voorkeur.radio));
    $("#undoKnop").disabled = !vorige.length;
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
        "Pin verplaatsen", b => { const x = Bord.melding(b, mid); if(x) x.pos = pos; },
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
        else doe(b => { const x = Bord.melding(b, m.id); if(x) x.pos = pos; });
    });
}


/* ---------- Het menu rechts: logboek, ploeg toevoegen, beheer ---------- */

/* deel: "ladeLog", "ladePloeg", "ladeBurgers" of "ladeBeheer"; leeg = wat laatst open stond */
function openLade(deel){
    sluitMenu();
    $("#lade").hidden = false;
    $("#ladeKnop").setAttribute("aria-expanded", "true");
    if(deel || !$("#lade details[open]")) $("#" + (deel || "ladeBeheer")).open = true;
    tekenLade();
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
        ? bord.log.map(l => h("li.log-" + l.soort, null, h("time", null, Bord.uur(l.t)), l.tekst))
        : [h("li", null, "Nog niets gebeurd in deze dienst.")]));
    tekenBurgers();
    tekenBeheer();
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
                onclick: e => tellingMenu(e.currentTarget, x.naam, () => (Bord.burger(bord, x.naam) || x).aantal, (b, n) => Bord.zetBurgerAantal(b, x.naam, n)) }, String(x.aantal)),
            h("button.schakelaar", { type: "button", role: "switch", "aria-checked": String(x.aan), data: { burger: x.naam },
                title: x.aan ? "Uitzetten" : "Aanzetten", "aria-label": x.naam + " beschikbaar",
                onclick: () => doe(b => Bord.zetBurger(b, x.naam, !x.aan)) }, h("i")),
            h("button.kruis", { type: "button", title: "Verwijderen", "aria-label": x.naam + " verwijderen",
                onclick: () => { doe(b => Bord.burgerWeg(b, x.naam)); toast("Burger " + x.naam + " verwijderd", true); } }, icoon("vuilbak")));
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
        type: "button", onclick: () => vraag(titel, tekst, naam, actie)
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
        h("h3", null, "Dienst"),
        h("p.hint", null, "Wist de meldingen, de notities, het logboek en de tellers. De ploegen en burgers blijven staan en de nummering begint opnieuw bij #1."),
        gevaar("Nieuwe dienst starten", "Nieuwe dienst starten?", "Alle meldingen, notities, het logboek en de tellers worden gewist. Kopieer eerst je verslag als je het nog nodig hebt.", Bord.nieuweDienst),
        h("hr"),
        h("h3", null, "Opruimen"),
        h("p.hint", null, "Elke knop vraagt eerst om een bevestiging."),
        gevaar("Ploegen verwijderen", "Alle ploegen verwijderen?", "Wie nog op de radio zit, komt vanzelf terug.", Bord.wisPloegen),
        gevaar("Alle meldingen verwijderen", "Alle meldingen verwijderen?", "Open en afgesloten meldingen verdwijnen. Ploegen op een melding worden terug beschikbaar.", Bord.wisMeldingen),
        gevaar("Logboek verwijderen", "Logboek verwijderen?", "Alle regels in het logboek verdwijnen. De meldingen blijven staan.", Bord.wisLog)
    );

    /* Met het toetsenbord verder kunnen na een wijziging */
    if(actief){
        const e = [...$("#beheer").querySelectorAll("[data-beheer]")].find(k => k.dataset.beheer === actief);
        if(e) e.focus({ preventScroll: true });
    }
}

function pasThemaToe(){
    document.documentElement.classList.toggle("licht", voorkeur.licht);
}


/* ---------- Vensters ---------- */

let bewerkt = null;                /* id van de melding in het venster, of null = nieuw */
const form = $("#meldingForm");

function openMelding(m, ploegIds){

    sluitMenu();
    bewerkt = m ? m.id : null;
    form.reset();
    form.querySelector("h2").textContent = m ? Bord.kort(m) + " bewerken" : "Nieuwe melding";
    form.querySelector("[type=submit]").textContent = m ? "Wijzigingen bewaren" : "Melding starten";
    $("#sjablonen").hidden = !!m;
    $("#formPloegen").hidden = !!m;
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
    if(bewerkt){ doe(b => Bord.wijzigMelding(b, bewerkt, g)); return; }
    g.ploegen = aangevinkt("ploeg");
    doe(b => Bord.maakMelding(b, g));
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
    doe(b => Bord.sluit(b, sluitId, sluitForm.afloop.value));
    toast(Bord.kort(m) + " afgesloten", true);
});

/* na: wordt altijd uitgevoerd als het venster sluit, ook bij annuleren */
let vraagActie = null, vraagNa = null;
function vraag(titel, tekst, knop, actie, na){
    const f = $("#vraagForm");
    f.querySelector("h2").textContent = titel;
    f.querySelector("p").textContent = tekst;
    f.querySelector("[type=submit]").textContent = knop;
    vraagActie = () => { doe(actie); toast("Klaar: " + knop.toLowerCase(), true); };
    vraagNa = na;
    $("#vraagVenster").showModal();
}
$("#vraagForm").addEventListener("submit", () => vraagActie());
$("#vraagVenster").addEventListener("close", () => { if(vraagNa) vraagNa(); });

$("#verslagKnop").onclick = async () => {
    let tekst = "Gekopieerd";
    try{ await navigator.clipboard.writeText(Bord.verslag(bord)); }catch(e){ tekst = "Kopiëren mislukt"; }
    $("#verslagKnop span").textContent = tekst;
    setTimeout(() => { $("#verslagKnop span").textContent = "Verslag kopiëren"; }, 2000);
};

document.querySelectorAll("[data-sluit]").forEach(k => { k.onclick = () => k.closest("dialog").close(); });


/* ---------- Radio ---------- */

function startRadio(){
    radioStand = { soort: "wacht", tekst: "Radio verbinden…" };
    Radio.start({
        gebruikers: lijst => {
            const wijziging = Bord.syncRadio(bord, lijst);
            const n = bord.ploegen.filter(p => p.radio && !p.radioWeg).length;
            radioStand = { soort: "ok", tekst: n ? n + (n === 1 ? " ploeg" : " ploegen") + " op de radio" : "Niemand op de radio" };
            if(wijziging){ bewaar(); teken(); } else tekenBalk();
        },
        fout: f => {
            console.warn("Radio:", f);
            radioStand = { soort: "fout", tekst: "Radio onbereikbaar" };
            tekenBalk();
        }
    });
}
$("#radioKnop").onclick = () => {
    voorkeur.radio = !voorkeur.radio;
    bewaarVoorkeur();
    if(voorkeur.radio) startRadio(); else Radio.stop();
    teken();
};


/* ---------- Bediening ---------- */

$("#inmeldForm").addEventListener("submit", e => {
    e.preventDefault();
    const u = doe(b => Bord.inmelden(b, $("#inmeld").value));
    if(u.bestaand.length) toast(u.bestaand.join(", ") + (u.bestaand.length > 1 ? " staan" : " staat") + " al op het bord");
    $("#inmeld").value = "";
});
$("#burgerForm").addEventListener("submit", e => {
    e.preventDefault();
    const u = doe(b => Bord.burgersToevoegen(b, $("#burgerNaam").value));
    if(u.bestaand.length) toast(u.bestaand.join(", ") + (u.bestaand.length > 1 ? " staan" : " staat") + " al bij de burgers");
    $("#burgerNaam").value = "";
});
$("#zoek").addEventListener("input", tekenPloegen);
$("#nieuwKnop").onclick = () => openMelding(null);
$("#undoKnop").onclick = ongedaan;
$("#ladeKnop").onclick = () => $("#lade").hidden ? openLade() : sluitLade();
document.addEventListener("fullscreenchange", tekenLade);
$("#allePins").onclick = toonAlles;
$("#slotKnop").onclick = () => zetSlot(!slotOpen);
$("#kaartKnop").onclick = () => { voorkeur.kaart = !voorkeur.kaart; bewaarVoorkeur(); stopPlaatsen(); tekenBalk(); };
$("#kaartHint button").onclick = stopPlaatsen;
document.querySelectorAll(".tabs button").forEach(b => { b.onclick = () => b.dataset.tab === "kaart" ? toonKaart() : zetTab(b.dataset.tab); });

/* Een ploeg terug op het bord laten vallen = beschikbaar (pauze blijft pauze).
   Van een melding afgesleept, dan mag je ze eender waar naast de melding laten vallen. */
dropDoel($("#ploegen"), pid => doe(b => Bord.haalAf(b, pid)));
dropDoel($("#scherm"), pid => doe(b => Bord.haalAf(b, pid)), () => vanMelding);
/* Op de kop "Meldingen" laten vallen = nieuwe melding met die ploeg */
dropDoel($("#meldingenKop"), pid => { teken(); openMelding(null, [pid]); });

document.addEventListener("pointerdown", e => {
    if(!$("#menu").hidden && !e.target.closest("#menu")) sluitMenu();
    if(!$("#lade").hidden && !e.target.closest("#lade, #ladeKnop, #menu, dialog, #toast")) sluitLade();
});

document.addEventListener("keydown", e => {

    if(e.key === "Escape"){
        if(!document.querySelector("dialog[open]")) sluitLade();
        sluitMenu();
        stopPlaatsen();
        return;
    }
    if(document.querySelector("dialog[open]") || e.target.matches("input, textarea")) return;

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
    if(e.key !== OPSLAG || !e.newValue) return;
    const nieuw = Bord.lees(e.newValue);
    if(nieuw){ bord = nieuw; vorige = []; teken(); }
});

function tik(){
    $("#klok").textContent = new Date().toLocaleTimeString("nl-BE");
    document.querySelectorAll("[data-sinds]").forEach(t => { t.textContent = duur(+t.dataset.sinds); });
}


/* ---------- Start ---------- */

Indeling.start({
    stand: voorkeur.indeling,
    zichtbaar: id => id !== "kaart" || voorkeur.kaart,
    gewijzigd: stand => { voorkeur.indeling = stand; bewaarVoorkeur(); tekenLade(); }
});
pasThemaToe();
Kaart.start({ bijPin: toonMelding, bijSleep: vraagPin });
zetSlot(false);
new ResizeObserver(() => { if(kolommen() !== kolommenNu) teken(); }).observe($("#meldingen"));
tik();
setInterval(tik, 1000);
if(voorkeur.radio) startRadio();
if("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});

})();
