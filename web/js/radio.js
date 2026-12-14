/* RADIO.JS — haalt elke 12 seconden op wie er op de radio zit.
   Nieuwe radio van BelgiëPD: GET /api/v1/radio/users, met een sleutel (Bearer, recht "radio-users:read").
   De sleutel staat enkel in localStorage op deze computer, NOOIT in de code of de repo:
   de repo is openbaar. Je vult hem in onder Beheer > Radio. */
(function(){
"use strict";

const SERVERS = {
    beta: { naam: "Beta", adres: "https://beta.belgiepd.be/api/v1/radio/users" },
    main: { naam: "Main", adres: "https://app.belgiepd.be/api/v1/radio/users" }   /* vermoedelijk, nog te bevestigen */
};
const INSTELLING = "toMinicad.radio";
const ELKE_MS = 12000;

/* { server: "beta" | "main", sleutels: { beta: "", main: "" } } */
function instelling(){
    const i = { server: "beta", sleutels: { beta: "", main: "" } };
    try{
        const ruw = JSON.parse(localStorage.getItem(INSTELLING));
        if(ruw && SERVERS[ruw.server]) i.server = ruw.server;
        if(ruw && ruw.sleutels) Object.keys(SERVERS).forEach(s => { if(typeof ruw.sleutels[s] === "string") i.sleutels[s] = ruw.sleutels[s]; });
    }catch(e){}
    return i;
}

/* Alles wat nu de radio ophaalt (het gewone bord en een gedeeld bord), om te herstarten na een wijziging */
const lopend = new Set();

function zet(wijziging){
    const i = instelling();
    if(wijziging.server && SERVERS[wijziging.server]) i.server = wijziging.server;
    if(wijziging.sleutels) Object.assign(i.sleutels, wijziging.sleutels);
    Object.keys(i.sleutels).forEach(s => { i.sleutels[s] = String(i.sleutels[s] || "").trim(); });
    try{ localStorage.setItem(INSTELLING, JSON.stringify(i)); }catch(e){}
    [...lopend].forEach(herstart => herstart());     /* kopie: herstarten haalt uit de lijst en zet terug */
}

/* Een fout met een korte tekst voor de bovenbalk */
function fout(kort, uitleg){ const e = new Error(uitleg || kort); e.kort = kort; return e; }

/* Elk hun eigen: het gewone bord en een gedeeld bord (samen.js) mogen elkaar niet stilleggen */
function maak(){

    let timer = null, ronde = 0, bijNu = null;
    const herstart = () => { if(bijNu) start(bijNu); };

    /* bij.gebruikers(lijst) bij een antwoord, bij.fout(uitleg, kort) als het misloopt */
    function start(bij){

        stop();
        bijNu = bij;
        lopend.add(herstart);
        const mijn = ronde;

        const haal = async () => {
            let data = null, probleem = null;
            try{
                const i = instelling();
                const sleutel = i.sleutels[i.server];
                if(!sleutel) throw fout("Geen radiosleutel", "Geen sleutel voor " + SERVERS[i.server].naam + ": vul hem in onder Beheer > Radio");
                let antwoord;
                try{
                    antwoord = await fetch(SERVERS[i.server].adres, {
                        headers: { Accept: "application/json", Authorization: "Bearer " + sleutel },
                        signal: AbortSignal.timeout(10000)
                    });
                }catch(e){
                    throw fout("Radio onbereikbaar", "Geen verbinding met " + SERVERS[i.server].naam);
                }
                if(antwoord.status === 401) throw fout("Radiosleutel ongeldig", "De sleutel werd geweigerd (401)");
                if(antwoord.status === 403) throw fout("Sleutel zonder radiorecht", "De sleutel heeft het recht radio-users:read niet (403)");
                if(!antwoord.ok) throw fout("Radio onbereikbaar", "HTTP " + antwoord.status);
                data = await antwoord.json();
                if(!data || !Array.isArray(data.users)) throw fout("Radio onbereikbaar", "Onverwacht antwoord van de radio");
            }catch(e){
                probleem = e && e.kort ? e : fout("Radio onbereikbaar", String(e && e.message || e));
            }
            if(mijn !== ronde) return;          /* intussen gestopt */
            timer = setTimeout(haal, ELKE_MS);
            if(probleem) bij.fout(probleem.message, probleem.kort); else bij.gebruikers(data.users);
        };
        haal();
    }

    function stop(){
        ronde++;
        clearTimeout(timer);
        lopend.delete(herstart);
    }

    return { start, stop: () => { stop(); bijNu = null; } };
}

window.Radio = Object.assign(maak(), { maak, SERVERS, instelling, zet });
})();
