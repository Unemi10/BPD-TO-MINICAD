/* RADIO.JS — haalt elke 12 seconden op wie er op de radio zit.
   De BelgiëPD-server geeft die lijst vrij: er is geen sleutel nodig. */
(function(){
"use strict";

const ADRES = "https://beta.belgiepd.be/api/v1/sonoran-radio/users";
const ELKE_MS = 12000;

/* Elk hun eigen: het gewone bord en een gedeeld bord (samen.js) mogen elkaar niet stilleggen */
function maak(){

    let timer = null, ronde = 0;

    /* bij.gebruikers(lijst) bij een antwoord, bij.fout(tekst) als het misloopt */
    function start(bij){

        stop();
        const mijn = ronde;

        const haal = async () => {
            let data = null, fout = "";
            try{
                const antwoord = await fetch(ADRES, {
                    headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10000)
                });
                if(!antwoord.ok) throw new Error("HTTP " + antwoord.status);
                data = await antwoord.json();
                if(!data || !Array.isArray(data.users)) throw new Error("onverwacht antwoord");
            }catch(e){
                fout = String(e && e.message || e);
            }
            if(mijn !== ronde) return;          /* intussen gestopt */
            timer = setTimeout(haal, ELKE_MS);
            if(fout) bij.fout(fout); else bij.gebruikers(data.users);
        };
        haal();
    }

    function stop(){
        ronde++;
        clearTimeout(timer);
    }

    return { start, stop };
}

window.Radio = Object.assign(maak(), { maak });
})();
