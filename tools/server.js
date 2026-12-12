/* Kleine lokale server om de app in de browser te openen: npm start */
const http = require("http"), fs = require("fs"), path = require("path");

const WEB = path.join(__dirname, "..", "web");
const POORT = process.env.PORT || 3000;
const SOORT = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp"
};

http.createServer((vraag, antwoord) => {
    let pad;
    try{ pad = decodeURIComponent(vraag.url.split("?")[0]); }catch{ return antwoord.writeHead(400).end(); }
    const bestand = path.join(WEB, pad === "/" ? "index.html" : pad);
    if(!bestand.startsWith(WEB + path.sep)) return antwoord.writeHead(403).end();
    fs.readFile(bestand, (fout, inhoud) => fout
        ? antwoord.writeHead(404).end("Niet gevonden")
        : antwoord.writeHead(200, { "Content-Type": SOORT[path.extname(bestand)] || "application/octet-stream", "Cache-Control": "no-cache" }).end(inhoud));
}).listen(POORT, "127.0.0.1", () => console.log("TO-MiniCAD draait op http://localhost:" + POORT));
