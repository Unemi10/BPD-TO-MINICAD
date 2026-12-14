/* PROFIEL.JS — profielen en statistieken, zonder scherm. Een profiel is nooit verplicht.
   De naam van je profiel is ook je naam op een gedeeld bord (samen.js): er is er maar één.

   Alles blijft in deze browser:
     { actief: id of null, laatst: id of null, lijst: [profiel, ...] }
     laatst   het laatst gebruikte profiel, ook als je nu zonder profiel werkt
     profiel  { id, naam, discord, foto, thema, achtergrond: { soort, kleur }, diensten }
     dienst   { bord, begin, actie, gezien, ms, ploegen, open, meldingen: { id: titel }, klaar }
   De achtergrondfoto staat apart (app.js), zodat ze niet telkens mee bewaard wordt.

   Een dienst telt vanaf "Ga in dienst als TO" of de eerste actie op het bord. Ze eindigt bij
   "Dienst beëindigen" (klaar), "Nieuwe dienst starten", of als er 4 uur niets meer gebeurde.
   De tijd loopt zolang de app open staat, tot een uur na de laatste actie. */
(function(uit){
"use strict";

/* De kleuren zelf staan in stijl.css, bij [data-thema] */
const THEMAS = [
    { id: "navy", naam: "Navy" },
    { id: "zwart", naam: "Zwart" },
    { id: "petrol", naam: "Petrol" },
    { id: "groen", naam: "Groen" },
    { id: "paars", naam: "Paars" },
    { id: "bordeaux", naam: "Bordeaux" }
];
const ACHTERGRONDEN = ["geen", "kleur", "foto"];

const MIN = 60000;
const NIEUW_NA = 240 * MIN;        /* zo lang niets gedaan = een nieuwe dienst */
const STIL_NA = 60 * MIN;          /* zo lang niets gedaan = de tijd loopt niet meer */
const GAT = 3 * MIN;               /* langer niet gezien = de app stond dicht */

const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const schoon = (tekst, max) => String(tekst || "").replace(/\s+/g, " ").trim().slice(0, max).trim();
const schoonNaam = v => schoon(String(v || "").normalize("NFC"), 24);
const zelfde = (a, b) => schoonNaam(a).toLowerCase() === schoonNaam(b).toLowerCase();
const goedeNaam = v => /^[\p{L}\p{N}._ -]{3,24}$/u.test(v);


/* ---------- Profielen ---------- */

const leeg = () => ({ actief: null, laatst: null, lijst: [] });

/* Herstelt bewaarde profielen; wat niet klopt, krijgt de gewone waarde */
function lees(tekst){
    let s;
    try{ s = JSON.parse(tekst); }catch(e){}
    if(!s || !Array.isArray(s.lijst)) return leeg();
    const lijst = s.lijst.filter(p => p && typeof p.id === "string" && schoon(p.naam, 24)).map(p => {
        const nieuw = { id: p.id, naam: schoon(p.naam, 24), discord: "", foto: "", thema: "navy",
            achtergrond: { soort: "geen", kleur: "#2f6fe4" }, diensten: Array.isArray(p.diensten) ? p.diensten.filter(geldigeDienst) : [] };
        wijzig(nieuw, p);
        return nieuw;
    });
    const bestaat = pid => lijst.some(p => p.id === pid) ? pid : null;
    return { actief: bestaat(s.actief), laatst: bestaat(s.laatst) || bestaat(s.actief), lijst };
}

const geldigeDienst = d => !!d && ["bord", "begin", "actie", "gezien", "ms", "ploegen", "open"].every(k => Number.isFinite(d[k]))
    && !!d.meldingen && typeof d.meldingen === "object";

const actief = s => s.lijst.find(p => p.id === s.actief) || null;
const laatst = s => s.lijst.find(p => p.id === s.laatst) || s.lijst[0] || null;

const metNaam = (s, naam) => s.lijst.find(p => zelfde(p.naam, naam)) || null;

/* Wat er mis is met een naam, of "". p = het profiel dat die naam krijgt, als het al bestaat */
function naamFout(s, naam, p){
    if(!goedeNaam(schoonNaam(naam))) return "Kies een naam van 3 tot 24 letters of cijfers";
    const al = metNaam(s, naam);
    return al && al !== p ? "Er bestaat al een profiel met die naam" : "";
}

/* Geeft null als de naam niet kan, zie naamFout */
function maak(s, naam){
    if(naamFout(s, naam)) return null;
    naam = schoonNaam(naam);
    const p = { id: id(), naam, discord: "", foto: "", thema: "navy", achtergrond: { soort: "geen", kleur: "#2f6fe4" }, diensten: [] };
    s.lijst.push(p);
    s.actief = s.laatst = p.id;
    return p;
}

/* Geeft false als de naam niet kan, zie naamFout */
function hernoem(s, p, naam){
    if(naamFout(s, naam, p)) return false;
    p.naam = schoonNaam(naam);
    return true;
}

/* Vroeger had je om te delen een apart account met een eigen naam. Zorgt dat er een profiel
   actief is waarmee je verder kan delen. De naam van je profiel gaat voor. */
function voegSamen(s, accountNaam){
    const p = actief(s);
    if(p && goedeNaam(p.naam) || !goedeNaam(schoonNaam(accountNaam))) return;
    const al = metNaam(s, accountNaam), vorig = laatst(s);
    if(al) kies(s, al.id);
    else if(p) hernoem(s, p, accountNaam);
    else if(vorig && goedeNaam(vorig.naam)) kies(s, vorig.id);
    else maak(s, accountNaam);
}

function wijzig(p, w){
    if(typeof w.discord === "string") p.discord = schoon(w.discord.replace(/^\s*@/, ""), 37);
    if(typeof w.foto === "string" && /^(data:image\/|$)/.test(w.foto)) p.foto = w.foto;
    if(THEMAS.some(t => t.id === w.thema)) p.thema = w.thema;
    const a = w.achtergrond || {};
    if(ACHTERGRONDEN.includes(a.soort)) p.achtergrond.soort = a.soort;
    if(/^#[0-9a-f]{6}$/i.test(a.kleur)) p.achtergrond.kleur = a.kleur;
}

/* null = verder zonder profiel */
function kies(s, pid){
    s.actief = s.lijst.some(p => p.id === pid) ? pid : null;
    if(s.actief) s.laatst = s.actief;
}

function verwijder(s, pid){
    s.lijst = s.lijst.filter(p => p.id !== pid);
    if(s.actief === pid) s.actief = null;
    if(s.laatst === pid) s.laatst = null;
}


/* ---------- Diensten bijhouden ---------- */

/* Wat we van een bord moeten onthouden om te zien wat een actie veranderde */
const merk = bord => ({ start: bord.start, ids: bord.meldingen.map(m => m.id) });

function dienstVan(p, bord, nu){
    const d = p.diensten.filter(x => x.bord === bord.start).pop();
    return d && !d.klaar && nu - d.actie <= NIEUW_NA ? d : null;
}

function eindig(p, bord, nu){
    const d = dienstVan(p, bord, nu);
    if(!d) return;
    tel(p, bord, nu);
    d.klaar = true;
}

/* Elke minuut en bij elke actie. Geeft true als er iets te bewaren is. */
function tel(p, bord, nu){
    const d = p && dienstVan(p, bord, nu);
    if(!d) return false;
    const gat = nu - d.gezien;
    if(gat > 0 && gat <= GAT && nu - d.actie <= STIL_NA) d.ms += gat;
    d.gezien = nu;
    d.ploegen = Math.max(d.ploegen, bord.ploegen.filter(x => !x.radioWeg).length);
    d.open = Math.max(d.open, bord.meldingen.filter(m => !m.eind).length);
    return true;
}

/* Naar een ander bord tijdens een shift (samenwerken): het blijft dezelfde dienst */
function verhuis(p, van, naar, nu){
    const d = p && van.start !== naar.start && dienstVan(p, van, nu);
    if(d && !dienstVan(p, naar, nu)) d.bord = naar.start;
}

/* In dienst gaan: verder met de dienst die nog loopt, of een nieuwe */
function begin(p, bord, nu){
    let d = dienstVan(p, bord, nu);
    if(!d){
        d = { bord: bord.start, begin: nu, actie: nu, gezien: nu, ms: 0, ploegen: 0, open: 0, meldingen: {} };
        p.diensten.push(d);
    }
    tel(p, bord, nu);
    d.actie = nu;
    return d;
}

/* Na elke actie van de TO; voor = merk(bord) van net ervoor */
function actie(p, voor, bord, nu){
    /* "Nieuwe dienst starten" is zelf nog geen dienst */
    if(!p || voor.start !== bord.start) return;
    const d = begin(p, bord, nu);
    bord.meldingen.forEach(m => {
        if(!voor.ids.includes(m.id) || m.id in d.meldingen) d.meldingen[m.id] = m.titel;
    });
}

/* Een melding die met Ongedaan maken verdwijnt, telt niet mee.
   Verwijderen via Beheer doet dat niet: die melding is wel gebeurd. */
function ongedaan(s, voor, bord){
    const weg = voor.ids.filter(x => !bord.meldingen.some(m => m.id === x));
    s.lijst.forEach(p => p.diensten.forEach(d => weg.forEach(x => { delete d.meldingen[x]; })));
}


/* ---------- Statistieken ---------- */

function statistiek(p){
    const diensten = p.diensten.map(d => ({ begin: d.begin, ms: d.ms, meldingen: Object.keys(d.meldingen).length, ploegen: d.ploegen, open: d.open }));
    const som = k => diensten.reduce((n, d) => n + d[k], 0);
    const top = k => diensten.reduce((n, d) => Math.max(n, d[k]), 0);

    const titels = new Map();
    p.diensten.forEach(d => Object.values(d.meldingen).forEach(t => titels.set(t, (titels.get(t) || 0) + 1)));
    const vaakst = [...titels].sort((a, b) => b[1] - a[1])[0];

    return {
        diensten: diensten.length,
        ms: som("ms"),
        meldingen: som("meldingen"),
        gemiddeld: diensten.length ? som("meldingen") / diensten.length : 0,
        langste: top("ms"),
        drukste: top("meldingen"),
        ploegen: top("ploegen"),
        open: top("open"),
        vaakst: vaakst ? { titel: vaakst[0], aantal: vaakst[1] } : null,
        laatste: diensten.slice(-5).reverse()
    };
}

uit.Profiel = { THEMAS, schoonNaam, zelfde, goedeNaam, naamFout, metNaam, voegSamen, lees, actief, laatst, maak, hernoem, wijzig, kies, verwijder, merk, tel, verhuis, begin, eindig, actie, ongedaan, statistiek };

})(typeof module !== "undefined" ? module.exports : window);
