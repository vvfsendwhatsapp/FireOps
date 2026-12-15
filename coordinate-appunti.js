// ==========================================================
// FireOps VVF — LETTURA COORDINATE DA TESTO INCOLLATO
// Usato dal Convertitore (campo "Da appunti"). Funzione pura, senza DOM:
//   FireOps.LeggiCoordinate(testo, { riferimento: {lat, lon} })
// restituisce l'elenco delle coordinate trovate nel testo, la più
// probabile per prima: [{ lat, lon, formato, invertite }].
// Riconosce:
//   • link di mappe: Google Maps (anche /place, /search, !3d!4d, @lat,lon,
//     q=, ll=, daddr=), Apple Maps, OpenStreetMap (mlat/mlon, #map=),
//     Waze, Bing (cp=lat~lon), Here, geo:lat,lon
//   • Plus Code completi (8FPHF8QH+XX) e corti (F8QH+XX, vicino al Comando)
//   • UTM (33T 712345 4891234, "UTM 32N E 712345 N 4891234") e MGRS
//     (33TUN1234567890); E/N senza zona: zona del Comando
//   • gradi decimali, gradi e primi, gradi primi secondi, con o senza
//     simboli (° ' " : spazi), lettere di emisfero N/S/E/W/O, etichette
//     lat/lon/x/y, virgola o punto decimale, ordine lon-lat
// Nel testo di un messaggio scarta orari, date, telefoni, numeri di
// intervento e sigle (SO115, A14, SP26) prima di cercare le coppie.
// ==========================================================
(function () {
    "use strict";
    const NS = (window.FireOps = window.FireOps || {});

    const ITALIA_LAT = [35, 48], ITALIA_LON = [6, 19];
    const dentro = (v, [a, b]) => v >= a && v <= b;
    const valida = c => c && Number.isFinite(c.lat) && Number.isFinite(c.lon)
        && Math.abs(c.lat) <= 90 && Math.abs(c.lon) <= 180 && !(c.lat === 0 && c.lon === 0);
    const inItalia = c => dentro(c.lat, ITALIA_LAT) && dentro(c.lon, ITALIA_LON);

    // ---------------------------------------------------------- UTM / MGRS
    const A = 6378137.0, F = 1 / 298.257223563, E2 = F * (2 - F), K0 = 0.9996;
    const D2R = Math.PI / 180, R2D = 180 / Math.PI;

    function utmALatLon(zona, sud, est, nord) {
        const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
        const x = est - 500000, y = sud ? nord - 10000000 : nord;
        const mu = y / K0 / (A * (1 - E2 / 4 - 3 * E2 ** 2 / 64 - 5 * E2 ** 3 / 256));
        const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu)
            + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
            + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
        const ep2 = E2 / (1 - E2);
        const C1 = ep2 * Math.cos(p1) ** 2, T1 = Math.tan(p1) ** 2;
        const N1 = A / Math.sqrt(1 - E2 * Math.sin(p1) ** 2);
        const R1 = A * (1 - E2) / Math.pow(1 - E2 * Math.sin(p1) ** 2, 1.5);
        const D = x / (N1 * K0);
        const lat = p1 - (N1 * Math.tan(p1) / R1) * (D ** 2 / 2
            - (5 + 3 * T1 + 10 * C1 - 4 * C1 ** 2 - 9 * ep2) * D ** 4 / 24
            + (61 + 90 * T1 + 298 * C1 + 45 * T1 ** 2 - 252 * ep2 - 3 * C1 ** 2) * D ** 6 / 720);
        const lon0 = ((zona - 1) * 6 - 180 + 3) * D2R;
        const lon = lon0 + (D - (1 + 2 * T1 + C1) * D ** 3 / 6
            + (5 - 2 * C1 + 28 * T1 - 3 * C1 ** 2 + 8 * ep2 + 24 * T1 ** 2) * D ** 5 / 120) / Math.cos(p1);
        return { lat: lat * R2D, lon: lon * R2D };
    }
    // Nord UTM di una latitudine sul meridiano centrale (per le fasce MGRS)
    function nordUtm(lat) {
        const r = lat * D2R;
        return K0 * A * ((1 - E2 / 4 - 3 * E2 ** 2 / 64 - 5 * E2 ** 3 / 256) * r
            - (3 * E2 / 8 + 3 * E2 ** 2 / 32 + 45 * E2 ** 3 / 1024) * Math.sin(2 * r)
            + (15 * E2 ** 2 / 256 + 45 * E2 ** 3 / 1024) * Math.sin(4 * r)
            - (35 * E2 ** 3 / 3072) * Math.sin(6 * r));
    }
    const BANDE = "CDEFGHJKLMNPQRSTUVWX";
    const zonaDaLon = lon => Math.floor((lon + 180) / 6) + 1;

    function mgrsALatLon(zona, banda, col, riga, cifre) {
        const iBanda = BANDE.indexOf(banda);
        if (iBanda < 0 || cifre.length % 2) return null;
        const set = ((zona - 1) % 6) + 1;
        const colonne = ["ABCDEFGH", "JKLMNPQR", "STUVWXYZ"][(set - 1) % 3];
        const righe = set % 2 ? "ABCDEFGHJKLMNPQRSTUV" : "FGHJKLMNPQRSTUVABCDE";
        const ic = colonne.indexOf(col), ir = righe.indexOf(riga);
        if (ic < 0 || ir < 0) return null;
        const meta = cifre.length / 2, scala = Math.pow(10, 5 - meta);
        const est = (ic + 1) * 100000 + parseInt(cifre.slice(0, meta) || "0", 10) * scala + scala / 2;
        let nord = ir * 100000 + parseInt(cifre.slice(meta) || "0", 10) * scala + scala / 2;
        const latMin = -80 + iBanda * 8, sud = latMin < 0;
        let minimo = nordUtm(latMin) + (sud ? 10000000 : 0);
        minimo = Math.floor(minimo / 100000) * 100000 - 100000;
        while (nord < minimo) nord += 2000000;
        return utmALatLon(zona, sud, est, nord);
    }

    // ---------------------------------------------------------- Plus Code
    const OLC = "23456789CFGHJMPQRVWX";
    function olcCompleto(codice) {
        const c = codice.replace("+", "").replace(/0+$/, "").toUpperCase();
        let lat = -90, lon = -180, res = 20, latRes, lonRes;
        for (let i = 0; i < Math.min(c.length, 10); i += 2) {
            lat += OLC.indexOf(c[i]) * res;
            lon += OLC.indexOf(c[i + 1] || "2") * res;
            latRes = lonRes = res;
            res /= 20;
        }
        for (let i = 10; i < c.length; i++) {
            latRes /= 5; lonRes /= 4;
            const k = OLC.indexOf(c[i]);
            lat += Math.floor(k / 4) * latRes;
            lon += (k % 4) * lonRes;
        }
        return { lat: lat + latRes / 2, lon: lon + lonRes / 2 };
    }
    function olcPrefisso(lat, lon, n) {
        let la = Math.min(Math.max(lat, -90), 89.999999) + 90, lo = ((lon + 180) % 360 + 360) % 360;
        let res = 20, out = "";
        for (let i = 0; i < n; i += 2) {
            const a = Math.floor(la / res), b = Math.floor(lo / res);
            out += OLC[a] + OLC[b];
            la -= a * res; lo -= b * res; res /= 20;
        }
        return out;
    }
    function olcCorto(codice, rif) {
        const sep = codice.indexOf("+");
        const mancano = 8 - sep;
        if (mancano <= 0 || mancano % 2) return null;
        const pieno = olcPrefisso(rif.lat, rif.lon, mancano) + codice;
        const c = olcCompleto(pieno);
        const res = Math.pow(20, 2 - mancano / 2);
        if (rif.lat + res / 2 < c.lat && c.lat - res >= -90) c.lat -= res;
        else if (rif.lat - res / 2 > c.lat && c.lat + res <= 90) c.lat += res;
        if (rif.lon + res / 2 < c.lon) c.lon -= res;
        else if (rif.lon - res / 2 > c.lon) c.lon += res;
        return c;
    }

    // ---------------------------------------------------------- lettura
    function normalizza(testo) {
        return String(testo || "")
            .replace(/[−‒–—]/g, "-")
            .replace(/[   \t]/g, " ")
            .replace(/[º˚]/g, "°").replace(/[′’‘`´]/g, "'").replace(/[″“”]|''/g, '"')
            .trim();
    }

    function daLink(t, out) {
        const NUM = "(-?\\d{1,3}(?:\\.\\d+)?)";
        const modelli = [
            [new RegExp(`!3d${NUM}!4d${NUM}`, "g"), "link Google Maps"],
            [new RegExp(`[?&#](?:q|query|ll|sll|destination|daddr|center|saddr|coordinates|map)=(?:loc:)?${NUM}\\s*(?:,|%2C)\\s*\\+?${NUM}`, "gi"), "link mappa"],
            [new RegExp(`mlat=${NUM}&(?:amp;)?mlon=${NUM}`, "gi"), "link OpenStreetMap"],
            [new RegExp(`#map=\\d+(?:\\.\\d+)?/${NUM}/${NUM}`, "g"), "link OpenStreetMap"],
            [new RegExp(`cp=${NUM}~${NUM}`, "gi"), "link Bing"],
            [new RegExp(`/(?:place|search|dir/[^/]*)/${NUM},\\+?${NUM}`, "g"), "link Google Maps"],
            [new RegExp(`@${NUM},${NUM}`, "g"), "link Google Maps"],
            [new RegExp(`geo:${NUM},${NUM}`, "gi"), "geo:"],
        ];
        modelli.forEach(([re, formato]) => {
            for (const m of t.matchAll(re)) {
                const c = { lat: parseFloat(m[1]), lon: parseFloat(m[2]), formato, pos: m.index };
                if (valida(c)) out.push(c);
            }
        });
        // i link letti non devono dare altre coppie fasulle (zoom, id...)
        return t.replace(/\b(?:https?:\/\/|www\.|geo:)\S+/gi, " ");
    }

    function daPlusCode(t, out, rif) {
        const re = /(?<![A-Z0-9])([23456789CFGHJMPQRVWX]{2,8}\+[23456789CFGHJMPQRVWX]{0,7})(?![A-Z0-9+])/gi;
        for (const m of t.matchAll(re)) {
            const codice = m[1].toUpperCase();
            const sep = codice.indexOf("+");
            let c = null;
            if (sep === 8) c = olcCompleto(codice);
            else if (rif && sep >= 2 && sep % 2 === 0 && codice.length - sep - 1 >= 2) c = olcCorto(codice, rif);
            if (c && valida(c)) out.push({ ...c, formato: "Plus Code", pos: m.index });
        }
        return t.replace(re, " ");
    }

    function daUtmMgrs(t, out, rif) {
        // MGRS: 33TUN 12345 67890 / 33TUN1234567890
        const reM = /\b([1-6]?\d)\s*([C-HJ-NP-X])\s*([A-HJ-NP-Z])([A-HJ-NP-V])\s*(\d{1,5}\s+\d{1,5}|\d{2,10})\b/gi;
        t = t.replace(reM, (tutto, z, b, c, r, num, pos) => {
            // separate da spazio: stesse cifre; attaccate: si dividono a metà
            const parti = num.trim().split(/\s+/);
            if (parti.length === 2 && parti[0].length !== parti[1].length) return tutto;
            const cifre = parti.join("");
            if (cifre.length % 2 || cifre.length > 10) return tutto;
            const zona = parseInt(z, 10);
            if (zona < 1 || zona > 60) return tutto;
            const ll = mgrsALatLon(zona, b.toUpperCase(), c.toUpperCase(), r.toUpperCase(), cifre);
            if (ll && valida(ll)) { out.push({ ...ll, formato: "MGRS", pos }); return " "; }
            return tutto;
        });
        // UTM con zona: "33T 712345 4891234", "UTM 32N E 712345 N 4891234", "33 N 712345E 4891234N"
        const reU = /\b(?:UTM\s*)?(?:zona\s*)?([1-6]?\d)\s*([C-HJ-NP-X])?\s*(?:WGS\s*84\s*)?[,;:]?\s*(?:E(?:st)?\s*[:=]?\s*)?(\d{6}(?:[.,]\d+)?)\s*(?:m\s*)?E?\s*[,;/]?\s*(?:N(?:ord)?\s*[:=]?\s*)?(\d{7}(?:[.,]\d+)?)\s*(?:m\s*)?N?\b/gi;
        t = t.replace(reU, (tutto, z, b, e, n, pos) => {
            const zona = parseInt(z, 10);
            if (zona < 1 || zona > 60) return tutto;
            const banda = (b || "N").toUpperCase();
            const sud = b ? BANDE.indexOf(banda) < BANDE.indexOf("N") : false;
            const ll = utmALatLon(zona, sud, parseFloat(e.replace(",", ".")), parseFloat(n.replace(",", ".")));
            if (valida(ll)) { out.push({ ...ll, formato: "UTM", pos }); return " "; }
            return tutto;
        });
        // E/N senza zona (Est 6 cifre, Nord 7 cifre): zona del Comando
        if (rif) {
            const reEN = /\b(?:E(?:st)?\s*[:=]?\s*)(\d{6}(?:[.,]\d+)?)\s*[,;/]?\s*(?:N(?:ord)?\s*[:=]?\s*)(\d{7}(?:[.,]\d+)?)|\b(?:N(?:ord)?\s*[:=]?\s*)(\d{7}(?:[.,]\d+)?)\s*[,;/]?\s*(?:E(?:st)?\s*[:=]?\s*)(\d{6}(?:[.,]\d+)?)/gi;
            t = t.replace(reEN, (tutto, e1, n1, n2, e2, pos) => {
                const e = parseFloat((e1 || e2).replace(",", ".")), n = parseFloat((n1 || n2).replace(",", "."));
                const ll = utmALatLon(zonaDaLon(rif.lon), rif.lat < 0, e, n);
                if (valida(ll)) { out.push({ ...ll, formato: `UTM (zona ${zonaDaLon(rif.lon)} del Comando)`, pos }); return " "; }
                return tutto;
            });
        }
        return t;
    }

    // Toglie dal testo di un messaggio le cose che sembrano numeri ma non
    // sono coordinate
    // Decide la prima lettera di emisfero attaccata a un numero, letta da sinistra
    function letteraDiEmisferoPrima(t) {
        const m = t.match(/(?<![A-Za-z])([NSEWO])\s*\d|\d[\d.,°'"\s:]*?([NSEWO])(?![A-Za-z])/i);
        return !!(m && m[1]);
    }
    function ripulisci(t) {
        // La lettera di emisfero sta prima ("N44 13.362") o dopo ("44 13.362 N")?
        // Lo dice il primo valore: altrimenti "44 13.362 E012" si legge male.
        const letteraPrima = letteraDiEmisferoPrima(t);
        const dms = letteraPrima
            ? [[/\b([NSEWO])\s*(\d{1,3}):(\d{1,2}):(\d{1,2}(?:[.,]\d+)?)/gi, "$1$2°$3'$4\""],
               [/\b([NSEWO])\s*(\d{1,3})\s+(\d{1,2})\s+(\d{1,2}(?:[.,]\d+)?)\b/gi, "$1$2°$3'$4\""],
               [/\b([NSEWO])\s*(\d{1,3})\s+(\d{1,2}[.,]\d+)\b/gi, "$1$2°$3'"]]
            : [[/\b(\d{1,3}):(\d{1,2}):(\d{1,2}(?:[.,]\d+)?)\s*([NSEWO])\b/gi, "$1°$2'$3\"$4"],
               [/\b(\d{1,3})\s+(\d{1,2})\s+(\d{1,2}(?:[.,]\d+)?)\s*([NSEWO])\b/gi, "$1°$2'$3\"$4"],
               [/\b(\d{1,3})\s+(\d{1,2}[.,]\d+)\s*([NSEWO])\b/gi, "$1°$2'$3"]];
        dms.forEach(([re, con]) => { t = t.replace(re, con); });
        return t
            // date e orari
            .replace(/\b\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\b/g, " ")
            .replace(/\b\d{4}-\d{2}-\d{2}(?:T[\d:.]+Z?)?\b/g, " ")
            .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, " ")
            // precisione GPS ("±15 m", "accuratezza 20 m")
            .replace(/(?:±|\+\/-|accuratezza|precisione|accuracy)\s*\d+(?:[.,]\d+)?\s*m\b/gi, " ")
            // telefoni (+39 333 1234567, 0543 123456)
            .replace(/(?:\+|00)\d{2}[\s.-]?\d{2,4}[\s.-]?\d{3,4}[\s.-]?\d{0,4}/g, " ")
            .replace(/\b0\d{1,3}[\s.-]\d{5,8}\b/g, " ")
            .replace(/\b3\d{2}[\s.-]?\d{3}[\s.-]?\d{3,4}\b/g, " ")
            // sigle con numeri attaccati (SO115, A14, SP26), non le lettere di emisfero
            .replace(/\b(?![NSEWO]\d)[A-Za-z]{2,}\d+\w*/g, " ")
            .replace(/\b(?![NSEWO]\d)[A-DF-MPQRT-VX-Z]\d+\b/gi, " ")
            // numeri lunghi interi (intervento, protocollo): non sono gradi
            .replace(/(?<![\d.,])\d{4,}(?![\d.,°'"])/g, " ")
            // km/m/° di temperatura e simili
            .replace(/\b\d+(?:[.,]\d+)?\s*(?:km|m|mt|metri|°C|%)\b/gi, " ");
    }

    function daNumeri(t, out, letteraPrima) {
        // virgola decimale
        const attaccate = t.match(/^\s*(-?\d+),(\d+),(-?\d+),(\d+)\s*$/);
        if (attaccate) t = `${attaccate[1]}.${attaccate[2]} ${attaccate[3]}.${attaccate[4]}`;
        else if (!/\d\.\d/.test(t)) t = t.replace(/(\d),(\d)/g, "$1.$2");
        const NUM = "([+-]?\\d+(?:\\.\\d+)?)";

        // etichette lat/lon/x/y
        const etLat = t.match(new RegExp(`\\b(?:lat(?:itudine|itude)?|y)\\b\\.?\\s*[:=]?\\s*${NUM}`, "i"));
        const etLon = t.match(new RegExp(`\\b(?:lon(?:gitudine|gitude)?|lng|long|x)\\b\\.?\\s*[:=]?\\s*${NUM}`, "i"));
        if (etLat && etLon) {
            const c = { lat: parseFloat(etLat[1]), lon: parseFloat(etLon[1]), formato: "lat/lon con etichetta",
                invertite: etLon.index < etLat.index, pos: Math.min(etLat.index, etLon.index) };
            if (valida(c)) out.push(c);
            return;
        }

        // valori con eventuali ° ' " e lettere di emisfero
        const EMI = "(N|S|E|W|O|Nord|Sud|Est|Ovest|North|South|East|West)";
        const re = new RegExp(
            `(?<![A-Za-z\\d.])${EMI}?\\s*${NUM}\\s*(°)?\\s*(?:(\\d+(?:\\.\\d+)?)\\s*'\\s*)?(?:(\\d+(?:\\.\\d+)?)\\s*"\\s*)?(?:${EMI}(?![A-Za-z])${letteraPrima ? "(?!\\s*[+-]?\\d)" : ""})?(?![A-Za-z])`,
            "gi");
        const voci = [];
        for (const m of t.matchAll(re)) {
            const [, prima, gradi, simbolo, primi, secondi, dopo] = m;
            let v = Math.abs(parseFloat(gradi)) + (primi ? parseFloat(primi) / 60 : 0) + (secondi ? parseFloat(secondi) / 3600 : 0);
            if (/^-/.test(gradi)) v = -v;
            const emi = (dopo || prima || "").charAt(0).toUpperCase();
            if (emi === "S" || emi === "W" || emi === "O") v = -Math.abs(v);
            voci.push({
                v, pos: m.index,
                tipo: emi && "NS".includes(emi) ? "lat" : (emi && "EWO".includes(emi) ? "lon" : null),
                decimali: /\.\d{3,}/.test(gradi) || !!primi,
                intero: !/\.\d/.test(gradi) && !primi && !simbolo,
                formato: secondi ? "gradi primi secondi" : (primi ? "gradi e primi" : "gradi decimali"),
                // la lettera DOPO e senza simboli potrebbe essere di un'altra parola: conta solo con ° o subito attaccata
                segnata: !!(prima || dopo || simbolo),
            });
        }
        // Tutte le coppie di valori vicini, col loro punteggio; poi si
        // prendono le migliori senza riusare due volte lo stesso valore
        const coppie = [];
        for (let i = 0; i + 1 < voci.length; i++) {
            const a = voci[i], b = voci[i + 1];
            let c = null;
            if (a.tipo === "lat" && b.tipo === "lon") c = { lat: a.v, lon: b.v };
            else if (a.tipo === "lon" && b.tipo === "lat") c = { lat: b.v, lon: a.v, invertite: true };
            else if (a.tipo && a.tipo === b.tipo) continue;
            else if (Math.abs(a.v) > 90 && Math.abs(b.v) <= 90) c = { lat: b.v, lon: a.v, invertite: true };
            else if (dentro(a.v, ITALIA_LON) && dentro(b.v, ITALIA_LAT) && !dentro(a.v, ITALIA_LAT)) c = { lat: b.v, lon: a.v, invertite: true };
            else c = { lat: a.v, lon: b.v };
            if (!valida(c)) continue;
            const punti = (a.tipo && b.tipo ? 4 : 0) + (a.decimali && b.decimali ? 2 : 0) + (inItalia(c) ? 3 : 0)
                + (a.segnata && b.segnata ? 1 : 0) - (a.intero || b.intero ? 2 : 0) - (a.intero && b.intero ? 2 : 0);
            coppie.push({ ...c, formato: a.formato === b.formato ? a.formato : "gradi", pos: a.pos, punti, i });
        }
        const usati = new Set();
        coppie.sort((x, y) => y.punti - x.punti || x.pos - y.pos).forEach(c => {
            if (usati.has(c.i) || usati.has(c.i + 1)) return;
            usati.add(c.i); usati.add(c.i + 1);
            out.push(c);
        });
    }

    function leggiCoordinate(testo, opzioni = {}) {
        const rif = opzioni.riferimento && valida(opzioni.riferimento) ? opzioni.riferimento : { lat: 42.5, lon: 12.5 };
        let t = normalizza(testo);
        if (!t) return [];
        const trovate = [];
        t = daLink(t, trovate);
        t = daPlusCode(t, trovate, rif);
        t = daUtmMgrs(t, trovate, rif);
        daNumeri(ripulisci(t), trovate, letteraDiEmisferoPrima(t));

        // punteggio: link, codici e UTM sono espliciti; poi l'Italia
        trovate.forEach(c => {
            if (c.punti === undefined) c.punti = 10;
            if (inItalia(c)) c.punti += 1;
        });
        // doppioni (stesso punto da link e da testo): uno solo
        const uniche = [];
        trovate.sort((a, b) => b.punti - a.punti || a.pos - b.pos).forEach(c => {
            if (!uniche.some(u => Math.abs(u.lat - c.lat) < 1e-5 && Math.abs(u.lon - c.lon) < 1e-5)) uniche.push(c);
        });
        return uniche.filter(c => c.punti >= 0).map(({ lat, lon, formato, invertite }) => ({ lat, lon, formato, invertite: !!invertite }));
    }

    // what3words: ///parola.parola.parola, link w3w.co / what3words.com, o
    // il testo fatto solo delle tre parole. La conversione in coordinate
    // la fa solo il servizio what3words (algoritmo chiuso): qui si trova
    // l'indirizzo, la chiamata la fa il Convertitore se c'è la chiave.
    const LETTERE = "a-zà-öø-ÿ";
    function trovaW3W(testo) {
        const t = normalizza(testo);
        const P = `[${LETTERE}]+`;
        const m = t.match(new RegExp(`(?:\\/\\/\\/|w3w\\.co\\/|what3words\\.com\\/(?:[a-z]{2}\\/)?)\\s*(${P}\\.${P}\\.${P})`, "i"))
            || t.match(new RegExp(`^\\s*(${P}\\.${P}\\.${P})\\s*$`, "i"));
        return m ? m[1].toLowerCase() : null;
    }

    NS.LeggiCoordinate = leggiCoordinate;
    NS.TrovaW3W = trovaW3W;
})();
