/* SAMEN.JS — samenwerken op een gedeeld bord, zonder eigen server.
   De app van de eigenaar is de gastheer (gastheer.js): zij heeft het echte bord. De anderen
   sturen enkel welke actie ze doen en krijgen het bord terug. Het versturen zelf, met
   versleuteling, staat in net.js. Hier staat niets over het scherm: dat is app.js.

   De app vraagt iets met vraag("naam", { ... }) en luistert met live(bord, bij).

   Berichten tussen de apps (data.w = wat):
     zoek, hier           iemand vinden met zijn naam
     link, linkhier       wie deelt er met deze link?
     nodig, nodigweg      uitnodiging, en ze terug intrekken
     mee, weg             op het bord willen; niet (meer) welkom
     info, bord           wie er meewerkt, en het bord zelf
     doe, antwoord        een actie, en of ze gelukt is
     hoi                  af en toe een teken van leven, met het nummer van het bord
     foto                 een andere profielfoto
     verlaat, wakker      ik stop ermee; de eigenaar is terug */
(function(uit){
"use strict";

const in_node = typeof module !== "undefined";
const Gastheer = (in_node ? require("./gastheer.js") : window).Gastheer;
const Net = (in_node ? require("./net.js") : window).Net;

/* Waarmee je deelt: { naam, pub, priv, borden: [{ id, van, pub, code }], nog, bezet, profiel }
     naam     altijd die van je profiel, zie zetNaam. De sleutel hoort bij deze browser en blijft dezelfde
     nog      nog na te kijken of niemand anders zo heet; bezet = iemand anders heet zo
     profiel  true = van na het samenvoegen van account en profiel */
const ACCOUNT = "toMinicad.account";
const GASTHEER = "toMinicad.gastheer";      /* je eigen gedeelde bord */

/* Webadres waar de app staat, voor de links. Leeg = het adres waarop je ze nu open hebt.
   Staat de app op een website, vul die hier in: dan maakt ook de .bat-versie links. */
const WEBADRES = "";

/* In milliseconden. Vensters op de achtergrond hebben trage klokken, vandaar de ruime tijden. */
const TIJD = { antwoord: 3000, zoek: 2500, hoi: 20000, kwijt: 130000, bewaar: 300 };

const naamWoord = (naam) => "naam:" + Gastheer.schoonNaam(naam).toLowerCase();
const linkWoord = (code) => "link:" + code;
/* Een foto van iemand anders: enkel een kleine, echte afbeelding */
const schoneFoto = (v) => typeof v === "string" && v.length < 15000 && /^data:image\/(jpeg|png|webp);base64,[\w+/=]+$/.test(v) ? v : "";

function maakSamen({ opslag, vervoer, radio, tijd = TIJD }){

    const lees = (k) => { try{ return JSON.parse(opslag.getItem(k)); }catch(e){ return null; } };
    const schrijf = (k, v) => { try{ if(v) opslag.setItem(k, JSON.stringify(v)); else opslag.removeItem(k); }catch(e){} };

    let account = null;            /* zie ACCOUNT */
    let post = null;               /* zie net.js */
    let gast = null;               /* de gastheer van je eigen bord, of null */
    let luister = null;            /* { bord, bij }: wat er op het scherm staat */
    let verbinding = null;         /* bij het bord van iemand anders: { id, pub, binnen, laatst, rev, info } */
    let uitnodigingen = [];        /* { bord, van, pub } */
    let radioStand = "wacht";
    const online = new Map();      /* pub van een lid → wanneer laatst iets gehoord */
    const wachters = new Map();    /* vraagnummer → klaar(antwoord) */
    const zoekers = new Set();     /* { naam, klaar(pub) } */
    const gedaan = new Map();      /* vraagnummer → antwoord, voor als een vraag twee keer komt */
    const klokken = [];
    let mijnFoto = "";             /* kleine profielfoto, voor de anderen op het bord */
    const fotos = new Map();       /* pub van een lid → foto; wordt nergens bewaard */

    const slaap = (ms) => new Promise(r => setTimeout(r, ms));
    const isOnline = (lid) => Date.now() - (online.get(lid.pub) || 0) < tijd.kwijt;
    const binnen = () => gast.stand.leden.filter(l => l.pub && !l.wacht && isOnline(l));

    /* ---------- Bewaren ---------- */

    const bewaarAccount = () => schrijf(ACCOUNT, account);
    let wacht = null;
    function bewaarGast(){
        if(!wacht) wacht = setTimeout(nuBewaren, tijd.bewaar);
    }
    function nuBewaren(){
        clearTimeout(wacht);
        wacht = null;
        schrijf(GASTHEER, gast && gast.stand);
    }

    /* ---------- Naar het scherm ---------- */

    const ikInfo = () => account ? {
        naam: account.naam, bezet: !!account.bezet,
        uitnodigingen: uitnodigingen.map(u => ({ bord: u.bord, van: u.van })),
        borden: (gast ? [{ id: gast.stand.id, van: account.naam, eigen: true }] : []).concat(account.borden.map(b => ({ id: b.id, van: b.van, eigen: false })))
    } : null;
    const bij = (soort, data) => { if(luister) luister.bij[soort](data); };
    const toonIk = () => { if(account) bij("ik", ikInfo()); };
    const ikKijk = () => gast && luister && luister.bord === gast.stand.id;

    /* ---------- Als gastheer ---------- */

    /* Wie er meewerkt, met de foto van wie online is */
    function infoVoor(lid){
        const info = gast.info(lid, isOnline);
        info.leden.filter(l => l.online).forEach(l => { l.foto = l.eigenaar ? mijnFoto : fotos.get(gast.lidMet(l.id).pub) || ""; });
        return info;
    }
    function stuurInfo(){
        if(!gast) return;
        if(ikKijk()) bij("info", infoVoor(null));
        binnen().forEach(l => post.stuur(l.pub, { w: "info", info: infoVoor(l) }));
    }
    function stuurBord(){
        bewaarGast();
        if(ikKijk()) bij("bord", gast.bordVoor(null, radioStand));
        binnen().forEach(l => post.stuur(l.pub, { w: "bord", stand: gast.bordVoor(l, radioStand) }));
    }
    const stuurWeg = (pub, bord, reden) => post.stuur(pub, { w: "weg", bord, reden });

    function zetGast(stand){
        gast = Gastheer.maak(stand, account.naam);
        if(stand.link) post.hoor(linkWoord(stand.link.code));
    }

    /* De radiolijst haalt de eigenaar op; de anderen krijgen ze mee met het bord */
    function zorgRadio(){
        if(!radio) return;
        radio.stop();
        radioStand = "wacht";
        if(!gast || !gast.stand.radio) return;
        const klaar = (soort, lijst) => {
            if(!gast || !gast.stand.radio) return;
            const anders = radioStand !== soort;
            radioStand = soort;
            if(lijst && gast.radio(lijst) || anders) stuurBord();
        };
        radio.start({ gebruikers: lijst => klaar("ok", lijst), fout: () => klaar("fout", null) });
    }

    /* Wie uitgenodigd is maar nog niets hoorde: opnieuw zoeken, de app is misschien intussen open */
    function zoekGenodigden(){
        if(gast && post) gast.stand.leden.filter(l => l.wacht).forEach(l => post.roep(naamWoord(l.naam), { w: "zoek", naam: account.naam }));
    }

    /* De app van de eigenaar is (terug) open: wie nog niets liet horen, meldt zich dan meteen */
    function wekLeden(){
        if(gast && post) gast.stand.leden.filter(l => l.pub && !l.wacht && !isOnline(l)).forEach(l => post.stuur(l.pub, { w: "wakker", bord: gast.stand.id }));
    }

    function alsGastheer(van, d){
        const lid = gast && gast.stand.id === d.bord ? gast.stand.leden.find(l => l.pub === van && !l.wacht) : null;

        if(d.w === "mee"){
            let nieuw = null;
            try{ nieuw = gast && gast.stand.id === d.bord ? gast.mee({ naam: d.naam, pub: van }, d.code) : null; }
            catch(e){ return post.stuur(van, { w: "weg", bord: d.bord, reden: "vol" }); }
            if(!nieuw) return stuurWeg(van, d.bord, gast && gast.stand.id === d.bord ? "verwijderd" : "gestopt");
            online.set(van, Date.now());
            fotos.set(van, schoneFoto(d.foto));
            bewaarGast();
            stuurInfo();
            return post.stuur(van, { w: "bord", stand: gast.bordVoor(nieuw, radioStand) });
        }
        if(d.w === "verlaat"){
            /* Ook een uitnodiging weigeren */
            const weg = gast && gast.stand.id === d.bord && gast.stand.leden.find(l => l.pub === van);
            if(!weg) return;
            gast.weg(weg.id);
            online.delete(van);
            fotos.delete(van);
            bewaarGast();
            return stuurInfo();
        }
        if(d.w === "foto"){
            if(!lid) return;
            fotos.set(van, schoneFoto(d.foto));
            return stuurInfo();
        }
        if(!lid) return stuurWeg(van, d.bord, gast && gast.stand.id === d.bord ? "verwijderd" : "gestopt");

        const was = isOnline(lid);
        online.set(van, Date.now());
        if(!was) stuurInfo();

        if(d.w === "hoi"){
            post.stuur(van, { w: "hoi", bord: gast.stand.id, rev: gast.stand.rev });
            if(d.rev !== gast.stand.rev) post.stuur(van, { w: "bord", stand: gast.bordVoor(lid, radioStand) });
        }
        if(d.w === "doe" && typeof d.nr === "string"){
            const vraag = lid.id + " " + d.nr;
            if(!gedaan.has(vraag)){
                const rev = gast.stand.rev;
                let antwoord;
                try{
                    if(d.ongedaan) gast.ongedaan(lid); else gast.actie(lid, d.naam, d.args);
                    antwoord = { rev: gast.stand.rev };
                }catch(e){ antwoord = { fout: String(e.message) }; }
                gedaan.set(vraag, antwoord);
                if(gedaan.size > 500) gedaan.delete(gedaan.keys().next().value);
                if(gast.stand.rev !== rev) stuurBord();
            }
            post.stuur(van, Object.assign({ w: "antwoord", nr: d.nr }, gedaan.get(vraag)));
        }
    }

    /* ---------- Als gast op het bord van iemand anders ---------- */

    const mijnBord = (id) => account && account.borden.find(b => b.id === id);

    function verbind(){
        const v = verbinding;
        if(!v) return;
        const b = mijnBord(v.id);
        if(b && !v.binnen && post.leeft()) post.stuur(v.pub, { w: "mee", bord: v.id, naam: account.naam, code: b.code, foto: mijnFoto });
    }
    function verbroken(){
        if(!verbinding || !verbinding.binnen) return;
        verbinding.binnen = false;
        bij("dicht");
    }
    function vergeetBord(id){
        account.borden = account.borden.filter(b => b.id !== id);
        bewaarAccount();
        toonIk();
    }

    function alsGast(van, d){
        const v = verbinding;
        if(d.w === "weg"){
            const b = mijnBord(d.bord);
            if(!b || b.pub !== van) return;
            if(v && v.id === d.bord){
                verbinding = null;
                if(luister) luister.bord = null;
            }
            vergeetBord(d.bord);
            return bij("weg", { id: d.bord, van: b.van, reden: String(d.reden) });
        }
        if(d.w === "wakker" && v && v.pub === van && v.id === d.bord){ verbroken(); return verbind(); }
        if(!v || v.pub !== van) return;
        v.laatst = Date.now();

        if(d.w === "antwoord" && wachters.has(d.nr)) wachters.get(d.nr)(d);
        if(d.w === "info" && d.info && d.info.id === v.id){
            const rechten = (Array.isArray(d.info.rechten) ? d.info.rechten : []).map(String);
            const leden = (Array.isArray(d.info.leden) ? d.info.leden : []).slice(0, 20).map(l => ({ id: String(l.id), naam: String(l.naam).slice(0, 24), eigenaar: !!l.eigenaar, online: !!l.online, foto: schoneFoto(l.foto) }));
            /* De eigenaar kan intussen anders heten */
            const b = mijnBord(v.id), eigenaar = leden.find(l => l.eigenaar);
            if(eigenaar && eigenaar.naam !== b.van && Gastheer.goedeNaam(eigenaar.naam)){ b.van = eigenaar.naam; bewaarAccount(); }
            bij("info", { id: v.id, van: b.van, eigen: false, rechten, leden, link: null });
        }
        if(d.w === "bord" && d.stand && d.stand.id === v.id && Number.isFinite(d.stand.rev)){
            v.rev = d.stand.rev;
            if(!v.binnen){ v.binnen = true; bij("open"); }
            bij("bord", { id: v.id, rev: v.rev, radio: ["uit", "ok", "fout"].includes(d.stand.radio) ? d.stand.radio : "wacht", undo: !!d.stand.undo, bord: Gastheer.netjes(d.stand.bord) });
        }
    }

    /* Vraagt iets aan de gastheer; komt er geen antwoord, dan nog eens */
    async function vraagGastheer(data){
        const v = verbinding, nr = Gastheer.willekeurig(8);
        if(!v || !v.binnen) throw new Error("Geen verbinding met het gedeelde bord");
        try{
            const antwoord = new Promise(klaar => wachters.set(nr, klaar));
            for(let i = 0; i < 4; i++){
                post.stuur(v.pub, Object.assign({ w: "doe", nr, bord: v.id }, data));
                const a = await Promise.race([antwoord, slaap(tijd.antwoord)]);
                if(a && a.fout) throw new Error(String(a.fout).slice(0, 200));
                if(a) return { rev: a.rev };
            }
        }finally{ wachters.delete(nr); }
        if(v === verbinding){ verbroken(); verbind(); }
        throw new Error("De app van de eigenaar antwoordt niet");
    }

    /* ---------- Berichten ---------- */

    function bericht({ van, data: d, woord }){
        if(!account) return;

        if(woord){
            /* Iemand zoekt mijn naam, of opent mijn link */
            if(d.w === "zoek" && woord === naamWoord(account.naam)) post.stuur(van, { w: "hier", naam: account.naam });
            if(d.w === "link" && gast && gast.stand.link && woord === linkWoord(gast.stand.link.code))
                post.stuur(van, { w: "linkhier", code: gast.stand.link.code, bord: gast.stand.id, naam: account.naam });
            return;
        }

        const naam = Gastheer.schoonNaam(d.naam);
        if(d.w === "hier"){
            [...zoekers].filter(z => z.woord === naamWoord(naam)).forEach(z => z.klaar({ pub: van }));
            const lid = gast && gast.stand.leden.find(l => l.wacht && Gastheer.zelfde(l.naam, naam) && (!l.pub || l.pub === van));
            if(lid){
                lid.pub = van;
                bewaarGast();
                post.stuur(van, { w: "nodig", bord: gast.stand.id, naam: account.naam });
            }
            return;
        }
        if(d.w === "linkhier"){
            [...zoekers].filter(z => z.woord === linkWoord(d.code)).forEach(z => z.klaar({ pub: van, bord: String(d.bord), van: naam }));
            return;
        }
        if(d.w === "nodig"){
            const bord = String(d.bord);
            if(!Gastheer.goedeNaam(naam) || mijnBord(bord) || uitnodigingen.some(u => u.bord === bord) || uitnodigingen.length >= 5) return;
            uitnodigingen.push({ bord, van: naam, pub: van });
            return toonIk();
        }
        if(d.w === "nodigweg"){
            uitnodigingen = uitnodigingen.filter(u => u.bord !== d.bord || u.pub !== van);
            return toonIk();
        }
        if(["mee", "verlaat", "doe", "foto"].includes(d.w) || d.w === "hoi" && gast && d.bord === gast.stand.id) return alsGastheer(van, d);
        if(d.w === "hoi" && !(verbinding && verbinding.pub === van)) return stuurWeg(van, d.bord, "gestopt");
        alsGast(van, d);
    }

    /* Roept een naam of link en wacht op het eerste antwoord; null = niemand */
    async function zoek(woord, data, keren){
        const z = { woord };
        const antwoord = new Promise(klaar => { z.klaar = klaar; });
        zoekers.add(z);
        for(let i = 0; i < 20 && !post.leeft(); i++) await slaap(tijd.zoek / 5);
        if(!post.leeft()){ zoekers.delete(z); throw new Error("Geen verbinding met internet. Probeer het straks opnieuw."); }
        let a = null;
        for(let i = 0; i < keren && !a; i++){
            post.roep(woord, data);
            a = await Promise.race([antwoord, slaap(tijd.zoek)]);
        }
        zoekers.delete(z);
        return a || null;
    }

    /* ---------- Wat de app kan vragen ---------- */

    const eigen = () => {
        if(!gast) throw new Error("Je deelt geen bord");
        return gast;
    };
    const metSleutel = async () => {
        /* Zonder naam heb je toch een sleutel nodig, bv. om te zien wie een link deelt */
        if(post) return;
        const s = lees(ACCOUNT + ".nieuw") || await Net.nieuweSleutel();
        schrijf(ACCOUNT + ".nieuw", { pub: s.pub, priv: s.priv });
        await maakPost(s);
    };
    let sleutel = null;
    async function maakPost(s){
        sleutel = { pub: s.pub, priv: s.priv };
        post = await Net.maakPost(sleutel, { bericht: ontvang, stand }, vervoer);
    }
    function ontvang(b){
        /* Nog geen naam: enkel het antwoord op een zoektocht */
        if(account) return bericht(b);
        const d = b.data, w = d.w === "hier" ? naamWoord(d.naam) : d.w === "linkhier" ? linkWoord(d.code) : "";
        [...zoekers].filter(z => z.woord === w).forEach(z => z.klaar({ pub: b.van, bord: String(d.bord), van: Gastheer.schoonNaam(d.naam) }));
    }
    /* De verbinding kwam of viel weg */
    function stand(){
        if(!account || !post) return;
        if(!post.leeft()) return verbroken();
        verbind();
        wekLeden();
        zoekGenodigden();
        kijkNaam();
    }

    /* Je naam op een gedeeld bord is die van je profiel; "" = zonder naam werken, dan rust het delen.
       Een andere naam is nog altijd dezelfde persoon: je borden en de mensen erop blijven. */
    async function zetNaam(naam){
        naam = Gastheer.schoonNaam(naam);
        if(!naam) return rust();
        if(!Gastheer.goedeNaam(naam)) throw new Error("Kies een naam van 3 tot 24 letters of cijfers");
        if(account && account.naam === naam) return ikInfo();
        if(!account) await ontwaak(naam);
        else{
            if(!Gastheer.zelfde(account.naam, naam)){
                post.doof(naamWoord(account.naam));
                account.nog = true;
                account.bezet = false;
            }
            account.naam = naam;
        }
        bewaarAccount();
        if(gast) gast.hernoem(naam);
        stuurInfo();
        if(verbinding){ verbinding.binnen = false; verbind(); }
        toonIk();
        kijkNaam();
        return ikInfo();
    }
    async function ontwaak(naam){
        const a = lees(ACCOUNT);
        if(a && a.pub && a.priv){
            if(post) post.stop();
            post = null;
            await maakPost(a);
            account = Object.assign({ borden: [] }, a, { nog: !!a.nog || !!a.bezet || !Gastheer.zelfde(a.naam, naam), bezet: false });
        }else{
            await metSleutel();
            account = { pub: sleutel.pub, priv: sleutel.priv, borden: [], nog: true, bezet: false };
        }
        account.naam = naam;
        account.profiel = true;
        schrijf(ACCOUNT + ".nieuw", null);
        const s = lees(GASTHEER);
        if(s && s.id && s.bord && Array.isArray(s.leden)) zetGast(s);
        if(!account.nog) await post.hoor(naamWoord(naam));
        wekLeden();
    }
    function rust(){
        if(gast) nuBewaren();
        if(post) post.stop();
        post = account = gast = verbinding = luister = null;
        uitnodigingen = [];
        online.clear();
        fotos.clear();
        zorgRadio();
        return null;
    }
    /* Heet er niemand anders zo, dan kunnen anderen mij met die naam vinden. Zonder internet later opnieuw. */
    let kijkt = "";
    async function kijkNaam(){
        const a = account, naam = a && a.naam;
        if(!a || !a.nog || !post.leeft() || kijkt === naam) return;
        kijkt = naam;
        let ander = null, mis = false;
        try{ ander = await zoek(naamWoord(naam), { w: "zoek", naam }, 2); }catch(e){ mis = true; }
        if(kijkt === naam) kijkt = "";
        if(mis || a !== account || a.naam !== naam) return;
        a.nog = false;
        a.bezet = !!ander;
        bewaarAccount();
        if(!ander) await post.hoor(naamWoord(naam));
        toonIk();
    }
    let rij = Promise.resolve();   /* namen één voor één, in de volgorde waarin je ze koos */
    const gevonden = new Map();    /* code van een link → { pub, bord, van } */

    const VRAGEN = {
        ik: () => ikInfo(),
        /* Je kleine profielfoto, of "" */
        async foto({ foto }){
            mijnFoto = schoneFoto(foto);
            stuurInfo();
            if(verbinding) post.stuur(verbinding.pub, { w: "foto", bord: verbinding.id, foto: mijnFoto });
            return {};
        },
        naam: ({ naam }) => rij = rij.catch(() => {}).then(() => zetNaam(naam)),
        /* Het profiel is verwijderd: niets meer delen en overal weg */
        async vergeet(){
            if(gast) await VRAGEN.stop();
            if(account){
                account.borden.forEach(b => post.stuur(b.pub, { w: "verlaat", bord: b.id }));
                post.doof(naamWoord(account.naam));
                /* De laatste berichten nog laten vertrekken */
                const oud = post;
                setTimeout(() => oud.stop(), 1000);
                post = null;
            }
            rust();
            schrijf(ACCOUNT, null);
            schrijf(GASTHEER, null);
            return {};
        },

        async deel({ inhoud, radio }){
            if(!gast){
                zetGast(Gastheer.nieuw(inhoud, radio));
                nuBewaren();
                toonIk();
            }
            return { id: gast.stand.id };
        },
        async stop(){
            const g = eigen(), id = g.stand.id;
            g.stand.leden.forEach(l => { if(l.pub) post.stuur(l.pub, l.wacht ? { w: "nodigweg", bord: id } : { w: "weg", bord: id, reden: "gestopt" }); });
            if(g.stand.link) post.doof(linkWoord(g.stand.link.code));
            const keek = ikKijk();
            gast = null;
            nuBewaren();
            zorgRadio();
            toonIk();
            if(keek){
                luister.bord = null;
                bij("weg", { id, van: account.naam, reden: "zelf" });
            }
            return {};
        },
        async uitnodigen({ naam, rechten }){
            const lid = eigen().uitnodigen(naam, rechten);
            bewaarGast();
            stuurInfo();
            /* Berichten kunnen verloren gaan: even later nog eens */
            [0, tijd.antwoord, tijd.antwoord * 3].forEach(ms => setTimeout(zoekGenodigden, ms));
            return { naam: lid.naam };
        },
        async rechten({ id, rechten }){
            const g = eigen();
            g.lidMet(id).rechten = uit.Samen.schoonRechten(rechten);
            bewaarGast();
            stuurInfo();
            return {};
        },
        async lidweg({ id }){
            const lid = eigen().weg(id);
            if(lid.pub) post.stuur(lid.pub, lid.wacht ? { w: "nodigweg", bord: gast.stand.id } : { w: "weg", bord: gast.stand.id, reden: "verwijderd" });
            online.delete(lid.pub);
            fotos.delete(lid.pub);
            stuurBord();
            stuurInfo();
            return {};
        },
        async link({ rechten }){
            const g = eigen();
            if(g.stand.link) post.doof(linkWoord(g.stand.link.code));
            g.link(rechten || null);
            if(g.stand.link) await post.hoor(linkWoord(g.stand.link.code));
            bewaarGast();
            stuurInfo();
            return {};
        },
        async radio({ aan }){
            eigen().stand.radio = !!aan;
            zorgRadio();
            stuurBord();
            return {};
        },

        async linkinfo({ code }){
            if(gast && gast.stand.link && gast.stand.link.code === code) return { van: account.naam };
            await metSleutel();
            const a = await zoek(linkWoord(code), { w: "link" }, 3);
            if(!a || !Gastheer.goedeNaam(a.van)) throw new Error("Niemand antwoordt op deze link. De eigenaar moet de app open hebben, of de link is ingetrokken.");
            gevonden.set(code, a);
            return { van: a.van };
        },
        /* Meedoen met een link (code) of een uitnodiging (bord) */
        async mee({ code, bord }){
            if(code && gast && gast.stand.link && gast.stand.link.code === code) return { id: gast.stand.id, eigen: true };
            if(code && !gevonden.has(code)) await VRAGEN.linkinfo({ code });
            const a = code ? gevonden.get(code) : uitnodigingen.find(u => u.bord === bord);
            if(!a) throw new Error("Deze uitnodiging geldt niet meer");
            account.borden = account.borden.filter(b => b.id !== a.bord).concat({ id: a.bord, van: a.van, pub: a.pub, code });
            uitnodigingen = uitnodigingen.filter(u => u.bord !== a.bord);
            bewaarAccount();
            toonIk();
            return { id: a.bord, eigen: false };
        },
        /* Een uitnodiging weigeren of het bord verlaten */
        async verlaat({ bord }){
            const b = mijnBord(bord) || uitnodigingen.find(u => u.bord === bord);
            if(!b) return {};
            post.stuur(b.pub, { w: "verlaat", bord });
            uitnodigingen = uitnodigingen.filter(u => u.bord !== bord);
            if(verbinding && verbinding.id === bord) verbinding = null;
            vergeetBord(bord);
            return {};
        },

        async actie({ bord, naam, args }){
            if(!gast || gast.stand.id !== bord) return vraagGastheer({ naam, args });
            const rev = gast.stand.rev;
            gast.actie(null, naam, args);
            if(gast.stand.rev !== rev) stuurBord();
            return { rev: gast.stand.rev };
        },
        async ongedaan({ bord }){
            if(!gast || gast.stand.id !== bord) return vraagGastheer({ ongedaan: true });
            gast.ongedaan(null);
            stuurBord();
            return { rev: gast.stand.rev };
        }
    };
    const ZONDER_NAAM = ["ik", "foto", "naam", "vergeet", "linkinfo"];

    async function vraag(naam, data){
        if(!account && !ZONDER_NAAM.includes(naam)) throw new Error("Kies eerst een naam");
        return VRAGEN[naam](data || {});
    }

    /* Wat er op het scherm staat: een gedeeld bord, of null voor enkel de uitnodigingen.
       functies: open(), dicht(), ik(data), info(data), bord(data), weg(data) */
    function live(bord, functies){
        luister = { bord, bij: functies };
        verbinding = null;
        zorgRadio();
        if(!account) return;
        toonIk();
        if(ikKijk()){
            bij("open");
            bij("info", infoVoor(null));
            return bij("bord", gast.bordVoor(null, radioStand));
        }
        const b = bord && mijnBord(bord);
        if(b){
            verbinding = { id: b.id, pub: b.pub, binnen: false, laatst: 0, rev: 0 };
            verbind();
        }else if(bord){
            luister.bord = null;
            bij("weg", { id: bord, van: "", reden: "gestopt" });
        }
    }

    /* naam = die van je profiel, of "". Pakt een gedeeld bord van vorige keer weer op. */
    async function start(naam){
        if(naam) await VRAGEN.naam({ naam }).catch(() => {});
        klokken.push(setInterval(() => {
            if(!account) return;
            zoekGenodigden();
            kijkNaam();
            if(gast){
                /* Wie al lang niets liet horen, is niet meer online */
                const n = binnen().map(l => l.id).join();
                if(n !== laatstOnline){ laatstOnline = n; stuurInfo(); }
            }
            const v = verbinding;
            if(v && v.binnen && Date.now() - v.laatst > tijd.kwijt) verbroken();
            if(v && v.binnen) post.stuur(v.pub, { w: "hoi", bord: v.id, rev: v.rev });
            else verbind();
        }, tijd.hoi));
        return ikInfo();
    }
    let laatstOnline = "";

    function stop(){
        klokken.forEach(clearInterval);
        if(wacht) nuBewaren();
        if(post) post.stop();
    }

    return { vraag, live, start, stop, nuBewaren: () => { if(wacht) nuBewaren(); } };
}

const Acties = (in_node ? require("./acties.js") : window).Acties;

/* De link naar een bord. Zonder website (geopend vanaf je computer) is er enkel de code. */
function linkVan(code){
    const hier = in_node ? null : location;
    const basis = WEBADRES || (hier && hier.protocol === "https:" ? hier.origin + hier.pathname.replace(/index\.html$/, "") : "");
    return basis ? basis + "#deel=" + code : "";
}
/* Haalt de code uit een link, uit web+tominicad:CODE of uit de code zelf */
function codeUit(tekst){
    const m = /(?:^|deel=|tominicad:(?:\/\/)?)([0-9a-f]{20})(?![0-9a-f])/i.exec(String(tekst || "").trim());
    return m ? m[1].toLowerCase() : "";
}

uit.Samen = { maak: maakSamen, schoonRechten: Acties.schoonRechten, linkVan, codeUit };

/* In de browser: één venster tegelijk doet het samenwerken. Een tweede venster wacht tot
   het eerste sluit, anders antwoorden ze door elkaar. */
if(!in_node){
    const samen = maakSamen({ opslag: localStorage, radio: window.Radio.maak() });
    Object.assign(uit.Samen, {
        kan: !!(window.crypto && crypto.subtle && window.CompressionStream),
        vraag: samen.vraag, live: samen.live,
        /* naam() geeft de naam van je profiel op het moment dat dit venster aan de beurt is */
        start: naam => new Promise(klaar => {
            const begin = () => samen.start(naam()).then(klaar, () => klaar(null));
            if(!navigator.locks) return begin();
            navigator.locks.request("toMinicad.samen", () => { begin(); return new Promise(() => {}); }).catch(begin);
        })
    });
    addEventListener("pagehide", samen.nuBewaren);
}

})(typeof module !== "undefined" ? module.exports : window);
