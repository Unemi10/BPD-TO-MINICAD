/* GASTHEER.JS — de regels van een gedeeld bord. Dit draait in de app van de eigenaar:
   die heeft het echte bord, kijkt na wat iemand mag en voert de actie uit.
   Hier staat niets over de verbinding (samen.js) of het scherm (app.js). */
(function(uit){
"use strict";

const in_node = typeof module !== "undefined";
const Bord = (in_node ? require("./bord.js") : window).Bord;
const Acties = (in_node ? require("./acties.js") : window).Acties;
const { schoonNaam, zelfde, goedeNaam } = (in_node ? require("./profiel.js") : window).Profiel;

const LEDEN_MAX = 10;
const BORD_MAX = 3000000;          /* tekens */
const LOG_MEE = 300;               /* zoveel regels van het logboek gaan naar de anderen */

const willekeurig = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, "0")).join("");

/* Een bord van iemand anders: enkel bekende velden van de juiste soort overhouden */
function netjes(ruw){
    const t = (v, max = 300) => typeof v === "string" ? v.slice(0, max) : "";
    const n = (v) => Number.isFinite(v) ? v : 0;
    const l = (v) => Array.isArray(v) ? v.filter(x => x && typeof x === "object") : [];
    const ts = (v) => Array.isArray(v) ? v.filter(x => typeof x === "string").map(x => x.slice(0, 80)) : [];
    const b = ruw && typeof ruw === "object" ? ruw : {};
    const schoon = Bord.nieuwBord();
    schoon.volgnr = n(b.volgnr);
    schoon.start = n(b.start) || Date.now();
    schoon.meldingen = l(b.meldingen).map(m => ({
        id: t(m.id, 40), nr: n(m.nr), titel: t(m.titel, 80) || "Melding", plek: t(m.plek, 60), prio: [1, 2, 3].includes(m.prio) ? m.prio : 2,
        info: t(m.info, 500), diensten: ts(m.diensten).filter(d => Bord.DIENSTEN.includes(d)),
        pos: m.pos && Number.isFinite(m.pos.x) && Number.isFinite(m.pos.y) ? { x: m.pos.x, y: m.pos.y } : null,
        start: n(m.start), eind: n(m.eind) || null, vanzelf: !!m.vanzelf, afloop: t(m.afloop), betrokken: ts(m.betrokken), burgers: ts(m.burgers),
        notities: l(m.notities).map(x => ({ t: n(x.t), tekst: t(x.tekst) }))
    }));
    schoon.ploegen = l(b.ploegen).map(p => ({
        id: t(p.id, 40), naam: t(p.naam, 40), dienst: Bord.DIENSTEN.includes(p.dienst) ? p.dienst : "Politie", spelers: ts(p.spelers), tags: ts(p.tags),
        status: Object.hasOwn(Bord.STATUS, p.status) ? p.status : "vrij", sinds: n(p.sinds), notitie: t(p.notitie, 80),
        meldingId: schoon.meldingen.some(m => m.id === p.meldingId && !m.eind) ? p.meldingId : null,
        radio: !!p.radio, radioWeg: !!p.radioWeg, gemist: n(p.gemist)
    })).filter(p => p.id && p.naam);
    schoon.burgers = l(b.burgers).map(x => ({ naam: t(x.naam, 40), aan: !!x.aan, aantal: n(x.aantal) })).filter(x => x.naam);
    schoon.log = l(b.log).map(x => Object.assign({ t: n(x.t), soort: t(x.soort, 20).replace(/[^a-z]/g, ""), tekst: t(x.tekst, 500) }, x.door ? { door: t(x.door, 24) } : {}));
    schoon.kanalen = l(b.kanalen).map(k => ({ id: t(k.id, 60), naam: t(k.naam, 60), aantal: n(k.aantal) })).filter(k => k.id).slice(0, 60);
    schoon.kanalenUit = ts(b.kanalenUit).slice(0, 60);
    Object.entries(b.tellingen && typeof b.tellingen === "object" ? b.tellingen : {}).forEach(([naam, aantal]) => Bord.zetTelling(schoon, naam.slice(0, 40), n(aantal)));
    return schoon;
}

/* Wat bewaard wordt: { id, bord, rev, radio, link: { code, rechten }, leden: [...] }
   Een lid: { id, naam, pub, rechten, wacht }. pub = de sleutel van die persoon (zie net.js),
   wacht = uitgenodigd maar nog niet aanvaard. */
const nieuw = (bord, radio) => ({ id: willekeurig(8), bord: netjes(bord), rev: 1, radio: !!radio, link: null, leden: [] });

/* stand = wat bewaard wordt, naam = de eigenaar. lid = null is altijd de eigenaar zelf. */
function maak(stand, naam){

    let vorige = [];               /* { door, foto }, voor ongedaan maken */
    const wie = (lid) => lid ? lid.id : "eigenaar";

    function plaats(){
        if(stand.leden.length >= LEDEN_MAX) throw new Error("Er kunnen hoogstens " + LEDEN_MAX + " mensen meewerken op een bord");
    }
    function lidMet(id){
        const lid = stand.leden.find(l => l.id === id);
        if(!lid) throw new Error("Deze persoon staat niet op je bord");
        return lid;
    }

    function uitnodigen(ander, rechten){
        ander = schoonNaam(ander);
        if(!goedeNaam(ander)) throw new Error("Geef een naam van 3 tot 24 letters of cijfers");
        if(zelfde(ander, naam)) throw new Error("Dat ben je zelf");
        const al = stand.leden.find(l => zelfde(l.naam, ander));
        if(al) throw new Error(al.naam + (al.wacht ? " is al uitgenodigd" : " werkt al mee op je bord"));
        plaats();
        const lid = { id: willekeurig(6), naam: ander, pub: null, rechten: Acties.schoonRechten(rechten), wacht: true };
        stand.leden.push(lid);
        return lid;
    }

    /* Iemand wil op het bord. persoon = { naam, pub }, code = van de link. Geeft het lid, of null. */
    function mee(persoon, code){
        let lid = stand.leden.find(l => l.pub === persoon.pub);
        if(!lid && code && stand.link && stand.link.code === code){
            /* Uitgenodigd met de naam, maar binnen met de link */
            lid = stand.leden.find(l => l.wacht && !l.pub && zelfde(l.naam, persoon.naam));
            if(!lid){
                plaats();
                lid = { id: willekeurig(6), naam: "", pub: null, rechten: stand.link.rechten.slice() };
                stand.leden.push(lid);
            }
            lid.pub = persoon.pub;
        }
        if(!lid) return null;
        lid.naam = goedeNaam(schoonNaam(persoon.naam)) ? schoonNaam(persoon.naam) : lid.naam || "TO";
        delete lid.wacht;
        return lid;
    }

    function weg(id){
        const lid = lidMet(id);
        stand.leden = stand.leden.filter(l => l !== lid);
        vorige = vorige.filter(v => v.door !== lid.id);
        return lid;
    }

    /* Een nieuwe link maakt de vorige ongeldig; rechten = null trekt ze in */
    function link(rechten){
        stand.link = rechten ? { code: willekeurig(10), rechten: Acties.schoonRechten(rechten) } : null;
    }

    function actie(lid, soort, args){
        const foto = JSON.stringify(stand.bord);
        const proef = JSON.parse(foto), kop = proef.log[0];
        Acties.voer(proef, soort, Array.isArray(args) ? args : [], lid ? lid.rechten : null);
        /* In het logboek staat wie het deed */
        for(const regel of proef.log){
            if(regel === kop) break;
            regel.door = lid ? lid.naam : naam;
        }
        const na = JSON.stringify(proef);
        if(na === foto) return;
        if(na.length > BORD_MAX) throw new Error("Dit bord is vol. Start een nieuwe dienst.");
        stand.bord = proef;
        stand.rev++;
        vorige.push({ door: wie(lid), foto });
        if(vorige.length > 10) vorige.shift();
    }

    /* Enkel je eigen laatste actie: anders draai je het werk van een ander terug */
    function ongedaan(lid){
        const top = vorige[vorige.length - 1];
        if(!top || top.door !== wie(lid)) throw new Error("Intussen deed iemand anders iets op het bord");
        vorige.pop();
        stand.bord = JSON.parse(top.foto);
        stand.rev++;
    }

    function radio(lijst){
        if(!Bord.syncRadio(stand.bord, lijst)) return false;
        stand.rev++;
        return true;
    }

    /* Het bord zoals het naar iemand gaat */
    function bordVoor(lid, radioStand){
        const top = vorige[vorige.length - 1];
        return {
            id: stand.id, rev: stand.rev, radio: stand.radio ? radioStand : "uit", undo: !!top && top.door === wie(lid),
            bord: lid ? Object.assign({}, stand.bord, { log: stand.bord.log.slice(0, LOG_MEE) }) : stand.bord
        };
    }

    /* Enkel de eigenaar ziet de link, de rechten van anderen en wie nog moet antwoorden */
    function info(lid, online){
        return {
            id: stand.id, van: naam, eigen: !lid, rechten: lid ? lid.rechten : null, link: lid ? null : stand.link,
            leden: [{ id: "eigenaar", naam, eigenaar: true, online: true }].concat(stand.leden.filter(l => !lid || !l.wacht).map(l =>
                Object.assign({ id: l.id, naam: l.naam, online: online(l) }, lid ? {} : { rechten: l.rechten, wacht: !!l.wacht })))
        };
    }

    return { stand, uitnodigen, mee, weg, lidMet, link, actie, ongedaan, radio, bordVoor, info, hernoem(n){ naam = n; }, stopt(){ vorige = []; } };
}

uit.Gastheer = { nieuw, maak, netjes, schoonNaam, goedeNaam, zelfde, willekeurig };

})(typeof module !== "undefined" ? module.exports : window);
