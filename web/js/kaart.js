/* KAART.JS — de kaart met een pin per open melding.
   Posities lopen van 0 tot 1 (x = links naar rechts, y = boven naar onder),
   net zoals in postcodes.js. */
(function(){
"use strict";

const B = 1000, H = 1500;          /* basismaat van de kaart (verhouding 2:3) */
const MAX = 8;

let vak, beeld, laag, s = 0, x = 0, y = 0;
let heel = true;                   /* hele kaart in beeld? Dan blijft dat zo bij een andere grootte */
let pins = [], bijPin = null, plaatsen = null;

/* Plek van een postcode of knooppunt, of null */
function zoekPlek(plek){
    const t = String(plek || "").trim().toUpperCase();
    const lijst = window.POSTCODE_PLEKKEN || {};
    return Object.prototype.hasOwnProperty.call(lijst, t) ? lijst[t] : null;
}

const minimum = () => Math.min(vak.clientWidth / B, vak.clientHeight / H);

function teken(){
    const w = vak.clientWidth, h = vak.clientHeight;
    if(!w || !h) return;
    s = Math.min(MAX, Math.max(minimum(), s));
    heel = s <= minimum() * 1.01;
    /* Het midden van het vak blijft altijd op de kaart */
    x = Math.min(w / 2, Math.max(w / 2 - B * s, x));
    y = Math.min(h / 2, Math.max(h / 2 - H * s, y));
    beeld.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
    for(const p of pins) p.knop.style.transform = `translate(${x + p.x * B * s}px, ${y + p.y * H * s}px)`;
}

function alles(){
    s = minimum();
    x = (vak.clientWidth - B * s) / 2;
    y = (vak.clientHeight - H * s) / 2;
    teken();
}

function zoom(factor, px, py){
    if(px === undefined){ px = vak.clientWidth / 2; py = vak.clientHeight / 2; }
    const oud = s;
    s = Math.min(MAX, Math.max(minimum(), s * factor));
    x = px - (px - x) * s / oud;
    y = py - (py - y) * s / oud;
    teken();
}

function naar(pos){
    s = Math.max(s, 2.2);
    x = vak.clientWidth / 2 - pos.x * B * s;
    y = vak.clientHeight / 2 - pos.y * H * s;
    teken();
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
        knop.onclick = () => bijPin(p.id);
        laag.append(knop);
        return { x: p.x, y: p.y, knop };
    });
    teken();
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

    new ResizeObserver(() => {
        if(!vak.clientWidth || !vak.clientHeight) return;
        if(heel || !s) alles(); else teken();
    }).observe(vak);
}

window.Kaart = { start, zetPins, naar, kiesPlek, zoekPlek };
})();
