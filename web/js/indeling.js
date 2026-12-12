/* INDELING.JS — de drie vensters (ploegen, kaart, meldingen) vrij plaatsen.
   Zelfde idee als in TO-MINICAD: de indeling is een boom van verdelingen.
     { d: "h", r: 0.4, a: ..., b: ... }   a links van b, a krijgt 40%
     { d: "v", r: 0.6, a: ..., b: ... }   a boven b, a krijgt 60%
   Een venster verplaats je met zijn greep:
     rand van een ander venster  → ernaast, erboven of eronder
     midden van een ander venster → van plaats wisselen
     rand van het scherm          → over de volledige hoogte of breedte */
(function(uit){
"use strict";

const VENSTERS = ["ploegen", "kaart", "meldingen"];
const TUSSEN = 12;                 /* ruimte tussen de vensters, en aan de rand */
const SMAL = 900;                  /* tot deze breedte: tabbladen, geen indeling */

/* Zelfde namen als in TO-MINICAD */
const OPSTELLINGEN = {
    naast: { naam: "Naast", uitleg: "Drie naast elkaar",
             boom: { d: "h", r: .36, a: "ploegen", b: { d: "h", r: .57, a: "kaart", b: "meldingen" } } },
    onder: { naam: "Onder", uitleg: "Drie onder elkaar",
             boom: { d: "v", r: .36, a: "ploegen", b: { d: "v", r: .5, a: "meldingen", b: "kaart" } } },
    boven: { naam: "Boven", uitleg: "Ploegen en meldingen boven, kaart onder",
             boom: { d: "v", r: .55, a: { d: "h", r: .55, a: "ploegen", b: "meldingen" }, b: "kaart" } },
    kolom: { naam: "Kolom", uitleg: "Ploegen links, meldingen en kaart rechts",
             boom: { d: "h", r: .5, a: "ploegen", b: { d: "v", r: .55, a: "meldingen", b: "kaart" } } }
};

/* Automatisch op een kleinere laptop: de kaart onder de ploegen */
const AUTO_KLEIN = { d: "h", r: .62, a: { d: "v", r: .6, a: "ploegen", b: "kaart" }, b: "meldingen" };


/* ---------- De boom (zonder scherm, getest in test/) ---------- */

const kopie = b => JSON.parse(JSON.stringify(b));

/* Elk venster precies één keer, en geen onbruikbare verhoudingen */
function geldig(boom){
    const gezien = [];
    const ok = n => typeof n === "string"
        ? VENSTERS.includes(n) && !gezien.includes(n) && !!gezien.push(n)
        : !!n && (n.d === "h" || n.d === "v") && n.r > .04 && n.r < .96 && ok(n.a) && ok(n.b);
    return ok(boom) && gezien.length === VENSTERS.length;
}

function zonder(n, id){
    if(typeof n === "string") return n === id ? null : n;
    const a = zonder(n.a, id), b = zonder(n.b, id);
    return a && b ? { d: n.d, r: n.r, a, b } : a || b;
}

function vervang(n, f){
    return typeof n === "string" ? f(n) : { d: n.d, r: n.r, a: vervang(n.a, f), b: vervang(n.b, f) };
}

/* Legt venster id op een nieuwe plaats. doel = null betekent: rand van het scherm.
   kant = links | rechts | boven | onder | wissel */
function verplaats(boom, id, doel, kant){

    if(kant === "wissel") return vervang(boom, n => n === id ? doel : n === doel ? id : n);

    const d = kant === "links" || kant === "rechts" ? "h" : "v";
    const eerst = kant === "links" || kant === "boven";
    const rest = zonder(boom, id);

    if(!doel) return { d, r: eerst ? .34 : .66, a: eerst ? id : rest, b: eerst ? rest : id };
    return vervang(rest, n => n === doel ? { d, r: .5, a: eerst ? id : n, b: eerst ? n : id } : n);
}


/* ---------- Het scherm ---------- */

let vak, stand = null, zichtbaar, gewijzigd;
let scheidingen = [];
let versleept = false;             /* tijdens het slepen van een scheiding niets hertekenen wat ze weghaalt */

const el = id => document.querySelector('[data-venster="' + id + '"]');

/* stand: null = automatisch, een naam uit OPSTELLINGEN, of een eigen boom */
function huidig(){
    if(stand && typeof stand === "object") return stand;
    if(stand) return kopie(OPSTELLINGEN[stand].boom);
    return kopie(vak.clientWidth > 1250 ? OPSTELLINGEN.naast.boom : AUTO_KLEIN);
}

function zet(nieuw){
    stand = nieuw;
    gewijzigd(stand);
    teken();
}

/* Boom met enkel de zichtbare vensters; bron = de knoop waarvan r aangepast wordt */
function snoei(n){
    if(typeof n === "string") return zichtbaar(n) ? n : null;
    const a = snoei(n.a), b = snoei(n.b);
    return a && b ? { bron: n, a, b } : a || b;
}

function teken(){

    if(innerWidth <= SMAL){
        VENSTERS.forEach(id => el(id).removeAttribute("style"));
        scheidingen.forEach(s => s.remove());
        scheidingen = [];
        return;
    }

    const boom = huidig();
    let teller = 0;

    const plaats = (n, x, y, w, h) => {

        if(typeof n === "string"){
            Object.assign(el(n).style, { left: x + "px", top: y + "px", width: Math.max(0, w) + "px", height: Math.max(0, h) + "px" });
            return;
        }

        const hor = n.bron.d === "h";
        const eerste = Math.max(0, ((hor ? w : h) - TUSSEN) * n.bron.r);
        const s = scheidingen[teller] || (scheidingen[teller] = maakScheiding());
        teller++;

        s.knoop = n.bron;
        s.boom = boom;
        s.start = hor ? x : y;
        s.maat = (hor ? w : h) - TUSSEN;
        s.hor = hor;
        s.className = "scheiding " + (hor ? "hor" : "ver");
        s.setAttribute("aria-orientation", hor ? "vertical" : "horizontal");
        s.setAttribute("aria-valuenow", String(Math.round(n.bron.r * 100)));
        Object.assign(s.style, hor
            ? { left: x + eerste + "px", top: y + "px", width: TUSSEN + "px", height: h + "px" }
            : { left: x + "px", top: y + eerste + "px", width: w + "px", height: TUSSEN + "px" });

        if(hor){
            plaats(n.a, x, y, eerste, h);
            plaats(n.b, x + eerste + TUSSEN, y, w - eerste - TUSSEN, h);
        }else{
            plaats(n.a, x, y, w, eerste);
            plaats(n.b, x, y + eerste + TUSSEN, w, h - eerste - TUSSEN);
        }
    };

    plaats(snoei(boom), TUSSEN, TUSSEN, vak.clientWidth - 2 * TUSSEN, vak.clientHeight - 2 * TUSSEN);
    scheidingen.splice(teller).forEach(s => s.remove());
}

function maakScheiding(){

    const s = document.createElement("div");
    s.tabIndex = 0;
    s.setAttribute("role", "separator");
    s.setAttribute("aria-label", "Grootte van de vensters");
    s.title = "Slepen om de grootte aan te passen";
    vak.append(s);

    const naar = r => {
        const min = Math.min(.45, Math.max(.1, 220 / s.maat));
        s.knoop.r = Math.min(1 - min, Math.max(min, r));
        stand = s.boom;
        teken();
    };

    s.addEventListener("pointerdown", e => {
        e.preventDefault();
        s.setPointerCapture(e.pointerId);
        versleept = true;
        document.body.classList.add("vensterSleept");
    });
    s.addEventListener("pointermove", e => {
        if(!versleept || !s.hasPointerCapture(e.pointerId)) return;
        const r = vak.getBoundingClientRect();
        naar(((s.hor ? e.clientX - r.left : e.clientY - r.top) - s.start - TUSSEN / 2) / s.maat);
    });
    const klaar = () => {
        if(!versleept) return;
        versleept = false;
        document.body.classList.remove("vensterSleept");
        gewijzigd(stand);
    };
    s.addEventListener("pointerup", klaar);
    s.addEventListener("pointercancel", klaar);
    s.addEventListener("keydown", e => {
        const stap = { ArrowLeft: -.03, ArrowUp: -.03, ArrowRight: .03, ArrowDown: .03 }[e.key];
        if(!stap) return;
        e.preventDefault();
        naar(s.knoop.r + stap);
        gewijzigd(stand);
    });
    return s;
}

/* Waar komt venster id terecht als je hier loslaat? { doel, kant, vlak } of null */
function zoekDoel(id, px, py){

    const r = vak.getBoundingClientRect();
    if(px < r.left || px > r.right || py < r.top || py > r.bottom) return null;

    const helft = (v, kant, f) => ({
        left: kant === "rechts" ? v.left + v.width * (1 - f) : v.left,
        top: kant === "onder" ? v.top + v.height * (1 - f) : v.top,
        width: kant === "links" || kant === "rechts" ? v.width * f : v.width,
        height: kant === "boven" || kant === "onder" ? v.height * f : v.height
    });

    const RAND = 24;
    const rand = px - r.left < RAND ? "links" : r.right - px < RAND ? "rechts"
               : py - r.top < RAND ? "boven" : r.bottom - py < RAND ? "onder" : null;
    if(rand) return { doel: null, kant: rand, vlak: helft(r, rand, .34) };

    for(const doel of VENSTERS){
        if(doel === id || !zichtbaar(doel)) continue;
        const v = el(doel).getBoundingClientRect();
        if(px < v.left || px > v.right || py < v.top || py > v.bottom) continue;
        const x = (px - v.left) / v.width, y = (py - v.top) / v.height;
        const [kant, afstand] = Object.entries({ links: x, rechts: 1 - x, boven: y, onder: 1 - y }).sort((a, b) => a[1] - b[1])[0];
        return afstand > .3 ? { doel, kant: "wissel", vlak: v } : { doel, kant, vlak: helft(v, kant, .5) };
    }
    return null;
}

function maakGreep(greep){

    const id = greep.closest("[data-venster]").dataset.venster;
    const licht = document.getElementById("vensterLicht");
    let bezig = false, doel = null;

    const stop = () => {
        bezig = false;
        doel = null;
        licht.hidden = true;
        el(id).classList.remove("verplaatst");
        document.body.classList.remove("vensterSleept");
    };

    greep.addEventListener("pointerdown", e => {
        if(e.button !== 0) return;
        e.preventDefault();
        greep.setPointerCapture(e.pointerId);
        bezig = true;
        el(id).classList.add("verplaatst");
        document.body.classList.add("vensterSleept");
    });
    greep.addEventListener("pointermove", e => {
        if(!bezig) return;
        doel = zoekDoel(id, e.clientX, e.clientY);
        licht.hidden = !doel;
        if(doel) for(const k of ["left", "top", "width", "height"]) licht.style[k] = doel.vlak[k] + "px";
    });
    greep.addEventListener("pointerup", () => {
        const d = bezig && doel;
        stop();
        if(d) zet(verplaats(huidig(), id, d.doel, d.kant));
    });
    greep.addEventListener("pointercancel", stop);
    document.addEventListener("keydown", e => { if(bezig && e.key === "Escape") stop(); });
}

/* opties: { stand, zichtbaar(id), gewijzigd(stand) } */
function start(opties){
    vak = document.getElementById("scherm");
    zichtbaar = opties.zichtbaar;
    gewijzigd = opties.gewijzigd;
    const s = opties.stand;
    stand = typeof s === "string" ? (OPSTELLINGEN[s] ? s : null) : geldig(s) ? s : null;
    document.querySelectorAll(".greep").forEach(maakGreep);
    new ResizeObserver(teken).observe(vak);
    teken();
}

uit.Indeling = { OPSTELLINGEN, geldig, verplaats, start, teken, zet, stand: () => stand };

})(typeof module !== "undefined" ? module.exports : window);
