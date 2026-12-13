/* NET.JS — berichten tussen twee apps, zonder eigen server. Naar het idee van "Gedeelde
   dienst" in BPD TO Overzicht (Unemi).

   De apps vinden elkaar via openbare MQTT-servers op het internet. Die geven enkel
   door: alles is vooraf versleuteld (ECDH P-256 en AES-GCM), dus ze kunnen niets lezen.
   We gebruiken er drie tegelijk, zodat het blijft werken als er een uitvalt. */
(function(uit){
"use strict";

const SERVERS = ["wss://broker.emqx.io:8084/mqtt", "wss://test.mosquitto.org:8081", "wss://broker.hivemq.com:8884/mqtt"];
const ADRES = "tominicad/1/";
const BERICHT_MAX = 900000;        /* tekens; groter weigeren de servers toch */
const UITGEPAKT_MAX = 4000000;
const TE_OUD = 600000;             /* een opgenomen bericht later opnieuw sturen heeft geen zin */

const naarTekst = new TextEncoder(), vanTekst = new TextDecoder();

const b64 = (bytes) => {
    let s = "";
    for(let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
};
const vanB64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const plak = (...delen) => {
    const alles = new Uint8Array(delen.reduce((n, d) => n + d.length, 0));
    let o = 0;
    delen.forEach(d => { alles.set(d, o); o += d.length; });
    return alles;
};


/* ---------- MQTT 3.1.1 over een websocket ---------- */

/* Eén server; blijft zelf opnieuw verbinden. bij.bericht(adres, tekst), bij.stand() */
function maakServer(url, bij){

    let ws = null, leeft = false, klok = null, opnieuw = null, beurt = 0, rest = new Uint8Array(0), nr = 1, klaar = false;
    const adressen = new Set();

    const tekst = (s) => { const b = naarTekst.encode(s); return plak(new Uint8Array([b.length >> 8, b.length & 255]), b); };
    const lengte = (n) => { const l = []; do{ let d = n % 128; n = Math.floor(n / 128); if(n) d |= 128; l.push(d); }while(n); return new Uint8Array(l); };
    const zend = (kop, lijf) => { try{ if(ws && ws.readyState === 1) ws.send(plak(new Uint8Array([kop]), lengte(lijf.length), lijf)); }catch(e){} };
    const volgNr = () => { nr = nr % 60000 + 1; return new Uint8Array([nr >> 8, nr & 255]); };
    const meld = (adres) => zend(0x82, plak(volgNr(), tekst(adres), new Uint8Array([0])));

    function verbind(){
        if(klaar) return;
        try{ ws = new WebSocket(url, "mqtt"); }catch(e){ return later(); }
        const mijn = ws;
        ws.binaryType = "arraybuffer";
        rest = new Uint8Array(0);
        /* 180 = de server wacht 4,5 minuut: in een venster op de achtergrond lopen klokken traag */
        ws.onopen = () => zend(0x10, plak(tekst("MQTT"), new Uint8Array([4, 2, 0, 180]), tekst("tm" + crypto.randomUUID().replace(/-/g, "").slice(0, 20))));
        ws.onmessage = e => { rest = plak(rest, new Uint8Array(e.data)); lees(); };
        ws.onerror = () => { try{ mijn.close(); }catch(e){} };
        ws.onclose = () => {
            if(mijn !== ws) return;
            clearInterval(klok);
            const was = leeft;
            leeft = false;
            if(was) bij.stand();
            later();
        };
    }
    function later(){
        if(klaar) return;
        beurt = Math.min(beurt + 1, 8);
        opnieuw = setTimeout(verbind, 1500 * beurt);
    }

    function lees(){
        while(rest.length >= 2){
            let i = 1, maal = 1, n = 0, d;
            do{ if(i >= rest.length) return; d = rest[i++]; n += (d & 127) * maal; maal *= 128; }while(d & 128);
            if(n > BERICHT_MAX * 2) return ws.close();
            if(rest.length < i + n) return;
            const soort = rest[0] >> 4, qos = (rest[0] >> 1) & 3, lijf = rest.slice(i, i + n);
            rest = rest.slice(i + n);
            if(soort === 2){
                if(lijf[1] !== 0) return ws.close();
                leeft = true;
                beurt = 0;
                adressen.forEach(meld);
                clearInterval(klok);
                klok = setInterval(() => zend(0xC0, new Uint8Array(0)), 50000);
                bij.stand();
            }else if(soort === 3){
                const a = (lijf[0] << 8) | lijf[1];
                bij.bericht(vanTekst.decode(lijf.subarray(2, 2 + a)), vanTekst.decode(lijf.subarray(2 + a + (qos ? 2 : 0))));
            }
        }
    }

    verbind();
    return {
        leeft: () => leeft,
        abonneer(adres){ if(!adressen.has(adres)){ adressen.add(adres); if(leeft) meld(adres); } },
        af(adres){ if(adressen.delete(adres) && leeft) zend(0xA2, plak(volgNr(), tekst(adres))); },
        stuur(adres, t){ if(leeft) zend(0x30, plak(tekst(adres), naarTekst.encode(t))); },
        stop(){ klaar = true; clearInterval(klok); clearTimeout(opnieuw); try{ ws.close(); }catch(e){} }
    };
}

/* Alle servers samen als één verbinding */
function openbaar(bij){
    const servers = SERVERS.map(url => maakServer(url, bij));
    return {
        leeft: () => servers.some(s => s.leeft()),
        abonneer: a => servers.forEach(s => s.abonneer(a)),
        af: a => servers.forEach(s => s.af(a)),
        stuur: (a, t) => servers.forEach(s => s.stuur(a, t)),
        stop: () => servers.forEach(s => s.stop())
    };
}


/* ---------- Sleutels ---------- */

const ECDH = { name: "ECDH", namedCurve: "P-256" };

/* pub is de publieke sleutel als korte tekst: dat is wie je bent voor de anderen */
async function nieuweSleutel(){
    const paar = await crypto.subtle.generateKey(ECDH, true, ["deriveKey"]);
    return { pub: b64(new Uint8Array(await crypto.subtle.exportKey("raw", paar.publicKey))), priv: await crypto.subtle.exportKey("jwk", paar.privateKey) };
}

const hash = async (t) => new Uint8Array(await crypto.subtle.digest("SHA-256", naarTekst.encode(t)));
const adresVan = async (t) => ADRES + [...(await hash("adres:" + t)).subarray(0, 16)].map(b => b.toString(16).padStart(2, "0")).join("");

async function pers(tekst){
    const bytes = naarTekst.encode(tekst);
    if(bytes.length < 2000) return plak(new Uint8Array([0]), bytes);
    const klein = await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
    return plak(new Uint8Array([1]), new Uint8Array(klein));
}
async function pakUit(bytes){
    if(!bytes[0]) return vanTekst.decode(bytes.subarray(1));
    const lezer = new Blob([bytes.subarray(1)]).stream().pipeThrough(new DecompressionStream("gzip")).getReader(), delen = [];
    for(let n = 0;;){
        const { done, value } = await lezer.read();
        if(done) return vanTekst.decode(plak(...delen));
        n += value.length;
        if(n > UITGEPAKT_MAX){ lezer.cancel(); throw new Error("te groot"); }
        delen.push(value);
    }
}


/* ---------- Post: versleutelde berichten ---------- */

/* sleutel = { pub, priv } van jezelf. Er zijn twee soorten berichten:
   - aan een persoon (stuur): enkel die kan het lezen, en de afzender staat vast
   - aan een woord (roep): een gebruikersnaam of de code van een link, om iemand te vinden.
     Wie het woord kent, kan het lezen. Daar staat dus nooit iets van het bord in.
   bij.bericht({ van, data, woord }) en bij.stand() als de verbinding komt of wegvalt. */
async function maakPost(sleutel, bij, vervoer = openbaar){

    const mijn = await crypto.subtle.importKey("jwk", sleutel.priv, ECDH, false, ["deriveKey"]);
    const paren = new Map(), woorden = new Map(), gezien = new Set();
    let inkomend = Promise.resolve(), uitgaand = Promise.resolve();

    function paar(pub){
        if(!paren.has(pub)) paren.set(pub, (async () => {
            const ander = await crypto.subtle.importKey("raw", vanB64(pub), ECDH, false, []);
            return crypto.subtle.deriveKey({ name: "ECDH", public: ander }, mijn, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
        })());
        if(paren.size > 200) paren.delete(paren.keys().next().value);
        return paren.get(pub);
    }
    const woordSleutel = async (w) => crypto.subtle.importKey("raw", await hash("sleutel:" + w), "AES-GCM", false, ["encrypt", "decrypt"]);

    async function verstuur(adres, sleutelVan, soort, data){
        const iv = crypto.getRandomValues(new Uint8Array(12));
        /* Het adres en de afzender horen bij het slot: een bericht werkt nergens anders */
        const slot = { name: "AES-GCM", iv, additionalData: naarTekst.encode(adres + sleutel.pub) };
        const inhoud = new Uint8Array(await crypto.subtle.encrypt(slot, sleutelVan, await pers(JSON.stringify({ t: Date.now(), data }))));
        net.stuur(adres, JSON.stringify({ s: soort, van: sleutel.pub, iv: b64(iv), d: b64(inhoud) }));
    }
    /* Eén voor één, zodat de volgorde klopt */
    const inRij = (f) => (uitgaand = uitgaand.then(f).catch(e => console.warn("Samenwerken:", e)));

    async function ontvang(adres, tekst){
        if(tekst.length > BERICHT_MAX) return;
        const e = JSON.parse(tekst);
        if(typeof e.van !== "string" || e.van.length !== 88 || e.van === sleutel.pub || typeof e.iv !== "string" || gezien.has(e.iv)) return;
        let k, woord = null;
        if(adres === eigenAdres) k = await paar(e.van);
        else{
            const w = [...woorden].find(([, x]) => x.adres === adres);
            if(!w) return;
            woord = w[0];
            k = w[1].sleutel;
        }
        const open = await crypto.subtle.decrypt({ name: "AES-GCM", iv: vanB64(e.iv), additionalData: naarTekst.encode(adres + e.van) }, k, vanB64(e.d));
        /* Elk bericht komt via meerdere servers binnen */
        if(gezien.has(e.iv)) return;
        gezien.add(e.iv);
        if(gezien.size > 4000) gezien.delete(gezien.values().next().value);
        const { t, data } = JSON.parse(await pakUit(new Uint8Array(open)));
        if(Math.abs(Date.now() - t) > TE_OUD || !data || typeof data !== "object") return;
        await bij.bericht({ van: e.van, data, woord });
    }

    const eigenAdres = await adresVan(sleutel.pub);
    const net = vervoer({
        bericht: (adres, tekst) => { inkomend = inkomend.then(() => ontvang(adres, tekst)).catch(() => {}); },
        stand: () => bij.stand()
    });
    net.abonneer(eigenAdres);

    return {
        leeft: () => net.leeft(),
        stuur: (pub, data) => inRij(async () => verstuur(await adresVan(pub), await paar(pub), "p", data)),
        roep: (woord, data) => inRij(async () => verstuur(await adresVan(woord), await woordSleutel(woord), "w", data)),
        /* Luisteren naar wie jou zoekt */
        async hoor(woord){
            if(woorden.has(woord)) return;
            const w = { adres: await adresVan(woord), sleutel: await woordSleutel(woord) };
            woorden.set(woord, w);
            net.abonneer(w.adres);
        },
        doof(woord){
            if(!woorden.has(woord)) return;
            net.af(woorden.get(woord).adres);
            woorden.delete(woord);
        },
        stop: () => net.stop()
    };
}

uit.Net = { nieuweSleutel, maakPost, SERVERS };

})(typeof module !== "undefined" ? module.exports : window);
