/* KAART.JS — de kaart met een pin per open melding.
   Posities lopen van 0 tot 1 (x = links naar rechts, y = boven naar onder),
   net zoals in postcodes.js. */
(function(){
"use strict";

const B = 1000, H = 1500;          /* basismaat van de kaart (verhouding 2:3) */
const MAX = 8;

let vak, beeld, laag, s = 0, x = 0, y = 0;
/* "vol" = vult het venster, "heel" = hele kaart, "pins" = alle pins, "" = zelf gekozen.
   Blijft gelden als het venster een andere grootte krijgt. */
let stand = "vol";
let pins = [], bijPin = null, plaatsen = null;
let los = false, bijSleep = null;   /* los = het slotje staat open: pins zijn te verslepen */

/* Plek van een postcode of knooppunt, of null */
function zoekPlek(plek){
    const t = String(plek || "").trim().toUpperCase();
    const lijst = window.POSTCODE_PLEKKEN || {};
    return Object.prototype.hasOwnProperty.call(lijst, t) ? lijst[t] : null;
}

/* heel = de hele kaart past in het venster, vol = ze vult het venster zonder lege randen */
const heel = () => Math.min(vak.clientWidth / B, vak.clientHeight / H);
const vol = () => Math.max(vak.clientWidth / B, vak.clientHeight / H);

/* Binnen de randen houden; is de kaart smaller dan het venster, dan in het midden */
const binnen = (pos, maat, ruimte) => maat <= ruimte ? (ruimte - maat) / 2 : Math.min(0, Math.max(ruimte - maat, pos));

function teken(){
    const w = vak.clientWidth, h = vak.clientHeight;
    if(!w || !h) return;
    /* Enkel "heel" en "pins" mogen lege randen geven */
    s = Math.min(MAX, Math.max(stand === "heel" || stand === "pins" ? heel() : vol(), s));
    x = binnen(x, B * s, w);
    y = binnen(y, H * s, h);
    beeld.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
    for(const p of pins) p.knop.style.transform = `translate(${x + p.x * B * s}px, ${y + p.y * H * s}px)`;
}

function vullen(){
    stand = "vol";
    s = vol();
    x = (vak.clientWidth - B * s) / 2;
    y = vak.clientHeight / 2 - H * s * .58;      /* iets onder het midden: daar ligt de stad */
    teken();
}

function alles(){
    stand = "heel";
    s = heel();
    teken();
}

function zoom(factor, px, py){
    if(px === undefined){ px = vak.clientWidth / 2; py = vak.clientHeight / 2; }
    const oud = s;
    /* Uitzoomen stopt zodra de kaart het venster net vult */
    s = Math.min(MAX, Math.max(Math.min(oud, vol()), s * factor));
    if(s >= vol()) stand = "";
    x = px - (px - x) * s / oud;
    y = py - (py - y) * s / oud;
    teken();
}

function naar(pos){
    stand = "";
    s = Math.max(s, 2.2);
    x = vak.clientWidth / 2 - pos.x * B * s;
    y = vak.clientHeight / 2 - pos.y * H * s;
    teken();
}

/* Alle pins samen in beeld. Geeft false als er geen pins zijn. */
function allePins(){
    if(!pins.length) return false;
    const xs = pins.map(p => p.x * B), ys = pins.map(p => p.y * H);
    const x1 = Math.min(...xs), x2 = Math.max(...xs), y1 = Math.min(...ys), y2 = Math.max(...ys);
    const w = vak.clientWidth, h = vak.clientHeight;
    /* 55 px ruimte rondom: een pin steekt 36 px boven zijn punt uit */
    s = Math.min(2.5, (w - 110) / Math.max(1, x2 - x1), (h - 110) / Math.max(1, y2 - y1));
    s = Math.max(heel(), s);
    stand = "pins";
    x = w / 2 - (x1 + x2) / 2 * s;
    y = h / 2 - (y1 + y2) / 2 * s + 15;
    teken();
    return true;
}

/* lijst: [{ id, nr, prio, x, y, tekst }] */
function zetPins(lijst){
    laag.textContent = "";
    pins = lijst.map(p => {
        const knop = document.createElement("button");
        knop.type = "button";
        knop.className = "pin p" + p.prio;
        knop.title = p.tekst;
        knop.setAttribute("aria-label", p.tekst);
        knop.append(Object.assign(document.createElement("span"), { textContent: p.nr }));
        laag.append(knop);
        const pin = { x: p.x, y: p.y, knop };
        maakPinSleepbaar(pin, p.id);
        return pin;
    });
    teken();
}

/* Gewone klik = naar de melding. Met het slotje open kan je de pin ook verslepen. */
function maakPinSleepbaar(pin, id){
    let begin = null, versleept = false;
    pin.knop.onclick = () => { if(!versleept) bijPin(id); versleept = false; };
    pin.knop.addEventListener("pointerdown", e => {
        versleept = false;
        if(!los || plaatsen || e.button !== 0) return;
        begin = { x: e.clientX, y: e.clientY, px: pin.x, py: pin.y };
        pin.knop.setPointerCapture(e.pointerId);
    });
    pin.knop.addEventListener("pointermove", e => {
        if(!begin) return;
        const dx = e.clientX - begin.x, dy = e.clientY - begin.y;
        if(Math.hypot(dx, dy) > 4) versleept = true;
        if(!versleept) return;
        pin.x = Math.min(1, Math.max(0, begin.px + dx / (B * s)));
        pin.y = Math.min(1, Math.max(0, begin.py + dy / (H * s)));
        teken();
    });
    pin.knop.addEventListener("pointerup", () => {
        const klaar = begin && versleept;
        begin = null;
        if(klaar) bijSleep(id, { x: pin.x, y: pin.y });
    });
    pin.knop.addEventListener("pointercancel", () => {
        if(begin){ pin.x = begin.px; pin.y = begin.py; teken(); }
        begin = null;
    });
}

function zetLos(aan){
    los = aan;
    vak.classList.toggle("los", aan);
}

/* De volgende klik op de kaart gaat naar klaar(pos); null = stoppen */
function kiesPlek(klaar){
    plaatsen = klaar;
    vak.classList.toggle("plaatsen", !!klaar);
}

function start(opties){

    vak = document.getElementById("kaart");
    beeld = document.getElementById("kaartBeeld");
    laag = document.getElementById("pins");
    bijPin = opties.bijPin;
    bijSleep = opties.bijSleep;

    vak.addEventListener("wheel", e => {
        e.preventDefault();
        const r = vak.getBoundingClientRect();
        zoom(Math.exp(-e.deltaY * .0016), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });

    let sleep = null;

    vak.addEventListener("pointerdown", e => {
        if(e.button !== 0 || (e.target.closest(".pin") && !plaatsen)) return;
        sleep = { x: e.clientX, y: e.clientY, x0: x, y0: y, ver: false };
        vak.setPointerCapture(e.pointerId);
    });
    vak.addEventListener("pointermove", e => {
        if(!sleep) return;
        const dx = e.clientX - sleep.x, dy = e.clientY - sleep.y;
        if(Math.hypot(dx, dy) > 4) sleep.ver = true;
        if(!sleep.ver) return;
        if(s >= vol()) stand = "";
        x = sleep.x0 + dx;
        y = sleep.y0 + dy;
        teken();
    });
    vak.addEventListener("pointerup", e => {
        const klik = sleep && !sleep.ver;
        sleep = null;
        if(!klik || !plaatsen) return;
        const r = vak.getBoundingClientRect();
        const pos = { x: (e.clientX - r.left - x) / (B * s), y: (e.clientY - r.top - y) / (H * s) };
        if(pos.x >= 0 && pos.x <= 1 && pos.y >= 0 && pos.y <= 1) plaatsen(pos);
    });
    vak.addEventListener("pointercancel", () => { sleep = null; });

    document.querySelectorAll("[data-zoom]").forEach(k => {
        k.onclick = () => +k.dataset.zoom ? zoom(+k.dataset.zoom) : alles();
    });

    /* Andere grootte: wat in het midden stond, blijft in het midden */
    let breed = 0, hoog = 0;
    new ResizeObserver(() => {
        const w = vak.clientWidth, h = vak.clientHeight;
        if(!w || !h) return;
        if(stand === "vol") vullen();
        else if(stand === "heel") alles();
        else if(stand !== "pins" || !allePins()){
            const oud = s;
            stand = "";
            s = Math.max(vol(), s);
            x = w / 2 - (breed / 2 - x) * s / oud;
            y = h / 2 - (hoog / 2 - y) * s / oud;
            teken();
        }
        breed = w;
        hoog = h;
    }).observe(vak);
}

window.Kaart = { start, zetPins, allePins, naar, kiesPlek, zoekPlek, zetLos };
})();
