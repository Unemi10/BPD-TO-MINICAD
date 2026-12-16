/* ROEPNUMMERS.JS — haalt roepnummer, spelersnaam en kenmerken uit een radionaam.
   Overgenomen uit TO-MINICAD (Unemi) v2.9.0.
   Nieuwe dienst of code nodig? Pas RADIO_DIENSTEN of POLITIE_TYPES aan. */
(function(uit){
"use strict";

/* Dienst voor roepnummers die bij geen enkele code in RADIO_DIENSTEN passen */
const RADIO_STANDAARD_DIENST = "Politie";

/* Welke dienst hoort bij welk roepnummer?
   Elke code hieronder telt als "BEGINT MET": het roepnummer hoort bij de
   dienst zodra het met die letters begint. Zo vangt "OFF" ook OFF-02 en
   OFFICIER-1, "ZW" ook ZW-12, "DEP" ook DEPANNAGE-2, enzovoort.
   Passen er meerdere codes, dan wint de langste ("OOFF" boven "OFF").
   Wat nergens in past, krijgt RADIO_STANDAARD_DIENST (Politie): zo wordt
   "COBRA-10 | Dex" de politieploeg COBRA-10.
   Mist er een code? Voeg ze hier gewoon toe tussen de aanhalingstekens. */
const RADIO_DIENSTEN = [
    { dienst: "Brandweer", begint: ["OFF", "OOFF", "BWM", "STAG", "ZONE", "BAMBU"] },
    { dienst: "Ambulance", begint: ["ZW", "PIT", "MUG", "HVPK"] },
    { dienst: "Depannage", begint: ["DEP", "F.A.S.T", "FAST", "LSRA"] },
    { dienst: "Burgers",   begint: ["BURG", "BIO"] }
];

/* Diensten waarbij het nummer in het roepnummer altijd minstens TWEE
   cijfers heeft:  MUG-1 → MUG-01,  ZW-1 → ZW-01,  PIT-2 → PIT-02.
   (ZW-02, PIT-01 en MUG-112 blijven zoals ze zijn.)
   Ook voor een andere dienst? Voeg ze hier toe, bv. ["Ambulance", "Brandweer"].
   Ploegen die al op het bord staan, worden bij de volgende sync omgezet. */
const RADIO_TWEE_CIJFERS = ["Ambulance"];

/* Kenmerken die achter het roepnummer op de tegel komen: klein, tussen
   haakjes en in deze volgorde, bv. "SANTO-600 (TO) (R)".
     code   → wat er tussen de haakjes komt
     uitleg → tekst als je met de muis op het kenmerk gaat
   Hoe ze in de radionaam herkend worden: zie KENMERK_... hieronder. */
const RADIO_KENMERKEN = [
    { code: "TO",    uitleg: "Terreinondersteuner in dienst" },
    { code: "R",     uitleg: "Kan omschakelen naar RAGO (politiehelikopter)" },
    { code: "LRD",   uitleg: "Kan omschakelen naar LRD (COBRA)" },
    { code: "SIGNA", uitleg: "SIGNA" }
];

/* Herkenning van de kenmerken in de radionaam:
   - met haakjes, overal in de naam:
       "(TO)", "[TO]", "(T.O.)", "(R)", "[R]", "(LRD)", "(SIGNA)", "[SIGNA]", "(signal)", "(signalisatie)"     */
const KENMERK_HAAKJES = /[\(\[\{]\s*(T\.?\s?O\.?|R|LRD|SIGNALISATIE|SIGNAL|SIGNA)\s*[\)\]\}]/gi;

/* - "SIGNA" of "LRD" als los woord zonder haakjes, overal in de naam
     ("SANTO-112 SIGNA | Owen", "SANTO-112 LRD | Owen"),
     maar niet als het zelf het roepnummer is ("SIGNA-1 | Jan", "LRD-1 | Jan")          */
const KENMERK_SIGNA = /(^|[\s|*,;:\-–])(SIGNALISATIE|SIGNAL|SIGNA|LRD)(?!\s*[-–]?\s*\d)(?=$|[\s|*,.;:!])/gi;

/* "signal" en "signalisatie" betekenen hetzelfde als SIGNA */
const codeVan = c => { c = c.toUpperCase().replace(/[.\s]/g, ""); return c.startsWith("SIGNA") ? "SIGNA" : c; };

/* - "TO" als los woord in het ROEPNUMMER-deel ("SANTO-600 TO | J.Eclaire"),
     hoofdletters maken niet uit                                           */
const KENMERK_TO_ROEP = /(^|[\s*,;:])TO(?=$|[\s*,.;:])/gi;

/* - "TO" als los woord bij de SPELERSNAAM, enkel in HOOFDLETTERS
     ("SANTO-600 | J.Eclaire TO"), zodat een gewone naam als "To" of
     "Toon" nooit per ongeluk als terreinondersteuner telt               */
const KENMERK_TO_SPELER = /(^|[\s*,;:])TO(?=$|[\s*,.;:])/g;

/* zonderEmoji(tekst)
   Haalt emoji en andere siersymbolen uit een naam, zodat een roepnummer als
   "🔴DEP2K-212" gewoon "DEP2K-212" wordt (een rood bolletje bv. omdat de
   speler streamt) en dus ook bij de juiste dienst terechtkomt.
   - emoji (ook vlaggen, huidskleur-tekens, "keycap"-tekens) en losse
     symbolen zoals ● ★ ♦ ✔ verdwijnen
   - onzichtbare tekens (zero-width spaties e.d.) verdwijnen
   - "fancy" letters en cijfers (𝗦𝗔𝗡𝗧𝗢-𝟭𝟱𝟬, fullwidth) worden gewone letters
   Gewone leestekens (| - * ( ) [ ] .) blijven staan, die heeft de rest van
   de herkenning nodig. */
const EMOJI_EN_SYMBOLEN =
    /[\p{Extended_Pictographic}\p{Emoji_Presentation}\p{Emoji_Modifier}\p{Regional_Indicator}\p{So}\uFE0E\uFE0F\u200D\u20E3]/gu;

const ONZICHTBARE_TEKENS = /[\u200B-\u200F\u2060\uFEFF\u00AD]/g;

function zonderEmoji(tekst){

    let t = String(tekst || "")
        .replace(EMOJI_EN_SYMBOLEN, "")
        .replace(ONZICHTBARE_TEKENS, "");

    try{
        t = t.normalize("NFKC");
    }catch(e){}

    return t.replace(/\s+/g, " ").trim();
}


/* stripNB(tekst)
   Haalt "NB" in al zijn varianten VOOR het roepnummer weg, samen met het
   teken(s) dat erachter staat:
   "NB SANTO-1", "NB. SANTO-1", "N.B. SANTO-1", "[NB] SANTO-1", "(NB) SANTO-1",
   "NB: SANTO-1", "NB-SANTO-1", "NB| SANTO-1", "NB|SANTO-1", "NB! SANTO-1",
   "NB/ SANTO-1", "NB, SANTO-1".
   "NB" telt enkel als voorvoegsel als er GEEN letter of cijfer direct achter
   staat; "NBR-1" of "NB12" blijven dus ongemoeid. */
const NB_VOORVOEGSEL =
    /^\s*(?:[\[\(\{<]\s*N\.?\s?B\.?\s*[\]\)\}>]|N\.?B\.?(?![A-Za-z0-9]))[\s:\-–|!.,;\/\\]*/i;

function stripNB(tekst){

    let t = String(tekst || "");

    /* Herhalen: er kan ook "[NB] NB SANTO-1" staan */
    for(let i = 0; i < 5; i++){
        const korter = t.replace(NB_VOORVOEGSEL, "");
        if(korter === t) break;
        t = korter;
    }

    return t;
}


/* Bekende roepnaamtypes: een HULP bij het herkennen van roepnummers, geen
   voorwaarde. Een onbekend type (bv. "NIEUWTYPE-7") werkt dus gewoon; de lijst
   wordt enkel gebruikt om in lastige gevallen toch het roepnummer te vinden.
   - de politietypes hieronder (SANTO, WYCAN, MIKE, ...)
   - de codes uit RADIO_DIENSTEN (OFF, OOFF, BWM, ZW, PIT, DEP, BURG, ...) */
const POLITIE_TYPES = [
    "SANTO", "WYCAN", "MIKE", "SIGMA", "REPA", "CANINE", "RAGO", "FALCON",
    "EAGLE", "BLAINE", "MARCAN", "AIRCAN", "RAILCAN", "COBRA", "COMMAND"
];

/* isBekendType("SANTO") → true,  isBekendType("ZW") → true,  isBekendType("JULES") → false */
function isBekendType(letters){

    const L = String(letters).toUpperCase().replace(/\.$/, "");

    if(!L) return false;

    return POLITIE_TYPES.includes(L) || dienstVoor(L + "-1", null) !== null;
}

/* lijktOpRoepnummer(tekst)
   Ziet dit stuk er als een roepnummer uit?
   Ja bij letters + nummer vooraan ("SANTO-120", "OOFF-08 ADJ.", "NIEUWTYPE-7")
   of bij een bekend type zonder nummer ("COBRA", "COMMAND", "BURG").
   Nee bij bv. "JULES" of "DISPATCH PIET". */
function lijktOpRoepnummer(tekst){

    const t = String(tekst).trim().toUpperCase();

    if(/^[A-Z][A-Z.]*\s*[-–]?\s*\d{1,4}[A-Z]?(?:\s.*)?\*?$/.test(t)) return true;

    const letters = (/^[A-Z][A-Z.]*/.exec(t) || [""])[0];

    return letters !== "" && isBekendType(letters);
}

/* zoekBekendRoepnummer(tekst)
   Zoekt ERGENS in de tekst een bekend type met nummer ("SANTO-120", "wycan 3",
   "ZW12"), ook als de spelersnaam ervoor staat ("Jules SANTO-120").
   Geeft { roepnummer, start, einde } terug, of null. */
function zoekBekendRoepnummer(tekst){

    const patroon =
        /(^|[^A-Za-z0-9])([A-Za-z][A-Za-z.]*)\s*[-–]?\s*(\d{1,4}[A-Za-z]?)\*?(?=$|[^A-Za-z0-9])/g;

    let m;

    while((m = patroon.exec(tekst)) !== null){

        if(isBekendType(m[2])){
            return {
                roepnummer: m[2] + "-" + m[3],
                start: m.index + m[1].length,
                einde: m.index + m[0].length
            };
        }
    }

    return null;
}

/* normaliseerRoepnummer(tekst, standaardDienst)
   Geeft een roepnummer altijd dezelfde schrijfwijze:
     "santo 195"    → "SANTO-195"   (hoofdletters + streepje tussen letters en nummer)
     "SANTO - 408"  → "SANTO-408"   (spaties rond het streepje weg)
     "SANTO – 408"  → "SANTO-408"   (lang streepje → gewoon streepje)
     "MUG-1"        → "MUG-01"      (twee cijfers bij de diensten in RADIO_TWEE_CIJFERS)
     "ZW 1"         → "ZW-01"
     "OOFF-08 ADJ." → "OOFF-08 ADJ." (blijft)
   Het streepje komt er enkel als letters en nummer door een SPATIE
   gescheiden zijn; "K9-1" blijft dus "K9-1".
   De dienst (voor de twee cijfers) volgt uit het begin van het roepnummer
   (RADIO_DIENSTEN); past dat nergens, dan telt "standaardDienst"
   (bv. de dienst die je bij "Ploeg toevoegen" koos), anders Politie.
   → Gebruikt voor Sonoran Radio én voor "Ploeg toevoegen", zodat dezelfde
     ploeg altijd hetzelfde heet en dus gekoppeld kan worden. */
function normaliseerRoepnummer(tekst, standaardDienst){

    let roep = zonderEmoji(tekst)
        .toUpperCase()
        .replace(/[–—]/g, "-")          /* lange streepjes → gewoon streepje */
        .replace(/\s*-\s*/g, "-")       /* "SANTO - 408" → "SANTO-408" */
        .replace(/-{2,}/g, "-")         /* "SANTO--408"  → "SANTO-408" */
        .replace(/\s+/g, " ")
        .trim()
        .replace(/^-+|-+$/g, "")        /* losse streepjes vooraan/achteraan weg */
        .trim()
        .replace(/^([A-Z][A-Z.]*) (?=\d)/, "$1-")    /* "SANTO 195" → "SANTO-195" */
        /* "SANTO120" → "SANTO-120", maar enkel bij een bekend type ("K9-1" en
           "DEP2K-212" blijven zoals ze zijn) */
        .replace(/^([A-Z]{2,})(\d{1,4}[A-Z]?)(?=$|[\s*])/, (m, letters, nummer) =>
            isBekendType(letters) ? letters + "-" + nummer : m
        );

    const dienst = dienstVoor(roep, standaardDienst || RADIO_STANDAARD_DIENST);

    if(RADIO_TWEE_CIJFERS.includes(dienst)){

        /* Eén cijfer na het streepje? Dan een 0 ervoor: "MUG-1" → "MUG-01" */
        roep = roep.replace(
            /^([A-Z][A-Z.]*-)(\d)(?!\d)/,
            (_, voor, cijfer) => voor + "0" + cijfer
        );
    }

    return roep;
}


/* haalKenmerkenWeg(tekst, kenmerken)
   Haalt de kenmerken met haakjes ("(TO)", "[R]", "(SIGNA)", ...) en het
   losse woord "SIGNA" uit de tekst. Wat gevonden wordt, komt in de Set
   "kenmerken"; de tekst zonder die kenmerken wordt teruggegeven. */
function haalKenmerkenWeg(tekst, kenmerken){

    return String(tekst || "")
        .replace(KENMERK_HAAKJES, (_, code) => {
            /* "T.O." → "TO", "r" → "R" */
            kenmerken.add(codeVan(code));
            return " ";
        })
        .replace(KENMERK_SIGNA, (_, voor, code) => {
            kenmerken.add(codeVan(code));
            return voor + " ";
        })
        .replace(/\s+/g, " ")
        .trim();
}

/* sorteerKenmerken(kenmerken)
   Zet een Set met kenmerken om naar een lijst in de vaste volgorde van
   RADIO_KENMERKEN (TO, R, LRD, SIGNA), zodat de tegel altijd gelijk oogt. */
function sorteerKenmerken(kenmerken){

    return RADIO_KENMERKEN
        .map(k => k.code)
        .filter(code => kenmerken.has(code));
}

/* ontleedRoepnummer(tekst)
   Maakt van het ROEPNUMMER-deel van een radionaam een net roepnummer en
   haalt de kenmerken eruit.
     "SANTO-600 TO"       → SANTO-600  + (TO)
     "SANTO 195*"         → SANTO-195
     "SANTO-112 (R)"      → SANTO-112  + (R)
     "SANTO-112 SIGNA"    → SANTO-112  + (SIGNA)
     "MUG-1"              → MUG-01
   Geeft { roepnummer, kenmerken (Set) } terug.
   → Ook gebruikt om ploegen uit een vorige versie om te zetten naar de
     huidige schrijfwijze (zie syncUnits()). */
function ontleedRoepnummer(tekst){

    const kenmerken = new Set();

    const roep = haalKenmerkenWeg(tekst, kenmerken)
        .replace(KENMERK_TO_ROEP, (_, voor) => {
            kenmerken.add("TO");
            return voor + " ";
        })
        .replace(/\*+/g, " ");          /* sterretjes ("SANTO-112*") weg */

    return {
        roepnummer: normaliseerRoepnummer(roep),
        kenmerken: kenmerken
    };
}


/* parseRadioName(naam)
   Splitst een naam uit Sonoran Radio in roepnummer, spelersnaam en kenmerken.
   Emoji en siersymbolen worden eerst weggehaald (zie zonderEmoji()), bv.
     "🔴DEP2K-212| Owen"          → DEP2K-212   + "Owen"        (komt bij Depannage)
     "SANTO-112| Owen"            → SANTO-112   + "Owen"
     "[NB] MIKE-600 | J.Eclaire"  → MIKE-600    + "J.Eclaire"   (NB-voorvoegsel valt weg)
     "SANTO-112* I JayD"          → SANTO-112   + "JayD"        ("*" valt weg)
     "SANTO-101I Liam"            → SANTO-101   + "Liam"
     "SANTO - 408* NASEEM"        → SANTO-408   + "NASEEM"      (spaties rond "-" vallen weg)
     "SANTO 195 | louis"          → SANTO-195   + "louis"       (streepje erbij)
     "SANTO 195 louis"            → SANTO-195   + "louis"
     "OOFF-08 Adj. | Dex"         → OOFF-08 ADJ. + "Dex"
     "COBRA-10 | Dex"             → COBRA-10    + "Dex"         (politie)
     "MUG-1 | Sam"                → MUG-01      + "Sam"         (ambulance: twee cijfers)
     "SANTO-750 | Roy (TO)"       → SANTO-750   + "Roy"         + (TO)
     "SANTO-600 TO | J.Eclaire"   → SANTO-600   + "J.Eclaire"   + (TO)
     "SANTO-120 [R] | Kai"        → SANTO-120   + "Kai"         + (R)
     "SANTO-130 | Ben SIGNA"      → SANTO-130   + "Ben"         + (SIGNA)
   Volgorde van proberen:
     1. splitsen op het streepje "|"
     2. een losse hoofdletter I (of kleine l) vlak na het nummer als streepje
        zien, omdat spelers dat vaak zo typen
     3. staat er geen streepje: het roepnummer is dan LETTERS(-)CIJFERS aan
        het begin ("SANTO - 408", "SANTO 195"), alles daarna is de spelersnaam;
        als scheidingsteken tellen ook : / ; en , ("SANTO-120: Jules")
     4. tweede kans: staat er vooraan geen roepnummer ("Jules SANTO-120",
        "Jules | SANTO-120"), dan wordt ergens in de tekst gezocht naar een
        BEKEND type met nummer (zie isBekendType()); dat wordt het roepnummer
        en de rest de spelersnaam
     "SANTO120" wordt SANTO-120 (zie normaliseerRoepnummer()).
   Geeft { roepnummer, speler, kenmerken (lijst), schoon } terug;
   "schoon" = de naam zonder NB-voorvoegsel en zonder kenmerken. */
function parseRadioName(naam){

    const kenmerken = new Set();

    /* NB-voorvoegsel en kenmerken met haakjes / "SIGNA" eruit.
       (NB nog eens na de kenmerken, voor namen als "[R] [NB] SANTO-1") */
    const tekst = stripNB(
        haalKenmerkenWeg(
            stripNB(zonderEmoji(naam)),
            kenmerken
        )
    )
        .replace(/^[\s|:!.,;\/\\\-–*]+/, "")    /* losse tekens vooraan (bv. "| SANTO-1") weg */
        .trim();

    let roep = tekst;
    let speler = "";

    const streepje = tekst.indexOf("|");

    if(streepje >= 0){

        roep   = tekst.slice(0, streepje);
        speler = tekst.slice(streepje + 1);

        /* Een rang tussen roepnummer en streepje ("OFF-05 Kap. | Maxim"):
           die hoort bij de speler, niet bij het roepnummer */
        const rang = /^([A-Za-z][A-Za-z.]*\s*[-–]?\s*\d+[A-Za-z]?\*?)\s+([A-Za-z]{1,6}\.(?:\s.*)?)$/.exec(roep.trim());

        if(rang){
            roep   = rang[1];
            speler = (rang[2] + " " + speler).trim();
        }

    }else{

        /* "SANTO I 600 J.Eclaire": een hoofdletter I (of l) als streepje tussen
           type en nummer. Enkel bij een bekend type. */
        let m = null;
        const losI = /^([A-Za-z][A-Za-z.]*)\s+[Il]\s+(\d+[A-Za-z]?)\*?(?:\s+(\S.*))?$/.exec(tekst);

        if(losI && isBekendType(losI[1])){
            m = [tekst, losI[1] + " " + losI[2], losI[3] || ""];
        }

        /* Ook met een los "TO" voor de I: "SANTO-600 TO I J.Eclaire" */
        if(!m) m = /^(.*?\d\*?(?:\s+TO)?)\s*[Il]\s+(\S.*)$/.exec(tekst);

        if(!m){
            /* letters(-)cijfers vooraan, daarna een spatie of een scheidingsteken
               ( : / ; , ), bv. "SANTO-120: Jules" of "SANTO-120/Jules"; na een sterretje
           mag de naam er direct aan vast zitten: "SANTO-520*TONDEUZE"; ook "SANTO-169-TONDEUZE"
           (streepje gevolgd door minstens twee letters) */
            m = /^([A-Za-z][A-Za-z.]*\s*[-–]?\s*\d+[A-Za-z]?)(?:\*\s*[:\/;,]?\s*|\*?(?:\s*[:\/;,]\s*|\s*[-–]\s*(?=[A-Za-z]{2})|\s+))(\S.*)$/.exec(tekst);
        }

        if(!m){
            /* Bekend type zonder nummer + scheidingsteken: "COBRA: Dex" */
            const t = /^([A-Za-z][A-Za-z.]*)\s*[:\/;,]\s*(\S.*)$/.exec(tekst);
            if(t && isBekendType(t[1])) m = t;
        }

        if(m){
            roep   = m[1];
            speler = m[2].replace(/^\*\s*/, "");      /* "SANTO-520 *Piet": het sterretje hoort niet bij de naam */
        }
    }

    /* Tweede kans: staat er vooraan GEEN bruikbaar roepnummer ("Jules SANTO-120"
       of "Jules | SANTO-120"), maar ergens wel een bekend type met nummer, dan
       is dat het roepnummer en de rest de spelersnaam. Onbekende types worden
       hier nooit "ontdekt"; die werken enkel als ze vooraan staan. */
    if(!lijktOpRoepnummer(roep)){

        const gevonden = zoekBekendRoepnummer(tekst);

        if(gevonden){
            roep   = gevonden.roepnummer;
            speler = (tekst.slice(0, gevonden.start) + " " + tekst.slice(gevonden.einde))
                .replace(/[|:\/;,]+/g, " ");
        }
    }

    /* Roepnummer: "TO" los erachter, sterretjes, streepje, twee cijfers */
    const ontleed = ontleedRoepnummer(roep);
    ontleed.kenmerken.forEach(k => kenmerken.add(k));

    /* Spelersnaam: "TO" los in hoofdletters ("J.Eclaire TO") is ook een kenmerk */
    speler = speler
        .replace(KENMERK_TO_SPELER, (_, voor) => {
            kenmerken.add("TO");
            return voor + " ";
        })
        .replace(/^[\s|:\-–]+/, "")     /* "|| Owen" of ": Owen" → "Owen" */
        .replace(/[\s|:]+$/, "")         /* "Dex |" (na het weghalen van SIGNA) → "Dex" */
        .replace(/\s+/g, " ")
        .trim();

    return {
        roepnummer: ontleed.roepnummer,
        speler: speler,
        kenmerken: sorteerKenmerken(kenmerken),
        schoon: tekst
    };
}

/* dienstVoor(roepnummer, standaard)
   Geeft de dienst bij een roepnummer, bv. "ZW-12" → "Ambulance".
   Past er geen enkele code, dan wordt "standaard" teruggegeven. */
function dienstVoor(roepnummer, standaard){

    const roep = String(roepnummer).toUpperCase();

    let beste = null;
    let besteLengte = 0;

    RADIO_DIENSTEN.forEach(regel => {
        regel.begint.forEach(code => {

            /* Langste passende code wint */
            if(roep.startsWith(code.toUpperCase()) && code.length > besteLengte){
                beste = regel.dienst;
                besteLengte = code.length;
            }
        });
    });

    return beste || standaard;
}

uit.Roepnummers = {
    parseRadioName: parseRadioName,
    normaliseer: normaliseerRoepnummer,
    dienstVoor: dienstVoor,
    STANDAARD_DIENST: RADIO_STANDAARD_DIENST,
    KENMERKEN: RADIO_KENMERKEN
};

})(typeof module !== "undefined" ? module.exports : window);
