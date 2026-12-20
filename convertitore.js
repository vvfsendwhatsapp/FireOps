// ==========================================================
// FireOps VVF — CONVERTITORE COORDINATE (BIS - Test)
// Copia di convertitore.js caricata solo da index-bis.html: in più ha le
// "Sedi di primo intervento" (DB sedi + Reparti Volo con AW139) e il
// livello "Sedi VVF" sulla carta. La produzione resta su convertitore.js.
// File indipendente: da includere in index.html DOPO <script src="script.js">
//     <script src="convertitore.js"></script>
// ==========================================================
document.addEventListener("DOMContentLoaded", () => {

    // ==========================================================
    // OPEN LOCATION CODE (Plus Codes) — porting fedele dall'algoritmo
    // ufficiale Google (openlocationcode, Apache 2.0), verificato contro
    // la libreria Python di riferimento (Zurigo, Sydney, Milano, Oxford).
    // ==========================================================
    const OLC_SEPARATOR = "+";
    const OLC_SEPARATOR_POSITION = 8;
    const OLC_PADDING_CHAR = "0";
    const OLC_CODE_ALPHABET = "23456789CFGHJMPQRVWX";
    const OLC_ENCODING_BASE = OLC_CODE_ALPHABET.length;
    const OLC_LATITUDE_MAX = 90;
    const OLC_LONGITUDE_MAX = 180;
    const OLC_MAX_DIGIT_COUNT = 15;
    const OLC_PAIR_CODE_LENGTH = 10;
    const OLC_PAIR_FIRST_PLACE_VALUE = Math.pow(OLC_ENCODING_BASE, OLC_PAIR_CODE_LENGTH / 2 - 1);
    const OLC_PAIR_PRECISION = Math.pow(OLC_ENCODING_BASE, 3);
    const OLC_GRID_CODE_LENGTH = OLC_MAX_DIGIT_COUNT - OLC_PAIR_CODE_LENGTH;
    const OLC_GRID_COLUMNS = 4;
    const OLC_GRID_ROWS = 5;
    const OLC_GRID_LAT_FIRST_PLACE_VALUE = Math.pow(OLC_GRID_ROWS, OLC_GRID_CODE_LENGTH - 1);
    const OLC_GRID_LNG_FIRST_PLACE_VALUE = Math.pow(OLC_GRID_COLUMNS, OLC_GRID_CODE_LENGTH - 1);
    const OLC_FINAL_LAT_PRECISION = OLC_PAIR_PRECISION * Math.pow(OLC_GRID_ROWS, OLC_MAX_DIGIT_COUNT - OLC_PAIR_CODE_LENGTH);
    const OLC_FINAL_LNG_PRECISION = OLC_PAIR_PRECISION * Math.pow(OLC_GRID_COLUMNS, OLC_MAX_DIGIT_COUNT - OLC_PAIR_CODE_LENGTH);

    function olcClipLatitude(lat) { return Math.min(90, Math.max(-90, lat)); }
    function olcNormalizeLongitude(lng) {
        while (lng < -180) lng += 360;
        while (lng >= 180) lng -= 360;
        return lng;
    }
    function olcComputeLatitudePrecision(codeLength) {
        if (codeLength <= 10) return Math.pow(20, Math.floor(codeLength / -2 + 2));
        return Math.pow(20, -3) / Math.pow(OLC_GRID_ROWS, codeLength - 10);
    }
    function intDiv(a, b) { return Math.floor(a / b); }

    function olcEncode(latitude, longitude, codeLength) {
        codeLength = codeLength || OLC_PAIR_CODE_LENGTH;
        if (codeLength < 2 || (codeLength < OLC_PAIR_CODE_LENGTH && codeLength % 2 === 1)) {
            throw new Error("Lunghezza OLC non valida: " + codeLength);
        }
        codeLength = Math.min(codeLength, OLC_MAX_DIGIT_COUNT);

        latitude = olcClipLatitude(latitude);
        longitude = olcNormalizeLongitude(longitude);
        if (latitude === 90) latitude -= olcComputeLatitudePrecision(codeLength);

        let code = "";
        let latVal = Math.trunc(Math.round((latitude + OLC_LATITUDE_MAX) * OLC_FINAL_LAT_PRECISION * 1e6) / 1e6);
        let lngVal = Math.trunc(Math.round((longitude + OLC_LONGITUDE_MAX) * OLC_FINAL_LNG_PRECISION * 1e6) / 1e6);

        if (codeLength > OLC_PAIR_CODE_LENGTH) {
            for (let i = 0; i < OLC_MAX_DIGIT_COUNT - OLC_PAIR_CODE_LENGTH; i++) {
                const latDigit = latVal % OLC_GRID_ROWS;
                const lngDigit = lngVal % OLC_GRID_COLUMNS;
                code = OLC_CODE_ALPHABET[latDigit * OLC_GRID_COLUMNS + lngDigit] + code;
                latVal = intDiv(latVal, OLC_GRID_ROWS);
                lngVal = intDiv(lngVal, OLC_GRID_COLUMNS);
            }
        } else {
            latVal = intDiv(latVal, Math.pow(OLC_GRID_ROWS, OLC_GRID_CODE_LENGTH));
            lngVal = intDiv(lngVal, Math.pow(OLC_GRID_COLUMNS, OLC_GRID_CODE_LENGTH));
        }

        for (let i = 0; i < OLC_PAIR_CODE_LENGTH / 2; i++) {
            code = OLC_CODE_ALPHABET[lngVal % OLC_ENCODING_BASE] + code;
            code = OLC_CODE_ALPHABET[latVal % OLC_ENCODING_BASE] + code;
            latVal = intDiv(latVal, OLC_ENCODING_BASE);
            lngVal = intDiv(lngVal, OLC_ENCODING_BASE);
        }

        code = code.slice(0, OLC_SEPARATOR_POSITION) + OLC_SEPARATOR + code.slice(OLC_SEPARATOR_POSITION);
        if (codeLength >= OLC_SEPARATOR_POSITION) return code.slice(0, codeLength + 1);
        return code.slice(0, codeLength) + OLC_PADDING_CHAR.repeat(OLC_SEPARATOR_POSITION - codeLength) + OLC_SEPARATOR;
    }

    function olcIsValid(code) {
        const sep = code.indexOf(OLC_SEPARATOR);
        if ((code.match(/\+/g) || []).length > 1) return false;
        if (code.length === 1) return false;
        if (sep === -1 || sep > OLC_SEPARATOR_POSITION || sep % 2 === 1) return false;

        const pad = code.indexOf(OLC_PADDING_CHAR);
        if (pad !== -1) {
            if (sep < OLC_SEPARATOR_POSITION) return false;
            if (pad === 0) return false;
            const rpad = code.lastIndexOf(OLC_PADDING_CHAR) + 1;
            const pads = code.slice(pad, rpad);
            if (pads.length % 2 === 1 || [...pads].some(c => c !== OLC_PADDING_CHAR)) return false;
            if (!code.endsWith(OLC_SEPARATOR)) return false;
        }
        if (code.length - sep - 1 === 1) return false;

        const sepPad = OLC_SEPARATOR + OLC_PADDING_CHAR;
        for (const ch of code) {
            if (OLC_CODE_ALPHABET.indexOf(ch.toUpperCase()) === -1 && sepPad.indexOf(ch) === -1) return false;
        }
        return true;
    }
    function olcIsShort(code) {
        if (!olcIsValid(code)) return false;
        const sep = code.indexOf(OLC_SEPARATOR);
        return sep >= 0 && sep < OLC_SEPARATOR_POSITION;
    }
    function olcIsFull(code) {
        if (!olcIsValid(code)) return false;
        if (olcIsShort(code)) return false;
        const firstLatValue = OLC_CODE_ALPHABET.indexOf(code[0].toUpperCase()) * OLC_ENCODING_BASE;
        if (firstLatValue >= OLC_LATITUDE_MAX * 2) return false;
        if (code.length > 1) {
            const firstLngValue = OLC_CODE_ALPHABET.indexOf(code[1].toUpperCase()) * OLC_ENCODING_BASE;
            if (firstLngValue >= OLC_LONGITUDE_MAX * 2) return false;
        }
        return true;
    }

    function olcDecode(code) {
        if (!olcIsFull(code)) throw new Error("Codice OLC non valido o non completo: " + code);
        code = code.replace(/[+0]/g, "").toUpperCase().slice(0, OLC_MAX_DIGIT_COUNT);

        let normalLat = -OLC_LATITUDE_MAX * OLC_PAIR_PRECISION;
        let normalLng = -OLC_LONGITUDE_MAX * OLC_PAIR_PRECISION;
        let gridLat = 0, gridLng = 0;

        const digits = Math.min(code.length, OLC_PAIR_CODE_LENGTH);
        let pv = OLC_PAIR_FIRST_PLACE_VALUE;
        for (let i = 0; i < digits; i += 2) {
            normalLat += OLC_CODE_ALPHABET.indexOf(code[i]) * pv;
            normalLng += OLC_CODE_ALPHABET.indexOf(code[i + 1]) * pv;
            if (i < digits - 2) pv = intDiv(pv, OLC_ENCODING_BASE);
        }

        let latPrecision = pv / OLC_PAIR_PRECISION;
        let lngPrecision = pv / OLC_PAIR_PRECISION;

        if (code.length > OLC_PAIR_CODE_LENGTH) {
            let rowpv = OLC_GRID_LAT_FIRST_PLACE_VALUE;
            let colpv = OLC_GRID_LNG_FIRST_PLACE_VALUE;
            const digits2 = Math.min(code.length, OLC_MAX_DIGIT_COUNT);
            for (let i = OLC_PAIR_CODE_LENGTH; i < digits2; i++) {
                const digitVal = OLC_CODE_ALPHABET.indexOf(code[i]);
                const row = Math.floor(digitVal / OLC_GRID_COLUMNS);
                const col = digitVal % OLC_GRID_COLUMNS;
                gridLat += row * rowpv;
                gridLng += col * colpv;
                if (i < digits2 - 1) {
                    rowpv = intDiv(rowpv, OLC_GRID_ROWS);
                    colpv = intDiv(colpv, OLC_GRID_COLUMNS);
                }
            }
            latPrecision = rowpv / OLC_FINAL_LAT_PRECISION;
            lngPrecision = colpv / OLC_FINAL_LNG_PRECISION;
        }

        const lat = normalLat / OLC_PAIR_PRECISION + gridLat / OLC_FINAL_LAT_PRECISION;
        const lng = normalLng / OLC_PAIR_PRECISION + gridLng / OLC_FINAL_LNG_PRECISION;
        const round14 = x => Math.round(x * 1e14) / 1e14;
        const latLo = round14(lat), lngLo = round14(lng);
        const latHi = round14(lat + latPrecision), lngHi = round14(lng + lngPrecision);

        return {
            latitudeCenter: Math.min(latLo + (latHi - latLo) / 2, OLC_LATITUDE_MAX),
            longitudeCenter: Math.min(lngLo + (lngHi - lngLo) / 2, OLC_LONGITUDE_MAX),
        };
    }

    // ==========================================================
    // UTM (WGS84) — formule standard di Snyder, verificate contro la
    // libreria Python "utm" (Milano, Oxford, Sydney: scarto submillimetrico).
    // ==========================================================
    const UTM_A = 6378137.0;
    const UTM_F = 1 / 298.257223563;
    const UTM_E2 = UTM_F * (2 - UTM_F);
    const UTM_K0 = 0.9996;
    const DEG2RAD = Math.PI / 180;
    const RAD2DEG = 180 / Math.PI;

    function utmZoneLetterFromLat(lat) {
        const lettere = "CDEFGHJKLMNPQRSTUVWX";
        if (lat < -80 || lat > 84) return null;
        const idx = Math.floor((lat + 80) / 8);
        return lettere[Math.min(idx, lettere.length - 1)];
    }

    function latLonToUtm(lat, lon) {
        const zone = Math.floor((lon + 180) / 6) + 1;
        const lon0 = ((zone - 1) * 6 - 180 + 3) * DEG2RAD;
        const latRad = lat * DEG2RAD, lonRad = lon * DEG2RAD;

        const ep2 = UTM_E2 / (1 - UTM_E2);
        const N = UTM_A / Math.sqrt(1 - UTM_E2 * Math.sin(latRad) ** 2);
        const T = Math.tan(latRad) ** 2;
        const C = ep2 * Math.cos(latRad) ** 2;
        const A = Math.cos(latRad) * (lonRad - lon0);

        const M = UTM_A * (
            (1 - UTM_E2 / 4 - 3 * UTM_E2 ** 2 / 64 - 5 * UTM_E2 ** 3 / 256) * latRad
            - (3 * UTM_E2 / 8 + 3 * UTM_E2 ** 2 / 32 + 45 * UTM_E2 ** 3 / 1024) * Math.sin(2 * latRad)
            + (15 * UTM_E2 ** 2 / 256 + 45 * UTM_E2 ** 3 / 1024) * Math.sin(4 * latRad)
            - (35 * UTM_E2 ** 3 / 3072) * Math.sin(6 * latRad)
        );

        let easting = UTM_K0 * N * (
            A + (1 - T + C) * A ** 3 / 6
            + (5 - 18 * T + T ** 2 + 72 * C - 58 * ep2) * A ** 5 / 120
        ) + 500000;

        let northing = UTM_K0 * (
            M + N * Math.tan(latRad) * (
                A ** 2 / 2
                + (5 - T + 9 * C + 4 * C ** 2) * A ** 4 / 24
                + (61 - 58 * T + T ** 2 + 600 * C - 330 * ep2) * A ** 6 / 720
            )
        );
        if (lat < 0) northing += 10000000;

        return { zona: zone, lettera: utmZoneLetterFromLat(lat), emisfero: lat < 0 ? "S" : "N", est: easting, nord: northing };
    }

    function utmToLatLon(zone, emisfero, easting, northing) {
        const e1 = (1 - Math.sqrt(1 - UTM_E2)) / (1 + Math.sqrt(1 - UTM_E2));
        const x = easting - 500000;
        let y = northing;
        if (emisfero === "S") y -= 10000000;

        const M = y / UTM_K0;
        const mu = M / (UTM_A * (1 - UTM_E2 / 4 - 3 * UTM_E2 ** 2 / 64 - 5 * UTM_E2 ** 3 / 256));

        const phi1 = mu
            + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu)
            + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
            + (151 * e1 ** 3 / 96) * Math.sin(6 * mu)
            + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);

        const ep2 = UTM_E2 / (1 - UTM_E2);
        const C1 = ep2 * Math.cos(phi1) ** 2;
        const T1 = Math.tan(phi1) ** 2;
        const N1 = UTM_A / Math.sqrt(1 - UTM_E2 * Math.sin(phi1) ** 2);
        const R1 = UTM_A * (1 - UTM_E2) / Math.pow(1 - UTM_E2 * Math.sin(phi1) ** 2, 1.5);
        const D = x / (N1 * UTM_K0);

        const lat = phi1 - (N1 * Math.tan(phi1) / R1) * (
            D ** 2 / 2
            - (5 + 3 * T1 + 10 * C1 - 4 * C1 ** 2 - 9 * ep2) * D ** 4 / 24
            + (61 + 90 * T1 + 298 * C1 + 45 * T1 ** 2 - 252 * ep2 - 3 * C1 ** 2) * D ** 6 / 720
        );

        const lon0 = ((zone - 1) * 6 - 180 + 3) * DEG2RAD;
        const lon = lon0 + (
            D - (1 + 2 * T1 + C1) * D ** 3 / 6
            + (5 - 2 * C1 + 28 * T1 - 3 * C1 ** 2 + 8 * ep2 + 24 * T1 ** 2) * D ** 5 / 120
        ) / Math.cos(phi1);

        return { lat: lat * RAD2DEG, lon: lon * RAD2DEG };
    }

    // ==========================================================
    // PARSING CAMPI DI INGRESSO (DD, DMM, DMS)
    // ==========================================================
    function estraiSegnoEPulisci(testo) {
        testo = testo.trim().toUpperCase();
        let segno = 1;
        if (/[SW]\s*$/.test(testo)) segno = -1;
        if (/^-/.test(testo.replace(/[NSEW\s]/g, ""))) segno = -1;
        testo = testo.replace(/[NSEW]/g, "").replace(/-/g, "").trim();
        return { testo, segno };
    }

    function parseDDField(testoInput) {
        const { testo, segno } = estraiSegnoEPulisci(testoInput);
        const numero = parseFloat(testo.replace(",", "."));
        if (Number.isNaN(numero)) return null;
        return numero * segno;
    }

    // I formati DMM e DMS ora arrivano da campi separati: niente stringa da
    // interpretare, solo numeri da comporre. Un valore vuoto o fuori scala
    // (primi/secondi >= 60) restituisce null, così l'errore è esplicito.
    function numeroDaCampo(testo) {
        const pulito = String(testo === null || testo === undefined ? "" : testo).trim().replace(",", ".");
        if (!pulito) return null;
        const numero = parseFloat(pulito);
        return Number.isNaN(numero) ? null : numero;
    }

    // Il segno arriva da un menu a due voci, non dalla digitazione: nel campo
    // possono comparire solo cifre, e la scelta resta leggibile a colpo d'occhio
    function segnoDaSelettore(idSelettore) {
        const selettore = document.getElementById(idSelettore);
        return (selettore && selettore.value === "-") ? -1 : 1;
    }

    function componiDMM(testoGradi, testoPrimi) {
        const gradi = numeroDaCampo(testoGradi);
        const primi = numeroDaCampo(testoPrimi);
        if (gradi === null || primi === null) return null;
        if (primi < 0 || primi >= 60) return null;
        return Math.abs(gradi) + primi / 60;
    }

    function componiDMS(testoGradi, testoPrimi, testoSecondi) {
        const gradi = numeroDaCampo(testoGradi);
        const primi = numeroDaCampo(testoPrimi);
        const secondi = numeroDaCampo(testoSecondi);
        if (gradi === null || primi === null || secondi === null) return null;
        if (primi < 0 || primi >= 60 || secondi < 0 || secondi >= 60) return null;
        return Math.abs(gradi) + primi / 60 + secondi / 3600;
    }



    // ==========================================================
    // FORMATTAZIONE OUTPUT (tabella risultati)
    // ==========================================================
    function formattaDD(lat, lon) {
        return `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
    }
    // Formato DD per la TABELLA RISULTATI (uniforme a DMM/DMS: valore + lettera
    // N/S/E/W). NON usare questo per il campo "Appunti" del messaggio squadre:
    // quello resta "lat, lon" decimale semplice, come nel template originale.
    // Larghezza fissa dei gradi: 2 cifre in latitudine (max 90), 3 in
    // longitudine (max 180). Gli zeri iniziali non sono un vezzo grafico:
    // incolonnano i valori e rendono impossibile leggere "9" per "90" o
    // scambiare una longitudine per una latitudine quando si dettano via radio.
    function cifreGradi(lettere) {
        return lettere === "NS" ? 2 : 3;
    }

    // Scomposizione in gradi/primi/secondi fatta su INTERI, non su decimali.
    // Motivo: 5.05° in virgola mobile vale 5.049999...; scomponendo a cascata
    // si ottiene 5° 02' 59.999...", che arrotondato a due decimali diventa
    // "60.00" secondi — una coordinata che non esiste. Arrotondando invece
    // una volta sola alla precisione finale (centesimi di secondo) e dividendo
    // fra interi, il riporto su primi e gradi avviene da sé.
    function scomponiDMM(valore) {
        const decimillesimiDiPrimo = Math.round(Math.abs(valore) * 60 * 10000);
        return {
            gradi: Math.floor(decimillesimiDiPrimo / 600000),
            minuti: (decimillesimiDiPrimo % 600000) / 10000, // 0 - 59.9999
        };
    }

    function scomponiDMS(valore) {
        const centesimiDiSecondo = Math.round(Math.abs(valore) * 3600 * 100);
        return {
            gradi: Math.floor(centesimiDiSecondo / 360000),
            minuti: Math.floor((centesimiDiSecondo % 360000) / 6000), // 0 - 59
            secondi: (centesimiDiSecondo % 6000) / 100,               // 0 - 59.99
        };
    }
    // "9.189982" con 3 cifre di grado -> "009.189982" (3 + punto + 6 decimali)
    function gradiDecimaliRiempiti(valore, lettere) {
        return Math.abs(valore).toFixed(6).padStart(cifreGradi(lettere) + 7, "0");
    }

    function ddSingolo(valore, lettere) {
        const lettera = valore >= 0 ? lettere[0] : lettere[1];
        return `${gradiDecimaliRiempiti(valore, lettere)}° ${lettera}`;
    }
    function formattaDDUscita(lat, lon) {
        return `${ddSingolo(lat, "NS")}, ${ddSingolo(lon, "EW")}`;
    }
    function dmmSingolo(valore, lettere) {
        const lettera = valore >= 0 ? lettere[0] : lettere[1];
        const { gradi, minuti } = scomponiDMM(valore);
        const gradiTesto = String(gradi).padStart(cifreGradi(lettere), "0");
        const minutiTesto = minuti.toFixed(4).padStart(7, "0"); // "7.8522" -> "07.8522"
        return `${gradiTesto}° ${minutiTesto}' ${lettera}`;
    }
    function formattaDMM(lat, lon) {
        return `${dmmSingolo(lat, "NS")}, ${dmmSingolo(lon, "EW")}`;
    }
    function dmsSingolo(valore, lettere) {
        const lettera = valore >= 0 ? lettere[0] : lettere[1];
        const { gradi, minuti, secondi } = scomponiDMS(valore);
        const gradiTesto = String(gradi).padStart(cifreGradi(lettere), "0");
        const minutiTesto = String(minuti).padStart(2, "0");
        const secondiTesto = secondi.toFixed(2).padStart(5, "0"); // "1.10" -> "01.10"
        return `${gradiTesto}° ${minutiTesto}' ${secondiTesto}" ${lettera}`;
    }
    function formattaDMS(lat, lon) {
        return `${dmsSingolo(lat, "NS")}, ${dmsSingolo(lon, "EW")}`;
    }
    function formattaUTMTesto(lat, lon) {
        const u = latLonToUtm(lat, lon);
        return `${u.zona}${u.lettera} ${Math.round(u.est)} ${Math.round(u.nord)}`;
    }
    // Versione per gli appunti: via gradi, primi, secondi e lettere di emisfero,
    // restano solo le cifre con "." e ",". L'emisfero non si perde però: S e W
    // diventano un segno meno davanti, altrimenti si incollerebbe altrove una
    // coordinata che punta nell'emisfero sbagliato senza alcun avviso.
    function testoSoloNumeri(testoVisibile) {
        return testoVisibile.split(",").map(parte => {
            const negativo = /[SW]\s*$/.test(parte.trim());
            const numeri = parte.replace(/[^\d.]/g, " ").trim().replace(/\s+/g, " ");
            return (negativo ? "-" : "") + numeri;
        }).join(", ");
    }

    function formattaSO115Lon(lon) { return lon.toFixed(6).replace(".", ","); }
    function formattaSO115Lat(lat) { return lat.toFixed(6).replace(".", ","); }

    // ==========================================================
    // FORMATTAZIONE PER IL MESSAGGIO ALLE SQUADRE (template Sala Operativa)
    // ==========================================================
    function segnoLettera(valore, lettere) {
        // Il segno nel template è sempre "+": la direzione è già indicata dalla
        // lettera (N/S/E/W), un "-" insieme a "S" o "W" sarebbe ridondante/errato.
        return { segno: "+", lettera: valore >= 0 ? lettere[0] : lettere[1] };
    }
    function formattaDdMessaggio(lat, lon) {
        const sLat = segnoLettera(lat, "NS"), sLon = segnoLettera(lon, "EW");
        const gLat = String(Math.floor(Math.abs(lat))).padStart(2, "0");
        const gLon = String(Math.floor(Math.abs(lon))).padStart(3, "0");
        const decLat = (Math.abs(lat) - Math.floor(Math.abs(lat))).toFixed(6).slice(2);
        const decLon = (Math.abs(lon) - Math.floor(Math.abs(lon))).toFixed(6).slice(2);
        return `Lat ${sLat.lettera} ${sLat.segno}${gLat}.${decLat}° - Lon ${sLon.lettera} ${sLon.segno}${gLon}.${decLon}°`;
    }
    function formattaDMmMessaggio(lat, lon) {
        const sLat = segnoLettera(lat, "NS"), sLon = segnoLettera(lon, "EW");
        function parte(valore, cifreGradi) {
            const scomposto = scomponiDMM(valore);
            return {
                gradi: String(scomposto.gradi).padStart(cifreGradi, "0"),
                minuti: scomposto.minuti.toFixed(4).padStart(7, "0"),
            };
        }
        const pLat = parte(lat, 2), pLon = parte(lon, 3);
        return `Lat ${sLat.lettera} ${sLat.segno}${pLat.gradi}° ${pLat.minuti}' - Lon ${sLon.lettera} ${sLon.segno}${pLon.gradi}° ${pLon.minuti}'`;
    }
    function formattaDMSsMessaggio(lat, lon) {
        const sLat = segnoLettera(lat, "NS"), sLon = segnoLettera(lon, "EW");
        function parte(valore, cifreGradi) {
            const scomposto = scomponiDMS(valore);
            return {
                gradi: String(scomposto.gradi).padStart(cifreGradi, "0"),
                minuti: String(scomposto.minuti).padStart(2, "0"),
                secondi: scomposto.secondi.toFixed(2).padStart(5, "0"),
            };
        }
        const pLat = parte(lat, 2), pLon = parte(lon, 3);
        return `Lat ${sLat.lettera} ${sLat.segno}${pLat.gradi}° ${pLat.minuti}' ${pLat.secondi}" - Lon ${sLon.lettera} ${sLon.segno}${pLon.gradi}° ${pLon.minuti}' ${pLon.secondi}"`;
    }

    // ==========================================================
    // GEOCODING INVERSO (Nominatim + fallback Overpass su sentieri)
    // ==========================================================
    // Restituisce { toponimo, sigla }: la sigla è la targa provinciale
    // estratta da ISO3166-2-lvl6 ("IT-AG" → "AG"), unico aggancio affidabile
    // verso comandi.json. Il campo county non va usato: è il nome esteso e
    // in Italia coincide spesso col capoluogo, che è un'altra cosa.
    async function geocodingInverso(lat, lon) {
        try {
            const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=16&addressdetails=1&accept-language=it`;
            const risposta = await fetch(url);
            if (risposta.ok) {
                const dati = await risposta.json();
                if (dati && !dati.error) {
                    const a = dati.address || {};
                    const iso = String(a["ISO3166-2-lvl6"] || "");
                    const sigla = /^IT-[A-Z]{2}$/.test(iso) ? iso.slice(3) : "";

                    const nome = a.hamlet || a.village || a.town || a.city || a.suburb || a.locality || a.county;
                    if (nome) {
                        const extra = a.county && a.county !== nome ? ` (${a.county})` : "";
                        return { toponimo: nome + extra, sigla };
                    }
                    if (dati.display_name) {
                        return { toponimo: dati.display_name.split(",").slice(0, 2).join(",").trim(), sigla };
                    }
                }
            }
        } catch (err) {
            console.error("Geocoding inverso (Nominatim) non disponibile:", err);
        }

        try {
            const query = `[out:json][timeout:10];way(around:300,${lat},${lon})[highway~"^(path|track|footway|bridleway)$"];out tags center 5;`;
            const risposta2 = await fetch("https://overpass-api.de/api/interpreter", {
                method: "POST",
                body: "data=" + encodeURIComponent(query),
            });
            if (risposta2.ok) {
                const dati2 = await risposta2.json();
                const elementi = dati2.elements || [];
                const conNome = elementi.find(e => e.tags && e.tags.name);
                if (conNome) return { toponimo: `Vicino al sentiero "${conNome.tags.name}"`, sigla: "" };
                if (elementi.length > 0) return { toponimo: "Vicino a un sentiero/traccia non denominato", sigla: "" };
            }
        } catch (err) {
            console.error("Fallback Overpass non disponibile:", err);
        }

        return { toponimo: "Toponimo non disponibile", sigla: "" };
    }

    // ==========================================================
    // GEOCODING DIRETTO (indirizzo → coordinate)
    // Stesso servizio Nominatim del geocoding inverso, nessuna chiave.
    //
    // La ricerca "strutturata" (street=/city=) di Nominatim è rigidissima:
    // pretende una corrispondenza quasi letterale e sugli indirizzi italiani
    // ("Via Roma 97" con il civico in coda) fallisce spesso o restituisce il
    // centro del comune sbagliato. Qui si usa invece una CASCATA di tentativi
    // in query libera, con verifica che il risultato ricada davvero nel comune
    // richiesto e con l'indicazione esplicita del livello di precisione
    // raggiunto (civico / via / solo comune).
    // ==========================================================
    const PAUSA_TENTATIVI_MS = 1100; // Nominatim: max 1 richiesta al secondo

    function attendi(ms) { return new Promise(r => setTimeout(r, ms)); }

    // Confronto "tollerante": ignora maiuscole, accenti e punteggiatura, così
    // "Forlì" == "forli" e "Sant'Angelo" == "sant angelo"
    function normalizzaConfronto(testo) {
        return (testo || "")
            .toLowerCase()
            .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9]+/g, " ")
            .trim();
    }

    function comuneDelRisultato(risultato) {
        const a = risultato.address || {};
        return a.city || a.town || a.village || a.municipality || a.hamlet || a.suburb || "";
    }

    // Verifica che il risultato appartenga DAVVERO al comune scelto.
    //
    // ATTENZIONE: qui si confrontano solo i campi di livello comunale
    // (city/town/village/municipality...). NON si deve mai usare il
    // display_name completo né i campi county/state: in Italia moltissime
    // province portano il nome del capoluogo, così "Gambettola, ...,
    // Forlì-Cesena" verrebbe scambiato per un indirizzo di Forlì.
    function comuneCorrisponde(risultato, comune) {
        const atteso = normalizzaConfronto(comune);
        if (!atteso) return false;
        const a = risultato.address || {};
        const candidati = [a.city, a.town, a.village, a.municipality, a.borough, a.city_district, a.suburb, a.hamlet]
            .filter(Boolean).map(normalizzaConfronto);
        if (candidati.includes(atteso)) return true;
        // Il risultato può essere il comune stesso (ricerca del solo comune)
        return normalizzaConfronto(risultato.name) === atteso;
    }

    function dentroBoundingBox(risultato, bbox) {
        if (!bbox) return false;
        const lat = parseFloat(risultato.lat);
        const lon = parseFloat(risultato.lon);
        if (Number.isNaN(lat) || Number.isNaN(lon)) return false;
        return lat >= bbox.sud && lat <= bbox.nord && lon >= bbox.ovest && lon <= bbox.est;
    }

    function precisioneRisultato(risultato) {
        const a = risultato.address || {};
        if (a.house_number) return "civico";
        if (a.road) return "via";
        return "comune";
    }

    // Estrae il numero civico dall'indirizzo digitato ("Via Roma 97" → "97"),
    // sia in coda (uso italiano) sia in testa (uso anglosassone)
    function separaViaECivico(via) {
        const testo = (via || "").trim();
        const inCoda = testo.match(/^(.*?)[\s,]+(\d+[a-zA-Z]?(?:\s*\/\s*[a-zA-Z0-9]+)?)$/);
        if (inCoda) return { strada: inCoda[1].trim(), civico: inCoda[2].replace(/\s+/g, "") };
        const inTesta = testo.match(/^(\d+[a-zA-Z]?)[\s,]+(.*)$/);
        if (inTesta) return { strada: inTesta[2].trim(), civico: inTesta[1] };
        return { strada: testo, civico: "" };
    }

    async function interrogaNominatim(parametriRicerca) {
        const parametri = new URLSearchParams({
            format: "jsonv2",
            limit: "10",
            countrycodes: "it",
            addressdetails: "1",
            "accept-language": "it",
        });
        Object.entries(parametriRicerca).forEach(([k, v]) => { if (v) parametri.set(k, v); });

        const risposta = await fetch(`https://nominatim.openstreetmap.org/search?${parametri.toString()}`);
        if (!risposta.ok) throw new Error("HTTP " + risposta.status);
        const dati = await risposta.json();
        return Array.isArray(dati) ? dati : [];
    }

    // Ricava il perimetro (bounding box) del comune scelto. Serve a CONFINARE
    // la ricerca dell'indirizzo: con viewbox+bounded=1 Nominatim non può più
    // restituire una via omonima di un comune vicino, che è esattamente il
    // modo in cui "Via Roma, Forlì" finiva a Gambettola.
    async function trovaPerimetroComune(comune, sigla) {
        if (!comune) return null;
        let risultati = [];
        try {
            risultati = await interrogaNominatim({ q: [comune, sigla, "Italia"].filter(Boolean).join(", ") });
        } catch (err) {
            console.error("Geocoding: perimetro comune non recuperato:", err);
            return null;
        }

        const scelto = risultati.find(r => comuneCorrisponde(r, comune)) || null;
        if (!scelto || !Array.isArray(scelto.boundingbox)) return null;

        const [sud, nord, ovest, est] = scelto.boundingbox.map(parseFloat);
        if ([sud, nord, ovest, est].some(Number.isNaN)) return null;

        return {
            sud, nord, ovest, est,
            lat: parseFloat(scelto.lat),
            lon: parseFloat(scelto.lon),
            display: scelto.display_name || comune,
        };
    }

    async function geocodificaIndirizzo(via, comune, sigla) {
        if (!via && !comune) return null;

        const { strada, civico } = separaViaECivico(via);
        const codaComune = [comune, sigla, "Italia"].filter(Boolean).join(", ");

        const perimetro = await trovaPerimetroComune(comune, sigla);
        const confine = perimetro
            ? {
                viewbox: `${perimetro.ovest},${perimetro.nord},${perimetro.est},${perimetro.sud}`,
                bounded: "1",
            }
            : {};

        // Ordine dei tentativi: dal più preciso al più generico. Ci si ferma
        // al primo che produce un risultato dentro il comune richiesto.
        const tentativi = [];
        if (via && comune) {
            tentativi.push({ ...confine, q: `${via}, ${codaComune}` });
            if (civico) tentativi.push({ ...confine, q: `${strada} ${civico}, ${codaComune}` });
            tentativi.push({ ...confine, street: civico ? `${civico} ${strada}` : strada, city: comune });
            if (civico) tentativi.push({ ...confine, q: `${strada}, ${codaComune}` });
        } else if (via) {
            tentativi.push({ q: `${via}, Italia` });
        }

        let primoTentativo = !perimetro; // il perimetro ha già consumato una richiesta
        for (const tentativo of tentativi) {
            if (!primoTentativo) await attendi(PAUSA_TENTATIVI_MS);
            primoTentativo = false;

            let risultati = [];
            try {
                risultati = await interrogaNominatim(tentativo);
            } catch (err) {
                console.error("Geocoding: tentativo fallito", tentativo, err);
                continue;
            }

            // Doppia barriera: nome del comune corrispondente OPPURE punto
            // dentro il perimetro comunale (indispensabile per le frazioni,
            // dove Nominatim riporta il nome della frazione e non del comune)
            const validi = risultati.filter(r => comuneCorrisponde(r, comune) || dentroBoundingBox(r, perimetro));
            if (validi.length === 0) continue;

            // Prima chi ha il nome del comune giusto, poi il più preciso
            const ordinePrecisione = { civico: 0, via: 1, comune: 2 };
            validi.sort((a, b) => {
                const nomeA = comuneCorrisponde(a, comune) ? 0 : 1;
                const nomeB = comuneCorrisponde(b, comune) ? 0 : 1;
                if (nomeA !== nomeB) return nomeA - nomeB;
                return ordinePrecisione[precisioneRisultato(a)] - ordinePrecisione[precisioneRisultato(b)];
            });
            const scelto = validi[0];

            return {
                lat: parseFloat(scelto.lat),
                lon: parseFloat(scelto.lon),
                precisione: precisioneRisultato(scelto),
                civicoRichiesto: civico,
                comuneRichiesto: comune,
                comuneTrovato: comuneDelRisultato(scelto),
                comuneVerificato: comuneCorrisponde(scelto, comune),
                indirizzoTrovato: scelto.display_name || "",
                alternative: validi.length - 1,
            };
        }

        // Nessun indirizzo trovato dentro il comune: si ripiega sul centro del
        // comune, che è impreciso ma almeno è nel posto giusto
        if (perimetro) {
            return {
                lat: perimetro.lat,
                lon: perimetro.lon,
                precisione: "comune",
                civicoRichiesto: civico,
                comuneRichiesto: comune,
                comuneTrovato: comune,
                comuneVerificato: true,
                indirizzoTrovato: perimetro.display,
                alternative: 0,
            };
        }

        return null;
    }

    // Legge comune e sigla provinciale dalla combo: il campo nascosto contiene
    // la sola denominazione, mentre il testo visibile è "Forlì (FC)". La sigla
    // è decisiva per disambiguare i comuni omonimi.
    function comuneEProvinciaSelezionati() {
        const nascosto = (document.getElementById("coord-indirizzo-comune")?.value || "").trim();
        const visibile = (document.getElementById("coord-indirizzo-comune-input")?.value || "").trim();
        const conSigla = visibile.match(/\(([A-Za-z]{2})\)\s*$/);
        const comune = nascosto || visibile.replace(/\s*\([^)]*\)\s*$/, "").trim();
        return { comune, sigla: conSigla ? conSigla[1].toUpperCase() : "" };
    }

        // Posizione dal dispositivo (Geolocation API): nessun servizio esterno,
    // richiede HTTPS e il consenso dell'utente. enableHighAccuracy chiede il
    // GPS vero dove c'è: una posizione dedotta dal Wi-Fi con 2 km di errore
    // qui non serve a nulla.
    function posizioneCorrente() {
        return new Promise((risolvi, rifiuta) => {
            if (!navigator.geolocation) {
                rifiuta(new Error("Questo browser non espone la posizione."));
                return;
            }
            navigator.geolocation.getCurrentPosition(
                pos => risolvi({ lat: pos.coords.latitude, lon: pos.coords.longitude, accuratezza: pos.coords.accuracy }),
                err => rifiuta(new Error({
                    1: "Permesso negato: autorizza la posizione dall'icona del lucchetto nella barra degli indirizzi.",
                    2: "Posizione non determinabile: nessun segnale GPS o di rete utilizzabile.",
                    3: "Tempo scaduto. Riprova, meglio se all'aperto.",
                }[err.code] || err.message)),
                { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
            );
        });
    }

    // ==========================================================
    // COPIA NEGLI APPUNTI + FEEDBACK VISIVO
    // ==========================================================
    function copiaTestoConFeedback(event, testo) { return FireOps.copiaTesto(event, testo); }
    function mostraFeedbackCopiaCoord(event, testo) { return FireOps.mostraFeedbackCopia(event, testo); }
    function rendiCopiabile(elemento, testo, testoDaCopiare) { return FireOps.rendiCopiabile(elemento, testo, testoDaCopiare); }

    // ==========================================================
    // TURNO VVF + DATA/ORA ROMA — duplicato da script.js perché
    // convertitore.js è indipendente e non condivide il suo stato interno.
    // ==========================================================
    function getComponentiRomaCoord(date) { return FireOps.componentiRoma(date); }
    function calcolaOffsetRomaCoord(data) { return FireOps.offsetOreRoma(data); }
    function calcolaTurnoVVFCoord() { return FireOps.turnoVVF(); }
    function costruisciPieDiPaginaCoord() {
        const adesso = new Date();
        const c = getComponentiRomaCoord(adesso);
        const pad = n => String(n).padStart(2, "0");
        const nomeGiorno = new Intl.DateTimeFormat("it-IT", { weekday: "long", timeZone: "Europe/Rome" }).format(adesso);
        const nomeGiornoMaiuscolo = nomeGiorno.charAt(0).toUpperCase() + nomeGiorno.slice(1);
        const dataFormattata = `${pad(c.day)}.${pad(c.month)}.${c.year}`;
        const oraFormattata = `${pad(c.hour)}:${pad(c.minute)}:${pad(c.second)}`;
        const turno = calcolaTurnoVVFCoord();
        const offsetOre = calcolaOffsetRomaCoord(adesso);
        const etichettaFuso = FireOps.siglaFusoRoma(adesso);
        return `credit by VVFsendWhatsApp\n${nomeGiornoMaiuscolo} ${dataFormattata} ore ${oraFormattata} - Turno ${turno}\n(GMT+0${offsetOre}.00) Roma (${etichettaFuso})`;
    }

    // ==========================================================
    // COMBOBOX RICERCABILE (duplicata da script.js, usata per il prefisso)
    // ==========================================================
    function creaComboRicercabileCoord(opzioni) { return FireOps.creaCombo(opzioni); }

    // ==========================================================
    // UI: selezione formato in ingresso, lettura campi, conversione
    // ==========================================================
    const selectFormato = document.getElementById("coord-formato-input");

    const gruppiInput = {
        dd: document.getElementById("coord-input-dd"),
        appunti: document.getElementById("coord-input-appunti"),
        dmm: document.getElementById("coord-input-dmm"),
        dms: document.getElementById("coord-input-dms"),
        olc: document.getElementById("coord-input-olc"),
        utm: document.getElementById("coord-input-utm"),
        mappa: document.getElementById("coord-input-mappa"),
        indirizzo: document.getElementById("coord-input-indirizzo"),
    };
    const elErrore = document.getElementById("coord-errore");
    const elRisultati = document.getElementById("coord-risultati");

    function tuttiCampiCompilatiPerFormato(formato) {
    const val = id => (document.getElementById(id)?.value || "").trim();
    switch (formato) {
        case "dd": return !!(val("coord-dd-lat") && val("coord-dd-lon"));
        case "appunti": return !!val("coord-appunti");
        case "dmm": return ["coord-dmm-lat-gradi", "coord-dmm-lat-primi",
                            "coord-dmm-lon-gradi", "coord-dmm-lon-primi"].every(val);
        case "dms": return ["coord-dms-lat-gradi", "coord-dms-lat-primi", "coord-dms-lat-secondi",
                            "coord-dms-lon-gradi", "coord-dms-lon-primi", "coord-dms-lon-secondi"].every(val);
        case "olc": return !!val("coord-olc");
        case "utm": return !!(val("coord-utm-zona") && val("coord-utm-est") && val("coord-utm-nord"));
        case "mappa": return true; // nessun campo da compilare: si va direttamente alla mappa
        case "gps": return true;   // nessun campo: la posizione la dà il dispositivo
        case "indirizzo": return !!(val("coord-indirizzo-via") || val("coord-indirizzo-comune"));
        default: return false;
    }
}

// Dati convalidati = campi in sola lettura. In Sala il convertitore resta
// aperto mentre si guarda la carta o si detta il messaggio: un tab di
// troppo, o un clic su un campo, e la coordinata dell'intervento se ne va.
// I select non hanno readonly, quindi si disabilitano: è l'unico modo,
// e il pulsante Modifica li restituisce tutti insieme.
function applicaBloccoCampiCoord() {
    const contenitore = document.getElementById("coord-input-colonna");
    if (!contenitore) return;

    contenitore.querySelectorAll("input").forEach(campo => {
        campo.readOnly = conversioneFatta;
        campo.classList.toggle("campo-bloccato", conversioneFatta);
    });
    contenitore.querySelectorAll("select").forEach(campo => {
        campo.disabled = conversioneFatta;
        campo.classList.toggle("campo-bloccato", conversioneFatta);
    });
}

// Dopo una conversione riuscita il pulsante cambia mestiere: non converte
// più, riporta su Input per correggere i dati. Torna "Converti" appena si
// tocca un campo o si cambia formato — cioè appena c'è di nuovo qualcosa
// da convertire.
let conversioneFatta = false;

function aggiornaBottoneConverti() {
    const btn = document.getElementById("btn-coord-converti");
    if (!btn || !selectFormato) return;
    const formato = selectFormato.value;

    if (conversioneFatta) {
        btn.textContent = "✏️ Modifica dati inseriti";
        btn.disabled = false;
        btn.title = "Sblocca i campi per correggere le coordinate";
        btn.classList.add("convalidato");
        applicaBloccoCampiCoord();
        return;
    }

    btn.textContent = formato === "mappa"
        ? "🗺️ Vai alla mappa"
        : formato === "gps"
            ? "📍 Rileva la mia posizione"
            : "📐 Converti e scopri le funzioni a lato";
    btn.title = "";
    btn.disabled = !tuttiCampiCompilatiPerFormato(formato);
    btn.classList.remove("convalidato");
    applicaBloccoCampiCoord();
}

    if (selectFormato) {
        selectFormato.addEventListener("change", () => {
            Object.entries(gruppiInput).forEach(([chiave, el]) => {
                if (el) el.style.display = chiave === selectFormato.value ? "block" : "none";
            });
            aggiornaBottoneConverti();
            // Formato diverso = nuova ricerca: target, percorso e risultati
            // della ricerca precedente non devono sopravvivere sulla mappa.
            // Con "Scelta su mappa" la carta resta dov'è: il punto si sceglie lì.
            azzeraConvertitore({ mantieniVista: selectFormato.value === "mappa" });
        });
    }

    // ==========================================================
    // PERSISTENZA FORM: i dati inseriti (qualsiasi formato) e il formato
    // scelto sopravvivono a un refresh/F5, salvati in sessionStorage
    // ==========================================================
    const CAMPI_PERSISTENTI_COORD = [
        "coord-formato-input",
        "coord-dd-lat-segno", "coord-dd-lat", "coord-dd-lon-segno", "coord-dd-lon",
        "coord-appunti",
        "coord-dmm-lat-segno", "coord-dmm-lat-gradi", "coord-dmm-lat-primi",
        "coord-dmm-lon-segno", "coord-dmm-lon-gradi", "coord-dmm-lon-primi",
        "coord-dms-lat-segno", "coord-dms-lat-gradi", "coord-dms-lat-primi", "coord-dms-lat-secondi",
        "coord-dms-lon-segno", "coord-dms-lon-gradi", "coord-dms-lon-primi", "coord-dms-lon-secondi",
        "coord-olc",
        "coord-utm-zona", "coord-utm-emisfero", "coord-utm-est", "coord-utm-nord",
        "coord-indirizzo-via", "coord-indirizzo-comune-input", "coord-indirizzo-comune"
    ];
    const CHIAVE_STORAGE_FORM_COORD = "fireops_coord_form_stato";

    function salvaStatoFormCoord() {
        try {
            const stato = {};
            CAMPI_PERSISTENTI_COORD.forEach(id => {
                const el = document.getElementById(id);
                if (el) stato[id] = el.value;
            });
            sessionStorage.setItem(CHIAVE_STORAGE_FORM_COORD, JSON.stringify(stato));
        } catch (err) { }
    }

    function ripristinaStatoFormCoord() {
        try {
            const stato = JSON.parse(sessionStorage.getItem(CHIAVE_STORAGE_FORM_COORD));
            if (!stato) return;
            CAMPI_PERSISTENTI_COORD.forEach(id => {
                const el = document.getElementById(id);
                if (el && stato[id] !== undefined) el.value = stato[id];
            });
            if (selectFormato && stato["coord-formato-input"]) {
                Object.entries(gruppiInput).forEach(([chiave, el]) => {
                    if (el) el.style.display = chiave === stato["coord-formato-input"] ? "block" : "none";
                });
    aggiornaBottoneConverti();
            }
        } catch (err) { }
    }

    ripristinaStatoFormCoord();
    aggiornaBottoneConverti();

    // Tiene solo ciò che può comparire in un valore di coordinata: cifre e un
    // unico separatore decimale (la virgola diventa punto). Niente segno meno:
    // i campi dichiarano °N e °E, quindi un valore negativo contraddirebbe
    // l'etichetta e sposterebbe il punto nell'emisfero opposto senza dirlo.
    function filtraTestoNumerico(testo) {
        let pulito = String(testo).replace(/[^\d.,]/g, "").replace(/,/g, ".");
        const parti = pulito.split(".");
        if (parti.length > 1) pulito = parti[0] + "." + parti.slice(1).join("");
        return pulito;
    }

    // I campi delle coordinate si svuotano appena ci si entra: in sala
    // operativa una coordinata si riscrive sempre da capo, non si corregge
    // una cifra in mezzo. Registrato PRIMA dell'avanzamento automatico, così
    // il salto al campo successivo valuta il testo già ripulito.
    document.querySelectorAll("#coord-input-colonna .coord-campo-num").forEach(campo => {
        campo.addEventListener("input", () => {
            const ripulito = filtraTestoNumerico(campo.value);
            if (ripulito !== campo.value) campo.value = ripulito;
        });
        // Entrando nel campo il testo si SELEZIONA (non si cancella): se si
        // digita si sostituisce, se si torna solo a guardare resta com'è
        campo.addEventListener("focus", () => {
            if (conversioneFatta) return;
            const valoreIngresso = campo.value;
            setTimeout(() => { if (campo.value === valoreIngresso) campo.select(); }, 0);
        });
    });

    // Pulsante "Reset": svuota tutti i campi di input, riporta segni ed
    // emisfero al default e toglie il target dalla mappa
    function resetCoordinate() {
        if (coordinateTargetCorrenti && !confirm("Cancellare le coordinate inserite e il target sulla mappa?")) return;
        const colonna = document.getElementById("coord-input-colonna");
        if (colonna) {
            colonna.querySelectorAll("input").forEach(c => { c.value = ""; });
            colonna.querySelectorAll("select.coord-campo-segno").forEach(sel => { sel.value = "+"; });
        }
        const emisfero = document.getElementById("coord-utm-emisfero");
        if (emisfero) emisfero.value = "N";
        azzeraConvertitore();
        const gruppo = gruppiInput[selectFormato ? selectFormato.value : "dd"];
        const primo = gruppo && gruppo.querySelector("input:not([type=hidden])");
        if (primo) primo.focus();
    }
    const btnResetCoord = document.getElementById("btn-coord-reset");
    if (btnResetCoord) btnResetCoord.addEventListener("click", resetCoordinate);

    // Digitando le coordinate a raffica, i campi a larghezza fissa (gradi e
    // primi interi) passano da soli al successivo appena sono pieni: si batte
    // la sequenza senza staccare le mani dalla tastiera per usare il TAB
    document.querySelectorAll("#coord-input-colonna input[data-avanza]").forEach(campo => {
        campo.addEventListener("input", () => {
            const lunghezzaMassima = parseInt(campo.getAttribute("maxlength"), 10);
            if (!lunghezzaMassima || campo.value.length < lunghezzaMassima) return;
            const campiRiga = Array.from(campo.closest(".coord-campi-riga").querySelectorAll("input"));
            const successivo = campiRiga[campiRiga.indexOf(campo) + 1];
            if (successivo) { successivo.focus(); successivo.select(); }
        });
    });

    // Delega un solo listener sull'intero form: copre tutti i campi presenti
    // (compreso quello nascosto della combo Comune) senza doverli agganciare uno per uno
    const contenitoreFormCoord = document.getElementById("coord-input-colonna");
if (contenitoreFormCoord) {
    // Un campo bloccato non è una modifica: dopo una conversione da appunti
    // (incolla o Invio) il campo, uscendo, emette ancora "change" perché il
    // valore è cambiato dall'ingresso, e riporterebbe il pulsante su Converti
    const campoBloccato = e => conversioneFatta && e.target && (e.target.readOnly || e.target.disabled);
    contenitoreFormCoord.addEventListener("input", (e) => {
        if (campoBloccato(e)) return;
        conversioneFatta = false;   // si è tornati a modificare: il pulsante riconverte
        salvaStatoFormCoord();
        aggiornaBottoneConverti();
    });
    contenitoreFormCoord.addEventListener("change", (e) => {
        if (campoBloccato(e)) return;
        conversioneFatta = false;
        salvaStatoFormCoord();
        aggiornaBottoneConverti();
    });
}

    // ==========================================================
    // QUOTA DEL PUNTO CONVERTITO: Open-Meteo elevation API, stessa fonte
    // già usata per il meteo nel resto dell'app (nessuna chiave richiesta).
    // ==========================================================
    async function recuperaQuota(lat, lon) {
        try {
            const url = `https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lon}`;
            const risposta = await fetch(url);
            if (!risposta.ok) throw new Error("HTTP " + risposta.status);
            const dati = await risposta.json();
            const valore = Array.isArray(dati.elevation) ? dati.elevation[0] : null;
            if (valore === null || valore === undefined || Number.isNaN(valore)) return "Quota non disponibile";
            return `${Math.round(valore)} m s.l.m.`;
        } catch (err) {
            console.error("Convertitore: quota non disponibile:", err);
            return "Quota non disponibile";
        }
    }

    // Link Google Maps sul punto, senza calcolo del percorso (chi lo apre
    // ha comunque il tasto "Indicazioni")
    function urlGoogleMapsPunto(lat, lon) {
        return `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`;
    }
    // Street View: vista incorporabile senza chiave (si ruota, si avanza e
    // si torna indietro con le frecce) e link per aprirla in Google Maps
    function urlStreetViewIncorporata(lat, lon) {
        return `https://maps.google.com/maps?q=&layer=c&cbll=${lat},${lon}&cbp=11,0,0,0,0&output=svembed`;
    }
    function urlStreetViewMaps(lat, lon) {
        return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lon}`;
    }
    // Riquadro fisso in basso a sinistra (non un popup): resta aperto mentre
    // si lavora, si espande a mezzo schermo e segue le nuove conversioni
    let streetViewPunto = null;
    function apriStreetView(lat, lon) {
        const riquadro = document.getElementById("riquadro-streetview");
        const cornice = document.getElementById("streetview-cornice");
        const link = document.getElementById("streetview-link");
        if (!riquadro || !cornice) { window.open(urlStreetViewMaps(lat, lon), "_blank", "noopener"); return; }
        streetViewPunto = { lat, lon };
        cornice.src = urlStreetViewIncorporata(lat, lon);
        if (link) link.href = urlStreetViewMaps(lat, lon);
        riquadro.style.display = "flex";
    }
    function chiudiStreetView() {
        const riquadro = document.getElementById("riquadro-streetview");
        const cornice = document.getElementById("streetview-cornice");
        if (riquadro) riquadro.style.display = "none";
        if (cornice) cornice.src = "about:blank";   // ferma il caricamento
        streetViewPunto = null;
    }
    // Nuova conversione col riquadro aperto: Street View passa al nuovo punto
    function aggiornaStreetViewSeAperto(lat, lon) {
        if (!streetViewPunto) return;
        if (Math.abs(streetViewPunto.lat - lat) < 1e-7 && Math.abs(streetViewPunto.lon - lon) < 1e-7) return;
        apriStreetView(lat, lon);
    }
    (function () {
        const riquadro = document.getElementById("riquadro-streetview");
        if (!riquadro) return;
        const x = document.getElementById("streetview-chiudi");
        if (x) x.addEventListener("click", chiudiStreetView);
        const esp = document.getElementById("streetview-espandi");
        if (esp) esp.addEventListener("click", () => {
            const grande = riquadro.classList.toggle("espanso");
            esp.textContent = grande ? "⤡" : "⤢";
            esp.title = grande ? "Riduci" : "Espandi a mezzo schermo";
        });
    })();

    function mostraErrore(messaggio) {
        if (!elErrore) return;
        elErrore.textContent = messaggio;
        elErrore.style.display = "block";
        if (elRisultati) elRisultati.style.display = "none";
    }
    function nascondiErrore() {
        if (elErrore) elErrore.style.display = "none";
        nascondiAvvisoIndirizzo();
    }

    // Riquadro di esito del geocoding: non è un errore (i risultati restano
    // visibili), serve a far verificare all'operatore COSA è stato trovato
    // davvero, perché un punto approssimato al centro del comune è molto
    // diverso da un civico esatto. Creato al volo: nessuna modifica all'HTML.
    function elementoAvvisoIndirizzo() {
        let el = document.getElementById("coord-avviso-indirizzo");
        if (!el) {
            if (!elErrore) return null;
            el = document.createElement("p");
            el.id = "coord-avviso-indirizzo";
            el.className = "pagina-nota";
            el.style.display = "none";
            el.style.textAlign = "left";
            elErrore.insertAdjacentElement("afterend", el);
        }
        return el;
    }

    function nascondiAvvisoIndirizzo() {
        const el = document.getElementById("coord-avviso-indirizzo");
        if (el) el.style.display = "none";
    }

    function mostraEsitoIndirizzo(risultato) {
        const el = elementoAvvisoIndirizzo();
        if (!el || !risultato) return;

        let icona = "✅";
        let colore = "var(--text-muted, #9aa0a6)";
        let titolo = "Civico trovato";

        if (risultato.precisione === "via") {
            icona = "⚠️";
            colore = "#ffd700";
            titolo = risultato.civicoRichiesto
                ? `Civico ${risultato.civicoRichiesto} non presente in OpenStreetMap: punto posizionato sulla via`
                : "Punto posizionato sulla via";
        } else if (risultato.precisione === "comune") {
            icona = "⚠️";
            colore = "#ffd700";
            titolo = "Indirizzo non trovato: punto approssimato al centro del comune — verifica prima di inviarlo alle squadre";
        }

        // Frazione o località interna al comune: il punto è dentro il perimetro
        // comunale ma porta un altro nome. Va detto, perché l'operatore deve
        // poter riconoscere un eventuale errore.
        if (risultato.comuneVerificato === false && risultato.comuneTrovato) {
            icona = "⚠️";
            colore = "#ffd700";
            titolo += ` — località "${risultato.comuneTrovato}", dentro il territorio di ${risultato.comuneRichiesto}`;
        }

        el.style.color = colore;
        el.innerHTML = `${icona} <strong>${titolo}</strong><br>${risultato.indirizzoTrovato}`;
        el.style.display = "block";
    }

    function leggiCoordinateSelezionate() {
        const formato = selectFormato ? selectFormato.value : "dd";
        if (formato === "dd") {
            const lat = parseDDField(document.getElementById("coord-dd-lat").value);
            const lon = parseDDField(document.getElementById("coord-dd-lon").value);
            if (lat === null || lon === null) { mostraErrore("Coordinate decimali non valide. Esempio: 45.464204"); return null; }
            return {
                lat: Math.abs(lat) * segnoDaSelettore("coord-dd-lat-segno"),
                lon: Math.abs(lon) * segnoDaSelettore("coord-dd-lon-segno"),
            };
        }
        if (formato === "appunti") {
            const coord = leggiCoppiaAppunti(document.getElementById("coord-appunti").value);
            if (!coord) { mostraErrore(TESTO_ERRORE_APPUNTI); return null; }
            return coord;
        }
        if (formato === "dmm") {
            const valore = id => (document.getElementById(id)?.value || "");
            const lat = componiDMM(valore("coord-dmm-lat-gradi"), valore("coord-dmm-lat-primi"));
            const lon = componiDMM(valore("coord-dmm-lon-gradi"), valore("coord-dmm-lon-primi"));
            if (lat === null || lon === null) {
                mostraErrore("Gradi e primi non validi: i primi devono stare fra 0 e 59.9999. Esempio: 45° 27.8522′ N");
                return null;
            }
            return {
                lat: lat * segnoDaSelettore("coord-dmm-lat-segno"),
                lon: lon * segnoDaSelettore("coord-dmm-lon-segno"),
            };
        }
        if (formato === "dms") {
            const valore = id => (document.getElementById(id)?.value || "");
            const lat = componiDMS(valore("coord-dms-lat-gradi"), valore("coord-dms-lat-primi"), valore("coord-dms-lat-secondi"));
            const lon = componiDMS(valore("coord-dms-lon-gradi"), valore("coord-dms-lon-primi"), valore("coord-dms-lon-secondi"));
            if (lat === null || lon === null) {
                mostraErrore("Gradi, primi e secondi non validi: primi e secondi devono stare fra 0 e 59.99. Esempio: 45° 27′ 51.10″ N");
                return null;
            }
            return {
                lat: lat * segnoDaSelettore("coord-dms-lat-segno"),
                lon: lon * segnoDaSelettore("coord-dms-lon-segno"),
            };
        }
        if (formato === "olc") {
            const codice = (document.getElementById("coord-olc").value || "").trim();
            if (!codice) { mostraErrore("Inserisci un codice OLC/Plus Code."); return null; }
            try {
                if (!olcIsFull(codice)) {
                    mostraErrore("Codice OLC non completo: serve il codice pieno (8-11 caratteri prima del +), non un codice breve.");
                    return null;
                }
                const decodificato = olcDecode(codice);
                return { lat: decodificato.latitudeCenter, lon: decodificato.longitudeCenter };
            } catch (err) {
                mostraErrore("Codice OLC non valido: " + err.message);
                return null;
            }
        }
        if (formato === "utm") {
            const zona = parseInt(document.getElementById("coord-utm-zona").value, 10);
            const emisfero = document.getElementById("coord-utm-emisfero").value;
            const est = parseFloat((document.getElementById("coord-utm-est").value || "").replace(",", "."));
            const nord = parseFloat((document.getElementById("coord-utm-nord").value || "").replace(",", "."));
            if (!zona || zona < 1 || zona > 60 || Number.isNaN(est) || Number.isNaN(nord)) {
                mostraErrore("Coordinate UTM non valide. Controlla zona, Est e Nord.");
                return null;
            }
            const risultato = utmToLatLon(zona, emisfero, est, nord);
            return { lat: risultato.lat, lon: risultato.lon };
        }
        if (formato === "mappa") {
            mostraErrore("Clicca direttamente su un punto della mappa (scheda \"Mappa\") per generare le coordinate.");
            return null;
        }
        return null;
    }

    // ==========================================================
    // MAPPA LEAFLET — target intervento ROSSO, squadra VF GIALLO,
    // percorso ROSSO.
    // ==========================================================
    const COLORE_TARGET = "#AF2B1E";
    const COLORE_SQUADRA = "#ffd700";
    const COLORE_PERCORSO = "#AF2B1E";
    const COLORE_COMANDO = "#2E7DD1";
    const COLORE_REPARTO_VOLO = "#00b3a4";

    let coordMappaLeaflet = null;
    let coordMarkerTarget = null;
    let coordMarkerPartenza = null;
    let coordLineaPercorso = null;
    let coordinateTargetCorrenti = null;
    let modalitaPercorsoAttiva = false;
    let tokenPercorsoCarta = 0;   // ogni nuovo percorso sulla carta invalida quello in calcolo
    let ultimoGeojsonPercorso = null;
    let ultimoPuntoPartenza = null;
    let popupPuntoPartenza = null;
    let coordMarkerComando = null;
    let repartiMostrati = [];
    let layerRepartiVolo = null;
    let ultimoPuntoCambio = null;
    let ultimeSbarre = [];

        // Quale punto si sta per posare col prossimo clic: null, "target"
    // (mirino rosso) o "partenza" (mirino giallo). Un clic posa, poi si
    // disarma: per spostare un punto già posato serve il clic destro → Sposta.
    let puntoInAttesa = null;

    function aggiornaCursoreMappa() {
        const c = document.getElementById("coord-mappa");
        if (!c) return;
        c.classList.toggle("coord-cur-partenza", puntoInAttesa === "partenza");
        c.classList.toggle("coord-cur-target", puntoInAttesa === "target");
    }

    function armaPosa(tipo) {
        puntoInAttesa = tipo;
        aggiornaCursoreMappa();
        if (coordMappaLeaflet) coordMappaLeaflet.closePopup();
    }

    // Menu del tasto destro sui punti posati: una voce sola, Sposta
    function apriMenuSposta(evento, etichetta, tipo) {
        if (evento.originalEvent) L.DomEvent.preventDefault(evento.originalEvent);
        const box = document.createElement("div");
        // Il colore del menu è quello del punto: rosso il target, giallo la squadra
        box.className = `coord-menu-sposta coord-menu-${tipo}`;
        box.innerHTML = `<div class="coord-menu-tit">${etichetta}</div><button type="button">✥ Sposta</button>`;
        box.querySelector("button").addEventListener("click", () => armaPosa(tipo));
        L.popup({ closeButton: false, offset: [0, -6] })
            .setLatLng(evento.latlng).setContent(box).openOn(coordMappaLeaflet);
    }

    // Target posato dalla carta. Se è uno spostamento e c'era già una
    // squadra, il percorso si rifà verso il nuovo target con la stessa
    // squadra e la stessa tipologia.
    async function posaTarget(lat, lon, { spostamento = false } = {}) {
        const partenza = spostamento && modalitaPercorsoAttiva ? ultimoPuntoPartenza : null;
        const profilo = profiloPercorsoAttivo;
        puntoInAttesa = null;
        aggiornaCursoreMappa();

        // Il target non viene più dalle coordinate digitate: il formato lo
        // dice, o i campi di Input mostrerebbero un punto che non è quello
        if (spostamento && selectFormato && selectFormato.value !== "mappa") {
            selectFormato.value = "mappa";
            Object.entries(gruppiInput).forEach(([k, el]) => {
                if (el) el.style.display = k === "mappa" ? "block" : "none";
            });
            salvaStatoFormCoord();
        }

        // elaboraCoordinateConvertite azzera il percorso PRIMA della sua
        // prima attesa di rete: lo si ripristina subito dopo, senza
        // aspettare toponimo e quota
        const conversione = elaboraCoordinateConvertite(lat, lon, { restaSuMappa: spostamento, puntoDallaCarta: true });
        if (partenza) {
            profiloPercorsoAttivo = profilo;
            modalitaPercorsoAttiva = true;
            evidenziaProfiloPercorso();
            calcolaEDisegnaPercorso(partenza.lat, partenza.lon);
        }
        await conversione;
    }

    function iconaMarkerGenerica(colore) {
        return L.divIcon({
            className: "",
            html: `<div style="width:18px;height:18px;border-radius:50%;background:${colore};border:2px solid #121212;box-shadow:0 0 6px rgba(0,0,0,.6);"></div>`,
            iconSize: [18, 18],
            iconAnchor: [9, 9],
        });
    }

    // Rombo numerato: forma diversa da target (tondo rosso) e Comando
    // (tondo blu). Il numero è ruotato in senso opposto per restare dritto.
    function iconaRepartoVolo(ordine) {
        return L.divIcon({
            className: "",
            html: `<div style="width:20px;height:20px;transform:rotate(45deg);background:${COLORE_REPARTO_VOLO};border:2px solid #121212;box-shadow:0 0 6px rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;">
                       <span style="transform:rotate(-45deg);color:#121212;font:bold 11px Arial;">${ordine}</span>
                   </div>`,
            iconSize: [20, 20],
            iconAnchor: [10, 10],
        });
    }

        // Comando competente: rombo nero bordato di giallo. Rombo come i Reparti
    // Volo (sono sedi, non punti d'intervento), ma senza numero e coi colori
    // del Corpo, così i due non si confondono.
    function iconaComandoCompetente() {
        return L.divIcon({
            className: "",
            // 22 px: sotto il quadrato numerato della centrale (26 px) ne
            // spuntano solo le punte
            html: `<div style="width:22px;height:22px;transform:rotate(45deg);background:#121212;border:2px solid ${COLORE_SQUADRA};box-shadow:0 0 6px rgba(0,0,0,.6);box-sizing:border-box;"></div>`,
            iconSize: [22, 22],
            iconAnchor: [11, 11],
        });
    }

    // Freccia direzionale: punta verso il target, ruotata secondo l'azimut
// calcolato (0° = Nord, in senso orario, coerente con calcolaAzimut)
function iconaFrecciaDirezione(colore, azimutGradi) {
    return L.divIcon({
        className: "",
        html: `<div style="width:26px;height:26px;transform:rotate(${azimutGradi}deg);display:flex;align-items:center;justify-content:center;">
                    <svg width="22" height="22" viewBox="0 0 22 22" style="filter:drop-shadow(0 0 3px rgba(0,0,0,.7));">
                        <polygon points="11,1 20,20 11,15 2,20" fill="${colore}" stroke="#121212" stroke-width="1.5" stroke-linejoin="round"/>
                    </svg>
                </div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
    });
}

    // ==========================================================
    // TEMA DELLA CARTA + EFFEMERIDI DEL PUNTO CONVERTITO
    //
    // L'automatismo guarda il PUNTO, non il Comando: su un intervento in
    // valle o su un versante il tramonto arriva prima che in capoluogo, ed
    // è il punto che dice se la squadra ci arriva con la luce.
    // Le tile sono sempre le stesse (OSM): la versione scura è la stessa
    // carta rovesciata via CSS, quindi il tema non ricarica nulla.
    // ==========================================================
    // ==========================================================
    // CARTA DI BASE (OSM / OpenTopoMap / Satellitare) + TEMA CHIARO/SCURO
    //
    // Il tema scuro è la stessa carta rovesciata via CSS: nessuna tile in
    // più da scaricare. Vale per OSM e OpenTopoMap; sul satellitare no,
    // perché una foto aerea invertita diventa illeggibile.
    // ==========================================================
    const CHIAVE_TEMA_COORD = "fireops_tema_coord";
    const CHIAVE_BASE_COORD = "fireops_base_coord";
    const ZOOM_INIZIALE_COMANDO = 12;
    let comandoAttivoCache = window.FireOpsComandoAttivo || null;
    let coordLayerBase = null;
    let chiaveBaseAttiva = "osm";
    let temaCoordScelto = "chiara";
    let effemeridiTarget = null;

    /* Il satellite Esri e' solo foto: strade con i nomi, localita' e confini sono
       livelli a parte. Si agganciano allo sfondo satellite in un pannello sopra le
       tile: lo sfondo resta un normale tileLayer (cambio sfondo, bringToBack e
       controllo livelli funzionano come prima) e le scritte vanno e vengono con lui. */
    function satConEtichette(sat) {
      var ref = ['World_Transportation', 'World_Boundaries_and_Places'].map(function (n) {
        return L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/' + n + '/MapServer/tile/{z}/{y}/{x}',
          {maxZoom: sat.options.maxZoom || 19, maxNativeZoom: sat.options.maxNativeZoom || 19, pane: 'etichetteSat'});
      });
      sat.on('add', function () {
        var m = sat._map;
        if (!m.getPane('etichetteSat')) {
          var p = m.createPane('etichetteSat');
          p.style.zIndex = 250;            // sopra le tile (200), sotto le geometrie (400)
          p.style.pointerEvents = 'none';
        }
        ref.forEach(function (l) { l.addTo(m); });
      });
      sat.on('remove', function () { ref.forEach(function (l) { l.remove(); }); });
      return sat;
    }

    const CARTE_BASE = {
        osm: {
            etichetta: "OpenStreetMap", icona: "🗺️", invertibile: true,
            crea: () => L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
                maxZoom: 19,
                attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
            }),
        },
        topo: {
            etichetta: "OpenTopoMap", icona: "⛰️", invertibile: true,
            // Le tile native arrivano a z17: oltre si ingrandiscono, invece
            // di lasciare la mappa grigia quando si zooma sul target
            crea: () => L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
                maxZoom: 19, maxNativeZoom: 17,
                attribution: 'Dati &copy; OpenStreetMap contributors, SRTM — Stile &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)',
            }),
        },
        satellite: {
            etichetta: "Satellitare", icona: "🛰️", invertibile: false,
            crea: () => satConEtichette(L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
                maxZoom: 19, maxNativeZoom: 18,
                attribution: 'Tiles &copy; Esri — Maxar, Earthstar Geographics, GIS User Community',
            })),
        },
    };

    try {
        // Un vecchio "auto" salvato in sessione ricade su "chiara"
        if (sessionStorage.getItem(CHIAVE_TEMA_COORD) === "scura") temaCoordScelto = "scura";
        const baseSalvata = sessionStorage.getItem(CHIAVE_BASE_COORD);
        if (CARTE_BASE[baseSalvata]) chiaveBaseAttiva = baseSalvata;
    } catch (err) {}

    function applicaTemaCoord() {
        const carta = CARTE_BASE[chiaveBaseAttiva];
        const scura = temaCoordScelto === "scura" && carta.invertibile;
        if (coordLayerBase) {
            const contenitore = coordLayerBase.getContainer();
            if (contenitore) contenitore.classList.toggle("tile-scure", scura);
        }

        // traffico acceso: colori adatti al nuovo fondo, stessi 10 minuti
        if (traffico) accendiTraffico(true);

        const btn = document.getElementById("btn-coord-tema");
        if (!btn) return;
        btn.textContent = temaCoordScelto === "chiara" ? "☀️ Tema Chiaro" : "🌙 Tema Scuro";
        btn.disabled = !carta.invertibile;
        btn.title = carta.invertibile
            ? `Clicca per passare alla carta ${temaCoordScelto === "chiara" ? "scura" : "chiara"}`
            : "La vista satellitare non ha una versione scura";
    }

    const btnTemaCoord = document.getElementById("btn-coord-tema");
    if (btnTemaCoord) {
        btnTemaCoord.addEventListener("click", () => {
            temaCoordScelto = temaCoordScelto === "chiara" ? "scura" : "chiara";
            try { sessionStorage.setItem(CHIAVE_TEMA_COORD, temaCoordScelto); } catch (err) {}
            applicaTemaCoord();
        });
    }

    function impostaCartaBase(chiave) {
        if (!CARTE_BASE[chiave] || !coordMappaLeaflet) return;
        if (coordLayerBase) coordMappaLeaflet.removeLayer(coordLayerBase);
        chiaveBaseAttiva = chiave;
        coordLayerBase = CARTE_BASE[chiave].crea().addTo(coordMappaLeaflet);
        coordLayerBase.bringToBack();   // target, percorso e marker restano sopra
        try { sessionStorage.setItem(CHIAVE_BASE_COORD, chiave); } catch (err) {}
        document.querySelectorAll("#coord-selettore-carta button").forEach(b => {
            b.classList.toggle("attivo", b.dataset.carta === chiave);
        });
        applicaTemaCoord();
    }

    // Selettore a metà del bordo destro della mappa. Creato dal JS dentro
    // il contenitore Leaflet: nessuna modifica all'HTML per questo pezzo.
    function creaSelettoreCarta(contenitoreMappa) {
        if (document.getElementById("coord-selettore-carta")) return;
        const pannello = document.createElement("div");
        pannello.id = "coord-selettore-carta";
        pannello.className = "coord-selettore-carta";
        pannello.innerHTML = Object.entries(CARTE_BASE).map(([chiave, c]) =>
            `<button type="button" data-carta="${chiave}" title="${c.etichetta}">
                <span class="icona">${c.icona}</span><span class="etichetta">${c.etichetta}</span>
             </button>`).join("");
        // Senza questi due, un clic sul selettore in modalità percorso
        // piazzerebbe la squadra VF sotto il pulsante
        L.DomEvent.disableClickPropagation(pannello);
        L.DomEvent.disableScrollPropagation(pannello);
        pannello.addEventListener("click", e => {
            const b = e.target.closest("button[data-carta]");
            if (b) impostaCartaBase(b.dataset.carta);
        });
        contenitoreMappa.appendChild(pannello);
    }

    // Quanta luce resta: è la domanda operativa, più delle ore in sé
    function testoLuceResidua(e) {
        const adesso = new Date();
        const durata = ms => {
            const m = Math.max(0, Math.round(ms / 60000));
            return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`;
        };
        if (!e.alba || !e.tramonto) return "Sole sempre sopra o sotto l'orizzonte a questa latitudine";
        if (adesso < e.alba) return `🌑 Notte — prime luci fra ${durata(e.crepuscoloInizio - adesso)}`;
        if (adesso <= e.tramonto) return `☀️ Giorno — tramonto fra ${durata(e.tramonto - adesso)}, buio alle ${FireOps.oraBreve(e.crepuscoloFine)}`;
        if (adesso <= e.crepuscoloFine) return `🌆 Crepuscolo — buio fra ${durata(e.crepuscoloFine - adesso)}`;
        return `🌑 Notte — alba domani`;
    }

    function aggiornaRigheEffemeridi() {
        if (!effemeridiTarget) return;
        const elLuce = document.getElementById("coord-out-luce");
        if (elLuce) elLuce.textContent = testoLuceResidua(effemeridiTarget);
    }

    function apriPopupEffemeridiCoord(evento) {
        evento.stopPropagation();
        const esistente = document.getElementById("popup-effemeridi-coord");
        if (esistente) { esistente.remove(); return; }
        if (!effemeridiTarget || !coordinateTargetCorrenti) return;

        const e = effemeridiTarget;
        const g = v => `${Math.round(v)}°`;
        const popup = document.createElement("div");
        popup.id = "popup-effemeridi-coord";
        popup.className = "popup-canali";
        popup.innerHTML = `
            <span class="popup-close" title="Chiudi">&times;</span>
            <h5>Effemeridi del punto — ${coordinateTargetCorrenti.lat.toFixed(4)}, ${coordinateTargetCorrenti.lon.toFixed(4)}</h5>
            <table><tbody>
                <tr><td class="nome">Prime luci (crep. civile)</td><td class="canale">${FireOps.oraBreve(e.crepuscoloInizio)}</td></tr>
                <tr><td class="nome">Alba</td><td class="canale">${FireOps.oraBreve(e.alba)}</td></tr>
                <tr><td class="nome">Mezzogiorno solare</td><td class="canale">${FireOps.oraBreve(e.mezzogiorno)}</td></tr>
                <tr><td class="nome">Tramonto</td><td class="canale">${FireOps.oraBreve(e.tramonto)}</td></tr>
                <tr><td class="nome">Ultime luci (crep. civile)</td><td class="canale">${FireOps.oraBreve(e.crepuscoloFine)}</td></tr>
                <tr><td class="nome">Ore di luce</td><td class="canale">${e.oreLuce ? e.oreLuce.toFixed(1) + " h" : "-"}</td></tr>
                <tr><td class="nome">Sole adesso (alt. / az.)</td><td class="canale">${g(e.sole.altezza)} / ${g(e.sole.azimut)}</td></tr>
                <tr><td class="nome">Luna illuminata</td><td class="canale">${Math.round(e.luna.illuminazione * 100)}%</td></tr>
            </tbody></table>
            <p class="pagina-nota" style="margin:8px 0 0;">${e.luna.nome} · orari calcolati sul punto, in ora italiana</p>`;

        document.body.appendChild(popup);
        FireOps.ancoraPopup(popup, evento.currentTarget);
        popup.querySelector(".popup-close").addEventListener("click", () => popup.remove());
        popup.addEventListener("click", ev => ev.stopPropagation());
    }

    document.addEventListener("click", () => {
        const p = document.getElementById("popup-effemeridi-coord");
        if (p) p.remove();
    });

    function mostraEffemeridiPunto(lat, lon) {
        effemeridiTarget = FireOps.effemeridi(lat, lon);

        const elOrari = document.getElementById("coord-out-effemeridi");
        if (elOrari) {
            elOrari.textContent = `🌅 ${FireOps.oraBreve(effemeridiTarget.alba)}   🌇 ${FireOps.oraBreve(effemeridiTarget.tramonto)}`;
            elOrari.classList.add("cliccabile");
            elOrari.onclick = apriPopupEffemeridiCoord;   // dettaglio completo su richiesta
        }
        aggiornaRigheEffemeridi();
        applicaTemaCoord();
    }

    // Il tramonto arriva anche se nessuno tocca nulla
    setInterval(aggiornaRigheEffemeridi, 60000);

    // ==========================================================
    // TRAFFICO + EVENTI (TomTom Traffic, piano gratuito)
    // Solo qui nel Convertitore, solo dopo aver convertito le coordinate,
    // solo in un riquadro attorno al target e per 10 minuti: la quota
    // gratuita (200.000 riquadri al mese) si consuma solo quando serve.
    // La chiave si crea su developer.tomtom.com; va limitata al dominio
    // vvfsendwhatsapp.github.io, perché in una pagina pubblica si vede.
    // ==========================================================
    const TOMTOM_KEY = "pHLQV3MSilIBQTG5ttCLwL5jW46atpG8";                       // ← chiave API TomTom
    const TRAFFICO_RAGGIO_KM = 15;               // mezzo lato del riquadro attorno al target
    const TRAFFICO_DURATA_MS = 10 * 60 * 1000;   // si spegne da solo dopo 10 minuti
    // var e non let: applicaTemaCoord() li legge e puo' girare prima di queste righe
    var sfondiCoord = null;
    var traffico = null;                         // {strati: [...], riquadro, scade, timer, tick}
    var trafficoSoloCode = false;                // true = solo i tratti rallentati (niente verde)

    // Colori: su carta scura o satellite si usano gli stili TomTom per fondi scuri
    function stiliTraffico() {
        const scuro = chiaveBaseAttiva === "satellite" || temaCoordScelto === "scura";
        return {
            flusso: trafficoSoloCode ? "relative-delay" : (scuro ? "relative0-dark" : "relative0"),
            eventi: scuro ? "s0-dark" : "s0",
        };
    }

    function riquadroTraffico(t) {
        const dLat = TRAFFICO_RAGGIO_KM / 110.574;
        const dLon = TRAFFICO_RAGGIO_KM / (111.320 * Math.cos(t.lat * Math.PI / 180));
        return L.latLngBounds([t.lat - dLat, t.lon - dLon], [t.lat + dLat, t.lon + dLon]);
    }

    function spegniTraffico() {
        if (traffico) {
            clearTimeout(traffico.timer); clearInterval(traffico.tick);
            if (coordMappaLeaflet) traffico.strati.forEach(l => coordMappaLeaflet.removeLayer(l));
            traffico = null;
        }
        trafficoSoloCode = false;
        if (coordMappaLeaflet) coordMappaLeaflet.getContainer().classList.remove("coord-traffico-on");
        if (sfondiCoord) sfondiCoord.aggiornaLivelli();
    }

    // mantieni = stessi 10 minuti (cambio colori o "solo code"); altrimenti ripartono
    function accendiTraffico(mantieni) {
        if (!coordMappaLeaflet || !coordinateTargetCorrenti || !TOMTOM_KEY) return;
        const scadenza = mantieni && traffico ? traffico.scade : Date.now() + TRAFFICO_DURATA_MS;
        const soloCode = trafficoSoloCode;
        spegniTraffico();
        trafficoSoloCode = soloCode;
        if (!coordMappaLeaflet.getPane("traffico")) {
            coordMappaLeaflet.createPane("traffico").style.zIndex = 260;   // sopra sfondi ed etichette, sotto percorsi e marker
            coordMappaLeaflet.getPane("traffico").style.pointerEvents = "none";
        }
        const riquadro = riquadroTraffico(coordinateTargetCorrenti);
        const k = encodeURIComponent(TOMTOM_KEY);
        // "bounds": Leaflet chiede a TomTom solo i riquadri dentro la zona
        const comuni = { pane: "traffico", bounds: riquadro, minZoom: 9, maxZoom: 19, maxNativeZoom: 18, updateWhenIdle: true, attribution: "Traffico © TomTom" };
        const stili = stiliTraffico();
        const spessore = stili.flusso === "relative-delay" ? "&thickness=8" : "";
        const strati = [
            L.tileLayer(`https://api.tomtom.com/traffic/map/4/tile/flow/${stili.flusso}/{z}/{x}/{y}.png?key=${k}&tileSize=256${spessore}`, Object.assign({ opacity: 1 }, comuni)),
            L.tileLayer(`https://api.tomtom.com/traffic/map/4/tile/incidents/${stili.eventi}/{z}/{x}/{y}.png?key=${k}&tileSize=256&t=-1`, comuni),
            L.rectangle(riquadro, { color: "#ffd700", weight: 1.5, dashArray: "6 6", fill: false, interactive: false }),
        ];
        strati.forEach(l => l.addTo(coordMappaLeaflet));
        traffico = { strati, riquadro, scade: scadenza };
        traffico.timer = setTimeout(spegniTraffico, Math.max(1000, scadenza - Date.now()));
        // carta sotto in grigio attenuato: i colori del traffico risaltano
        coordMappaLeaflet.getContainer().classList.add("coord-traffico-on");
        traffico.tick = setInterval(() => sfondiCoord && sfondiCoord.aggiornaLivelli(), 30000);
        if (sfondiCoord) sfondiCoord.aggiornaLivelli();
    }

    // Nuovo target con il traffico acceso: la zona segue il target e i 10 minuti ripartono
    function aggiornaZonaTraffico() {
        if (traffico) accendiTraffico();
        else if (sfondiCoord) sfondiCoord.aggiornaLivelli();
    }

    const livelloTraffico = {
        icona: "🚦",
        breve: "Traffico + eventi",
        stato: () => {
            if (traffico) {
                const min = Math.max(1, Math.ceil((traffico.scade - Date.now()) / 60000));
                return { on: true, etichetta: "attivo · si spegne fra " + min + " min", titolo: "Tocca per spegnere",
                    nota: "Code e chiusure entro " + TRAFFICO_RAGGIO_KM + " km dal target (riquadro tratteggiato). Fonte TomTom." };
            }
            if (!TOMTOM_KEY) return { disabilitato: true, titolo: "Manca la chiave TomTom", nota: "Non disponibile: manca la chiave TomTom (TOMTOM_KEY in convertitore.js)." };
            if (!coordinateTargetCorrenti) return { disabilitato: true, titolo: "Converti prima le coordinate", nota: "Si attiva dopo aver convertito le coordinate." };
            return { titolo: "Code, incidenti e chiusure attorno al target per 10 minuti", etichetta: "attorno al target, 10 min" };
        },
        alterna: () => { if (traffico) spegniTraffico(); else accendiTraffico(); },
    };
    const livelloSoloCode = {
        icona: "🐢",
        breve: "Solo code",
        stato: () => traffico
            ? { on: trafficoSoloCode, etichetta: trafficoSoloCode ? "solo tratti rallentati" : "mostra anche il verde: tocca per nasconderlo",
                titolo: "Mostra solo i tratti rallentati o bloccati" }
            : { disabilitato: true, titolo: "Accendi prima Traffico + eventi" },
        alterna: () => { if (!traffico) return; trafficoSoloCode = !trafficoSoloCode; accendiTraffico(true); },
    };

    function assicuraMappaCoordInizializzata() {
        if (coordMappaLeaflet) return;
        const contenitore = document.getElementById("coord-mappa");
        if (!contenitore || typeof L === "undefined") return;

        coordMappaLeaflet = L.map("coord-mappa").setView([41.9, 12.5], 6);
        // In basso a sinistra, in fila: sfondi · zoom · righello (vedi style-bis.css)
        coordMappaLeaflet.zoomControl.setPosition("bottomleft");
        /* Selettore sfondi condiviso di FireOps (sfondo + uno in trasparenza
           sopra); il vecchio selettore a destra resta solo come ripiego */
        if (window.FireOpsSfondi) {
            sfondiCoord = FireOpsSfondi.aggiungi(coordMappaLeaflet, {
                posizione: "bottomleft",
                imposta: k => impostaCartaBase(k === "sat" ? "satellite" : k),
                livelli: [livelloTraffico, livelloSoloCode],
            });
        } else {
            creaSelettoreCarta(contenitore);
            impostaCartaBase(chiaveBaseAttiva);
        }

        coordMappaLeaflet.on("click", (e) => {
            if (clicMisura(e)) return;   // righello attivo: il clic è suo
            if (puntoInAttesa === "partenza" && coordinateTargetCorrenti) {
                popupPuntoPartenza = null;
                puntoInAttesa = null;
                aggiornaCursoreMappa();
                calcolaEDisegnaPercorso(e.latlng.lat, e.latlng.lng);
                return;
            }
            if (puntoInAttesa === "target") {
                posaTarget(e.latlng.lat, e.latlng.lng, { spostamento: !!coordinateTargetCorrenti });
            }
            // Nessun punto in attesa: il clic sulla carta non fa nulla
        });

        if (typeof ResizeObserver !== "undefined") {
            const osservatoreDimensione = new ResizeObserver(() => {
                if (coordMappaLeaflet) coordMappaLeaflet.invalidateSize();
            });
            osservatoreDimensione.observe(contenitore);
        }

        // Sedi VVF accese di default (a fine giro: il codice del livello sta
        // più in basso nel file)
        setTimeout(() => {
            try { if (!layerTutteSedi) commutaTutteLeSedi(); } catch (err) { console.warn("Sedi VVF di default:", err); }
            try { creaRighello(); } catch (err) { console.warn("Righello:", err); }
        }, 0);
    }

    assicuraMappaCoordInizializzata();

function estraiCoordinateComando(comando) {
    if (!comando || !comando["Coordinate"]) return null;
    const parti = comando["Coordinate"].split(",").map(s => parseFloat(s.trim()));
    if (parti.length !== 2 || parti.some(n => Number.isNaN(n))) return null;
    return { lat: parti[0], lon: parti[1] };
}

function applicaComandoAttivo(comando) {
    comandoAttivoCache = comando || null;
    const coord = estraiCoordinateComando(comando);
    if (coord && coordMappaLeaflet) coordMappaLeaflet.setView([coord.lat, coord.lon], ZOOM_INIZIALE_COMANDO);
    aggiornaAnteprimaMessaggioCoordinate();
    applicaTemaCoord();   // senza target il tema segue il Comando
}

// Se script.js ha già impostato il Comando attivo prima che questo script
// finisca di caricarsi, il valore è già qui: nessun fetch, nessuna attesa
if (comandoAttivoCache) applicaComandoAttivo(comandoAttivoCache);

// Se il Comando viene selezionato/cambiato DOPO, questo evento mantiene
// sincronizzato convertitore.js con l'unica fonte di verità di script.js
document.addEventListener("fireops:comando-attivo-cambiato", (e) => {
    applicaComandoAttivo(e.detail);
});

    // ==========================================================
    // AZZERAMENTO. Due livelli:
    //  - azzeraPercorso(): cancella solo percorso, freccia squadra e
    //    altimetria. Usato a ogni nuova conversione, perché un percorso
    //    calcolato verso il target PRECEDENTE non deve mai restare sullo
    //    schermo insieme a coordinate nuove.
    //  - azzeraConvertitore(): azzera anche il target, la tabella dei
    //    risultati e riporta la mappa sul Comando. Usato al cambio del
    //    formato in ingresso: si riparte da zero.
    // ==========================================================
    function azzeraPercorso({ mantieniTipologia = true } = {}) {
        tokenPercorsoCarta++;   // un percorso ancora in calcolo non deve più comparire
        try {
            if (layerAnteprimaPercorso && coordMappaLeaflet) coordMappaLeaflet.removeLayer(layerAnteprimaPercorso);
            layerAnteprimaPercorso = null;
        } catch (err) { /* anteprima non ancora definita */ }
        modalitaPercorsoAttiva = false;
        ultimoPuntoPartenza = null;
        popupPuntoPartenza = null;
        ultimoGeojsonPercorso = null;
        ultimoPuntoCambio = null; ultimeSbarre = [];

        if (coordMappaLeaflet) {
            if (coordLineaPercorso) { coordMappaLeaflet.removeLayer(coordLineaPercorso); coordLineaPercorso = null; }
            if (coordMarkerPartenza) { coordMappaLeaflet.removeLayer(coordMarkerPartenza); coordMarkerPartenza = null; }
        }
        if (puntoInAttesa === "partenza") puntoInAttesa = null;
        evidenziaProfiloPercorso();
        if (contenitoreControlliPercorsoAttivo) contenitoreControlliPercorsoAttivo.classList.remove("visibile");
        if (elInfoPercorso) elInfoPercorso.textContent = "";
        abilitaEsportazioni(false);

        nascondiGraficoAltimetria("");
        aggiornaOverlayPercorso(null, null);

        if (!mantieniTipologia) profiloPercorsoAttivo = PROFILO_PERCORSO_PREDEFINITO;
        aggiornaStatoBottonePercorso();
    }

    function azzeraConvertitore({ mantieniVista = false } = {}) {
        azzeraPercorso({ mantieniTipologia: false });

        coordinateTargetCorrenti = null;
        spegniTraffico();
        if (coordMappaLeaflet && coordMarkerTarget) coordMappaLeaflet.removeLayer(coordMarkerTarget);
        coordMarkerTarget = null;
        rimuoviRepartiVoloDallaMappa();
        rimuoviMarkerComandoCompetente();
        try { impostaSiglaCompetenteSedi(null); } catch (err) { /* livello sedi non ancora pronto */ }
        effemeridiTarget = null;

        // Vista riportata sul Comando attivo, o sull'Italia se non c'è
        // (non con "Scelta su mappa": si resta dove si sta guardando)
        if (coordMappaLeaflet && !mantieniVista) {
            const coordComando = estraiCoordinateComando(comandoAttivoCache);
            if (coordComando) coordMappaLeaflet.setView([coordComando.lat, coordComando.lon], ZOOM_INIZIALE_COMANDO);
            else coordMappaLeaflet.setView([41.9, 12.5], 6);
        }

        if (elRisultati) elRisultati.style.display = "none";
        const elDatiNotaVuota = document.getElementById("coord-dati-nota-vuota");
        if (elDatiNotaVuota) elDatiNotaVuota.style.display = "block";
        impostaSchedaColonnaAttiva("input");
        conversioneFatta = false;
        salvaStatoFormCoord();
        aggiornaBottoneConverti();
        nascondiErrore();
        aggiornaAnteprimaMessaggioCoordinate();
        aggiornaStatoBottonePercorso();
        // Formato "Scelta su mappa": si riparte col mirino rosso pronto
        puntoInAttesa = (selectFormato && selectFormato.value === "mappa") ? "target" : null;
        aggiornaCursoreMappa();
    }

    const ZOOM_GIA_SUL_PUNTO = 11;
    function centraMappaSulTarget(lat, lon, { puntoDallaCarta = false } = {}) {
        assicuraMappaCoordInizializzata();
        if (!coordMappaLeaflet) return;

        coordinateTargetCorrenti = { lat, lon };
        // Coordinate convertite (digitate, incollate, link...): si ricentra
        // sempre. Solo per un punto messo col clic sulla carta, se è già in
        // vista e la carta è ravvicinata, la vista non si tocca.
        const giaInVista = puntoDallaCarta
            && coordMappaLeaflet.getZoom() >= ZOOM_GIA_SUL_PUNTO
            && coordMappaLeaflet.getBounds().pad(-0.05).contains([lat, lon]);
        if (!giaInVista) coordMappaLeaflet.setView([lat, lon], 15);
        aggiornaZonaTraffico();

        if (coordMarkerTarget) coordMappaLeaflet.removeLayer(coordMarkerTarget);
        coordMarkerTarget = L.marker([lat, lon], { icon: iconaMarkerGenerica(COLORE_TARGET) })
            .addTo(coordMappaLeaflet)
            .bindPopup("Target intervento");
        coordMarkerTarget.on("contextmenu", e => apriMenuSposta(e, "Target intervento", "target"));
        setTimeout(() => coordMappaLeaflet.invalidateSize(), 100);
    }

    // ==========================================================
    // ROUTING BRouter + KML + grafico altimetria
    // ==========================================================
    const elInfoPercorso = document.getElementById("coord-percorso-info");
    // Tre pulsanti, uno per tipologia: il clic sceglie il profilo E attiva
    // la modalità percorso. Con la squadra già piazzata ricalcola subito.
    const ETICHETTE_PROFILO_PERCORSO = {
    "soccorso": "Percorso di soccorso",
    "auto": "Solo mezzo",
    "piedi": "Solo piedi",
    "linea-diretta": "Linea diretta",
    };
    const PROFILO_PERCORSO_PREDEFINITO = "soccorso";
    let profiloPercorsoAttivo = PROFILO_PERCORSO_PREDEFINITO;
    const btnScaricaKml = document.getElementById("btn-coord-scarica-kml");
    const btnScaricaGpx = document.getElementById("btn-coord-scarica-gpx");

    function distanzaKmHaversine(lat1, lon1, lat2, lon2) {
        const R = 6371;
        const dLat = (lat2 - lat1) * Math.PI / 180;
        const dLon = (lon2 - lon1) * Math.PI / 180;
        const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    // Azimut (rilevamento) da un punto A verso un punto B, 0-360°, 0=Nord, 90=Est
function calcolaAzimut(lat1, lon1, lat2, lon2) {
    const φ1 = lat1 * Math.PI / 180;
    const φ2 = lat2 * Math.PI / 180;
    const Δλ = (lon2 - lon1) * Math.PI / 180;
    const y = Math.sin(Δλ) * Math.cos(φ2);
    const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
    const θ = Math.atan2(y, x);
    return (θ * 180 / Math.PI + 360) % 360;
}

    // Quote dei due punti in un'unica chiamata Open-Meteo (accetta liste di
    // coordinate separate da virgola): meno richieste, meno attesa.
    async function recuperaQuoteCoppia(latPartenza, lonPartenza, latArrivo, lonArrivo) {
        try {
            const url = `https://api.open-meteo.com/v1/elevation?latitude=${latPartenza},${latArrivo}&longitude=${lonPartenza},${lonArrivo}`;
            const risposta = await fetch(url);
            if (!risposta.ok) throw new Error("HTTP " + risposta.status);
            const dati = await risposta.json();
            const quote = Array.isArray(dati.elevation) ? dati.elevation : [];
            const valido = v => (typeof v === "number" && !Number.isNaN(v)) ? v : null;
            return { partenza: valido(quote[0]), arrivo: valido(quote[1]) };
        } catch (err) {
            console.error("Quote dei punti non disponibili:", err);
            return { partenza: null, arrivo: null };
        }
    }

    // ---- Cambio della sede di partenza dal riquadro del percorso ----
    // Elenco: prima le Sedi di primo intervento (se calcolate, coi tempi),
    // poi le sedi più vicine al target in linea d'aria. Scelta una sede, il
    // percorso si ricalcola con la stessa modalità.
    let datiUltimoOverlay = null;
    let opzioniPartenza = [];
    let sediInCaricoPerScelta = false;
    const N_SEDI_SCELTA = 20;

    function htmlSceltaPartenza() {
        const t = coordinateTargetCorrenti;
        if (!t) return "";
        if (!sediCache && !sediInCaricoPerScelta) {
            sediInCaricoPerScelta = true;
            caricaSedi().then(() => { if (datiUltimoOverlay) aggiornaOverlayPercorso(null, datiUltimoOverlay); })
                .catch(() => {}).finally(() => { sediInCaricoPerScelta = false; });
        }
        const stessa = (a, b) => distanzaKmHaversine(a.lat, a.lon, b.lat, b.lon) < 0.03;
        opzioniPartenza = sediPrimoMostrate.map(v => ({ sede: v.sede, voce: v }));
        if (sediCache) {
            sediCache.filter(s => TIPI_PRIMO_INTERVENTO.has(s.tipo))
                .map(s => ({ s, d: distanzaKmHaversine(t.lat, t.lon, s.lat, s.lon) }))
                .sort((a, b) => a.d - b.d)
                .forEach(x => {
                    if (opzioniPartenza.length >= sediPrimoMostrate.length + N_SEDI_SCELTA) return;
                    if (opzioniPartenza.some(o => stessa(o.sede, x.s))) return;
                    opzioniPartenza.push({ sede: { ...x.s, distanzaAriaKm: x.d }, voce: null });
                });
        }
        if (!opzioniPartenza.length) return "";
        const p = ultimoPuntoPartenza;
        const attuale = p ? opzioniPartenza.findIndex(o => stessa(o.sede, p)) : -1;
        const opzione = (o, i) => {
            const testo = o.voce
                ? `${i + 1}. ${o.sede.nome} · ${o.voce.tempi.stimato ? "~" : ""}${testoDurata(o.voce.totale)}`
                : `${o.sede.nome} · ${(o.sede.distanzaAriaKm ?? 0).toFixed(1)} km aria`;
            return `<option value="${i}"${i === attuale ? " selected" : ""}>${testoSicuro(testo)}</option>`;
        };
        const primo = opzioniPartenza.map((o, i) => [o, i]).filter(([o]) => o.voce);
        const altre = opzioniPartenza.map((o, i) => [o, i]).filter(([o]) => !o.voce);
        return `<div class="coord-mappa-overlay-riga coord-scelta-partenza">`
            + `<select id="coord-scelta-partenza" aria-label="Sede di partenza" title="Scegli un'altra sede: il percorso si ricalcola">`
            + (attuale < 0 ? `<option value="" selected>🏠 Partenza: cambia sede…</option>` : "")
            + (primo.length ? `<optgroup label="Sedi di primo intervento">${primo.map(([o, i]) => opzione(o, i)).join("")}</optgroup>` : "")
            + (altre.length ? `<optgroup label="Altre sedi vicine (linea d'aria)">${altre.map(([o, i]) => opzione(o, i)).join("")}</optgroup>` : "")
            + `</select></div>`;
    }

    function cambiaSedePartenza(o) {
        if (!o || !coordinateTargetCorrenti) return;
        modalitaPercorsoAttiva = true;
        puntoInAttesa = null;
        aggiornaCursoreMappa();
        if (contenitoreControlliPercorsoAttivo) contenitoreControlliPercorsoAttivo.classList.add("visibile");
        popupPuntoPartenza = popupSede(o.sede, o.voce);
        uscitaPartenza = { lat: o.sede.lat, lon: o.sede.lon, minuti: 0 };   // solo percorrenza
        tempoAttesoDaElenco = (o.voce && !o.voce.tempi.stimato)
            ? { lat: o.sede.lat, lon: o.sede.lon, minuti: o.voce.totale } : null;
        calcolaEDisegnaPercorso(o.sede.lat, o.sede.lon);
    }

    document.addEventListener("change", (e) => {
        if (!e.target || e.target.id !== "coord-scelta-partenza" || e.target.value === "") return;
        cambiaSedePartenza(opzioniPartenza[parseInt(e.target.value, 10)]);
    });

    function aggiornaOverlayPercorso(messaggioSemplice, dati) {
    const overlay = document.getElementById("coord-mappa-overlay-percorso");
    if (!overlay) return;
    if (messaggioSemplice) {
        overlay.style.display = "block";
        overlay.innerHTML = `<div class="coord-mappa-overlay-riga">${messaggioSemplice}</div>`;
        return;
    }
    if (!dati) { overlay.style.display = "none"; overlay.innerHTML = ""; return; }

    const titolo = dati.titolo || (dati.lineaDiretta ? "📏 Linea diretta" : "🧭 Percorso");
    const righe = [`<div class="coord-mappa-overlay-titolo">${titolo}</div>`];
    datiUltimoOverlay = dati;
    try { righe.push(htmlSceltaPartenza()); } catch (err) { /* sedi non ancora pronte */ }

    // Azimut + distanza in linea d'aria: SEMPRE presenti, indipendentemente
    // dal profilo scelto (a piedi, auto, o linea diretta)
    if (dati.azimut !== null && dati.azimut !== undefined) {
        righe.push(`<div class="coord-mappa-overlay-riga">Azimut: ${Math.round(dati.azimut)}°</div>`);
    }
    if (dati.distanzaAriaKm !== null && dati.distanzaAriaKm !== undefined) {
        righe.push(`<div class="coord-mappa-overlay-riga">Distanza aria: ${dati.distanzaAriaKm.toFixed(2)} km</div>`);
    }

    // Quote dei due punti selezionati: la squadra deve sapere se sta salendo
    // o scendendo, e di quanto, prima ancora di guardare l'altimetria
    if (dati.quotaPartenza !== null && dati.quotaPartenza !== undefined) {
        righe.push(`<div class="coord-mappa-overlay-riga">Quota squadra VF: ${Math.round(dati.quotaPartenza)} m s.l.m.</div>`);
    }
    if (dati.quotaArrivo !== null && dati.quotaArrivo !== undefined) {
        righe.push(`<div class="coord-mappa-overlay-riga">Quota target: ${Math.round(dati.quotaArrivo)} m s.l.m.</div>`);
    }
    if (dati.quotaPartenza !== null && dati.quotaPartenza !== undefined
        && dati.quotaArrivo !== null && dati.quotaArrivo !== undefined) {
        const salto = Math.round(dati.quotaArrivo - dati.quotaPartenza);
        const segno = salto > 0 ? "+" : "";
        righe.push(`<div class="coord-mappa-overlay-riga">Differenza di quota: ${segno}${salto} m</div>`);
    }

    // Dati specifici del percorso reale (assenti per "linea diretta", che
    // usa la stessa distanza in linea d'aria come unica misura disponibile)
    if (!dati.lineaDiretta && dati.distanzaKm !== null && dati.distanzaKm !== undefined) {
        righe.push(`<div class="coord-mappa-overlay-riga">Distanza percorso: ${dati.distanzaKm.toFixed(2)} km</div>`);
    }
    if (dati.tempoMin !== null && dati.tempoMin !== undefined) {
        righe.push(`<div class="coord-mappa-overlay-riga">Tempo: circa ${testoDurata(dati.tempoMin)}</div>`);
    }
    if (dati.dislivelloPositivo !== null && dati.dislivelloPositivo !== undefined) {
        righe.push(`<div class="coord-mappa-overlay-riga">D+ ${dati.dislivelloPositivo} m &nbsp; D− ${dati.dislivelloNegativo} m</div>`);
    }

    // Percorso di soccorso: i due tratti separati, le sbarre, gli avvisi
    (dati.tratti || []).forEach(t => righe.push(`<div class="coord-mappa-overlay-riga">${t}</div>`));
    if (dati.avviso) righe.push(`<div class="coord-mappa-overlay-riga coord-mappa-overlay-avviso">${dati.avviso}</div>`);

    overlay.style.display = "block";
    overlay.innerHTML = righe.join("");
}

async function disegnaLineaDiretta(latPartenza, lonPartenza, latArrivo, lonArrivo, azimut, distanzaAriaKm, quote) {
    ultimoPuntoCambio = null; ultimeSbarre = [];   // in linea d'aria non c'è cambio di mezzo
    if (coordLineaPercorso) coordMappaLeaflet.removeLayer(coordLineaPercorso);
    coordLineaPercorso = L.polyline(
        [[latPartenza, lonPartenza], [latArrivo, lonArrivo]],
        { color: COLORE_PERCORSO, weight: 4, opacity: 0.85, dashArray: "8 6" }
    ).addTo(coordMappaLeaflet);
    coordMappaLeaflet.fitBounds(coordLineaPercorso.getBounds(), { padding: [30, 30] });

    ultimoGeojsonPercorso = {
        type: "FeatureCollection",
        features: [{
            type: "Feature",
            properties: { "track-length": distanzaAriaKm * 1000 },
            geometry: { type: "LineString", coordinates: [[lonPartenza, latPartenza], [lonArrivo, latArrivo]] },
        }],
    };
    abilitaEsportazioni(true);

    nascondiGraficoAltimetria("Linea diretta: nessun profilo altimetrico (è una distanza in linea d'aria, non un percorso reale).");
    if (elInfoPercorso) elInfoPercorso.textContent = `Linea diretta — ${distanzaAriaKm.toFixed(2)} km — Azimut ${Math.round(azimut)}°. Clic destro sulla freccia gialla → Sposta per cambiare la partenza.`;

    const quotaPartenza = quote ? quote.partenza : null;
    const quotaArrivo = quote ? quote.arrivo : null;
    const diff = (quotaPartenza !== null && quotaArrivo !== null) ? Math.round(quotaArrivo - quotaPartenza) : null;

    aggiornaOverlayPercorso(null, {
        azimut, distanzaAriaKm, lineaDiretta: true,
        quotaPartenza, quotaArrivo,
        dislivelloPositivo: diff !== null ? Math.max(diff, 0) : null,
        dislivelloNegativo: diff !== null ? Math.max(-diff, 0) : null,
    });
}

// Marker della squadra VF: fermo. Si sposta col clic destro → Sposta,
// non trascinandolo: un gesto distratto non deve cambiare la partenza.
function disegnaMarkerPartenza(lat, lon, azimut) {
    if (coordMarkerPartenza) coordMappaLeaflet.removeLayer(coordMarkerPartenza);
    coordMarkerPartenza = L.marker([lat, lon], {
        icon: iconaFrecciaDirezione(COLORE_SQUADRA, azimut),
        zIndexOffset: -100,
        title: "Squadra VF — clic destro per spostare",
    }).addTo(coordMappaLeaflet).bindPopup(popupPuntoPartenza || "Squadra VF");

    coordMarkerPartenza.on("contextmenu", e => apriMenuSposta(e, "Squadra VF", "partenza"));
}

    async function calcolaEDisegnaPercorso(latPartenza, lonPartenza) {
    if (!coordinateTargetCorrenti || !coordMappaLeaflet) return;
    const { lat: latArrivo, lon: lonArrivo } = coordinateTargetCorrenti;
    const profilo = profiloPercorsoAttivo;

    // Il punto di partenza resta in memoria: serve per ricalcolare quando
    // cambia la tipologia o quando la freccia viene trascinata altrove
    ultimoPuntoPartenza = { lat: latPartenza, lon: lonPartenza };
    tokenPercorsoCarta++;

    // Azimut e distanza in linea d'aria: calcolati SUBITO, servono anche
    // per orientare la freccia del marker di partenza
    const azimut = calcolaAzimut(latPartenza, lonPartenza, latArrivo, lonArrivo);
    const distanzaAriaKm = distanzaKmHaversine(latPartenza, lonPartenza, latArrivo, lonArrivo);

    // Le quote partono in parallelo al routing: si aspettano solo alla fine
    const promessaQuote = recuperaQuoteCoppia(latPartenza, lonPartenza, latArrivo, lonArrivo);

    disegnaMarkerPartenza(latPartenza, lonPartenza, azimut);

    if (elInfoPercorso) elInfoPercorso.textContent = "Calcolo percorso in corso…";
    aggiornaOverlayPercorso(null, { azimut, distanzaAriaKm, lineaDiretta: profilo === "linea-diretta" });
    abilitaEsportazioni(false);

    if (profilo === "linea-diretta") {
        const quote = await promessaQuote;
        await disegnaLineaDiretta(latPartenza, lonPartenza, latArrivo, lonArrivo, azimut, distanzaAriaKm, quote);
        return;
    }

    await calcolaPercorsoSoccorso(latPartenza, lonPartenza, latArrivo, lonArrivo, azimut, distanzaAriaKm, promessaQuote, profilo);
    }

    const btnAnnullaPercorso = document.getElementById("btn-coord-annulla-percorso");

    const contenitoreControlliPercorsoAttivo = document.getElementById("coord-mappa-controlli-percorso-attivo");

// Il pulsante si attiva solo quando esiste un target convertito E una
// tipologia di percorso scelta: prima di allora non c'è nulla da calcolare
function aggiornaStatoBottonePercorso() {
    // Lookup diretto: questa funzione gira anche prima che le costanti dei
    // Reparti Volo, più in basso nel file, siano state inizializzate
    const btnHelicottero = document.getElementById("btn-coord-reparti-volo");
    if (btnHelicottero) {
        btnHelicottero.disabled = !coordinateTargetCorrenti;
        btnHelicottero.title = coordinateTargetCorrenti
            ? "Sedi di primo intervento e Reparti Volo più vicini al target"
            : "Converti prima delle coordinate: serve un target";
    }

    const btnTreReparti = document.getElementById("btn-coord-tutti-reparti");
    if (btnTreReparti) {
        btnTreReparti.disabled = repartiMostrati.length === 0;
        btnTreReparti.title = repartiMostrati.length
            ? "Mostra o nasconde sulla mappa i tre reparti calcolati"
            : "Apri prima \"Reparti Volo più vicini\"";
    }

        // Lookup diretto anche qui: la funzione può girare prima delle costanti
    document.querySelectorAll(".btn-coord-profilo-percorso").forEach(b => {
        b.disabled = !coordinateTargetCorrenti;
        const info = b.dataset.info ? b.dataset.info + "\n\n" : "";
        b.title = coordinateTargetCorrenti
            ? info + "Poi clicca sulla mappa la posizione della squadra VF"
            : info + "Converti prima delle coordinate: serve un punto di arrivo";
    });
}

// Dichiarata come function: viene chiamata da azzeraPercorso(), che sta
// più in alto nel file. Annulla segue la modalità: c'è qualcosa da
// annullare solo quando una tipologia è attiva.
function evidenziaProfiloPercorso() {
    document.querySelectorAll(".btn-coord-profilo-percorso").forEach(b => {
        b.classList.toggle("attivo", modalitaPercorsoAttiva && b.dataset.profilo === profiloPercorsoAttivo);
    });
    const btnAnnulla = document.getElementById("btn-coord-annulla-percorso");
    if (btnAnnulla) btnAnnulla.disabled = !modalitaPercorsoAttiva;
    // Mirino sulla carta finché si sta scegliendo (o spostando) la partenza
    aggiornaCursoreMappa();
}

function attivaProfiloPercorso(profilo) {
    if (!coordinateTargetCorrenti) {
        mostraErrore("Converti prima delle coordinate: serve un punto di arrivo per calcolare il percorso.");
        return;
    }
    profiloPercorsoAttivo = profilo;
    modalitaPercorsoAttiva = true;
    // Senza squadra sulla carta il prossimo clic la posa
    puntoInAttesa = ultimoPuntoPartenza ? null : "partenza";
    evidenziaProfiloPercorso();
    if (contenitoreControlliPercorsoAttivo) contenitoreControlliPercorsoAttivo.classList.add("visibile");

    // Squadra già sulla mappa: si cambia solo tipologia, stesso punto
    if (ultimoPuntoPartenza) {
        calcolaEDisegnaPercorso(ultimoPuntoPartenza.lat, ultimoPuntoPartenza.lon);
        return;
    }
    if (elInfoPercorso) elInfoPercorso.textContent =
        `${profilo === "auto" ? titoloMezzo() : ETICHETTE_PROFILO_PERCORSO[profilo]}: clicca sulla mappa la posizione della squadra VF.`;
}

aggiornaStatoBottonePercorso();

document.querySelectorAll(".btn-coord-profilo-percorso").forEach(b => {
    b.addEventListener("click", () => attivaProfiloPercorso(b.dataset.profilo));
});

    if (btnAnnullaPercorso) {
        btnAnnullaPercorso.addEventListener("click", () => azzeraPercorso({ mantieniTipologia: true }));
    }

    function coordinatePercorso(geojson) {
        return (geojson && geojson.features && geojson.features[0]
            && geojson.features[0].geometry && geojson.features[0].geometry.coordinates) || [];
    }

    function costruisciKml(geojson, nomePercorso) {
        const coords = coordinatePercorso(geojson);
        const coordinateTesto = coords.map(c => `${c[0]},${c[1]},${c[2] || 0}`).join(" ");
        const ic = "https://maps.google.com/mapfiles/kml/";
        const punto = (nome, desc, p, icona) => `    <Placemark>
      <name>${nome}</name>
      <description>${desc}</description>
      <Style><IconStyle><Icon><href>${ic}${icona}</href></Icon></IconStyle></Style>
      <Point><coordinates>${Number(p.lon).toFixed(6)},${Number(p.lat).toFixed(6)},0</coordinates></Point>
    </Placemark>`;
        const punti = [];
        if (ultimoPuntoPartenza) punti.push(punto("Squadra VF", "Partenza", ultimoPuntoPartenza, "shapes/firedept.png"));
        if (ultimoPuntoCambio) punti.push(punto("Punto di cambio", "Si lascia il mezzo, si prosegue a piedi", ultimoPuntoCambio, "shapes/hiker.png"));
        ultimeSbarre.forEach((sb, i) => punti.push(punto(`Sbarra ${i + 1}`, `${String(sb.tag || "").replace(/[<>&]/g, "")} - prevedere apertura o chiave`, sb, "shapes/caution.png")));
        // punto di arrivo: il target, anche se la traccia si ferma sulla strada piu' vicina
        if (coordinateTargetCorrenti) punti.push(punto("Arrivo (target)", "Punto di arrivo / target intervento", coordinateTargetCorrenti, "paddle/red-circle.png"));
        return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${nomePercorso}</name>
    <Placemark>
      <name>${nomePercorso}</name>
      <Style><LineStyle><color>ff1E2BAF</color><width>4</width></LineStyle></Style>
      <LineString>
        <tessellate>1</tessellate>
        <coordinates>${coordinateTesto}</coordinates>
      </LineString>
    </Placemark>
${punti.join("\n")}
  </Document>
</kml>`;
    }

    // GPX 1.1: è il formato che digeriscono i GPS da montagna (Garmin), le
    // app di navigazione outdoor e i software di soccorso. A differenza del
    // KML include anche i due waypoint (squadra e target), utili sul campo
    // anche quando la traccia non serve.
    function costruisciGpx(geojson, nomePercorso) {
        const coords = coordinatePercorso(geojson);
        const istante = new Date().toISOString();

        const puntiTraccia = coords.map(c => {
            const quota = (c.length >= 3 && !Number.isNaN(parseFloat(c[2])))
                ? `<ele>${parseFloat(c[2]).toFixed(1)}</ele>`
                : "";
            return `      <trkpt lat="${c[1]}" lon="${c[0]}">${quota}</trkpt>`;
        }).join("\n");

        const waypoint = [];
        if (ultimoPuntoPartenza) {
            waypoint.push(`  <wpt lat="${ultimoPuntoPartenza.lat}" lon="${ultimoPuntoPartenza.lon}">
    <name>Squadra VF</name>
    <sym>Flag, Blue</sym>
  </wpt>`);
        }
        if (ultimoPuntoCambio) {
            waypoint.push(`  <wpt lat="${ultimoPuntoCambio.lat}" lon="${ultimoPuntoCambio.lon}">
    <name>Punto di cambio (si prosegue a piedi)</name>
    <sym>Parking Area</sym>
  </wpt>`);
        }
        ultimeSbarre.forEach((sb, i) => {
            waypoint.push(`  <wpt lat="${sb.lat}" lon="${sb.lon}">
    <name>Sbarra ${i + 1}</name>
    <sym>Danger Area</sym>
  </wpt>`);
        });
        if (coordinateTargetCorrenti) {
            waypoint.push(`  <wpt lat="${coordinateTargetCorrenti.lat}" lon="${coordinateTargetCorrenti.lon}">
    <name>Arrivo (target intervento)</name>
    <sym>Danger Area</sym>
  </wpt>`);
        }

        return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="FireOps VVF" xmlns="http://www.topografix.com/GPX/1/1"
     xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
     xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">
  <metadata>
    <name>${nomePercorso}</name>
    <time>${istante}</time>
  </metadata>
${waypoint.join("\n")}
  <trk>
    <name>${nomePercorso}</name>
    <trkseg>
${puntiTraccia}
    </trkseg>
  </trk>
</gpx>`;
    }

    function scaricaFile(nomeFile, contenuto, tipoMime) {
        const blob = new Blob([contenuto], { type: tipoMime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = nomeFile;
        a.click();
        URL.revokeObjectURL(url);
    }

    // I due formati si abilitano e disabilitano sempre insieme: esiste un
    // percorso esportabile, oppure non esiste per nessuno dei due
    function abilitaEsportazioni(abilitate) {
        [btnScaricaKml, btnScaricaGpx].forEach(btn => { if (btn) btn.disabled = !abilitate; });
    }

    if (btnScaricaKml) {
        btnScaricaKml.addEventListener("click", () => {
            if (!ultimoGeojsonPercorso) return;
            scaricaFile(
                "percorso-fireops.kml",
                costruisciKml(ultimoGeojsonPercorso, "Percorso FireOps VVF"),
                "application/vnd.google-earth.kml+xml"
            );
        });
    }

    if (btnScaricaGpx) {
        btnScaricaGpx.addEventListener("click", () => {
            if (!ultimoGeojsonPercorso) return;
            scaricaFile(
                "percorso-fireops.gpx",
                costruisciGpx(ultimoGeojsonPercorso, "Percorso FireOps VVF"),
                "application/gpx+xml"
            );
        });
    }

    abilitaEsportazioni(false);

    // ==========================================================
    // STIMA DEI TEMPI DI PERCORRENZA
    //
    // Il total-time di BRouter nasce da un modello fisico pensato per la
    // bici: sui profili a piedi dà tempi poco credibili. Qui:
    //  - a piedi: DIN 33466 (club alpini DAV/SAC)
    //  - col mezzo: tratto per tratto, velocità costanti del camion VVF per tipo di strada
    // I fattori sono moltiplicatori da tarare sull'esperienza della Sala:
    // 1.0 = escursionista allenato senza carico / auto civile senza traffico.
    // ==========================================================
    const FATTORE_TEMPO_PIEDI = 1.0;
    const FATTORE_TEMPO_AUTO = 1.0;
    const SOGLIA_ISTERESI_QUOTA_M = 5;

    // Le quote SRTM oscillano di qualche metro anche in piano: sommate
    // punto per punto diventano centinaia di metri di "salita" che non
    // esistono. Si conta un dislivello solo quando supera la soglia
    // rispetto all'ultima quota registrata.
    function dislivelliFiltrati(quote, soglia = SOGLIA_ISTERESI_QUOTA_M) {
        let salita = 0, discesa = 0;
        let riferimento = null;
        quote.forEach(q => {
            if (typeof q !== "number" || Number.isNaN(q)) return;
            if (riferimento === null) { riferimento = q; return; }
            const diff = q - riferimento;
            if (diff >= soglia) { salita += diff; riferimento = q; }
            else if (diff <= -soglia) { discesa -= diff; riferimento = q; }
        });
        return { salita, discesa };
    }

    // DIN 33466 (DAV), ripiego quando la traccia non ha le quote:
    // 4 km/h in piano, 300 m/h in salita, 500 m/h in discesa.
    // Il tempo è il maggiore fra orizzontale e verticale più metà del minore.
    function tempoPiediMin(distanzaKm, salitaM, discesaM) {
        if (!(distanzaKm > 0)) return null;
        const oreOrizzontali = distanzaKm / 4;
        const oreVerticali = (salitaM || 0) / 300 + (discesaM || 0) / 500;
        const ore = Math.max(oreOrizzontali, oreVerticali) + Math.min(oreOrizzontali, oreVerticali) / 2;
        return Math.round(ore * 60 * FATTORE_TEMPO_PIEDI);
    }

    // Modello Sentieri Svizzeri, adottato dal CAI (Quaderno di
    // escursionismo n. 1, p. 51) e usato per i tempi della segnaletica:
    // minuti per km orizzontale in funzione della pendenza, valido fra
    // -40% e +40%. Variabile: pendenza in % divisa per 10.
    // Verifica sui valori pubblicati: piano 14,3 min/km, +10% 20,0, +30% 48,8.
    const COEFF_SENTIERI_SVIZZERI = [
        14.271, 3.6991, 2.5922, -1.4384, 0.32105, 0.81542,
        -0.090261, -0.20757, 0.010192, 0.028588, -0.00057466, -0.0021842,
        1.5176e-5, 8.6894e-5, -1.3584e-7, -1.4026e-6,
    ];

    function minutiPerKmCAI(pendenzaPercento) {
        const x = Math.max(-40, Math.min(40, pendenzaPercento)) / 10;
        return COEFF_SENTIERI_SVIZZERI.reduce((t, c, i) => t + c * Math.pow(x, i), 0);
    }

    // La pendenza si misura su tratti di almeno 100 m: punto per punto le
    // quote SRTM oscillano di qualche metro, e su segmenti di 10 m quel
    // rumore diventerebbe una pendenza del 30% che non esiste
    const PASSO_PENDENZA_M = 100;

    function tempoPiediCAIMin(coordinate) {
        const punti = coordinate.filter(c => c.length >= 3 && !Number.isNaN(parseFloat(c[2])));
        if (punti.length < 2) return null;

        let minuti = 0, tratto = 0;
        let quotaInizio = parseFloat(punti[0][2]);
        for (let i = 1; i < punti.length; i++) {
            tratto += distanzaKmHaversine(punti[i - 1][1], punti[i - 1][0], punti[i][1], punti[i][0]) * 1000;
            const ultimo = i === punti.length - 1;
            if (tratto >= PASSO_PENDENZA_M || ultimo) {
                if (tratto > 0) {
                    const quota = parseFloat(punti[i][2]);
                    minuti += (tratto / 1000) * minutiPerKmCAI((quota - quotaInizio) / tratto * 100);
                    quotaInizio = quota;
                }
                tratto = 0;
            }
        }
        return Math.round(minuti * FATTORE_TEMPO_PIEDI);
    }

    // Velocità del MEZZO VVF in soccorso: COSTANTI per tipo di strada, le
    // stesse del calcolo delle zone di competenza (db/competenze/config.json,
    // voce "velocita"; script/profilo_camion.py). I limiti segnati non le
    // abbassano. Le piste forestali, che OSRM non percorre e BRouter sì,
    // restano a velocità per grado del fondo.
    const VELOCITA_MEZZO_PREDEFINITE = { ordinaria: 60, autostrada: 90, superstrada: 90, svincolo: 60 };
    let velocitaMezzo = { ...VELOCITA_MEZZO_PREDEFINITE };
    const VELOCITA_STERRATO_KMH = { grade1: 25, grade2: 20, grade3: 15, grade4: 10, grade5: 8 };
    const VELOCITA_PISTA_KMH = 15;

    // Un solo posto dove cambiare le velocità: il config delle competenze
    FireOps.caricaJson("/FireOps/db/competenze/config.json").then(cfg => {
        const v = cfg && cfg.velocita;
        if (!v) return;
        Object.keys(VELOCITA_MEZZO_PREDEFINITE).forEach(k => {
            const n = parseFloat(v[k]);
            if (n > 0) velocitaMezzo[k] = n;
        });
    }).catch(err => console.warn("Velocità mezzo: config competenze non letto, uso i valori predefiniti", err));

    function velocitaTratto(tagTesto) {
        const tag = {};
        tagTesto.split(/\s+/).forEach(coppia => {
            const i = coppia.indexOf("=");
            if (i > 0) tag[coppia.slice(0, i)] = coppia.slice(i + 1);
        });
        const hw = tag.highway || "";
        if (hw === "track") return VELOCITA_STERRATO_KMH[tag.tracktype] || VELOCITA_PISTA_KMH;
        if (hw === "motorway") return velocitaMezzo.autostrada;
        if (hw === "trunk") return velocitaMezzo.superstrada;
        if (hw === "motorway_link" || hw === "trunk_link") return velocitaMezzo.svincolo;
        return velocitaMezzo.ordinaria;
    }

    // BRouter mette nella risposta una tabella "messages": prima riga
    // l'intestazione, poi un tratto per riga con distanza e tag della via.
    // Le colonne si cercano per nome, non per posizione.
    function tempoAutoMin(proprieta) {
        const m = proprieta && proprieta.messages;
        if (!Array.isArray(m) || m.length < 2) return null;
        const testa = m[0];
        const iDist = testa.indexOf("Distance");
        const iTag = testa.indexOf("WayTags");
        if (iDist < 0 || iTag < 0) return null;

        let secondi = 0;
        m.slice(1).forEach(riga => {
            const metri = parseFloat(riga[iDist]);
            if (!(metri > 0)) return;
            secondi += metri / (velocitaTratto(String(riga[iTag] || "")) / 3.6);
        });
        return secondi > 0 ? Math.round((secondi / 60) * FATTORE_TEMPO_AUTO) : null;
    }

    function testoDurata(minuti) {
        if (minuti === null || minuti === undefined) return "";
        return minuti >= 60 ? `${Math.floor(minuti / 60)} h ${String(minuti % 60).padStart(2, "0")} min` : `${minuti} min`;
    }

        // ==========================================================
    // PERCORSO DI SOCCORSO: mezzo fin dove arriva, poi a piedi
    //
    // Il tratto col mezzo usa un profilo BRouter scritto qui e caricato
    // sul server al primo uso: un'auto che ignora i divieti di accesso
    // e passa sbarre e cancelli. BRouter aggancia l'arrivo all'ultimo
    // punto raggiungibile dal mezzo: quello è il punto di cambio, e da
    // lì si calcola il tratto a piedi fino al target.
    // ==========================================================
    const PROFILO_PIEDI_BROUTER = "hiking-mountain";   // "trekking" è un profilo da bici
    const PROFILO_AUTO_RISERVA = "car-fast";
    const SOGLIA_TRATTO_PIEDI_M = 30;      // sotto: il mezzo arriva sul target
    const TEMPO_SBARRA_MIN = 1;            // apertura di una sbarra/cancello
    const TEMPO_CAMBIO_MEZZO_MIN = 0;      // scesa dal mezzo e preparazione: da tarare
    const CHIAVE_STORAGE_PROFILO_SOCCORSO = "fireops_brouter_profilo_soccorso";

    const PROFILO_SOCCORSO_BROUTER = `
# FireOps VVF - profilo "soccorso" per mezzi VF.
# Come un'auto, ma ignora i divieti di accesso, passa sbarre e
# cancelli con una piccola penalita' e percorre le piste forestali.
# Restano escluse le vie che un mezzo fisicamente non percorre.

---context:global
assign validForCars        = true
assign processUnusedTags   = true
assign turnInstructionMode = 1

---context:way
assign isoneway   = or oneway=yes junction=roundabout
assign contromano = and isoneway reversedirection=yes

assign costobase =
       switch highway=motorway|trunk                 1
       switch highway=motorway_link|trunk_link       1.3
       switch highway=primary|primary_link           1.2
       switch highway=secondary|secondary_link       1.3
       switch highway=tertiary|tertiary_link         1.4
       switch highway=unclassified|road              1.6
       switch highway=residential|living_street      1.8
       switch highway=service                        2.2
       switch highway=pedestrian                     4
       switch highway=track
              switch tracktype=grade1 2.5
              switch tracktype=grade2 3.5
              switch tracktype=grade3 5
              switch tracktype=grade4 8
              switch tracktype=grade5 12
              4
       10000

assign costfactor  = switch contromano 10000 costobase
assign turncost    = 90
assign initialcost = 0

---context:node
assign initialcost =
       switch barrier=bollard|block|stile|cycle_barrier|kissing_gate|turnstile 1000000
       switch barrier=gate|lift_gate|swing_gate|chain 300
       0
`;

    // Il profilo si carica una volta per sessione; l'id restituito dal
    // server si riusa finché il server lo tiene in memoria
    async function idProfiloSoccorso(rinnova = false) {
        if (!rinnova) {
            try {
                const salvato = sessionStorage.getItem(CHIAVE_STORAGE_PROFILO_SOCCORSO);
                if (salvato) return salvato;
            } catch (err) {}
        }
        const risposta = await fetch("https://brouter.de/brouter/profile", {
            method: "POST",
            body: PROFILO_SOCCORSO_BROUTER,
        });
        if (!risposta.ok) throw new Error("Caricamento profilo: HTTP " + risposta.status);
        const dati = await risposta.json();
        if (!dati.profileid) throw new Error("Profilo rifiutato: " + (dati.error || "motivo non indicato"));
        try { sessionStorage.setItem(CHIAVE_STORAGE_PROFILO_SOCCORSO, dati.profileid); } catch (err) {}
        return dati.profileid;
    }

    // brouter.de è un server pubblico gratuito: con troppe richieste insieme
    // (le Sedi di primo intervento ne fanno parecchie) risponde con errori di
    // sovraccarico. Quindi: al massimo 2 richieste alla volta da tutta la
    // pagina, e nuovi tentativi con attesa crescente sugli errori
    // temporanei. Gli errori "veri" (punto fuori dalla rete, nessun
    // percorso) non si ritentano.
    const BROUTER_MAX_CONTEMPORANEE = 2;
    const BROUTER_ATTESE_MS = [1200, 3000];      // due nuovi tentativi
    let brouterAttive = 0;
    const brouterInCoda = [];
    let ultimoErroreBRouter = "";

    async function turnoBRouter() {
        if (brouterAttive < BROUTER_MAX_CONTEMPORANEE) { brouterAttive++; return; }
        await new Promise(r => brouterInCoda.push(r));   // il posto lo passa chi finisce
    }
    function fineTurnoBRouter() {
        const prossimo = brouterInCoda.shift();
        if (prossimo) prossimo(); else brouterAttive--;
    }
    const erroreDefinitivo = msg => /not mapped|no track|island|out of range|target.*not|from-position|to-position/i.test(msg);

    // Stessa richiesta, stessa risposta: l'elenco Sedi di primo intervento,
    // il clic sulla sede e il cambio di partenza riusano i percorsi già
    // calcolati invece di richiederli a BRouter (ultimi 80)
    const cacheBRouter = new Map();
    function richiestaBRouter(lonlats, profilo, nogos) {
        const url = `https://brouter.de/brouter?lonlats=${lonlats}&profile=${encodeURIComponent(profilo)}&alternativeidx=0&format=geojson`
            + (nogos && nogos.length ? "&nogos=" + nogos.map(n => `${n.lon.toFixed(6)},${n.lat.toFixed(6)},${Math.round(n.r)}`).join("|") : "");
        if (cacheBRouter.has(url)) return cacheBRouter.get(url);
        const p = richiestaBRouterRete(url);
        cacheBRouter.set(url, p);
        p.catch(() => cacheBRouter.delete(url));   // gli errori non restano in memoria
        if (cacheBRouter.size > 80) cacheBRouter.delete(cacheBRouter.keys().next().value);
        return p;
    }
    async function richiestaBRouterRete(url) {
        for (let tentativo = 0; ; tentativo++) {
            await turnoBRouter();
            let errore;
            try {
                const risposta = await fetch(url);
                const testo = await risposta.text();
                if (risposta.ok) {
                    try { return JSON.parse(testo); }
                    catch (e) { errore = new Error("risposta non valida: " + testo.slice(0, 120)); }
                } else {
                    errore = new Error((testo || "").trim().slice(0, 200) || "HTTP " + risposta.status);
                }
            } catch (e) {
                errore = new Error("server non raggiungibile (" + e.message + ")");
            } finally {
                fineTurnoBRouter();
            }
            ultimoErroreBRouter = errore.message;
            if (erroreDefinitivo(errore.message) || tentativo >= BROUTER_ATTESE_MS.length) throw errore;
            console.warn(`BRouter: ${errore.message} — nuovo tentativo fra ${BROUTER_ATTESE_MS[tentativo]} ms`);
            await new Promise(r => setTimeout(r, BROUTER_ATTESE_MS[tentativo]));
        }
    }

    // Prima il profilo soccorso (con un secondo tentativo a profilo
    // ricaricato, se il server l'ha dimenticato); poi, come ripiego,
    // l'auto civile, che rispetta sbarre e divieti
    async function percorsoAutoSoccorso(lonlats, nogos) {
        for (const rinnova of [false, true]) {
            try {
                const id = await idProfiloSoccorso(rinnova);
                return { geojson: await richiestaBRouter(lonlats, id, nogos), profiloSoccorso: true };
            } catch (err) {
                console.warn("Profilo soccorso non utilizzabile:", err.message);
            }
        }
        return { geojson: await richiestaBRouter(lonlats, PROFILO_AUTO_RISERVA, nogos), profiloSoccorso: false };
    }

    /* Aggancio per il controllo camion (sottopassi, altezza, larghezza): lo fornisce
       percorso-camion-bis.js, caricato da index.html e da index-bis.html. Se manca,
       window.FireOps.PercorsoCamion non esiste e il percorso resta quello di sempre. */
    const camion = () => (window.FireOps && window.FireOps.PercorsoCamion) || null;

    // Mezzo dell'elenco a comparsa: "camion" (controllo sottopassi e misure)
    // o "autovettura" (nessun limite di altezza/larghezza). "Soccorso" usa
    // sempre il camion.
    let veicoloScelto = "camion";
    const titoloMezzo = () => (veicoloScelto === "camion" ? "🚒 Camion" : "🚗 Autovettura");

    // Sbarre e cancelli attraversati, dalla tabella "messages" di BRouter
    // (coordinate in milionesimi di grado)
    function sbarreDalPercorso(proprieta) {
        const m = proprieta && proprieta.messages;
        if (!Array.isArray(m) || m.length < 2) return [];
        const t = m[0];
        const iLon = t.indexOf("Longitude"), iLat = t.indexOf("Latitude"), iNodo = t.indexOf("NodeTags");
        if (iLon < 0 || iLat < 0 || iNodo < 0) return [];
        return m.slice(1)
            .filter(r => /barrier=/.test(String(r[iNodo] || "")))
            .map(r => ({
                lon: parseFloat(r[iLon]) / 1e6,
                lat: parseFloat(r[iLat]) / 1e6,
                tag: (String(r[iNodo]).match(/barrier=\S+/) || [""])[0],
            }));
    }

    function iconaPuntoCambio() {
        return L.divIcon({
            className: "",
            html: `<div style="width:24px;height:24px;border-radius:50%;background:#fff;border:2px solid ${COLORE_PERCORSO};display:flex;align-items:center;justify-content:center;font-size:13px;box-shadow:0 0 6px rgba(0,0,0,.6);">🥾</div>`,
            iconSize: [24, 24],
            iconAnchor: [12, 12],
        });
    }

    function iconaSbarra() {
        return L.divIcon({
            className: "",
            html: `<div style="width:22px;height:8px;background:repeating-linear-gradient(45deg,#AF2B1E 0 5px,#fff 5px 10px);border:1px solid #121212;border-radius:2px;box-shadow:0 0 4px rgba(0,0,0,.6);"></div>`,
            iconSize: [22, 8],
            iconAnchor: [11, 4],
        });
    }

    function popupPuntoCambio(p, descrizione) {
        const coppia = formattaDD(p.lat, p.lon);
        return `<strong>${descrizione.titolo}</strong><br>${descrizione.testo}<br>`
            + `<span class="cliccabile-copia" data-copia="${coppia}" title="Clicca per copiare">${coppia}</span>`;
    }

    const TITOLI_MODALITA = {
        soccorso: "🚒 Percorso di soccorso",
        auto: "🚒 Solo mezzo",
        piedi: "🥾 Solo piedi",
    };

    // Un solo motore per tre modalità: "soccorso" fa mezzo + piedi,
    // "auto" solo il mezzo, "piedi" solo a piedi dalla squadra
    // Calcolo puro, senza disegnare: lo usano sia il percorso sulla carta sia
    // l'elenco delle Sedi di primo intervento, così i tempi sono identici.
    // Tratto col mezzo da P ad A, con il controllo camion (sottopassi) della modalità test
    async function trattoMezzoGrezzo(latP, lonP, latA, lonA) {
        try {
            return await percorsoAutoSoccorso(`${lonP},${latP}|${lonA},${latA}`);
        } catch (err) {
            console.warn("Tratto col mezzo non calcolabile:", err);
            return null;
        }
    }
    async function trattoMezzo(latP, lonP, latA, lonA, usaCamion = true) {
        const auto = await trattoMezzoGrezzo(latP, lonP, latA, lonA);
        if (!auto) return { auto: null, controlloCamion: null };
        return usaCamion ? controllaCamionSulTratto(auto, latP, lonP, latA, lonA) : { auto, controlloCamion: null };
    }
    // Ostacoli per il camion lungo il tratto; quelli che il mezzo non passa
    // (altezza/larghezza) si evitano ricalcolando con zone vietate (nogos)
    async function controllaCamionSulTratto(auto, latP, lonP, latA, lonA) {
        let controlloCamion = null;
        if (camion()) {
            try {
                const ris = await camion().controlla(coordinatePercorso(auto.geojson), async nogos =>
                    percorsoAutoSoccorso(`${lonP},${latP}|${lonA},${latA}`, nogos));
                if (ris) { controlloCamion = ris; if (ris.auto) auto = ris.auto; }
            } catch (err) { console.warn("Controllo camion non riuscito:", err); }
        }
        return { auto, controlloCamion };
    }

    function fineDelTratto(auto, latP, lonP) {
        const c = auto ? coordinatePercorso(auto.geojson) : [];
        return c.length ? { lat: c[c.length - 1][1], lon: c[c.length - 1][0] } : { lat: latP, lon: lonP };
    }

    async function trattoPiedi(latA, lonA, latT, lonT) {
        try {
            return await richiestaBRouter(`${lonA},${latA}|${lonT},${latT}`, PROFILO_PIEDI_BROUTER);
        } catch (err) {
            console.warn("Tratto a piedi non calcolabile:", err);
            return null;
        }
    }

    // Minuti del mezzo (sbarre comprese) e a piedi, come nel riquadro
    function minutiMezzo(auto) {
        if (!auto) return 0;
        const prop = (auto.geojson.features && auto.geojson.features[0].properties) || {};
        let m = tempoAutoMin(prop);
        if (m === null) { const sec = parseFloat(prop["total-time"]); m = Number.isNaN(sec) ? 0 : Math.round(sec / 60); }
        return m + (auto.profiloSoccorso ? sbarreDalPercorso(prop).length * TEMPO_SBARRA_MIN : 0);
    }
    function minutiPiedi(g) {
        const c = g ? coordinatePercorso(g) : [];
        if (!c.length) return 0;
        const km = (parseFloat(((g.features && g.features[0].properties) || {})["track-length"]) || 0) / 1000;
        const d = dislivelliFiltrati(c.map(x => parseFloat(x[2])));
        return tempoPiediCAIMin(c) ?? tempoPiediMin(km, d.salita, d.discesa) ?? 0;
    }
    const lunghezzaM = g => (g ? parseFloat(((g.features && g.features[0].properties) || {})["track-length"]) || 0 : 0);

    // Il tratto a piedi corre ancora su strada asfaltata? Allora il mezzo può
    // andare più avanti. Dalla tabella "messages" del percorso a piedi si
    // prendono i punti in cui finisce un tratto percorribile dal mezzo:
    // strade (non sentieri, scale, pedonali) senza fondo sterrato, o piste
    // con fondo duro (grade1 o asfalto). Coordinate in milionesimi di grado.
    const STRADE_MEZZO = new Set(["motorway", "motorway_link", "trunk", "trunk_link", "primary", "primary_link",
        "secondary", "secondary_link", "tertiary", "tertiary_link", "unclassified", "residential",
        "living_street", "service", "road"]);
    const FONDI_STERRATI = /^(unpaved|gravel|fine_gravel|dirt|earth|ground|grass|mud|sand|compacted|pebblestone|rock|woodchips)$/;
    const FONDI_DURI = /^(asphalt|paved|concrete|concrete:plates|paving_stones|sett|cobblestone)$/;

    function trattoPercorribileDalMezzo(tagTesto) {
        const tag = {};
        String(tagTesto || "").split(/\s+/).forEach(c => { const k = c.indexOf("="); if (k > 0) tag[c.slice(0, k)] = c.slice(k + 1); });
        if (STRADE_MEZZO.has(tag.highway)) return !FONDI_STERRATI.test(tag.surface || "");
        if (tag.highway === "track") return tag.tracktype === "grade1" || FONDI_DURI.test(tag.surface || "");
        return false;
    }

    function puntiAvanzamentoMezzo(g) {
        const prop = g && g.features && g.features[0] && g.features[0].properties;
        const m = prop && prop.messages;
        if (!Array.isArray(m) || m.length < 2) return [];
        const t = m[0];
        const iLon = t.indexOf("Longitude"), iLat = t.indexOf("Latitude"), iTag = t.indexOf("WayTags");
        if (iLon < 0 || iLat < 0 || iTag < 0) return [];
        const righe = m.slice(1).map(r => ({
            lon: parseFloat(r[iLon]) / 1e6, lat: parseFloat(r[iLat]) / 1e6, ok: trattoPercorribileDalMezzo(r[iTag]),
        })).filter(r => Number.isFinite(r.lat) && Number.isFinite(r.lon));
        const punti = [];
        // il più lontano: l'ultimo punto su strada prima del tratto finale a piedi
        for (let k = righe.length - 1; k >= 0; k--) if (righe[k].ok) { punti.push(righe[k]); break; }
        // ripiego: la fine della strada percorsa subito dopo il punto di cambio
        let k = 0;
        while (k < righe.length && righe[k].ok) k++;
        if (k > 0 && !punti.some(p => p === righe[k - 1])) punti.push(righe[k - 1]);
        return punti;
    }

    // Calcolo puro, senza disegnare: lo usano sia il percorso sulla carta sia
    // l'elenco delle Sedi di primo intervento, così i tempi sono identici.
    async function calcolaTrattiSoccorso(latP, lonP, latT, lonT, modalita = "soccorso", anteprima = null) {
        const conMezzo = modalita !== "piedi";
        const conPiedi = modalita !== "auto";

        // 1 — Col mezzo, verso il target
        //     Per fare prima, il controllo camion (Overpass) e il tratto a
        //     piedi dalla fine del percorso grezzo partono insieme; il tratto
        //     a piedi si rifà solo se il camion ha dovuto cambiare strada.
        const usaCamion = modalita === "soccorso" || veicoloScelto === "camion";
        const grezzo = conMezzo ? await trattoMezzoGrezzo(latP, lonP, latT, lonT) : null;
        // Percorso rapido (solo mezzo) subito sulla carta, mentre si completa il resto
        if (grezzo && anteprima) { try { anteprima(grezzo); } catch (err) { console.warn("Anteprima percorso:", err); } }
        const fineGrezza = fineDelTratto(grezzo, latP, lonP);
        const restoGrezzo = distanzaKmHaversine(fineGrezza.lat, fineGrezza.lon, latT, lonT) * 1000;
        const [esitoMezzo, piediGrezzi] = await Promise.all([
            (grezzo && usaCamion) ? controllaCamionSulTratto(grezzo, latP, lonP, latT, lonT) : { auto: grezzo, controlloCamion: null },
            (conPiedi && restoGrezzo > SOGLIA_TRATTO_PIEDI_M) ? trattoPiedi(fineGrezza.lat, fineGrezza.lon, latT, lonT) : null,
        ]);
        let { auto, controlloCamion } = esitoMezzo;
        let avanzato = false;   // il mezzo è andato oltre il primo punto di cambio (step 3)
        let fineAuto = fineDelTratto(auto, latP, lonP);
        let restanteM = distanzaKmHaversine(fineAuto.lat, fineAuto.lon, latT, lonT) * 1000;

        // 2 — A piedi: dal punto di cambio, o dalla squadra in "solo piedi"
        const stessaFine = distanzaKmHaversine(fineAuto.lat, fineAuto.lon, fineGrezza.lat, fineGrezza.lon) * 1000 < 5;
        let gPiedi = (conPiedi && restanteM > SOGLIA_TRATTO_PIEDI_M)
            ? (stessaFine && piediGrezzi ? piediGrezzi : await trattoPiedi(fineAuto.lat, fineAuto.lon, latT, lonT))
            : null;

        // 3 — Se il tratto a piedi passa ancora su strada asfaltata, il mezzo
        //     prosegue fin lì: BRouter ferma il mezzo nel punto di strada più
        //     vicino al target in linea d'aria, che non è sempre il più avanti
        //     lungo il cammino. Si accetta solo se a piedi resta meno strada
        //     e il tempo totale non peggiora.
        //     I punti candidati si provano insieme e senza controllo camion;
        //     il controllo si fa una volta sola, sul percorso scelto.
        if (modalita === "soccorso" && auto && gPiedi) {
            const totalePrima = minutiMezzo(auto) + minutiPiedi(gPiedi);
            const punti = puntiAvanzamentoMezzo(gPiedi)
                .filter(p => distanzaKmHaversine(p.lat, p.lon, fineAuto.lat, fineAuto.lon) * 1000 >= SOGLIA_TRATTO_PIEDI_M);
            const prove = await Promise.all(punti.map(async punto => {
                const nuovoAuto = await trattoMezzoGrezzo(latP, lonP, punto.lat, punto.lon);
                if (!nuovoAuto) return null;
                const nuovaFine = fineDelTratto(nuovoAuto, latP, lonP);
                const nuovoResto = distanzaKmHaversine(nuovaFine.lat, nuovaFine.lon, latT, lonT) * 1000;
                const nuoviPiedi = nuovoResto > SOGLIA_TRATTO_PIEDI_M ? await trattoPiedi(nuovaFine.lat, nuovaFine.lon, latT, lonT) : null;
                if (nuovoResto > SOGLIA_TRATTO_PIEDI_M && !nuoviPiedi) return null;
                return { punto, nuovoAuto, nuovaFine, nuovoResto, nuoviPiedi };
            }));
            const scelta = prove.find(x => x && lunghezzaM(x.nuoviPiedi) < lunghezzaM(gPiedi)
                && minutiMezzo(x.nuovoAuto) + minutiPiedi(x.nuoviPiedi) <= totalePrima);
            if (scelta) {
                const chk = usaCamion
                    ? await controllaCamionSulTratto(scelta.nuovoAuto, latP, lonP, scelta.punto.lat, scelta.punto.lon)
                    : { auto: scelta.nuovoAuto, controlloCamion: null };
                auto = chk.auto; controlloCamion = chk.controlloCamion; avanzato = true;
                fineAuto = fineDelTratto(auto, latP, lonP);
                restanteM = distanzaKmHaversine(fineAuto.lat, fineAuto.lon, latT, lonT) * 1000;
                gPiedi = distanzaKmHaversine(fineAuto.lat, fineAuto.lon, scelta.nuovaFine.lat, scelta.nuovaFine.lon) * 1000 < 5
                    ? scelta.nuoviPiedi
                    : (restanteM > SOGLIA_TRATTO_PIEDI_M ? await trattoPiedi(fineAuto.lat, fineAuto.lon, latT, lonT) : null);
            }
        }

        const coordAuto = auto ? coordinatePercorso(auto.geojson) : [];
        const propAuto = (auto && auto.geojson.features && auto.geojson.features[0].properties) || {};
        const coordPiedi = gPiedi ? coordinatePercorso(gPiedi) : [];
        const propPiedi = (gPiedi && gPiedi.features && gPiedi.features[0].properties) || {};

        const haCambio = coordAuto.length > 0 && coordPiedi.length > 0;
        const fermoPrima = modalita === "auto" && coordAuto.length > 0 && restanteM > SOGLIA_TRATTO_PIEDI_M;
        const sbarre = (auto && auto.profiloSoccorso) ? sbarreDalPercorso(propAuto) : [];

        // Misure e tempi
        const kmAuto = (parseFloat(propAuto["track-length"]) || 0) / 1000;
        const kmPiedi = (parseFloat(propPiedi["track-length"]) || 0) / 1000;
        let minAuto = 0;
        if (coordAuto.length) {
            minAuto = tempoAutoMin(propAuto);
            if (minAuto === null) {
                const sec = parseFloat(propAuto["total-time"]);
                minAuto = Number.isNaN(sec) ? 0 : Math.round(sec / 60);
            }
            minAuto += sbarre.length * TEMPO_SBARRA_MIN;
        }
        const dislPiedi = dislivelliFiltrati(coordPiedi.map(c => parseFloat(c[2])));
        // Modello CAI sulla traccia con le quote; la DIN 33466 resta come
        // ripiego se BRouter non ha restituito le quote
        const minPiedi = coordPiedi.length
            ? (tempoPiediCAIMin(coordPiedi) ?? tempoPiediMin(kmPiedi, dislPiedi.salita, dislPiedi.discesa) ?? 0)
            : 0;
        const minTotale = minAuto + minPiedi + (haCambio ? TEMPO_CAMBIO_MEZZO_MIN : 0);

        return {
            conMezzo, auto, controlloCamion, avanzato, coordAuto, propAuto, fineAuto, restanteM,
            coordPiedi, propPiedi, haCambio, fermoPrima, sbarre,
            kmAuto, kmPiedi, minAuto, minPiedi, minTotale,
        };
    }

    // Minuti di uscita della sede da cui parte il percorso. Lo imposta chi
    // traccia il percorso da una sede, con le coordinate della sede: vale
    // finché la partenza resta lì (anche cambiando tipologia di percorso);
    // da qualsiasi altro punto la squadra è già fuori e l'uscita è 0.
    let uscitaPartenza = null;   // { lat, lon, minuti } oppure null

    // Tempo che l'elenco Sedi di primo intervento ha dato per la sede da cui
    // si traccia il percorso: se la carta (che controlla anche i sottopassi
    // del camion) trova un tempo diverso, il riquadro lo segnala
    let tempoAttesoDaElenco = null;   // { lat, lon, minuti } oppure null

    // Anteprima: il tratto col mezzo appena BRouter risponde, tratteggiato,
    // con tempo e km; il percorso completo (controllo camion, tratto a piedi,
    // avanzamento del mezzo) lo sostituisce appena pronto.
    let layerAnteprimaPercorso = null;
    function disegnaAnteprimaPercorso(grezzo, latP, lonP, latT, lonT, modalita, token) {
        if (token !== tokenPercorsoCarta || !coordMappaLeaflet) return;
        const coord = coordinatePercorso(grezzo.geojson);
        if (!coord.length) return;
        if (layerAnteprimaPercorso) coordMappaLeaflet.removeLayer(layerAnteprimaPercorso);
        if (coordLineaPercorso) { coordMappaLeaflet.removeLayer(coordLineaPercorso); coordLineaPercorso = null; }
        const ll = coord.map(c => [c[1], c[0]]);
        layerAnteprimaPercorso = L.layerGroup([
            L.polyline(ll, { color: "#ffffff", weight: 7, opacity: 0.6 }),
            L.polyline(ll, { color: COLORE_SQUADRA, weight: 4, opacity: 0.95, dashArray: "10 8" }),
        ]).addTo(coordMappaLeaflet);
        coordMappaLeaflet.fitBounds(L.latLngBounds(ll.concat([[latT, lonT]])), { padding: [30, 30] });
        const km = (lunghezzaM(grezzo.geojson) / 1000).toFixed(1);
        aggiornaOverlayPercorso(null, {
            titolo: "⚡ Percorso rapido (solo mezzo)",
            azimut: calcolaAzimut(latP, lonP, latT, lonT),
            distanzaAriaKm: distanzaKmHaversine(latP, lonP, latT, lonT),
            distanzaKm: parseFloat(km),
            tempoMin: minutiMezzo(grezzo),
            avviso: modalita === "soccorso"
                ? "⏳ Percorso di soccorso in calcolo (sottopassi, tratto a piedi)…"
                : "⏳ Verifica sottopassi in corso…",
        });
    }

    async function calcolaPercorsoSoccorso(latP, lonP, latT, lonT, azimut, distanzaAriaKm, promessaQuote, modalita = "soccorso") {
        ultimoErroreBRouter = "";
        const uscita = (uscitaPartenza && Math.abs(uscitaPartenza.lat - latP) < 1e-7
            && Math.abs(uscitaPartenza.lon - lonP) < 1e-7) ? uscitaPartenza : null;
        const mioToken = tokenPercorsoCarta;
        const r = await calcolaTrattiSoccorso(latP, lonP, latT, lonT, modalita,
            modalita === "piedi" ? null : (grezzo) => disegnaAnteprimaPercorso(grezzo, latP, lonP, latT, lonT, modalita, mioToken));
        if (mioToken !== tokenPercorsoCarta) return;   // nel frattempo è stata scelta un'altra partenza
        if (layerAnteprimaPercorso && coordMappaLeaflet) { coordMappaLeaflet.removeLayer(layerAnteprimaPercorso); layerAnteprimaPercorso = null; }
        const { conMezzo, auto, controlloCamion, coordAuto, fineAuto, restanteM, coordPiedi,
                haCambio, fermoPrima, sbarre, kmAuto, kmPiedi, minAuto, minPiedi } = r;

        const quote = await promessaQuote;
        if (mioToken !== tokenPercorsoCarta) return;
        if (!coordAuto.length && !coordPiedi.length) {
            ultimoGeojsonPercorso = null;
            aggiornaOverlayPercorso(null, {
                titolo: modalita === "auto" ? titoloMezzo() : TITOLI_MODALITA[modalita],
                azimut, distanzaAriaKm, quotaPartenza: quote.partenza, quotaArrivo: quote.arrivo,
                avviso: "⚠️ Percorso non calcolabile" + (ultimoErroreBRouter
                    ? `. BRouter: ${testoSicuro(ultimoErroreBRouter)}`
                    : ": BRouter non raggiungibile o punti fuori dalla rete viaria."),
            });
            nascondiGraficoAltimetria("Percorso non calcolato: nessun dato altimetrico disponibile.");
            return;
        }

        ultimoPuntoCambio = (haCambio || fermoPrima) ? fineAuto : null;
        ultimeSbarre = sbarre;

        // Disegno: mezzo pieno, piedi puntinato, cambio e sbarre segnati
        const aLatLng = c => [c[1], c[0]];
        const gruppo = L.featureGroup();
        if (coordAuto.length) {
            L.polyline(coordAuto.map(aLatLng), { color: COLORE_PERCORSO, weight: 5, opacity: 0.85 }).addTo(gruppo);
        }
        if (coordPiedi.length) {
            L.polyline(coordPiedi.map(aLatLng), { color: COLORE_PERCORSO, weight: 4, opacity: 0.95, dashArray: "1 9", lineCap: "round" }).addTo(gruppo);
        }
        if (haCambio || fermoPrima) {
            const descrizione = haCambio
                ? { titolo: "Punto di cambio", testo: "Fine percorribilità del mezzo: si prosegue a piedi" }
                : { titolo: "Fine percorribilità del mezzo", testo: `Il mezzo si ferma a ${Math.round(restanteM)} m dal target` };
            L.marker([fineAuto.lat, fineAuto.lon], { icon: iconaPuntoCambio(), zIndexOffset: 400, title: descrizione.titolo })
                .bindPopup(popupPuntoCambio(fineAuto, descrizione)).addTo(gruppo);
        }
        sbarre.forEach(s => {
            L.marker([s.lat, s.lon], { icon: iconaSbarra(), title: "Sbarra / cancello" })
                .bindPopup(`<strong>Sbarra / cancello</strong><br>${testoSicuro(s.tag)}<br>Prevedere apertura o chiave`)
                .addTo(gruppo);
        });
        if (controlloCamion && camion()) camion().disegna(controlloCamion, gruppo);
        if (coordLineaPercorso) coordMappaLeaflet.removeLayer(coordLineaPercorso);
        coordLineaPercorso = gruppo.addTo(coordMappaLeaflet);
        coordMappaLeaflet.fitBounds(gruppo.getBounds(), { padding: [30, 30] });

        // Esportazione e altimetria su un'unica traccia continua
        ultimoGeojsonPercorso = {
            type: "FeatureCollection",
            features: [{
                type: "Feature",
                properties: { "track-length": (kmAuto + kmPiedi) * 1000 },
                geometry: { type: "LineString", coordinates: coordAuto.concat(coordPiedi) },
            }],
        };
        const altimetria = disegnaGraficoAltimetria(ultimoGeojsonPercorso);

        // In "soccorso" i due tratti si vedono separati; nelle modalità
        // a tratto unico bastano distanza e tempo totali. Se si parte da una
        // sede, l'uscita è una voce a sé e rientra nel tempo totale.
        const minUscita = (uscita && uscita.minuti && conMezzo) ? uscita.minuti : 0;
        const tratti = [];
        if (minUscita) tratti.push(`🏠 Uscita dalla sede: ${testoDurata(minUscita)}`);
        if (haCambio || minUscita) {
            if (coordAuto.length) tratti.push(`🚒 Mezzo: ${kmAuto.toFixed(2)} km · ${testoDurata(minAuto)}`);
            if (coordPiedi.length) tratti.push(`🥾 A piedi: ${kmPiedi.toFixed(2)} km · ${testoDurata(minPiedi)}`);
        }
        if (sbarre.length) tratti.push(`🚧 Sbarre/cancelli: ${sbarre.length} (+${sbarre.length * TEMPO_SBARRA_MIN} min)`);
        if (controlloCamion && camion()) tratti.push(...camion().righe(controlloCamion));

        let avviso = null;
        if (auto && !auto.profiloSoccorso) avviso = "⚠️ Profilo mezzo VF non disponibile: calcolato come auto civile (sbarre e divieti rispettati).";
        else if (conMezzo && !coordAuto.length) avviso = "⚠️ Tratto col mezzo non calcolabile: solo a piedi.";
        else if (fermoPrima) avviso = `⚠️ Il mezzo si ferma a ${Math.round(restanteM)} m dal target (in linea d'aria).`;

        // Confronto con l'elenco (che calcola solo il mezzo): si confronta il
        // tratto col mezzo più l'uscita; il tratto a piedi non conta
        const atteso = tempoAttesoDaElenco;
        if ((modalita === "auto" || modalita === "soccorso") && atteso
            && Math.abs(atteso.lat - latP) < 1e-7 && Math.abs(atteso.lon - lonP) < 1e-7) {
            const trovato = minAuto + minUscita;
            if (trovato !== atteso.minuti) {
                const evitati = (controlloCamion && controlloCamion.evitati) ? controlloCamion.evitati.length : 0;
                const motivi = [];
                if (r.avanzato) motivi.push("il mezzo prosegue su strada asfaltata più vicino al target");
                if (evitati) motivi.push(`il camion evita ${evitati} sottopass${evitati === 1 ? "o" : "i"}/limit${evitati === 1 ? "e" : "i"} di altezza o larghezza`);
                if (!motivi.length) motivi.push("percorso ricalcolato diversamente");
                const diff = `${trovato > atteso.minuti ? "+" : ""}${trovato - atteso.minuti} min`;
                const testo = `⚠️ Mezzo: ${testoDurata(trovato)} invece di ${testoDurata(atteso.minuti)} dell'elenco (${diff}): ${motivi.join("; ")}.`;
                avviso = avviso ? `${avviso}<br>${testo}` : testo;
            }
        }

        aggiornaOverlayPercorso(null, {
            titolo: modalita === "auto" ? titoloMezzo() : TITOLI_MODALITA[modalita],
            azimut, distanzaAriaKm,
            quotaPartenza: quote.partenza,
            quotaArrivo: quote.arrivo,
            distanzaKm: kmAuto + kmPiedi,
            tempoMin: r.minTotale + minUscita,
            dislivelloPositivo: altimetria ? altimetria.dislivelloPositivo : null,
            dislivelloNegativo: altimetria ? altimetria.dislivelloNegativo : null,
            tratti, avviso,
        });
        abilitaEsportazioni(true);
    }

    // Grafico altimetria (canvas, nessuna libreria esterna). Dipende dal
    // fatto che BRouter includa la quota (terzo valore delle coordinate)
    // nella risposta: non verificabile dall'ambiente di sviluppo
    // (brouter.de non raggiungibile da qui). Se assente, mostra un
    // messaggio invece di un grafico vuoto o rotto.
function nascondiGraficoAltimetria(messaggio) {
    const canvas = document.getElementById("coord-grafico-altimetria");
    const nota = document.getElementById("coord-altimetria-nota");
    if (canvas) canvas.style.display = "none";
    if (nota) {
        nota.textContent = messaggio || "";
        nota.style.display = messaggio ? "block" : "none";
    }
}

function disegnaGraficoAltimetria(geojson) {
    const canvas = document.getElementById("coord-grafico-altimetria");
    if (!canvas) return null;
    const coords = (geojson.features && geojson.features[0] && geojson.features[0].geometry && geojson.features[0].geometry.coordinates) || [];
    const conQuota = coords.filter(c => Array.isArray(c) && c.length >= 3 && !Number.isNaN(parseFloat(c[2])));
    if (conQuota.length < 2) {
        nascondiGraficoAltimetria("Dati altimetrici non disponibili per questo percorso (BRouter non li ha forniti).");
        return null;
    }

    function distanzaKm(lat1, lon1, lat2, lon2) {
        const R = 6371;
        const dLat = (lat2 - lat1) * Math.PI / 180;
        const dLon = (lon2 - lon1) * Math.PI / 180;
        const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    let distanzaTot = 0;
    const punti = [{ d: 0, ele: parseFloat(conQuota[0][2]) }];
    let dislivelloPositivo = 0, dislivelloNegativo = 0;
    for (let i = 1; i < conQuota.length; i++) {
        distanzaTot += distanzaKm(conQuota[i - 1][1], conQuota[i - 1][0], conQuota[i][1], conQuota[i][0]);
        const eleAttuale = parseFloat(conQuota[i][2]);
        const diff = eleAttuale - punti[punti.length - 1].ele;
        if (diff > 0) dislivelloPositivo += diff; else dislivelloNegativo += Math.abs(diff);
        punti.push({ d: distanzaTot, ele: eleAttuale });
    }

    // Il grafico è automatico: appena disponibile compare subito sotto la mappa
    const nota = document.getElementById("coord-altimetria-nota");
    if (nota) nota.style.display = "none";

    canvas.style.display = "block";
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const eleMin = Math.min(...punti.map(p => p.ele));
    const eleMax = Math.max(...punti.map(p => p.ele));
    const margine = 34;
    const margineBasso = 44;
    const w = canvas.width - margine * 2;
    const h = canvas.height - margine - margineBasso;

    ctx.strokeStyle = "#333333";
    ctx.strokeRect(margine, margine, w, h);

    // Progressivi chilometrici: passo adattivo in base alla lunghezza totale
    let passoKm = 1;
    if (distanzaTot > 40) passoKm = 10;
    else if (distanzaTot > 15) passoKm = 5;
    else if (distanzaTot > 6) passoKm = 2;
    else if (distanzaTot < 2) passoKm = 0.5;

    ctx.font = "10px Arial";
    ctx.textAlign = "center";
    for (let km = passoKm; km < distanzaTot; km += passoKm) {
        const x = margine + (km / distanzaTot) * w;
        ctx.strokeStyle = "rgba(255,255,255,0.08)";
        ctx.beginPath();
        ctx.moveTo(x, margine);
        ctx.lineTo(x, margine + h);
        ctx.stroke();
        ctx.fillStyle = "#888888";
        ctx.fillText(km % 1 === 0 ? `${km}` : km.toFixed(1), x, margine + h + 14);
    }
    ctx.textAlign = "left";

    ctx.beginPath();
    punti.forEach((p, i) => {
        const x = margine + (distanzaTot > 0 ? (p.d / distanzaTot) * w : 0);
        const y = margine + h - ((p.ele - eleMin) / ((eleMax - eleMin) || 1)) * h;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = "#ffd700";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#aaaaaa";
    ctx.font = "11px Arial";
    ctx.fillText(`${Math.round(eleMax)} m`, 4, margine + 4);
    ctx.fillText(`${Math.round(eleMin)} m`, 4, margine + h);
    ctx.fillText("km", canvas.width - 22, margine + h + 30);

    // I dislivelli si contano col filtro: la somma punto per punto
    // qui sopra serve solo al disegno, non alla stima
    const filtrati = dislivelliFiltrati(punti.map(p => p.ele));
    return { dislivelloPositivo: Math.round(filtrati.salita), dislivelloNegativo: Math.round(filtrati.discesa) };
}

    // ==========================================================
    // REPARTI VOLO — i due più vicini al target, con distanza in linea
    // d'aria, azimut e dislivello. Il JSON viene mostrato per intero
    // (tutte le chiavi presenti), così non serve toccare il codice se
    // domani il file guadagna o perde una colonna.
    // ==========================================================
    const btnRepartiVolo = document.getElementById("btn-coord-reparti-volo");
    const modaleRepartiVolo = document.getElementById("modal-reparti-volo");
    const contenutoRepartiVolo = document.getElementById("reparti-volo-contenuto");
    let elencoRepartiVoloCache = null;
        
    // ==========================================================
    // UNITÀ DELLE DISTANZE: km oppure miglia nautiche (1 NM = 1852 m esatti).
    //
    // Nel DOM finiscono SEMPRE entrambi i valori: il selettore accende l'uno
    // e spegne l'altro via CSS. Così cambiare unità non ricostruisce le
    // schede — non si perdono gli accordion aperti e, soprattutto, non si
    // richiamano le API delle quote a ogni clic sul selettore.
    // ==========================================================
    const METRI_PER_MIGLIO_NAUTICO = 1852;
    const CHIAVE_STORAGE_UNITA_DISTANZA = "fireops_unita_distanza";
    const selectUnitaDistanza = document.getElementById("reparti-volo-unita");

    function unitaDistanzaSalvata() {
        try {
            const salvata = sessionStorage.getItem(CHIAVE_STORAGE_UNITA_DISTANZA);
            if (salvata === "km" || salvata === "nm") return salvata;
        } catch (err) {}
        return "km";
    }

    function kmInMiglia(km) { return (km * 1000) / METRI_PER_MIGLIO_NAUTICO; }

    // Coppia di valori pronta per il DOM: uno solo resta visibile
    function distanzaDoppia(km, decimali = 2) {
        return `<span class="dist-km">${km.toFixed(decimali)} km</span>` +
               `<span class="dist-nm">${kmInMiglia(km).toFixed(decimali)} NM</span>`;
    }

    function applicaUnitaDistanza(unita) {
        if (contenutoRepartiVolo) contenutoRepartiVolo.classList.toggle("unita-nm", unita === "nm");
        if (selectUnitaDistanza) selectUnitaDistanza.value = unita;
        try { sessionStorage.setItem(CHIAVE_STORAGE_UNITA_DISTANZA, unita); } catch (err) {}
    }

    if (selectUnitaDistanza) {
        selectUnitaDistanza.addEventListener("change", () => applicaUnitaDistanza(selectUnitaDistanza.value));
    }

    applicaUnitaDistanza(unitaDistanzaSalvata());

    async function caricaRepartiVolo() {
        if (elencoRepartiVoloCache) return elencoRepartiVoloCache;
        const dati = await FireOps.caricaJson("/FireOps/db/repartivolovvf.json");
        // Accetta sia un array puro sia un oggetto che lo contiene
        elencoRepartiVoloCache = Array.isArray(dati)
            ? dati
            : (Object.values(dati).find(Array.isArray) || []);
        return elencoRepartiVoloCache;
    }

    // Le coordinate possono arrivare come campo unico "Coordinate": "45.1, 9.2"
    // (come in comandi.json) oppure come due campi separati. Si accettano
    // entrambe le forme senza doverle sapere in anticipo.
    const CHIAVI_LATITUDINE = ["lat", "latitudine", "latitude"];
    const CHIAVI_LONGITUDINE = ["lon", "lng", "long", "longitudine", "longitude"];

    function coordinateDaRecord(record) {
        for (const [chiave, valore] of Object.entries(record)) {
            if (typeof valore !== "string" || !/coordinat/i.test(chiave)) continue;
            const trovate = valore.match(/(-?\d{1,3}[.,]\d+)\s*[,;]\s*(-?\d{1,3}[.,]\d+)/);
            if (trovate) {
                return {
                    lat: parseFloat(trovate[1].replace(",", ".")),
                    lon: parseFloat(trovate[2].replace(",", ".")),
                };
            }
        }

        let lat = null, lon = null;
        for (const [chiave, valore] of Object.entries(record)) {
            const normalizzata = chiave.toLowerCase().replace(/[^a-z]/g, "");
            const numero = parseFloat(String(valore).replace(",", "."));
            if (Number.isNaN(numero)) continue;
            if (lat === null && CHIAVI_LATITUDINE.includes(normalizzata)) lat = numero;
            if (lon === null && CHIAVI_LONGITUDINE.includes(normalizzata)) lon = numero;
        }
        return (lat !== null && lon !== null) ? { lat, lon } : null;
    }

    function nomeDelReparto(record, indice) {
        const chiaveNome = Object.keys(record).find(k => /reparto|denominazion|nome|sede|base|aeroport/i.test(k));
        return (chiaveNome && String(record[chiaveNome]).trim()) || `Reparto ${indice + 1}`;
    }

    // Quote di più punti in una sola chiamata Open-Meteo
    async function recuperaQuoteMultiple(punti) {
        try {
            const latitudini = punti.map(p => p.lat).join(",");
            const longitudini = punti.map(p => p.lon).join(",");
            const risposta = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${latitudini}&longitude=${longitudini}`);
            if (!risposta.ok) throw new Error("HTTP " + risposta.status);
            const dati = await risposta.json();
            const quote = Array.isArray(dati.elevation) ? dati.elevation : [];
            return punti.map((_, i) => (typeof quote[i] === "number" && !Number.isNaN(quote[i])) ? quote[i] : null);
        } catch (err) {
            console.error("Reparti Volo: quote non disponibili:", err);
            return punti.map(() => null);
        }
    }

    function testoSicuro(valore) {
        return String(valore === null || valore === undefined ? "" : valore)
            .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    }

    // Rende cliccabili telefoni, email e link senza sapere in quale campo
    // del JSON si trovano
    // Telefoni ed email diventano testi copiabili, come nel resto dell'app.
    // Il popup è una stringa HTML e non un elemento già nel DOM: il valore
    // da copiare viaggia in data-copia, il clic lo gestisce il listener sotto.
    // Restano link solo gli indirizzi web, che vanno davvero aperti.
    function valoreFormattato(valore) {
        const testo = String(valore === null || valore === undefined ? "" : valore).trim();
        if (!testo) return "—";
        const attributo = s => testoSicuro(s).replace(/"/g, "&quot;");

        if (/^https?:\/\//i.test(testo)) {
            return `<a href="${attributo(testo)}" target="_blank" rel="noopener" class="indirizzo-link">${testoSicuro(testo)}</a>`;
        }
        if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testo)) {
            return `<span class="email-cliccabile" data-copia="${attributo(testo)}" title="Clicca per copiare">${testoSicuro(testo)}</span>`;
        }
        if (/^\+?[\d\s./-]{6,}$/.test(testo) && /\d{5,}/.test(testo.replace(/\D/g, ""))) {
            // Si mostra com'è scritto, si copia senza spazi: pronto da incollare
            return `<span class="telefono-cliccabile" data-copia="${attributo(testo.replace(/\s+/g, ""))}" title="Clicca per copiare">${testoSicuro(testo)}</span>`;
        }
        return testoSicuro(testo);
    }

    // Un solo listener per tutti i popup della carta (Reparti Volo e futuri):
    // basta che il testo abbia data-copia
    document.addEventListener("click", (e) => {
        const voce = e.target.closest("#coord-mappa [data-copia]");
        if (!voce) return;
        e.preventDefault();
        copiaTestoConFeedback(e, voce.dataset.copia);
    });

    function apriModaleRepartiVolo(html) {
        if (!modaleRepartiVolo || !contenutoRepartiVolo) return;
        contenutoRepartiVolo.innerHTML = html;
        modaleRepartiVolo.style.display = "flex";
    }

    function chiudiModaleRepartiVolo() {
        if (modaleRepartiVolo) modaleRepartiVolo.style.display = "none";
    }

    // ==========================================================
    // SEDI DI PRIMO INTERVENTO (solo BIS) — sostituisce "Reparti Volo".
    //
    // Due elenchi nello stesso modale:
    //  1. le 6 sedi VVF più vicine al target per TEMPO di arrivo col
    //     percorso di soccorso (stesso profilo BRouter e stesso modello
    //     di velocità del tasto "Percorso di soccorso"); solo percorrenza,
    //     senza minuti di uscita;
    //  2. i Reparti Volo più vicini, con distanza, azimut e tempo
    //     stimato dell'elicottero AW139 (pianificazione e decollo +
    //     volo in crociera + avvicinamento).
    // Le sedi vengono da db/sedi/sedi_vvf_convalidate.geojson, i Reparti
    // Volo da db/repartivolovvf.json (che ha i contatti).
    // ==========================================================
    const PERCORSO_DB_SEDI = "/FireOps/db/sedi/sedi_vvf_convalidate.geojson";

    // Stesse etichette e stessi colori di db/sedi/sedi.html
    const TIPI_SEDE = {
        centrale:     { etichetta: "Sede centrale",       colore: "#7a0019" },
        permanente:   { etichetta: "Permanente",          colore: "#c8102e" },
        volontario:   { etichetta: "Volontario",          colore: "#e8790c" },
        stagionale:   { etichetta: "Sede stagionale",     colore: "#c2185b" },
        presidio:     { etichetta: "Presidio",            colore: "#7b4bc4" },
        rurale:       { etichetta: "Presidio rurale",     colore: "#3a8c2f" },
        aeroportuale: { etichetta: "Aeroportuale",        colore: "#1f6fd1" },
        portuale:     { etichetta: "Portuale",            colore: "#0f9aa8" },
        sommozzatori: { etichetta: "Sommozzatori",        colore: "#283593" },
        volo:         { etichetta: "Reparto volo",        colore: "#5d4037" },
        direzione:    { etichetta: "Direzione regionale", colore: "#1d3557" },
        tlc:          { etichetta: "Telecomunicazioni",   colore: "#9e9d24" },
        didattico:    { etichetta: "Polo didattico",      colore: "#b8860b" },
        altro:        { etichetta: "Altro",               colore: "#7a828c" },
    };

    // Sedi che escono sul territorio. Fuori solo volo (è l'elenco
    // elicotteri), direzioni, TLC e poli didattici.
    const TIPI_PRIMO_INTERVENTO = new Set(["centrale", "permanente", "volontario", "stagionale", "presidio",
        "rurale", "aeroportuale", "portuale", "sommozzatori"]);
    // Minuti dall'allarme alla partenza, per tipo di sede: si leggono da
    // db/competenze/config.json (voce "tipi" → uscita_min), così competenze e
    // convertitore danno gli stessi tempi. Questi sono i valori di riserva.
    const USCITA_PREDEFINITA_MIN = { volontario: 0 };   // nessun minuto di uscita (su richiesta)
    let uscitaPerTipo = { ...USCITA_PREDEFINITA_MIN };
    FireOps.caricaJson("/FireOps/db/competenze/config.json").then(cfg => {
        const tipi = cfg && cfg.tipi;
        if (!tipi) return;
        const letti = {};
        Object.entries(tipi).forEach(([t, v]) => {
            const n = parseFloat(v && v.uscita_min);
            if (n >= 0) letti[t] = n;
        });
        uscitaPerTipo = letti;
    }).catch(err => console.warn("Uscita sedi: config competenze non letto, uso i valori predefiniti", err));
    const minutiUscita = tipo => uscitaPerTipo[tipo] || 0;
    // Elenco a due tempi: prima le 3 squadre più veloci (se ne calcolano 4,
    // una di margine) e si mostrano subito; poi si continua finché le 6 più
    // veloci sono sicure. In più, se mancano, la Centrale e la sede più vicine.
    const N_PRIME_SQUADRE = 3;
    const N_PRIMO_GIRO = N_PRIME_SQUADRE + 1;
    const N_SEDI_ELENCO = 6;              // sedi di primo intervento in elenco (più la Centrale più vicina)
    const N_MAX_PERCORSI = 10;            // tetto: oltre, l'elenco si chiude con quello che c'è
    // Stima OTTIMISTICA per decidere se una sede non ancora calcolata può
    // ancora entrare nell'elenco: strada appena più lunga della linea d'aria
    const FATTORE_TORTUOSITA_OTTIMISTA = 1.15;
    const N_RICHIESTE_PARALLELE = 2;      // = limite di brouter.de impostato più su
    const FATTORE_TORTUOSITA_STIMA = 1.4; // strada/linea d'aria: per scegliere le sedi e come ripiego
    const VELOCITA_STIMA_KMH = 50;

    // Elicottero AW139: valori prudenziali, da tarare col Reparto Volo
    const ELI_MODELLO = "AW139";
    const ELI_CROCIERA_KT = 150;          // crociera AW139 150-165 kt: si tiene il valore basso
    // Si mostra solo il tempo di volo indicativo: pianificazione e decollo
    // sono fuori, come da Direttiva OPV-VVF 01 (prontezza max 30')
    const NOTA_OPV01 = "Direttiva OPV01: previsti massimo 30' per pianificazione e decollo";
    const N_REPARTI_VOLO = 3;

    let sediCache = null;
    let sediPrimoMostrate = [];
    let layerSediPrimo = null;
    let tokenPrimoIntervento = 0;   // un target nuovo invalida i calcoli ancora in corso

    function nomeBreveSede(nome) {
        return String(nome || "Sede VVF").replace(/^vigili del fuoco\s*-\s*/i, "").trim() || "Sede VVF";
    }

    async function caricaSedi() {
        if (sediCache) return sediCache;
        const dati = await FireOps.caricaJson(PERCORSO_DB_SEDI);
        sediCache = (dati.features || []).map(f => {
            const p = f.properties || {};
            const c = f.geometry && f.geometry.coordinates;
            if (!Array.isArray(c)) return null;
            const lat = parseFloat(c[1]), lon = parseFloat(c[0]);
            if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
            return {
                lat, lon,
                nome: nomeBreveSede(p.nome || p.nome_osm),
                tipo: TIPI_SEDE[p.tipo] ? p.tipo : "altro",
                comune: p.comune || "", sigla: p.sigla || "",
                via: p.via || "", telefono: p.telefono || "",
            };
        }).filter(Boolean);
        return sediCache;
    }

    function etichettaTipoSede(tipo) {
        const t = TIPI_SEDE[tipo] || TIPI_SEDE.altro;
        return `<span class="spi-tipo" style="--c:${t.colore}">${t.etichetta}</span>`;
    }

    // Tempo dalla sede: SOLO MEZZO (come il tasto "Solo mezzo", senza tratto
    // a piedi né controllo sottopassi): una richiesta a BRouter per sede,
    // così l'elenco arriva in pochi secondi
    async function tempoMezzoDaSede(sede, latT, lonT) {
        try {
            const auto = await percorsoAutoSoccorso(`${sede.lon},${sede.lat}|${lonT},${latT}`);
            const f = auto.geojson && auto.geojson.features && auto.geojson.features[0];
            if (!f) throw new Error("nessun percorso");
            const fine = fineDelTratto(auto, sede.lat, sede.lon);
            const restoM = distanzaKmHaversine(fine.lat, fine.lon, latT, lonT) * 1000;
            const minAuto = minutiMezzo(auto);
            return {
                stimato: false,
                profiloSoccorso: !!auto.profiloSoccorso,
                minutiPercorso: minAuto,
                minAuto,
                minPiedi: 0,
                distanzaStradaKm: (parseFloat(f.properties["track-length"]) || 0) / 1000,
                kmPiedi: 0,
                sbarre: auto.profiloSoccorso ? sbarreDalPercorso(f.properties).length : 0,
                restoPiediM: restoM > SOGLIA_TRATTO_PIEDI_M ? restoM : 0,
            };
        } catch (err) {
            console.warn("Sedi di primo intervento: percorso non calcolato per", sede.nome, err.message);
            return {
                stimato: true,
                minutiPercorso: Math.round(sede.distanzaAriaKm * FATTORE_TORTUOSITA_STIMA / VELOCITA_STIMA_KMH * 60),
                minAuto: null, minPiedi: 0, distanzaStradaKm: null, kmPiedi: 0, sbarre: 0, restoPiediM: 0,
            };
        }
    }

    // Solo volo, in linea d'aria alla crociera: niente pianificazione,
    // accensione e decollo (vedi NOTA_OPV01)
    function tempiElicottero(distanzaKm) {
        return { volo: Math.max(1, Math.round(distanzaKm / (ELI_CROCIERA_KT * 1.852) * 60)) };
    }

    const azimutTesto = az => `Az ${String(Math.round(az) % 360).padStart(3, "0")}°`;

    function rigaSede(voce, i) {
        const t = voce.tempi;
        const dettagli = [etichettaTipoSede(voce.sede.tipo)];
        if (voce.sede.comune) dettagli.push(testoSicuro(voce.sede.comune + (voce.sede.sigla ? ` (${voce.sede.sigla})` : "")));
        dettagli.push(t.distanzaStradaKm !== null
            ? `${distanzaDoppia(t.distanzaStradaKm, 1)} su strada`
            : "strada n.d.");
        dettagli.push(`${distanzaDoppia(voce.sede.distanzaAriaKm, 1)} in aria`);
        if (t.sbarre) dettagli.push(`${t.sbarre} sbarr${t.sbarre === 1 ? "a" : "e"}`);
        if (t.restoPiediM && !t.minPiedi) dettagli.push(`mezzo a ${Math.round(t.restoPiediM)} m dal target`);
        if (t.stimato) dettagli.push(`<span class="spi-stima">tempo stimato: BRouter non ha risposto</span>`);

        return `<div class="reparto-volo-scheda${voce.sede.tipo === "centrale" ? " spi-scheda-centrale" : ""}">
            <button type="button" class="reparto-volo-testata spi-sede-testata" data-indice="${i}">
                <span class="reparto-volo-distintivo spi-distintivo-sede${voce.sede.tipo === "centrale" ? " spi-centrale" : ""}" style="background:${TIPI_SEDE[voce.sede.tipo].colore};">${i + 1}º</span>
                <span class="nome">${testoSicuro(voce.sede.nome)}</span>
                <span class="distanza">${t.stimato ? "~" : ""}${testoDurata(voce.totale)}</span>
                <span class="azimut">${azimutTesto(voce.azimut)}</span>
            </button>
            <div class="spi-dettaglio">${dettagli.join(" · ")}</div>
        </div>`;
    }

    function rigaReparto(voce, i) {
        const e = voce.eli;
        return `<div class="reparto-volo-scheda">
            <button type="button" class="reparto-volo-testata spi-volo-testata" data-indice="${i}">
                <span class="reparto-volo-distintivo">${i + 1}º</span>
                <span class="nome">${testoSicuro(nomeDelReparto(voce.record, i))}</span>
                <span class="distanza">~${testoDurata(e.volo)} volo</span>
                <span class="azimut">${azimutTesto(voce.azimut)}</span>
            </button>
            <div class="spi-dettaglio">${distanzaDoppia(voce.distanzaKm, 1)} in linea d'aria ·
                tempo di volo indicativo stimato a ${ELI_CROCIERA_KT} kt (${NOTA_OPV01})</div>
        </div>`;
    }

    async function calcolaSediVicine(token, latT, lonT) {
        const box = () => (token === tokenPrimoIntervento ? document.getElementById("spi-sedi") : null);
        let sedi;
        try {
            sedi = await caricaSedi();
        } catch (err) {
            const b = box();
            if (b) b.innerHTML = `<p class="pagina-nota" style="color:var(--danger-color);">Impossibile leggere <code>db/sedi</code>: ${testoSicuro(err.message)}</p>`;
            return;
        }

        // Solo percorrenza: niente minuti di uscita per volontari o presidi.
        // Ordine di calcolo: tempo STIMATO (linea d'aria × tortuosità a
        // velocità ordinaria), così un volontario vicino ma
        // lento scende già nella coda
        const stimaMin = s => s.distanzaAriaKm * FATTORE_TORTUOSITA_STIMA / velocitaMezzo.ordinaria * 60;
        const coda = sedi
            .filter(s => TIPI_PRIMO_INTERVENTO.has(s.tipo))
            .map(s => ({ ...s, distanzaAriaKm: distanzaKmHaversine(s.lat, s.lon, latT, lonT) }))
            .sort((a, b) => stimaMin(a) - stimaMin(b));
        if (!coda.length) {
            const b = box();
            if (b) b.innerHTML = `<p class="pagina-nota">Nessuna sede operativa nel DB.</p>`;
            return;
        }

        // Il profilo soccorso si carica una volta prima delle richieste in
        // parallelo, o ognuna lo ricaricherebbe per conto suo
        try { await idProfiloSoccorso(); } catch (err) { /* ripiego auto civile dentro percorsoAutoSoccorso */ }

        const calcolate = [];
        const prese = [];
        let k = 0;

        async function calcolaAltre(quante) {
            const gruppo = [];
            while (k < coda.length && gruppo.length < quante) {
                const s = coda[k++];
                // doppioni del DB: stessa tipologia a meno di 150 m (nodo e area OSM)
                if (prese.some(c => c.tipo === s.tipo && distanzaKmHaversine(c.lat, c.lon, s.lat, s.lon) < 0.15)) continue;
                prese.push(s);
                gruppo.push(s);
            }
            const tempi = await Promise.all(gruppo.map(s => tempoMezzoDaSede(s, latT, lonT)));
            gruppo.forEach((sede, n) => {
                const ritardo = 0;   // solo percorrenza
                calcolate.push({
                    sede, tempi: tempi[n], ritardo,
                    totale: tempi[n].minutiPercorso + ritardo,
                    azimut: calcolaAzimut(sede.lat, sede.lon, latT, lonT),
                });
            });
            calcolate.sort((a, b) => a.totale - b.totale);
            return gruppo.length;
        }

        // Tempo dell'ultima sede che serve all'elenco (la 6ª): finché una sede non calcolata potrebbe arrivare
        // prima, si continua. Così una sede vicina ma "stimata" male (es.
        // la Centrale) non resta fuori solo perché in coda era più indietro.
        function soglia() {
            return calcolate.length >= N_SEDI_ELENCO ? calcolate[N_SEDI_ELENCO - 1].totale : Infinity;
        }
        const ottimista = s => s.distanzaAriaKm * FATTORE_TORTUOSITA_OTTIMISTA / velocitaMezzo.ordinaria * 60;
        const prossimaInCoda = () => {
            for (let j = k; j < coda.length; j++) {
                const s = coda[j];
                if (!prese.some(c => c.tipo === s.tipo && distanzaKmHaversine(c.lat, c.lon, s.lat, s.lon) < 0.15)) return s;
            }
            return null;
        };
        const completo = () => {
            const p = prossimaInCoda();
            return !p || ottimista(p) >= soglia();
        };

        // La Sede centrale più vicina è sempre in elenco, anche se arriva
        // dopo la 3ª permanente: è il riferimento della Sala
        const centralePiuVicina = coda.filter(s => s.tipo === "centrale")
            .sort((a, b) => a.distanzaAriaKm - b.distanzaAriaKm)[0] || null;
        // Anche la sede più vicina in linea d'aria è sempre in elenco, pure
        // se per strada arriva dopo le prime 6
        const sedePiuVicina = coda.slice().sort((a, b) => a.distanzaAriaKm - b.distanzaAriaKm)[0] || null;
        const stessa = (a, b) => a.tipo === b.tipo && distanzaKmHaversine(a.lat, a.lon, b.lat, b.lon) < 0.15;
        const conCentrale = out => {
            const extra = [];
            if (centralePiuVicina && !out.some(v => v.sede.tipo === "centrale")) {
                const c = calcolate.find(v => stessa(v.sede, centralePiuVicina));
                if (c) extra.push(c);
            }
            if (sedePiuVicina && !out.some(v => stessa(v.sede, sedePiuVicina)) && !extra.some(v => stessa(v.sede, sedePiuVicina))) {
                const c = calcolate.find(v => stessa(v.sede, sedePiuVicina));
                if (c) extra.push(c);
            }
            return extra.length ? [...out, ...extra].sort((a, b) => a.totale - b.totale) : out;
        };

        // Elenco da mostrare: le 6 più veloci per percorrenza (più la
        // Centrale e la sede più vicine, se non sono già fra queste).
        function elencoFinale() {
            return conCentrale(calcolate.slice(0, N_SEDI_ELENCO));
        }

        function mostra(voci, inCorso) {
            sediPrimoMostrate = voci;
            aggiornaSediVisibili();   // nel livello Sedi VVF anche quelle fuori Comando
            const b = box();
            if (!b) return;
            b.innerHTML = voci.map(rigaSede).join("")
                + (inCorso ? `<p class="pagina-nota spi-in-corso">⏳ Calcolo delle altre sedi in corso (le ${N_SEDI_ELENCO} più veloci)…</p>` : "");
            disegnaSediPrimoSuMappa();
        }

        const b0 = box();
        if (b0) b0.innerHTML = `<p class="pagina-nota">Calcolo delle prime ${N_PRIME_SQUADRE} squadre…</p>`;

        // 1° giro: le prime 3 subito
        await calcolaAltre(N_PRIMO_GIRO);
        if (token !== tokenPrimoIntervento) return;
        mostra(calcolate.slice(0, N_PRIME_SQUADRE), !completo());

        // 2° giro: si continua finché l'elenco è completo
        while (!completo() && k < coda.length && calcolate.length < N_MAX_PERCORSI) {
            if (!(await calcolaAltre(N_RICHIESTE_PARALLELE))) break;
            if (token !== tokenPrimoIntervento) return;
            mostra(elencoFinale(), true);
        }
        // Centrale più vicina e sede più vicina non ancora calcolate: si calcolano ora
        for (const s of [centralePiuVicina, sedePiuVicina]) {
            if (!s || prese.some(c => stessa(c, s))) continue;
            prese.push(s);
            const t = await tempoMezzoDaSede(s, latT, lonT);
            if (token !== tokenPrimoIntervento) return;
            calcolate.push({ sede: s, tempi: t, ritardo: 0, totale: t.minutiPercorso,
                azimut: calcolaAzimut(s.lat, s.lon, latT, lonT) });
            calcolate.sort((a, b) => a.totale - b.totale);
        }
        if (token !== tokenPrimoIntervento) return;
        mostra(elencoFinale(), false);
        console.info(`Sedi di primo intervento: ${calcolate.length} percorsi calcolati`);
    }

    async function calcolaRepartiVoloEli(token, latT, lonT) {
        const box = () => (token === tokenPrimoIntervento ? document.getElementById("spi-volo") : null);
        let reparti;
        try {
            reparti = await caricaRepartiVolo();
        } catch (err) {
            const b = box();
            if (b) b.innerHTML = `<p class="pagina-nota" style="color:var(--danger-color);">Impossibile leggere <code>db/repartivolovvf.json</code>: ${testoSicuro(err.message)}</p>`;
            return;
        }
        const conCoordinate = reparti
            .map(record => ({ record, coord: coordinateDaRecord(record) }))
            .filter(v => v.coord);
        if (!conCoordinate.length) {
            const b = box();
            if (b) b.innerHTML = `<p class="pagina-nota">Nessuna coordinata riconosciuta in <code>repartivolovvf.json</code>.</p>`;
            return;
        }
        conCoordinate.forEach(v => {
            v.distanzaKm = distanzaKmHaversine(v.coord.lat, v.coord.lon, latT, lonT);
            v.azimut = calcolaAzimut(v.coord.lat, v.coord.lon, latT, lonT);
            v.eli = tempiElicottero(v.distanzaKm);
        });
        conCoordinate.sort((a, b) => a.distanzaKm - b.distanzaKm);
        const piuVicini = conCoordinate.slice(0, N_REPARTI_VOLO);

        const b = box();
        if (b) b.innerHTML = piuVicini.map(rigaReparto).join("");

        // Quote per il dislivello nel popup: non servono all'elenco
        const quote = await recuperaQuoteMultiple([{ lat: latT, lon: lonT }, ...piuVicini.map(v => v.coord)]);
        if (token !== tokenPrimoIntervento) return;
        piuVicini.forEach((v, i) => {
            const qR = quote[i + 1], qT = quote[0];
            v.calcoli = { quotaReparto: qR, quotaTarget: qT, dislivello: (qR !== null && qT !== null) ? qT - qR : null };
        });
        repartiMostrati = piuVicini;
        disegnaRepartiVoloSuMappa();
    }

    async function mostraSediPrimoIntervento() {
        if (!coordinateTargetCorrenti) {
            mostraErrore("Converti prima delle coordinate: serve un target verso cui misurare la distanza.");
            return;
        }
        const token = ++tokenPrimoIntervento;
        const { lat: latT, lon: lonT } = coordinateTargetCorrenti;

        apriModaleRepartiVolo(`
            <p class="pagina-nota">Target: ${latT.toFixed(6)}, ${lonT.toFixed(6)}. Clicca una sede per tracciarne
            il percorso di soccorso, un Reparto Volo per la rotta in linea d'aria.</p>
            <h3 class="spi-titolo">🚒 Sedi VVF più vicine — tempo del mezzo</h3>
            <div id="spi-sedi"><p class="pagina-nota">Caricamento sedi…</p></div>
            <h3 class="spi-titolo">🚁 Reparti Volo — elicottero ${ELI_MODELLO}</h3>
            <div id="spi-volo"><p class="pagina-nota">Caricamento Reparti Volo…</p></div>
            <p class="pagina-nota spi-note">Sedi: ordinate per tempo di percorrenza del mezzo (solo mezzo,
            come il tasto "Solo mezzo": niente tratto a piedi né minuti di uscita di volontari o presidi). Mezzo VVF a ${velocitaMezzo.ordinaria} km/h su strada ordinaria,
            ${velocitaMezzo.superstrada} in superstrada, ${velocitaMezzo.autostrada} in autostrada, sbarre +${TEMPO_SBARRA_MIN} min.
            Prima le ${N_PRIME_SQUADRE} più veloci, poi le altre fino a ${N_SEDI_ELENCO} sedi; in più, se non sono già fra
            queste, la Sede centrale più vicina e la sede più vicina in linea d'aria.
            Elicottero: tempo di volo indicativo stimato in linea d'aria alla crociera di ${ELI_CROCIERA_KT} kt
            (${NOTA_OPV01}); non conta meteo, spazi aerei, autonomia né disponibilità del mezzo.</p>`);

        await Promise.all([
            calcolaSediVicine(token, latT, lonT),
            calcolaRepartiVoloEli(token, latT, lonT),
        ]);
    }

    // Tutto ciò che serve dopo la chiusura del modale finisce qui: rotta,
    // quote e contatti viaggiano col marker sulla mappa.
    // Le distanze sono in chiaro con entrambe le unità: il CSS che accende
    // km o NM vive dentro #reparti-volo-contenuto e qui non arriva.
    function popupReparto(voce, calcoli) {
        const nome = nomeDelReparto(voce.record, 0);
        const quota = v => (v === null || v === undefined ? "n.d." : `${Math.round(v)} m`);
        const dislivello = (calcoli.dislivello === null || calcoli.dislivello === undefined)
            ? "n.d."
            : `${calcoli.dislivello > 0 ? "+" : ""}${Math.round(calcoli.dislivello)} m`;

        const rotta = `${voce.distanzaKm.toFixed(2)} km / ${kmInMiglia(voce.distanzaKm).toFixed(2)} NM`
            + ` — Az ${String(Math.round(voce.azimut)).padStart(3, "0")}°`
            + (voce.eli ? `<br>🚁 ${ELI_MODELLO}: tempo di volo indicativo stimato ~${testoDurata(voce.eli.volo)} a ${ELI_CROCIERA_KT} kt<br><small>(${NOTA_OPV01})</small>` : "")
            + `<br>Quota reparto ${quota(calcoli.quotaReparto)} · target ${quota(calcoli.quotaTarget)} · Δ ${dislivello}`;

        const contatti = Object.entries(voce.record)
            .filter(([chiave, valore]) => /tel|cell|fax|mail|contatt|frequen|radio/i.test(chiave) && valore)
            .map(([chiave, valore]) => `${testoSicuro(chiave)}: ${valoreFormattato(valore)}`)
            .join("<br>");

        return `<strong>${testoSicuro(nome)}</strong><br>${rotta}`
            + `<hr style="border:none;border-top:1px solid #333;margin:6px 0;">`
            + (contatti || "Nessun contatto in elenco");
    }

    // I tre reparti più vicini sulla mappa, disegnati da sé appena il modale
    // li ha calcolati. Lavora su repartiMostrati, cioè esattamente l'elenco
    // già mostrato nella finestra: nessun ricalcolo, nessuna richiesta di
    // rete, e i numeri sui rombi corrispondono uno a uno alle sue righe.
    function disegnaRepartiVoloSuMappa() {
        assicuraMappaCoordInizializzata();
        if (!coordMappaLeaflet || repartiMostrati.length === 0) return;

        if (layerRepartiVolo) coordMappaLeaflet.removeLayer(layerRepartiVolo);

        const marker = repartiMostrati.map((voce, i) => {
            const html = popupReparto(voce, voce.calcoli || {});

            const m = L.marker([voce.coord.lat, voce.coord.lon], {
                icon: iconaRepartoVolo(i + 1),
                title: `${i + 1}º — ${nomeDelReparto(voce.record, i)}`,
            }).bindPopup(html);

            // In attesa del punto di partenza (Soccorso o Calcola) il rombo è anche un punto di partenza:
            // il popup resta aperto (servono i contatti mentre si guarda la
            // rotta) e il profilo NON viene forzato — se l'operatore ha scelto
            // "automezzo" sta ragionando su una partenza via strada dalla base,
            // e sovrascriverlo cancellerebbe la sua scelta.
            m.on("click", () => {
                if (puntoInAttesa !== "partenza" || !coordinateTargetCorrenti) return;
                puntoInAttesa = null;
                aggiornaCursoreMappa();
                popupPuntoPartenza = html;
                calcolaEDisegnaPercorso(voce.coord.lat, voce.coord.lon);
            });

            return m;
        });

        layerRepartiVolo = L.layerGroup(marker).addTo(coordMappaLeaflet);
    }

    // Clic sul reparto: traccia la rotta, chiude il modale e porta sulla mappa.
    // Profilo forzato su "linea-diretta" — un elicottero non segue strade, e
    // un percorso stradale da un aeroporto sarebbe una misura senza senso.
    // Il valore si imposta senza emettere "change": l'evento farebbe ripartire
    // un secondo calcolo identico sullo stesso punto.
    function tracciaRottaVersoReparto(lat, lon, popupHtml) {
        if (!coordinateTargetCorrenti || Number.isNaN(lat) || Number.isNaN(lon)) return;
        profiloPercorsoAttivo = "linea-diretta";
        modalitaPercorsoAttiva = true;
        puntoInAttesa = null;   // la partenza è il reparto: niente da posare
        evidenziaProfiloPercorso();
        if (contenitoreControlliPercorsoAttivo) contenitoreControlliPercorsoAttivo.classList.add("visibile");
        popupPuntoPartenza = popupHtml || null;
        chiudiModaleRepartiVolo();
        impostaSchedaColonnaAttiva("mappa");
        calcolaEDisegnaPercorso(lat, lon);
    }

    // ==========================================================
    // SEDI SULLA MAPPA
    // ==========================================================
    // Sede centrale più grande e bordata di giallo: si riconosce al volo
    function iconaSedePrimo(ordine, colore, centrale) {
        const lato = centrale ? 26 : 20;
        const bordo = centrale ? `3px solid ${COLORE_SQUADRA}` : "2px solid #121212";
        return L.divIcon({
            className: "",
            html: `<div style="width:${lato}px;height:${lato}px;border-radius:4px;background:${colore};border:${bordo};box-shadow:0 0 6px rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;color:#fff;font:bold ${centrale ? 13 : 11}px Arial;box-sizing:border-box;">${ordine}</div>`,
            iconSize: [lato, lato],
            iconAnchor: [lato / 2, lato / 2],
        });
    }

    function popupSede(sede, voce) {
        const righe = [`<strong>${testoSicuro(sede.nome)}</strong>`,
            `${(TIPI_SEDE[sede.tipo] || TIPI_SEDE.altro).etichetta}${sede.comune ? " — " + testoSicuro(sede.comune) : ""}${sede.sigla ? " (" + testoSicuro(sede.sigla) + ")" : ""}`];
        if (sede.via) righe.push(testoSicuro(sede.via));
        if (sede.telefono) righe.push(`Tel: ${valoreFormattato(sede.telefono)}`);
        if (voce) {
            const t = voce.tempi;
            righe.push(`<hr style="border:none;border-top:1px solid #333;margin:6px 0;">`
                + `🚒 Arrivo ${t.stimato ? "stimato ~" : "circa "}${testoDurata(voce.totale)}`);
            righe.push(`${t.distanzaStradaKm !== null ? t.distanzaStradaKm.toFixed(1) + " km su strada · " : ""}`
                + `${sede.distanzaAriaKm.toFixed(1)} km in aria · ${azimutTesto(voce.azimut)}`);
        }
        const coppia = formattaDD(sede.lat, sede.lon);
        righe.push(`<span class="cliccabile-copia" data-copia="${coppia}" title="Clicca per copiare">${coppia}</span>`);
        return righe.join("<br>");
    }

    // In attesa della partenza anche una sede è un punto di partenza
    // Clic su una sede (numerata di primo intervento o del livello Sedi VVF):
    //  - in attesa del punto di partenza → percorso da lì;
    //  - con un percorso già sulla carta → si ricalcola da lì, stessa modalità;
    //  - altrimenti → il popup con le info ha il tasto "Percorso da qui".
    function percorsoDaSede(sede, voce, html) {
        if (!coordinateTargetCorrenti) return;
        puntoInAttesa = null;
        aggiornaCursoreMappa();
        modalitaPercorsoAttiva = true;
        if (contenitoreControlliPercorsoAttivo) contenitoreControlliPercorsoAttivo.classList.add("visibile");
        evidenziaProfiloPercorso();
        popupPuntoPartenza = html;
        uscitaPartenza = { lat: sede.lat, lon: sede.lon, minuti: 0 };   // solo percorrenza
        tempoAttesoDaElenco = (voce && !voce.tempi.stimato) ? { lat: sede.lat, lon: sede.lon, minuti: voce.totale } : null;
        calcolaEDisegnaPercorso(sede.lat, sede.lon);
    }
    function clicSuSede(sede, voce, html) {
        if (!coordinateTargetCorrenti) return;
        if (puntoInAttesa === "partenza" || coordLineaPercorso) percorsoDaSede(sede, voce, html);
    }
    function popupSedeConTasto(sede, voce) {
        const html = popupSede(sede, voce);
        if (!coordinateTargetCorrenti) return html;
        return html + `<div style="margin-top:6px"><button type="button" class="btn-toggle-radar btn-percorso-da-sede">🚒 Percorso da qui</button></div>`;
    }
    function agganciaTastoPopupSede(marker, sede, voce) {
        marker.on("popupopen", (e) => {
            const el = e.popup.getElement();
            const b = el && el.querySelector(".btn-percorso-da-sede");
            if (!b) return;
            if (coordLineaPercorso || puntoInAttesa === "partenza") { b.parentNode.remove(); return; }   // già ricalcolato dal clic
            b.addEventListener("click", () => { marker.closePopup(); percorsoDaSede(sede, voce, popupSede(sede, voce)); });
        });
    }

    function disegnaSediPrimoSuMappa() {
        assicuraMappaCoordInizializzata();
        if (!coordMappaLeaflet) return;
        if (layerSediPrimo) coordMappaLeaflet.removeLayer(layerSediPrimo);
        layerSediPrimo = null;
        if (!sediPrimoMostrate.length) return;
        layerSediPrimo = L.layerGroup(sediPrimoMostrate.map((voce, i) => {
            const html = popupSede(voce.sede, voce);
            const m = L.marker([voce.sede.lat, voce.sede.lon], {
                icon: iconaSedePrimo(i + 1, TIPI_SEDE[voce.sede.tipo].colore, voce.sede.tipo === "centrale"),
                title: `${i + 1}º — ${voce.sede.nome}`,
                zIndexOffset: 200,
            }).bindPopup(() => popupSedeConTasto(voce.sede, voce));
            m.on("click", () => clicSuSede(voce.sede, voce, html));
            agganciaTastoPopupSede(m, voce.sede, voce);
            return m;
        })).addTo(coordMappaLeaflet);
    }

    function rimuoviSediPrimoDallaMappa() {
        tokenPrimoIntervento++;
        sediPrimoMostrate = [];
        if (coordMappaLeaflet && layerSediPrimo) coordMappaLeaflet.removeLayer(layerSediPrimo);
        layerSediPrimo = null;
    }

    // Clic su una sede nell'elenco: percorso di soccorso dalla sede (mezzo
    // fin dove arriva, poi a piedi), solo percorrenza come l'elenco
    function tracciaPercorsoDaSede(voce) {
        if (!coordinateTargetCorrenti || !voce) return;
        profiloPercorsoAttivo = "soccorso";
        modalitaPercorsoAttiva = true;
        puntoInAttesa = null;
        evidenziaProfiloPercorso();
        if (contenitoreControlliPercorsoAttivo) contenitoreControlliPercorsoAttivo.classList.add("visibile");
        popupPuntoPartenza = popupSede(voce.sede, voce);
        uscitaPartenza = { lat: voce.sede.lat, lon: voce.sede.lon, minuti: 0 };   // come l'elenco: solo percorrenza
        tempoAttesoDaElenco = voce.tempi.stimato ? null : { lat: voce.sede.lat, lon: voce.sede.lon, minuti: voce.totale };
        chiudiModaleRepartiVolo();
        impostaSchedaColonnaAttiva("mappa");
        calcolaEDisegnaPercorso(voce.sede.lat, voce.sede.lon);
    }

    if (contenutoRepartiVolo) {
        contenutoRepartiVolo.addEventListener("click", (e) => {
            const sede = e.target.closest(".spi-sede-testata");
            if (sede) {
                tracciaPercorsoDaSede(sediPrimoMostrate[parseInt(sede.dataset.indice, 10)]);
                return;
            }
            const testata = e.target.closest(".spi-volo-testata");
            if (!testata) return;
            const voce = repartiMostrati[parseInt(testata.dataset.indice, 10)];
            if (!voce) return;
            tracciaRottaVersoReparto(voce.coord.lat, voce.coord.lon, popupReparto(voce, voce.calcoli || {}));
        });
    }

    // Sedi del DB sulla carta, pallini colorati per tipologia: solo quelle
    // del Comando attivo e, dopo una conversione, anche quelle del Comando
    // competente sul target (se è un altro). Fuori da questi Comandi si
    // aggiungono solo le sedi di primo intervento sul target: le più vicine
    // in linea d'aria e quelle dell'elenco "Sedi di primo intervento".
    // Canvas: un migliaio di punti restano fluidi anche sul telefono.
    const btnSediVvf = document.getElementById("btn-coord-sedi-vvf");
    let layerTutteSedi = null;
    let siglaCompetenteSedi = null;   // provincia del Comando competente sull'ultimo target

    function sigleSediVisibili() {
        const sigle = new Set();
        const attivo = comandoAttivoCache && String(comandoAttivoCache.Provincia || "").trim().toUpperCase();
        if (attivo) sigle.add(attivo);
        if (siglaCompetenteSedi) sigle.add(siglaCompetenteSedi);
        return sigle;   // vuoto = nessuna sede (senza Comando non si mostra tutta Italia)
    }

    function titoloBtnSedi() {
        if (!btnSediVvf) return;
        const sigle = sigleSediVisibili();
        btnSediVvf.title = sigle.size
            ? `Mostra o nasconde le sedi VVF del Comando (${[...sigle].join(", ")})`
            : "Sedi VVF: scegli prima il Comando attivo";
    }

    // Ridisegna il livello (se è acceso) quando cambiano Comando attivo o competente
    async function aggiornaSediVisibili() {
        titoloBtnSedi();
        if (!layerTutteSedi || !coordMappaLeaflet) return;
        coordMappaLeaflet.removeLayer(layerTutteSedi);
        layerTutteSedi = null;
        await commutaTutteLeSedi();
    }

    // Anche col target nella stessa provincia si ridisegna: cambiano le
    // sedi di primo intervento degli altri Comandi
    function impostaSiglaCompetenteSedi(sigla) {
        siglaCompetenteSedi = sigla ? String(sigla).trim().toUpperCase() : null;
        aggiornaSediVisibili();
    }

    // Sedi di primo intervento sul target, anche di altri Comandi
    const chiaveSede = s => `${s.lat},${s.lon}`;
    function sediPrimoInterventoSulTarget(sedi) {
        const chiavi = new Set(sediPrimoMostrate.map(v => chiaveSede(v.sede)));
        if (coordinateTargetCorrenti) {
            const { lat, lon } = coordinateTargetCorrenti;
            sedi.filter(s => TIPI_PRIMO_INTERVENTO.has(s.tipo))
                .map(s => ({ s, d: distanzaKmHaversine(lat, lon, s.lat, s.lon) }))
                .sort((a, b) => a.d - b.d)
                .slice(0, N_SEDI_ELENCO)
                .forEach(x => chiavi.add(chiaveSede(x.s)));
        }
        return chiavi;
    }

    document.addEventListener("fireops:comando-attivo-cambiato", () => aggiornaSediVisibili());

    // Etichetta corta sulla carta: il luogo, con la tipologia se non è
    // ovvia dal colore ("Vigili del fuoco - Distaccamento di Cesena" → "Cesena")
    function etichettaSede(s) {
        const nome = String(s.nome || "").replace(/^vigili del fuoco\s*[-–]\s*/i, "").trim();
        const m = nome.match(/^(?:distaccamento|presidio|sede|nucleo|reparto)\b.*? di (.+)$/i);
        const luogo = m ? m[1] : (nome || s.comune || "");
        if (s.tipo === "centrale") return `Centrale ${luogo}`;
        if (["permanente", "volontario"].includes(s.tipo)) return luogo;
        return `${luogo} (${(TIPI_SEDE[s.tipo] || TIPI_SEDE.altro).etichetta.toLowerCase()})`;
    }
    // Doppioni del DB (nodo e area OSM della stessa sede): uno solo
    function senzaDoppioni(sedi) {
        const tenute = [];
        sedi.forEach(s => {
            if (!tenute.some(t => t.tipo === s.tipo && distanzaKmHaversine(t.lat, t.lon, s.lat, s.lon) < 0.15)) tenute.push(s);
        });
        return tenute;
    }
    // Sotto lo zoom 10 le etichette si nascondono: la provincia intera resta leggibile
    function etichetteSediPerZoom() {
        if (!coordMappaLeaflet) return;
        coordMappaLeaflet.getContainer().classList.toggle("sedi-etichette-off", coordMappaLeaflet.getZoom() < 10);
    }

    async function commutaTutteLeSedi() {
        assicuraMappaCoordInizializzata();
        if (!coordMappaLeaflet || !btnSediVvf) return;
        if (layerTutteSedi) {
            coordMappaLeaflet.removeLayer(layerTutteSedi);
            layerTutteSedi = null;
            btnSediVvf.classList.remove("attivo");
            return;
        }
        btnSediVvf.disabled = true;
        try {
            const sedi = await caricaSedi();
            if (layerTutteSedi) return;   // acceso nel frattempo da un'altra chiamata
            const sigle = sigleSediVisibili();
            const primo = sediPrimoInterventoSulTarget(sedi);
            const filtrate = senzaDoppioni(sedi.filter(s => sigle.has(String(s.sigla || "").toUpperCase()) || primo.has(chiaveSede(s))));
            const renderer = L.canvas({ padding: 0.5 });
            const ordinate = [...filtrate].sort((a, b) => (a.tipo === "centrale") - (b.tipo === "centrale"));
            layerTutteSedi = L.layerGroup(ordinate.map(s => {
                const centrale = s.tipo === "centrale";
                const m = L.circleMarker([s.lat, s.lon], {
                    renderer, radius: centrale ? 9 : 5, weight: centrale ? 3 : 1,
                    color: centrale ? COLORE_SQUADRA : "#121212",
                    fillColor: (TIPI_SEDE[s.tipo] || TIPI_SEDE.altro).colore, fillOpacity: 0.95,
                    bubblingMouseEvents: false,   // il clic non deve posare punti sulla carta
                });
                m.bindTooltip(testoSicuro(etichettaSede(s)), {
                    permanent: true, direction: "right", offset: [centrale ? 9 : 6, 0], className: "sede-etichetta",
                });
                m.bindPopup(() => popupSedeConTasto({ ...s, distanzaAriaKm: 0 }, null));
                m.on("click", () => clicSuSede(s, null, popupSede(s, null)));
                agganciaTastoPopupSede(m, s, null);
                return m;
            })).addTo(coordMappaLeaflet);
            if (!coordMappaLeaflet._etichetteSedi) {
                coordMappaLeaflet._etichetteSedi = true;
                coordMappaLeaflet.on("zoomend", etichetteSediPerZoom);
            }
            etichetteSediPerZoom();
            btnSediVvf.classList.add("attivo");
        } catch (err) {
            console.error("Sedi VVF: DB non disponibile:", err);
            mostraErrore("Impossibile leggere il DB delle sedi (db/sedi): " + err.message);
        } finally {
            btnSediVvf.disabled = false;
        }
    }

    if (btnSediVvf) btnSediVvf.addEventListener("click", commutaTutteLeSedi);

    // ==========================================================
    // RIGHELLO (solo BIS): misura sulla carta di coordinate, distanza e
    // area. Controllo 📐 sotto lo zoom; mentre si misura i clic sulla carta
    // servono solo al righello (non posano target né squadra). Ogni valore
    // nel popup si copia con un clic (data-copia, listener comune della carta).
    // ==========================================================
    let misuraAttiva = null;          // null | "punto" | "distanza" | "area"
    let misuraPunti = [];
    let misuraLivello = null;
    let controlloRighello = null;

    function areaGeodeticaM2(punti) {
        // poligono sulla sfera (formula di Chamberlain-Duquette), esatta per le misure di campo
        if (punti.length < 3) return 0;
        const R = 6378137, rad = Math.PI / 180;
        let s = 0;
        for (let i = 0; i < punti.length; i++) {
            const a = punti[i], b = punti[(i + 1) % punti.length];
            s += (b.lng - a.lng) * rad * (2 + Math.sin(a.lat * rad) + Math.sin(b.lat * rad));
        }
        return Math.abs(s * R * R / 2);
    }
    function lunghezzaKm(punti, chiusa) {
        let km = 0;
        for (let i = 1; i < punti.length; i++) km += distanzaKmHaversine(punti[i - 1].lat, punti[i - 1].lng, punti[i].lat, punti[i].lng);
        if (chiusa && punti.length > 2) km += distanzaKmHaversine(punti[punti.length - 1].lat, punti[punti.length - 1].lng, punti[0].lat, punti[0].lng);
        return km;
    }
    const numIt = (n, dec) => n.toLocaleString("it-IT", { minimumFractionDigits: dec, maximumFractionDigits: dec });
    const voceCopia = (etichetta, testo) =>
        `<div class="righello-voce"><span class="righello-et">${etichetta}</span> <span class="cliccabile-copia" data-copia="${testoSicuro(testo).replace(/"/g, "&quot;")}" title="Clicca per copiare">${testoSicuro(testo)}</span></div>`;

    function contenutoMisura() {
        const p = misuraPunti;
        if (misuraAttiva === "punto" && p.length) {
            const { lat, lng } = p[p.length - 1];
            return `<strong>📍 Coordinate</strong>`
                + voceCopia("DD", formattaDD(lat, lng))
                + voceCopia("DMM", formattaDMM(lat, lng))
                + voceCopia("DMS", formattaDMS(lat, lng))
                + voceCopia("UTM", formattaUTMTesto(lat, lng))
                + voceCopia("SO115", `${formattaSO115Lon(lng)} ${formattaSO115Lat(lat)}`)
                + `<button type="button" class="righello-centra" data-lat="${lat}" data-lon="${lng}"
                     title="Usa questo punto come target dell'intervento">🎯 Centra qui</button>`;
        }
        if (misuraAttiva === "distanza" && p.length >= 2) {
            const km = lunghezzaKm(p, false);
            const ultimo = distanzaKmHaversine(p[p.length - 2].lat, p[p.length - 2].lng, p[p.length - 1].lat, p[p.length - 1].lng);
            const az = calcolaAzimut(p[p.length - 2].lat, p[p.length - 2].lng, p[p.length - 1].lat, p[p.length - 1].lng);
            return `<strong>📏 Distanza</strong> <small>(${p.length} punti)</small>`
                + voceCopia("Totale", km < 1 ? `${numIt(km * 1000, 0)} m` : `${numIt(km, 3)} km`)
                + voceCopia("Miglia naut.", `${numIt(km * 1000 / 1852, 3)} NM`)
                + voceCopia("Ultimo tratto", `${numIt(ultimo * 1000, 0)} m — Az ${String(Math.round(az) % 360).padStart(3, "0")}°`);
        }
        if (misuraAttiva === "area" && p.length >= 3) {
            const m2 = areaGeodeticaM2(p);
            return `<strong>⬠ Area</strong> <small>(${p.length} vertici)</small>`
                + voceCopia("m²", `${numIt(m2, 0)} m²`)
                + voceCopia("Ettari", `${numIt(m2 / 10000, 4)} ha`)
                + voceCopia("km²", `${numIt(m2 / 1e6, 4)} km²`)
                + voceCopia("Perimetro", `${numIt(lunghezzaKm(p, true) * 1000, 0)} m`);
        }
        const guida = { punto: "Clicca un punto sulla carta", distanza: "Clicca i punti del tracciato (almeno 2)", area: "Clicca i vertici dell'area (almeno 3)" };
        return `<em>${guida[misuraAttiva] || ""}</em>`;
    }

    function disegnaMisura() {
        if (!coordMappaLeaflet) return;
        if (misuraLivello) misuraLivello.clearLayers();
        else misuraLivello = L.layerGroup().addTo(coordMappaLeaflet);
        const p = misuraPunti;
        const stile = { color: "#ffd700", weight: 3, opacity: 0.95, dashArray: "6 5", interactive: false };
        if (misuraAttiva === "distanza" && p.length >= 2) L.polyline(p, stile).addTo(misuraLivello);
        if (misuraAttiva === "area" && p.length >= 2) L.polygon(p, { ...stile, fillColor: "#ffd700", fillOpacity: 0.15 }).addTo(misuraLivello);
        p.forEach(ll => L.circleMarker(ll, { radius: 4, color: "#121212", weight: 1, fillColor: "#ffd700", fillOpacity: 1, interactive: false }).addTo(misuraLivello));
        if (p.length) {
            L.popup({ closeButton: false, autoClose: false, closeOnClick: false, autoPan: true, autoPanPadding: [20, 20], className: "righello-popup", offset: [0, -6] })
                .setLatLng(p[p.length - 1]).setContent(contenutoMisura()).addTo(misuraLivello);
        }
    }

    function aggiornaControlloRighello() {
        if (!controlloRighello) return;
        const box = controlloRighello.getContainer();
        box.querySelectorAll("[data-misura]").forEach(b => b.classList.toggle("attivo", b.dataset.misura === misuraAttiva));
        box.classList.toggle("in-misura", !!misuraAttiva);
        const c = document.getElementById("coord-mappa");
        if (c) c.classList.toggle("coord-cur-misura", !!misuraAttiva);
        if (coordMappaLeaflet) {
            if (misuraAttiva) coordMappaLeaflet.doubleClickZoom.disable();
            else coordMappaLeaflet.doubleClickZoom.enable();
        }
    }

    function avviaMisura(tipo) {
        // stesso tipo premuto di nuovo = si esce
        if (misuraAttiva === tipo) { chiudiMisura(); return; }
        misuraAttiva = tipo;
        misuraPunti = [];
        puntoInAttesa = null; aggiornaCursoreMappa();   // il righello ha la precedenza sui mirini
        if (coordMappaLeaflet) coordMappaLeaflet.closePopup();
        disegnaMisura();
        aggiornaControlloRighello();
    }

    function chiudiMisura() {
        misuraAttiva = null;
        misuraPunti = [];
        if (misuraLivello) misuraLivello.clearLayers();
        aggiornaControlloRighello();
        // in "Scelta su mappa" senza target torna pronto il mirino rosso
        if (selectFormato && selectFormato.value === "mappa" && !coordinateTargetCorrenti) armaPosa("target");
    }

    function clicMisura(e) {
        if (!misuraAttiva) return false;
        if (misuraAttiva === "punto") misuraPunti = [e.latlng];
        else misuraPunti.push(e.latlng);
        disegnaMisura();
        return true;
    }

    // "Centra qui": il punto misurato diventa il target (come un clic in
    // "Scelta su mappa"); il righello si chiude e si resta sulla carta
    document.addEventListener("click", ev => {
        const b = ev.target.closest("#coord-mappa .righello-centra");
        if (!b) return;
        ev.preventDefault();
        ev.stopPropagation();
        const lat = parseFloat(b.dataset.lat), lon = parseFloat(b.dataset.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
        if (controlloRighello) controlloRighello.getContainer().classList.remove("aperto");
        chiudiMisura();
        posaTarget(lat, lon, { spostamento: true });
    });

    // Selettore sfondi (fireops-sfondi.js) di tutte le carte della BIS: il
    // pannello aperto si richiude da solo quando il mouse esce dal suo bordo
    document.addEventListener("mouseout", ev => {
        const pannello = ev.target.closest && ev.target.closest(".fos.aperto");
        if (!pannello) return;
        if (ev.relatedTarget && pannello.contains(ev.relatedTarget)) return;
        // la barra dei tasti accanto (zoom, righello) sta dentro il riquadro: non è "uscire"
        if (ev.relatedTarget && pannello.parentElement && pannello.parentElement.contains(ev.relatedTarget)) return;
        pannello.classList.remove("aperto");
    });

    function creaRighello() {
        if (!coordMappaLeaflet || controlloRighello) return;
        const Controllo = L.Control.extend({
            options: { position: "bottomleft" },
            onAdd() {
                const box = L.DomUtil.create("div", "leaflet-bar righello-ctrl");
                box.innerHTML = `
                    <a href="#" class="righello-apri" title="Righello: coordinate, distanza, area">📐</a>
                    <div class="righello-menu">
                        <a href="#" data-misura="punto" title="Coordinate di un punto">📍</a>
                        <a href="#" data-misura="distanza" title="Distanza">📏</a>
                        <a href="#" data-misura="area" title="Area">⬠</a>
                        <a href="#" data-azione="indietro" title="Togli l'ultimo punto">↶</a>
                        <a href="#" data-azione="chiudi" title="Chiudi righello">✕</a>
                    </div>`;
                L.DomEvent.disableClickPropagation(box);
                L.DomEvent.disableScrollPropagation(box);
                // Uscendo col mouse il menu si richiude, come il selettore
                // sfondi; non mentre si misura (servono ↶ e ✕)
                box.addEventListener("mouseleave", () => { if (!misuraAttiva) box.classList.remove("aperto"); });
                box.addEventListener("click", ev => {
                    const a = ev.target.closest("a");
                    if (!a) return;
                    ev.preventDefault();
                    if (a.classList.contains("righello-apri")) {
                        box.classList.toggle("aperto");
                        if (!box.classList.contains("aperto")) chiudiMisura();
                        return;
                    }
                    if (a.dataset.misura) { avviaMisura(a.dataset.misura); return; }
                    if (a.dataset.azione === "indietro") { misuraPunti.pop(); disegnaMisura(); return; }
                    if (a.dataset.azione === "chiudi") { box.classList.remove("aperto"); chiudiMisura(); }
                });
                return box;
            },
        });
        controlloRighello = new Controllo().addTo(coordMappaLeaflet);
    }

    // "Scelta su mappa": si sceglie il punto guardando le sedi, quindi il
    // livello Sedi VVF si accende (se era stato spento)
    function accendiSediVvf() { if (!layerTutteSedi) commutaTutteLeSedi(); }
    if (selectFormato) {
        selectFormato.addEventListener("change", () => { if (selectFormato.value === "mappa") accendiSediVvf(); });
        if (selectFormato.value === "mappa") setTimeout(accendiSediVvf, 0);
    }

    // Elenco a comparsa delle modalità + tasto Calcola. Il tasto porta in
    // data-profilo la modalità del motore ("auto", "piedi", "linea-diretta"):
    // lo legge il listener comune dei pulsanti di percorso. Le misure del
    // camion si vedono solo con "Camion" scelto.
    const selectModalita = document.getElementById("coord-modalita-percorso");
    const btnCalcolaModalita = document.getElementById("btn-coord-calcola-modalita");
    const PROFILO_DA_SCELTA = { camion: "auto", autovettura: "auto", piedi: "piedi", "linea-diretta": "linea-diretta" };
    function applicaSceltaModalita() {
        const scelta = selectModalita ? selectModalita.value : "camion";
        if (scelta === "camion" || scelta === "autovettura") veicoloScelto = scelta;
        if (btnCalcolaModalita) btnCalcolaModalita.dataset.profilo = PROFILO_DA_SCELTA[scelta] || "auto";
        const pulsantiera = document.querySelector("#coord-tab-content-mappa .coord-mappa-pulsantiera");
        if (pulsantiera) pulsantiera.classList.toggle("camion-visibile", scelta === "camion");
        evidenziaProfiloPercorso();
    }
    if (selectModalita) selectModalita.addEventListener("change", applicaSceltaModalita);
    applicaSceltaModalita();

    if (btnRepartiVolo) {
        btnRepartiVolo.addEventListener("click", mostraSediPrimoIntervento);
    }

    const chiusuraModaleRepartiVolo = document.getElementById("modal-reparti-volo-close");
    if (chiusuraModaleRepartiVolo) chiusuraModaleRepartiVolo.addEventListener("click", chiudiModaleRepartiVolo);
    if (modaleRepartiVolo) {
        modaleRepartiVolo.addEventListener("click", (e) => {
            if (e.target === modaleRepartiVolo) chiudiModaleRepartiVolo();
        });
    }
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && modaleRepartiVolo && modaleRepartiVolo.style.display === "flex") {
            chiudiModaleRepartiVolo();
        }
    });

    // ==========================================================
    // MESSAGGIO ALLE SQUADRE VF: prefisso + numero + 3 pulsanti di invio
    // ==========================================================
    const inputMsgPrefisso = document.getElementById("coord-msg-prefisso-input");
    const hiddenMsgPrefisso = document.getElementById("coord-msg-prefisso");
    const dropdownMsgPrefisso = document.getElementById("coord-msg-prefisso-dropdown");
    const inputMsgNumero = document.getElementById("coord-msg-numero");
    const textareaMsg = document.getElementById("coord-msg-testo");
    const btnMsgWhatsappWeb = document.getElementById("coord-btn-whatsapp-web");
    const btnMsgWhatsappApp = document.getElementById("coord-btn-whatsapp-app");
    const btnMsgTelegram = document.getElementById("coord-btn-invia-telegram");

    const PREFISSO_PREDEFINITO_COORD = "39";

    function validaCampiMessaggioCoord() {
        const prefissoOk = !!(hiddenMsgPrefisso && hiddenMsgPrefisso.value);
        const numeroOk = !!(inputMsgNumero && inputMsgNumero.value.trim());
        if (inputMsgPrefisso) inputMsgPrefisso.classList.toggle("campo-mancante", !prefissoOk);
        if (inputMsgNumero) inputMsgNumero.classList.toggle("campo-mancante", !numeroOk);
        const tuttiCompilati = prefissoOk && numeroOk && !!coordinateTargetCorrenti && !!comandoAttivoCache;
        [btnMsgWhatsappWeb, btnMsgWhatsappApp, btnMsgTelegram].forEach(btn => { if (btn) btn.disabled = !tuttiCompilati; });
        return { prefissoOk, numeroOk, tuttiCompilati };
    }

    function costruisciMessaggioCoordinate() {
        if (!comandoAttivoCache) return "Seleziona prima un Comando dalla schermata iniziale per generare il messaggio.";
        if (!coordinateTargetCorrenti) return "Converti prima delle coordinate per generare il messaggio.";

        const { lat, lon } = coordinateTargetCorrenti;
        const nomeComando = (comandoAttivoCache.Comando || "").toUpperCase();
        const valoreEmergenza = comandoAttivoCache["115/NUE OUT"] || "112";
        const numeroEmergenzaFormattato = String(valoreEmergenza).split("").join(" ");
        const canale = comandoAttivoCache["Canale Radio Comando"] || "-";

        const righe = [
            `🚒 *Vigili del Fuoco ${nomeComando}* 🚒`,
            "Questo è un messaggio generato automaticamente.",
            "Per tutte le richieste di soccorso chiami il",
            "☎️🆘️",
            `*${numeroEmergenzaFormattato}*`,
            "🇪🇺🇮🇹",
            "",
            `*Canale Radio Provinciale VHF: ${canale}*`,
            "",
            "*Coordinate Intervento:*",
            "*Dd*",
            formattaDdMessaggio(lat, lon),
            "*DMm*",
            formattaDMmMessaggio(lat, lon),
            "*DMSs*",
            formattaDMSsMessaggio(lat, lon),
            "*Open Location Code*",
            olcEncode(lat, lon, 11),
            "",
            "*Appunti*",
            formattaDD(lat, lon),
            "",
            "*Google Maps*",
            urlGoogleMapsPunto(lat, lon),
            "",
            costruisciPieDiPaginaCoord(),
        ];
        return righe.join("\n");
    }

    function aggiornaAnteprimaMessaggioCoordinate() {
        if (!textareaMsg) return;
        textareaMsg.value = costruisciMessaggioCoordinate();
        validaCampiMessaggioCoord();

        const elComandoInfo = document.getElementById("coord-msg-comando-info");
        if (elComandoInfo) {
            elComandoInfo.textContent = comandoAttivoCache
                ? `Comando attivo: ${(comandoAttivoCache.Comando || "").toUpperCase()}`
                : "Nessun Comando attivo — selezionalo dalla schermata iniziale (☰).";
        }
    }

    aggiornaAnteprimaMessaggioCoordinate(); // stato iniziale: già "Nessun Comando attivo..." finché non arriva il fetch

    if (inputMsgPrefisso && hiddenMsgPrefisso && dropdownMsgPrefisso) {
        FireOps.caricaJson("/FireOps/db/prefissi.json")
            .then(listaPrefissi => {
                const combo = creaComboRicercabileCoord({
                    input: inputMsgPrefisso,
                    hidden: hiddenMsgPrefisso,
                    dropdown: dropdownMsgPrefisso,
                    elenco: listaPrefissi,
                    cercaValore: p => p.Valore,
                    mostraTesto: p => p.Prefissi,
                    onScelta: validaCampiMessaggioCoord,
                });
                if (listaPrefissi.some(p => p.Valore === PREFISSO_PREDEFINITO_COORD)) {
                    combo.impostaValore(PREFISSO_PREDEFINITO_COORD);
                }
                validaCampiMessaggioCoord();
            })
            .catch(err => console.error("Convertitore: prefissi.json non disponibile:", err));
    }

    // ==========================================================
    // COMBO COMUNE (scheda Indirizzo): autocompletamento da comuni.json,
    // con CAP compilato automaticamente alla selezione
    // ==========================================================
    const inputComuneIndirizzo = document.getElementById("coord-indirizzo-comune-input");
    const hiddenComuneIndirizzo = document.getElementById("coord-indirizzo-comune");
    const dropdownComuneIndirizzo = document.getElementById("coord-indirizzo-comune-dropdown");
    if (inputComuneIndirizzo && hiddenComuneIndirizzo && dropdownComuneIndirizzo) {
        FireOps.caricaJson("/FireOps/db/comuni.json")
            .then(listaComuni => {
                creaComboRicercabileCoord({
    input: inputComuneIndirizzo,
    hidden: hiddenComuneIndirizzo,
    dropdown: dropdownComuneIndirizzo,
    elenco: listaComuni,
    cercaValore: c => c["Denominazione (Italiana e straniera)"],
    mostraTesto: c => `${c["Denominazione (Italiana e straniera)"]} (${c["Sigla automobilistica"] || "?"})`,
    testoSelezionato: c => `${c["Denominazione (Italiana e straniera)"]} (${c["Sigla automobilistica"] || "?"})`,
    onScelta: aggiornaBottoneConverti
});
            })
            .catch(err => console.error("Convertitore: comuni.json non disponibile:", err));
    }

    if (inputMsgNumero) inputMsgNumero.addEventListener("input", validaCampiMessaggioCoord);

    function numeroCompletoPulitoCoord() {
        const prefisso = (hiddenMsgPrefisso && hiddenMsgPrefisso.value || "").replace(/\D/g, "");
        const numero = (inputMsgNumero && inputMsgNumero.value || "").replace(/\D/g, "");
        return { prefisso, numero };
    }

    if (btnMsgWhatsappWeb) {
        btnMsgWhatsappWeb.addEventListener("click", () => {
            if (!validaCampiMessaggioCoord().tuttiCompilati) return;
            aggiornaAnteprimaMessaggioCoordinate();
            const { prefisso, numero } = numeroCompletoPulitoCoord();
            if (!numero) { alert("Inserisci un numero di telefono valido."); return; }
            const testoCodificato = encodeURIComponent(textareaMsg.value);
            window.open(`https://web.whatsapp.com/send?phone=${prefisso}${numero}&text=${testoCodificato}`, "_blank", "noopener");
        });
    }
    if (btnMsgWhatsappApp) {
        btnMsgWhatsappApp.addEventListener("click", () => {
            if (!validaCampiMessaggioCoord().tuttiCompilati) return;
            aggiornaAnteprimaMessaggioCoordinate();
            const { prefisso, numero } = numeroCompletoPulitoCoord();
            if (!numero) { alert("Inserisci un numero di telefono valido."); return; }
            const testoCodificato = encodeURIComponent(textareaMsg.value);
            window.location.href = `whatsapp://send?phone=${prefisso}${numero}&text=${testoCodificato}`;
        });
    }
    if (btnMsgTelegram) {
        btnMsgTelegram.addEventListener("click", () => {
            if (!validaCampiMessaggioCoord().tuttiCompilati) return;
            aggiornaAnteprimaMessaggioCoordinate();
            const testo = textareaMsg.value;
            if (!testo.trim()) { alert("Il messaggio è vuoto."); return; }
            navigator.clipboard.writeText(testo).catch(() => { });
            const { prefisso, numero } = numeroCompletoPulitoCoord();
            if (numero) window.open(`https://t.me/+${prefisso}${numero}`, "_blank", "noopener");
            else window.open(`https://t.me/share/url?url=&text=${encodeURIComponent(testo)}`, "_blank", "noopener");
        });
    }

    // ==========================================================
    // PULSANTE "CONVERTI"
    // ==========================================================
    const btnConverti = document.getElementById("btn-coord-converti");

    if (btnConverti) {
        btnConverti.addEventListener("click", async (event) => {
            // Stato "Modifica dati inseriti": il pulsante non converte, riporta
            // su Input. Il ritorno a "Converti" lo fa il primo tocco su un campo.
            if (conversioneFatta) {
                conversioneFatta = false;
                aggiornaBottoneConverti();
                impostaSchedaColonnaAttiva("input");
                return;
            }
            nascondiErrore();
            const formatoScelto = selectFormato ? selectFormato.value : "dd";
            if (formatoScelto === "mappa") {
                event.stopPropagation();
                impostaSchedaColonnaAttiva("mappa");
                return;
            }
            if (formatoScelto === "gps") {
                const testoOriginale = btnConverti.textContent;
                btnConverti.disabled = true;
                btnConverti.textContent = "📍 Rilevamento in corso…";
                try {
                    const p = await posizioneCorrente();
                    await elaboraCoordinateConvertite(p.lat, p.lon);
                    // L'accuratezza è il raggio entro cui sta davvero il punto:
                    // va letta prima di dettarlo via radio
                    const avviso = elementoAvvisoIndirizzo();
                    if (avviso) {
                        const m = Math.round(p.accuratezza || 0);
                        const ok = m > 0 && m <= 50;
                        avviso.style.color = ok ? "var(--text-muted, #9aa0a6)" : "#ffd700";
                        avviso.innerHTML = `${ok ? "✅" : "⚠️"} <strong>Posizione del dispositivo — precisione ± ${m} m</strong>`
                            + (ok ? "" : "<br>Precisione bassa: verifica il punto sulla mappa prima di inviarlo.");
                        avviso.style.display = "block";
                    }
                } catch (err) {
                    mostraErrore(err.message);
                } finally {
                    btnConverti.disabled = false;
                    btnConverti.textContent = testoOriginale;
                    aggiornaBottoneConverti();
                }
                return;
            }
            let coordinate = null;

            let esitoIndirizzo = null;

            if (formatoScelto === "indirizzo") {
                const via = (document.getElementById("coord-indirizzo-via").value || "").trim();
                const { comune, sigla } = comuneEProvinciaSelezionati();

                if (!via && !comune) {
                    mostraErrore("Inserisci almeno indirizzo o comune.");
                    return;
                }

                // La cascata di tentativi può durare qualche secondo: il
                // pulsante lo dice, invece di sembrare bloccato
                const testoOriginaleBottone = btnConverti.textContent;
                btnConverti.disabled = true;
                btnConverti.textContent = "🔎 Ricerca indirizzo in corso…";
                try {
                    esitoIndirizzo = await geocodificaIndirizzo(via, comune, sigla);
                } catch (err) {
                    console.error("Geocoding indirizzo non disponibile:", err);
                    mostraErrore("Servizio di geocoding non raggiungibile al momento.");
                    return;
                } finally {
                    btnConverti.disabled = false;
                    btnConverti.textContent = testoOriginaleBottone;
                    aggiornaBottoneConverti();
                }

                if (!esitoIndirizzo) {
                    mostraErrore(comune
                        ? `Nessun risultato per "${via || comune}" nel comune di ${comune}. Controlla il nome della via, oppure prova senza numero civico.`
                        : "Indirizzo non trovato. Prova a essere più specifico.");
                    return;
                }
                coordinate = { lat: esitoIndirizzo.lat, lon: esitoIndirizzo.lon };
            } else {
                coordinate = leggiCoordinateSelezionate();
                if (!coordinate) return;
            }

            await elaboraCoordinateConvertite(coordinate.lat, coordinate.lon);

            // Dopo il rendering, perché elaboraCoordinateConvertite() azzera
            // errori e avvisi all'inizio
            if (esitoIndirizzo) mostraEsitoIndirizzo(esitoIndirizzo);
        });
    }

// ==========================================================
    // COMANDO COMPETENTE SUL PUNTO CONVERTITO
    //
    // La competenza è provinciale: si cerca per targa, non per vicinanza.
    // Il Comando più vicino in linea d'aria può stare in un'altra provincia,
    // e mandarci la squadra sarebbe un errore di giurisdizione.
    // ==========================================================
    function comandoPerSigla(sigla) {
        if (!sigla) return null;
        const elenco = window.FireOpsComandi || [];
        return elenco.find(c => String(c.Provincia || "").trim().toUpperCase() === sigla) || null;
    }

    function rimuoviMarkerComandoCompetente() {
        if (coordMappaLeaflet && coordMarkerComando) coordMappaLeaflet.removeLayer(coordMarkerComando);
        coordMarkerComando = null;
    }

    // Target nuovo = terna diversa: i rombi vecchi non sono più i tre più vicini
    function rimuoviRepartiVoloDallaMappa() {
        rimuoviSediPrimoDallaMappa();   // BIS: anche le sedi di primo intervento
        repartiMostrati = [];
        if (coordMappaLeaflet && layerRepartiVolo) coordMappaLeaflet.removeLayer(layerRepartiVolo);
        layerRepartiVolo = null;
    }

    // Il marker NON sposta la vista: al centro resta il target, che è il punto
    // dell'intervento. Se il Comando competente è lontano resta fuori campo,
    // ed è corretto: la distanza si legge nel popup, non spostando l'inquadratura.
    function mostraComandoSuMappa(comando) {
        rimuoviMarkerComandoCompetente();
        if (!coordMappaLeaflet || !comando) return;

        const coord = estraiCoordinateComando(comando);
        if (!coord) return;

        const canale = comando["Canale Radio Comando"] || "-";
        const telefono = String(comando["Telefono SO Comando"] || "").trim() || "-";

        let distanza = "";
        if (coordinateTargetCorrenti) {
            const km = distanzaKmHaversine(coord.lat, coord.lon,
                coordinateTargetCorrenti.lat, coordinateTargetCorrenti.lon);
            const az = calcolaAzimut(coord.lat, coord.lon,
                coordinateTargetCorrenti.lat, coordinateTargetCorrenti.lon);
            distanza = `<br>${km.toFixed(1)} km dal target — Az ${String(Math.round(az)).padStart(3, "0")}°`;
        }

        coordMarkerComando = L.marker([coord.lat, coord.lon], {
            icon: iconaComandoCompetente(),
            title: `Comando competente: ${comando.Comando}`,
            zIndexOffset: -50,   // sotto il quadrato numerato della centrale: lo incornicia
        }).addTo(coordMappaLeaflet);

        // Il rombo va sulla SEDE CENTRALE del Comando (DB sedi), non
        // sull'indirizzo di comandi.json, che a volte è la sede
        // amministrativa. Si sceglie la centrale della stessa provincia più
        // vicina all'indirizzo; se il DB non risponde resta dov'è.
        const marker = coordMarkerComando;
        const sigla = String(comando.Provincia || "").toUpperCase();
        caricaSedi().then(sedi => {
            if (marker !== coordMarkerComando) return;   // nel frattempo è cambiato il target
            const centrali = sedi.filter(s => s.tipo === "centrale" && String(s.sigla).toUpperCase() === sigla);
            if (!centrali.length) return;
            const d = s => distanzaKmHaversine(s.lat, s.lon, coord.lat, coord.lon);
            const sede = centrali.reduce((a, b) => (d(b) < d(a) ? b : a));
            if (d(sede) > 30) return;
            marker.setLatLng([sede.lat, sede.lon]);
            if (coordinateTargetCorrenti) {
                const km = distanzaKmHaversine(sede.lat, sede.lon, coordinateTargetCorrenti.lat, coordinateTargetCorrenti.lon);
                const az = calcolaAzimut(sede.lat, sede.lon, coordinateTargetCorrenti.lat, coordinateTargetCorrenti.lon);
                distanza = `<br>${km.toFixed(1)} km dal target — Az ${String(Math.round(az)).padStart(3, "0")}°`;
            }
            marker.setPopupContent(`<strong>Comando ${testoSicuro(comando.Comando)}</strong><br>
                      ${testoSicuro(sede.nome)}<br>
                      CH VHF ${testoSicuro(canale)}<br>
                      TEL SO ${testoSicuro(telefono)}${distanza}`);
        }).catch(() => {});

        coordMarkerComando.bindPopup(`<strong>Comando ${testoSicuro(comando.Comando)}</strong><br>
                      CH VHF ${testoSicuro(canale)}<br>
                      TEL SO ${testoSicuro(telefono)}${distanza}`);

        // In attesa del punto di partenza (Soccorso o Calcola) il marker deve comportarsi da sfondo:
        // il clic appartiene alla mappa, ed è anzi il caso in cui si vuole
        // far partire la squadra proprio dal Comando. Fuori da quella
        // modalità torna consultabile col popup.
        coordMarkerComando.on("click", (e) => {
            if (puntoInAttesa !== "partenza" || !coordinateTargetCorrenti) return;
            puntoInAttesa = null;
            aggiornaCursoreMappa();
            coordMarkerComando.closePopup();
            calcolaEDisegnaPercorso(e.latlng.lat, e.latlng.lng);
        });
    }

    function mostraComandoCompetente(sigla) {
        const elNome = document.getElementById("coord-out-comando");
        const elCanale = document.getElementById("coord-out-comando-canale");
        const elTelefono = document.getElementById("coord-out-comando-telefono");
        if (!elNome) return;

        [elNome, elCanale, elTelefono].forEach(el => {
            if (!el) return;
            el.classList.remove("cliccabile");
            el.onclick = null;
        });

        const comando = comandoPerSigla(sigla);
        if (!comando) {
            rimuoviMarkerComandoCompetente();
            elNome.textContent = sigla
                ? `Nessun Comando in elenco per la provincia ${sigla}`
                : "Provincia non determinata";
            if (elCanale) elCanale.textContent = "-";
            if (elTelefono) elTelefono.textContent = "-";
            return;
        }

        // Se il punto cade fuori dalla provincia del Comando attivo, la cosa
        // va detta: è esattamente il caso in cui questo dato serve
        const attivo = comandoAttivoCache && String(comandoAttivoCache.Provincia || "").toUpperCase();
        const fuori = attivo && attivo !== sigla ? " ⚠️ fuori dal Comando attivo" : "";
        elNome.textContent = `${comando.Comando} (${sigla})${fuori}`;

        if (elCanale) elCanale.textContent = comando["Canale Radio Comando"] || "-";

        const telefono = String(comando["Telefono SO Comando"] || "").trim();
        if (elTelefono) {
            if (telefono) rendiCopiabile(elTelefono, telefono, telefono.replace(/\s+/g, ""));
            else elTelefono.textContent = "-";
        }
        mostraComandoSuMappa(comando);
    }

    // Logica di rendering condivisa: usata sia dal pulsante "Converti" sia
    // dal click diretto sulla mappa (che passa già una coppia lat/lon)
    async function elaboraCoordinateConvertite(lat, lon, { restaSuMappa = false, puntoDallaCarta = false } = {}) {
        nascondiErrore();
        puntoInAttesa = null;
        aggiornaCursoreMappa();

        if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
            mostraErrore("Coordinate fuori range (latitudine -90/90, longitudine -180/180).");
            return;
        }

        // Si mostra la forma leggibile, si copia quella senza simboli
        [["coord-out-dd", formattaDDUscita(lat, lon)],
         ["coord-out-dmm", formattaDMM(lat, lon)],
         ["coord-out-dms", formattaDMS(lat, lon)]].forEach(([id, testo]) => {
            rendiCopiabile(document.getElementById(id), testo, testoSoloNumeri(testo));
        });
        try {
            rendiCopiabile(document.getElementById("coord-out-olc"), olcEncode(lat, lon, 11));
        } catch (err) {
            const el = document.getElementById("coord-out-olc");
            if (el) { el.textContent = "Non calcolabile"; el.classList.remove("cliccabile"); el.onclick = null; }
        }
        rendiCopiabile(document.getElementById("coord-out-utm"), formattaUTMTesto(lat, lon));
        rendiCopiabile(document.getElementById("coord-out-so115-lon"), formattaSO115Lon(lon));
        rendiCopiabile(document.getElementById("coord-out-so115-lat"), formattaSO115Lat(lat));

        const elMaps = document.getElementById("coord-out-maps");
        if (elMaps) {
            elMaps.innerHTML = `<a href="${urlGoogleMapsPunto(lat, lon)}" target="_blank" rel="noopener" class="indirizzo-link">📍 Apri in Google Maps</a>`
                + ` · <a href="#" class="indirizzo-link" id="coord-out-streetview">🚶 Street View</a>`;
            const sv = document.getElementById("coord-out-streetview");
            if (sv) sv.addEventListener("click", (e) => { e.preventDefault(); apriStreetView(lat, lon); });
        }

        ["coord-out-comando", "coord-out-comando-canale", "coord-out-comando-telefono"].forEach(id => {
            const el = document.getElementById(id);
            if (el) { el.textContent = "Ricerca in corso…"; el.classList.remove("cliccabile"); el.onclick = null; }
        });

        const elToponimo = document.getElementById("coord-out-toponimo");
        if (elToponimo) { elToponimo.textContent = "Ricerca in corso…"; elToponimo.classList.remove("cliccabile"); elToponimo.onclick = null; }

        const elQuota = document.getElementById("coord-out-quota");
        if (elQuota) { elQuota.textContent = "Ricerca in corso…"; elQuota.classList.remove("cliccabile"); elQuota.onclick = null; }

        if (elRisultati) elRisultati.style.display = "block";
        const elDatiNotaVuota = document.getElementById("coord-dati-nota-vuota");
        if (elDatiNotaVuota) elDatiNotaVuota.style.display = "none";

        // Convertito: si passa da sé alla scheda dei risultati, che è il
        // motivo per cui si è premuto Converti
        // Uno spostamento dalla carta resta sulla carta; una conversione
        // mostra i risultati
        impostaSchedaColonnaAttiva(restaSuMappa ? "mappa" : "output");
        conversioneFatta = true;
        aggiornaBottoneConverti();

        centraMappaSulTarget(lat, lon, { puntoDallaCarta });
        aggiornaStreetViewSeAperto(lat, lon);
        mostraEffemeridiPunto(lat, lon);
        aggiornaAnteprimaMessaggioCoordinate();

        // Nuova conversione: il percorso calcolato verso il target precedente
        // viene sempre cancellato (la tipologia scelta invece resta)
        rimuoviRepartiVoloDallaMappa();
        azzeraPercorso({ mantieniTipologia: true });

        const [esitoToponimo, quota] = await Promise.all([
            geocodingInverso(lat, lon),
            recuperaQuota(lat, lon),
        ]);
        rendiCopiabile(elToponimo, esitoToponimo.toponimo);
        rendiCopiabile(elQuota, quota);
        mostraComandoCompetente(esitoToponimo.sigla);
        impostaSiglaCompetenteSedi(esitoToponimo.sigla);
    }

    // ==========================================================
    // SCHEDA/COLONNA ATTIVA: Dati / Mappa / Messaggio.
    // Un'unica funzione gestisce sia il cambio scheda in modalità ridotta
    // sia l'evidenziazione col bordo giallo della colonna attiva quando
    // il pannello è espanso (le 3 colonne sono tutte visibili insieme,
    // ma solo una è "quella su cui stiamo lavorando").
    // ==========================================================
    const pulsantiScheda = document.querySelectorAll(".coord-tab-btn");
    const contenutiScheda = {
        input: document.getElementById("coord-tab-content-input"),
        output: document.getElementById("coord-tab-content-output"),
        mappa: document.getElementById("coord-tab-content-mappa"),
        messaggio: document.getElementById("coord-tab-content-messaggio"),
    };

    const CHIAVE_STORAGE_TAB_COORD = "fireops_coord_tab_attiva";

    function impostaSchedaColonnaAttiva(chiave, salva = true) {
        const corpoSchede = document.querySelector(".coord-tab-corpo");
        const espanso = !!(corpoSchede && corpoSchede.closest(".pannello-fullscreen"));

        // Scheda della colonna di sinistra: coincide con quella chiesta,
        // tranne quando si chiede la mappa, che sta a destra e non la cambia
        let schedaSinistra = chiave;
        if (corpoSchede) {
            corpoSchede.classList.remove("corpo-tab-primo-attivo", "corpo-tab-centro-attivo", "corpo-tab-ultimo-attivo");
            if (chiave !== "mappa") {
                ["input", "output", "messaggio"].forEach(k => {
                    corpoSchede.classList.toggle("sx-" + k, k === chiave);
                });
            } else {
                schedaSinistra = ["input", "output", "messaggio"]
                    .find(k => corpoSchede.classList.contains("sx-" + k)) || "input";
                corpoSchede.classList.add("sx-" + schedaSinistra);
            }
        }

        // Le linguette sono tre, la mappa non ne ha una. Espanso: resta accesa
        // quella del riquadro bordato di giallo a sinistra, altrimenti il bordo
        // resta senza etichetta. Ridotto: la mappa copre tutto e nessuna
        // linguetta è accesa, perché nessuna corrisponde a ciò che si vede.
        const linguettaAccesa = (chiave === "mappa" && !espanso) ? null : schedaSinistra;
        pulsantiScheda.forEach(p => p.classList.toggle("attivo", p.dataset.tab === linguettaAccesa));

        Object.entries(contenutiScheda).forEach(([k, el]) => {
            if (!el) return;
            el.style.display = k === chiave ? "block" : "none";
            const colonna = el.closest(".coord-colonna");
            if (colonna) colonna.classList.toggle("attiva", k === chiave);
        });
        if (salva) {
            try { sessionStorage.setItem(CHIAVE_STORAGE_TAB_COORD, chiave); } catch (err) { }
        }
    }

    pulsantiScheda.forEach(pulsante => {
        pulsante.addEventListener("click", () => impostaSchedaColonnaAttiva(pulsante.dataset.tab));
    });

    let tabInizialeCoord = "input";
    try {
        const tabSalvata = sessionStorage.getItem(CHIAVE_STORAGE_TAB_COORD);
        if (tabSalvata && contenutiScheda[tabSalvata]) tabInizialeCoord = tabSalvata;
    } catch (err) { }
    impostaSchedaColonnaAttiva(tabInizialeCoord, false); // false: non ri-salvare quello che abbiamo appena letto

    // Riapertura con "Scelta su mappa" già selezionato: mirino rosso pronto
    if (selectFormato && selectFormato.value === "mappa" && !coordinateTargetCorrenti) armaPosa("target");

    // Esc annulla uno spostamento. Il primo target non si annulla: senza
    // mirino, in "Scelta su mappa" non ci sarebbe modo di posarlo.
    document.addEventListener("keydown", (e) => {
        if (e.key !== "Escape" || !puntoInAttesa) return;
        if (puntoInAttesa === "target" && !coordinateTargetCorrenti) return;
        puntoInAttesa = null;
        aggiornaCursoreMappa();
    });
    
    // ==========================================================
    // FORMATO "GRADI DECIMALI DA APPUNTI" — lettura tollerante
    //
    // Una casella sola: si incolla quello che arriva (SO115, Maps, un
    // messaggio, una mail) e la conversione parte da sé. Si accettano:
    //  - separatori virgola, punto e virgola, spazi, tab, a capo;
    //  - decimali col punto o con la virgola (45,123 9,456);
    //  - etichette lat/lon, latitudine/longitudine, x/y (x = longitudine);
    //  - lettere di emisfero N S E W O (anche Nord, Sud, Est, Ovest);
    //  - gradi/primi/secondi con i simboli ° ' " (45°07'12.3"N 9°10'05"E);
    //  - link di Google Maps (@45.1,9.2 · q=45.1,9.2 · !3d45.1!4d9.2);
    //  - ordine invertito (longitudine prima): riconosciuto dalle
    //    etichette o, senza etichette, perché il primo numero sta nelle
    //    longitudini italiane (6-19) e il secondo nelle latitudini (35-48).
    // Il campo NON è .coord-campo-num: quel filtro toglierebbe le virgole.
    // ==========================================================
    const TESTO_ERRORE_APPUNTI =
        "Coordinate non riconosciute negli appunti: servono latitudine e longitudine " +
        "(es. 45.123456, 9.123456), un link di mappa, un Plus Code o UTM";

    const ITALIA_LAT = [35, 48];
    const ITALIA_LON = [6, 19];
    const dentro = (v, [a, b]) => v >= a && v <= b;
    const valida = c => c && Number.isFinite(c.lat) && Number.isFinite(c.lon)
        && Math.abs(c.lat) <= 90 && Math.abs(c.lon) <= 180;

    function numeroAppunti(t) { return parseFloat(String(t).replace(",", ".")); }

    // Lettura completa (link, Plus Code, UTM/MGRS, gradi in ogni forma, testo
    // di un messaggio): coordinate-appunti.js. Il Comando attivo fa da
    // riferimento per Plus Code corti e UTM senza zona.
    function leggiTutteAppunti(testo) {
        if (window.FireOps && typeof window.FireOps.LeggiCoordinate === "function") {
            const rif = estraiCoordinateComando(comandoAttivoCache);
            return window.FireOps.LeggiCoordinate(testo, { riferimento: rif });
        }
        const c = leggiCoppiaAppuntiSemplice(testo);
        return c ? [{ ...c, formato: "gradi" }] : [];
    }
    function leggiCoppiaAppunti(testo) {
        return leggiTutteAppunti(testo)[0] || null;
    }

    function leggiCoppiaAppuntiSemplice(testoOriginale) {
        let t = String(testoOriginale || "")
            .replace(/[−‒–—]/g, "-")      // meno tipografici
            .replace(/[   ]/g, " ")
            .replace(/[º˚]/g, "°").replace(/[′’‘`´]/g, "'").replace(/[″“”]|''/g, '"')
            .trim();
        if (!t) return null;

        // 1. Link di Google Maps e simili
        const url = t.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/)
            || t.match(/[?&](?:q|query|ll|destination|daddr|center)=(-?\d+(?:\.\d+)?)\s*(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i)
            || t.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
        if (url) {
            const c = { lat: parseFloat(url[1]), lon: parseFloat(url[2]) };
            if (valida(c)) return c;
        }

        // 2. Sigle con numeri attaccati (SO115, A14, SP26...) non sono coordinate;
        //    una lettera di emisfero attaccata al numero (N45.1) invece sì
        t = t.replace(/\b(?![NSEWO]\d)[A-Za-z]{2,}\d+\w*/g, " ")
             .replace(/\b(?![NSEWO]\d)[A-DF-MPQRT-VX-Z]\d+\b/gi, " ");

        // 3. Virgola decimale: "45,123,9,456" (tutto attaccato) sono due numeri;
        //    altrove una virgola fra due cifre è decimale se il testo non usa
        //    già il punto come decimale
        const attaccate = t.match(/^(-?\d+),(\d+),(-?\d+),(\d+)$/);
        if (attaccate) t = `${attaccate[1]}.${attaccate[2]} ${attaccate[3]}.${attaccate[4]}`;
        else if (!/\d\.\d/.test(t)) t = t.replace(/(\d),(\d)/g, "$1.$2");

        const NUM = "([+-]?\\d+(?:\\.\\d+)?)";

        // 4. Etichette: lat/latitudine/y e lon/lng/longitudine/x
        const etLat = t.match(new RegExp(`\\b(?:lat(?:itudine|itude)?|y)\\b\\.?\\s*[:=]?\\s*${NUM}`, "i"));
        const etLon = t.match(new RegExp(`\\b(?:lon(?:gitudine|gitude)?|lng|long|x)\\b\\.?\\s*[:=]?\\s*${NUM}`, "i"));
        if (etLat || etLon) {
            const tuttiNumeri = [...t.matchAll(new RegExp(NUM, "g"))].map(m => ({ v: parseFloat(m[1]), i: m.index }));
            const posizione = m => m.index + m[0].length - m[1].length;
            const lat = etLat ? parseFloat(etLat[1]) : null;
            const lon = etLon ? parseFloat(etLon[1]) : null;
            // Una sola etichetta ("12,13391 y = 44,02339"): l'altro numero è quello rimasto
            const usate = [etLat, etLon].filter(Boolean).map(posizione);
            const altro = tuttiNumeri.find(n => !usate.includes(n.i));
            const c = {
                lat: lat !== null ? lat : (altro ? altro.v : NaN),
                lon: lon !== null ? lon : (altro ? altro.v : NaN),
            };
            const posLat = etLat ? etLat.index : (altro ? altro.i : 0);
            const posLon = etLon ? etLon.index : (altro ? altro.i : 0);
            if (valida(c)) return { ...c, invertite: posLon < posLat };
        }

        // 5. Coordinate libere, con eventuali ° ' " e lettere di emisfero
        const EMI = "(N|S|E|W|O|Nord|Sud|Est|Ovest|North|South|East|West)";
        const re = new RegExp(
            `(?<![A-Za-z])${EMI}?\\s*${NUM}\\s*(°)?\\s*(?:(\\d+(?:\\.\\d+)?)\\s*'\\s*)?(?:(\\d+(?:\\.\\d+)?)\\s*"\\s*)?${EMI}?(?![A-Za-z])`,
            "gi");
        const voci = [];
        for (const m of t.matchAll(re)) {
            const [, prima, gradi, , primi, secondi, dopo] = m;
            let v = Math.abs(parseFloat(gradi)) + (primi ? parseFloat(primi) / 60 : 0) + (secondi ? parseFloat(secondi) / 3600 : 0);
            if (/^-/.test(gradi)) v = -v;
            const emi = (dopo || prima || "").charAt(0).toUpperCase();
            if (emi === "S" || emi === "W" || emi === "O") v = -Math.abs(v);
            voci.push({ v, tipo: "NS".includes(emi) && emi ? "lat" : ("EWO".includes(emi) && emi ? "lon" : null) });
        }
        if (voci.length < 2) return null;

        const latEmi = voci.find(x => x.tipo === "lat");
        const lonEmi = voci.find(x => x.tipo === "lon");
        if (latEmi && lonEmi) {
            const c = { lat: latEmi.v, lon: lonEmi.v };
            return valida(c) ? { ...c, invertite: voci.indexOf(lonEmi) < voci.indexOf(latEmi) } : null;
        }

        const [a, b] = voci;
        if (Math.abs(a.v) > 90 && Math.abs(b.v) <= 90) return valida({ lat: b.v, lon: a.v }) ? { lat: b.v, lon: a.v, invertite: true } : null;
        if (dentro(a.v, ITALIA_LON) && dentro(b.v, ITALIA_LAT)) return { lat: b.v, lon: a.v, invertite: true };
        const c = { lat: a.v, lon: b.v };
        return valida(c) ? c : null;
    }

    function convertiDaAppunti() {
        const campo = document.getElementById("coord-appunti");
        const esito = document.getElementById("coord-appunti-esito");
        const testo = (campo && campo.value || "").trim();
        if (!testo) return;

        const tutte = leggiTutteAppunti(testo);
        if (!tutte.length) {
            if (esito) esito.textContent = "";
            mostraErrore(TESTO_ERRORE_APPUNTI + (/maps\.app\.goo\.gl|goo\.gl\/maps/i.test(testo)
                ? ". I link brevi maps.app.goo.gl non contengono le coordinate: aprilo e copia il link completo o le coordinate."
                : ""));
            return;
        }
        nascondiErrore();
        appuntiTrovate = tutte;
        usaCoordinataAppunti(0);
    }

    // Si dice cosa si è letto (e in che formato): con una lettura tollerante
    // l'operatore deve poter controllare a colpo d'occhio. Se nel testo ci
    // sono più punti, gli altri restano cliccabili sotto.
    let appuntiTrovate = [];
    function usaCoordinataAppunti(indice) {
        const coord = appuntiTrovate[indice];
        if (!coord) return;
        const esito = document.getElementById("coord-appunti-esito");
        if (esito) {
            const riga = `✅ Letto (${testoSicuro(coord.formato || "gradi")}): latitudine ${coord.lat.toFixed(6)}, longitudine ${coord.lon.toFixed(6)}`
                + (coord.invertite ? " — erano in ordine longitudine, latitudine" : "");
            const altre = appuntiTrovate.map((c, i) => i === indice ? "" :
                `<button type="button" class="coord-appunti-alternativa" data-indice="${i}" title="Usa questo punto">`
                + `${c.lat.toFixed(5)}, ${c.lon.toFixed(5)} · ${testoSicuro(c.formato || "gradi")}</button>`).join("");
            esito.innerHTML = riga + (altre ? `<br>Nel testo ci sono altri punti: ${altre}` : "");
        }
        elaboraCoordinateConvertite(coord.lat, coord.lon);
    }

    const modaleFormati = document.getElementById("modal-formati-appunti");
    const chiudiFormati = () => { if (modaleFormati) modaleFormati.style.display = "none"; };
    const btnFormati = document.getElementById("btn-coord-formati");
    if (btnFormati && modaleFormati) {
        btnFormati.addEventListener("click", () => { modaleFormati.style.display = "flex"; });
        modaleFormati.addEventListener("click", (e) => { if (e.target === modaleFormati) chiudiFormati(); });
        const x = document.getElementById("modal-formati-appunti-close");
        if (x) x.addEventListener("click", chiudiFormati);
        document.addEventListener("keydown", (e) => { if (e.key === "Escape") chiudiFormati(); });
    }
    const esitoAppunti = document.getElementById("coord-appunti-esito");
    if (esitoAppunti) {
        esitoAppunti.addEventListener("click", (e) => {
            const b = e.target.closest(".coord-appunti-alternativa");
            if (b) usaCoordinataAppunti(parseInt(b.dataset.indice, 10));
        });
    }
    // Tasto "Incolla": legge gli appunti e converte, senza Ctrl+V
    const btnIncollaAppunti = document.getElementById("btn-coord-incolla");
    if (btnIncollaAppunti) {
        btnIncollaAppunti.addEventListener("click", async () => {
            const campo = document.getElementById("coord-appunti");
            try {
                const testo = await navigator.clipboard.readText();
                if (!testo || !testo.trim()) { mostraErrore("Gli appunti sono vuoti: copia prima le coordinate."); return; }
                campo.value = testo;
                convertiDaAppunti();
            } catch (err) {
                mostraErrore("Il browser non permette di leggere gli appunti: incolla nel campo con Ctrl+V.");
                campo.focus();
            }
        });
    }
    const inputAppunti = document.getElementById("coord-appunti");
    if (inputAppunti) {
        // Il valore del campo arriva DOPO l'evento paste: si legge al giro
        // successivo dell'event loop, altrimenti si legge il testo di prima
        inputAppunti.addEventListener("paste", () => setTimeout(convertiDaAppunti, 0));
        // Testo cambiato a mano: il "Letto: ..." di prima non vale più
        inputAppunti.addEventListener("input", () => {
            const esito = document.getElementById("coord-appunti-esito");
            if (esito) esito.textContent = "";
        });
        inputAppunti.addEventListener("keydown", (e) => {
            if (e.key === "Enter") { e.preventDefault(); convertiDaAppunti(); }
        });
        // Entrando si seleziona: incollando si sostituisce, senza perdere nulla
        inputAppunti.addEventListener("focus", () => {
            if (conversioneFatta) return;
            const valoreIngresso = inputAppunti.value;
            setTimeout(() => { if (inputAppunti.value === valoreIngresso) inputAppunti.select(); }, 0);
        });
    }
});
