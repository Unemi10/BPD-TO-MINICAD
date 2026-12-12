/* APP.JS — het scherm. De regels van het bord zelf staan in bord.js. */
(function(){
"use strict";

const $ = s => document.querySelector(s);
const OPSLAG = "toMinicad.bord";
const VOORKEUR = "toMinicad.voorkeur";

let bord = Bord.lees(localStorage.getItem(OPSLAG)) || Bord.nieuwBord();
let voorkeur = { radio: true, kaart: true };
try{ Object.assign(voorkeur, JSON.parse(localStorage.getItem(VOORKEUR))); }catch(e){}

let radioStand = { soort: "wacht", tekst: "Radio verbinden…" };
let filter = null;                 /* enkel ploegen met deze status tonen */
let sleept = null;                 /* ploeg die nu versleept wordt */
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
    const uitkomst = actie(bord);
    if(JSON.stringify(bord) !== foto){
        vorige.push(foto);
        if(vorige.length > 30) vorige.shift();
        bewaar();
    }
    teken();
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

function ploegMenu(p, anker){

    const naarMelding = Bord.open(bord).filter(m => m.id !== p.meldingId);
    const zet = (status, reden) => () => doe(b => Bord.zetStatus(b, p.id, status, reden));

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
        h("div.menuRij", null,
            p.status !== "vrij" ? keuze("Beschikbaar", zet("vrij")) : null,
            p.status === "onderweg" ? keuze("Ter plaatse", zet("terplaatse")) : null,
            p.status === "terplaatse" ? keuze("Terug onderweg", zet("onderweg")) : null),
        h("span.menuTitel", null, "Naar melding"),
        naarMelding.map(m => keuze(Bord.kort(m), () => doe(b => Bord.koppel(b, p.id, m.id)), "menuItem")),
        keuze("Nieuwe melding met deze ploeg", () => openMelding(null, [p.id]), "menuItem"),
        h("span.menuTitel", null, "Niet beschikbaar"),
        h("div.menuRij", null, Bord.REDENEN.map(r => keuze(r, zet("nb", r)))),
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
    if($("#logVenster").open) tekenLog();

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

const VOLGORDE = { vrij: 0, onderweg: 1, terplaatse: 2, nb: 3 };

function tekenPloegen(){

    const zoek = $("#zoek").value.trim().toLowerCase();
    const past = p => (!filter || p.status === filter) &&
        (!zoek || [p.naam, p.notitie, p.reden, ...p.spelers].join(" ").toLowerCase().includes(zoek));

    const lijst = bord.ploegen.filter(past).sort((a, b) => VOLGORDE[a.status] - VOLGORDE[b.status] || opNaam(a, b));

    const groepen = Bord.DIENSTEN.map(dienst => {
        const leden = lijst.filter(p => p.dienst === dienst);
        return leden.length ? h("section.groep", null,
            h("h2", null, dienst, h("span", null, String(leden.length))),
            h("div.kaartjes", null, leden.map(ploegKaartje))) : null;
    }).filter(Boolean);

    $("#ploegen").replaceChildren(...(groepen.length ? groepen : [leegPloegen()]));
}

function leegPloegen(){
    if(bord.ploegen.length) return h("p.leeg", null, "Geen ploeg gevonden met deze zoekopdracht of filter.");
    return h("p.leeg", null, voorkeur.radio
        ? "Nog geen ploegen. Wie op de radio zit, verschijnt hier vanzelf. Je kan ploegen ook zelf inmelden."
        : "Nog geen ploegen. Zet de radio aan of meld hierboven een ploeg in.");
}

function ploegKaartje(p){

    const m = p.meldingId && Bord.melding(bord, p.meldingId);

    return h("button.ploeg." + p.status, {
        type: "button", draggable: true,
        onclick: e => ploegMenu(p, e.currentTarget),
        ondragstart: e => {
            sleept = p.id;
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
    },
        h("span.ploegKop", null,
            h("b", null, p.naam),
            p.tags.map(t => h("small", null, t)),
            teller(p.sinds)),
        p.spelers.length ? h("span.spelers", null, p.spelers.join(", ")) : null,
        h("span.ploegStatus", null, m ? Bord.STATUS[p.status] + " · " + Bord.kort(m) : (p.reden || Bord.STATUS[p.status])),
        p.notitie ? h("span.ploegNotitie", null, p.notitie) : null,
        p.radioWeg ? h("span.ploegWeg", null, "Niet meer op de radio") : null);
}

/* Maakt van een element een plek waar je een ploeg op kan laten vallen */
function dropDoel(e, actie){
    e.addEventListener("dragover", ev => { if(sleept){ ev.preventDefault(); e.classList.add("boven"); } });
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

    $("#meldingen").replaceChildren(
        ...open.map(meldingKaart),
        open.length ? "" : h("p.leeg", null, "Geen open meldingen. Maak er een met de knop hierboven of met de toets N."),
        dicht.length ? h("details.gesloten", { open: geslotenOpen, ontoggle: e => { geslotenOpen = e.target.open; } },
            h("summary", null, "Afgesloten (" + dicht.length + ")"),
            dicht.map(m => h("div.geslotenRij", null,
                h("div", null, h("b", null, Bord.kort(m)),
                    h("span", null, [Bord.uur(m.start) + " tot " + Bord.uur(m.eind), m.betrokken.join(", "), m.afloop].filter(Boolean).join(" · "))),
                h("button", { type: "button", onclick: () => doe(b => Bord.heropen(b, m.id)) }, "Heropenen")))) : "");
}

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
            ? h("button", { type: "button", title: "Toon op de kaart", onclick: () => toonOpKaart(plek) }, Bord.plekTekst(m.plek) || "Toon op de kaart")
            : Bord.plekTekst(m.plek)) : null,
        m.info ? h("p.info", null, m.info) : null,
        h("div.ploegRijen", null,
            ploegen.map(p => h("div.ploegRij." + p.status, null,
                h("b", null, p.naam),
                h("span", null, Bord.STATUS[p.status]), teller(p.sinds),
                p.status === "onderweg"
                    ? h("button", { type: "button", onclick: () => doe(b => Bord.zetStatus(b, p.id, "terplaatse")) }, "Is ter plaatse") : null,
                h("button.kruis", { type: "button", title: p.naam + " van deze melding halen", "aria-label": p.naam + " van deze melding halen",
                    onclick: () => doe(b => Bord.zetStatus(b, p.id, "vrij")) }, "×"))),
            h("button.ploegBij" + (ploegen.length ? "" : ".nodig"), { type: "button", onclick: e => kiesPloeg(m, e.currentTarget) },
                ploegen.length ? "Ploeg toevoegen" : "Nog geen ploeg. Ploeg toevoegen")),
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
            h("button", { type: "button", onclick: () => plaatsOpKaart(m) }, plek ? "Pin verplaatsen" : "Zet op kaart"),
            h("button", { type: "button", onclick: () => openMelding(m) }, "Bewerken"),
            h("button", { type: "button", onclick: () => openSluit(m) }, "Afsluiten")));

    return dropDoel(kaart, pid => doe(b => Bord.koppel(b, pid, m.id)));
}

function kiesPloeg(m, anker){
    const vrij = bord.ploegen.filter(p => p.status === "vrij")
        .sort((a, b) => Bord.DIENSTEN.indexOf(a.dienst) - Bord.DIENSTEN.indexOf(b.dienst) || opNaam(a, b));
    menu(anker,
        h("strong.menuKop", null, "Beschikbare ploegen"),
        vrij.length ? vrij.map(p => keuze(p.naam, () => doe(b => Bord.koppel(b, p.id, m.id)), "menuItem"))
                    : h("p.hint", null, "Er is nu geen ploeg beschikbaar."));
}

function tekenBalk(){
    const r = $("#radioKnop"), aantal = Bord.open(bord).length;
    r.dataset.stand = voorkeur.radio ? radioStand.soort : "uit";
    r.querySelector("span").textContent = voorkeur.radio ? radioStand.tekst : "Radio uit";
    r.setAttribute("aria-pressed", String(voorkeur.radio));
    $("#undoKnop").disabled = !vorige.length;
    $("#kaartKnop").setAttribute("aria-pressed", String(voorkeur.kaart));
    document.body.classList.toggle("zonderKaart", !voorkeur.kaart);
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
}

function zetTab(tab){ document.body.dataset.tab = tab; tekenBalk(); }

function toonKaart(){
    if(!voorkeur.kaart){ voorkeur.kaart = true; bewaarVoorkeur(); }
    zetTab("kaart");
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
    e.classList.remove("licht");
    void e.offsetWidth;
    e.classList.add("licht");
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
        doe(b => { const x = Bord.melding(b, m.id); if(x) x.pos = pos; });
    });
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
        const gekozen = ploegIds || [];
        const keuzes = bord.ploegen.filter(p => p.status === "vrij" || gekozen.includes(p.id)).sort(opNaam);
        $("#formPloegen .chips").replaceChildren(...(keuzes.length
            ? keuzes.map(p => h("label.vink", null, h("input", { type: "checkbox", name: "ploeg", value: p.id, checked: gekozen.includes(p.id) }), h("span", null, p.naam)))
            : [h("p.hint", null, "Er is nu geen ploeg beschikbaar.")]));
    }
    plekHint();
    $("#meldingVenster").showModal();
    form.titel.focus();
}

function plekHint(){
    const t = form.plek.value.trim();
    $("#plekHint").textContent = /^(\d{4,5}|[A-Za-z])$/.test(t)
        ? Bord.plekTekst(t) + (Kaart.zoekPlek(t) ? " komt op de kaart." : " staat niet op de kaart. Je kan de pin daarna zelf zetten.")
        : "";
}

form.plek.addEventListener("input", plekHint);
form.addEventListener("submit", () => {
    const g = { titel: form.titel.value, plek: form.plek.value, info: form.info.value, prio: +form.prio.value };
    if(bewerkt){ doe(b => Bord.wijzigMelding(b, bewerkt, g)); return; }
    g.ploegen = [...form.querySelectorAll("[name=ploeg]:checked")].map(i => i.value);
    doe(b => Bord.maakMelding(b, g));
});

$("#sjablonen").append(...Bord.SJABLONEN.map(([titel, prio]) => h("button", { type: "button", onclick: () => {
    form.titel.value = titel;
    form.prio.value = String(prio);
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

function tekenLog(){
    $("#log").replaceChildren(...(bord.log.length
        ? bord.log.map(l => h("li.log-" + l.soort, null, h("time", null, Bord.uur(l.t)), l.tekst))
        : [h("li", null, "Nog niets gebeurd in deze dienst.")]));
}
function openLog(){ sluitMenu(); tekenLog(); $("#logVenster").showModal(); }

$("#verslagKnop").onclick = async () => {
    let tekst = "Gekopieerd";
    try{ await navigator.clipboard.writeText(Bord.verslag(bord)); }catch(e){ tekst = "Kopiëren mislukt"; }
    $("#verslagKnop").textContent = tekst;
    setTimeout(() => { $("#verslagKnop").textContent = "Verslag kopiëren"; }, 2000);
};
$("#dienstKnop").onclick = () => $("#dienstVenster").showModal();
$("#dienstForm").addEventListener("submit", () => {
    $("#logVenster").close();
    doe(Bord.nieuweDienst);
    toast("Nieuwe dienst gestart", true);
});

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
$("#zoek").addEventListener("input", tekenPloegen);
$("#nieuwKnop").onclick = () => openMelding(null);
$("#undoKnop").onclick = ongedaan;
$("#logKnop").onclick = openLog;
$("#kaartKnop").onclick = () => { voorkeur.kaart = !voorkeur.kaart; bewaarVoorkeur(); stopPlaatsen(); tekenBalk(); };
$("#kaartHint button").onclick = stopPlaatsen;
document.querySelectorAll(".tabs button").forEach(b => { b.onclick = () => b.dataset.tab === "kaart" ? toonKaart() : zetTab(b.dataset.tab); });

/* Een ploeg terug op het bord laten vallen = beschikbaar */
dropDoel($("#ploegen"), pid => doe(b => Bord.zetStatus(b, pid, "vrij")));
/* Op de kop "Meldingen" laten vallen = nieuwe melding met die ploeg */
dropDoel($("#meldingenKop"), pid => { teken(); openMelding(null, [pid]); });

document.addEventListener("pointerdown", e => {
    if(!$("#menu").hidden && !e.target.closest("#menu")) sluitMenu();
});

document.addEventListener("keydown", e => {

    if(e.key === "Escape"){ sluitMenu(); stopPlaatsen(); return; }
    if(document.querySelector("dialog[open]") || e.target.matches("input, textarea")) return;

    if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z"){ e.preventDefault(); sluitMenu(); ongedaan(); return; }
    if(e.ctrlKey || e.metaKey || e.altKey) return;

    const acties = {
        n: () => openMelding(null), k: () => $("#kaartKnop").click(), l: openLog,
        i: () => { zetTab("ploegen"); $("#inmeld").focus(); }, "/": () => { zetTab("ploegen"); $("#zoek").focus(); }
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

Kaart.start({ bijPin: toonMelding });
teken();
tik();
setInterval(tik, 1000);
if(voorkeur.radio) startRadio();
if("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});

})();
