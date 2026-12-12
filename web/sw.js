/* SW.JS — maakt de app installeerbaar en laat ze ook zonder internet openen.
   Altijd eerst de nieuwste versie van het net; de bewaarde kopie is de terugval.
   Enkel eigen bestanden: de radiolijst (met spelersnamen) wordt nooit bewaard. */
const CACHE = "to-minicad-1";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", e => e.waitUntil(
    caches.keys()
        .then(namen => Promise.all(namen.filter(n => n.startsWith("to-minicad-") && n !== CACHE).map(n => caches.delete(n))))
        .then(() => self.clients.claim())
));

self.addEventListener("fetch", e => {
    if(e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
    e.respondWith(
        fetch(e.request).then(antwoord => {
            if(antwoord.ok){
                const kopie = antwoord.clone();
                e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, kopie)));
            }
            return antwoord;
        }).catch(() => caches.match(e.request).then(r => r || Response.error()))
    );
});
