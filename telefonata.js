/*!
 * FireOps VVF — telefonata.js — "Sistema di gestione della chiamata" (BIS), ispirato al FPDS (Fire Priority Dispatch System)
 * Dati:    db/telefonata.json (protocolli: domande chiave e Istruzioni Pre-Arrivo (IPA) al chiamante, BOZZA)
 *          db/tipologieStatri.json (codici e descrizioni delle tipologie STAT-Ri)
 * Markup:  #gestione-fpds .pagina-box
 * Stile:   style.css, sezione "GESTORE TELEFONATA (telefonata.js)"
 *
 * Wizard in 3 passi: 1 tipologia, 2 domande chiave (con le IPA, Istruzioni Pre-Arrivo, che compaiono
 * mentre si risponde), 3 istruzioni, testo da incollare in SO115 e chiamante (nome e telefono,
 * con il tasto che passa il numero alla Messaggistica). L'indirizzo non serve: lo ha già SO115.
 * La chiamata in corso resta in sessionStorage (sopravvive a un ricaricamento della pagina,
 * non resta sulla postazione); "Nuova chiamata" azzera tutto.
 */
(function () {
    "use strict";

    const CHIAVE = "fireops-telefonata";
    const PASSI = ["Tipologia", "Domande chiave", "IPA, testo SO115 e chiamante"];
    let protocolli = [], tipologie = [], perCodice = new Map();
    let apertura = null, finali = [], categorie = {}, guide = [];
    // ordine di priorità delle IPA (come nelle schede: salvavita prima di tutto, arrivo soccorsi in fondo)
    const ORDINE_CAT = ["salvavita", "sicurezza", "conservativa", "generica", "arrivo"];
    // Categorie STAT-Ri nell'ordine in cui servono più spesso in sala; 0 e 99 sono esiti, non chiamate
    const ORDINE_GRUPPI = ["1", "4", "9", "7", "8", "6", "10", "5", "3", "2", "90"];
    // solo emoji presenti anche su Windows meno recenti (niente ascensore, salvagente o cassetta attrezzi, Unicode 11-14: lì diventano quadratini)
    const ICONA_GRUPPO = { "1": "🔥", "4": "🚗", "9": "🆘", "7": "💧", "8": "🔧", "6": "🏚️", "10": "☣️", "5": "📦", "3": "⚓", "2": "✈️", "90": "🚨" };
    let filtro = "";
    // Metronomo RCP: vive fuori dal disegno della pagina, così non si ferma quando si risponde alle domande
    const rcp = { on: false, n: 0, t0: 0, prossimo: 0, timer: 0, audio: null, suono: true, ultimoCambio: 0 };
    let st = nuovoStato();
    let box = null, timer = 0;

    const esc = t => String(t == null ? "" : t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]));

    function nuovoStato() {
        return { inizio: Date.now(), passo: 0, chiamante: { nome: "", tel: "" },
            prot: "", base: "", gruppo: "", codice: "", risposte: {}, conf: {}, modifica: "", dette: {}, viste: {}, testo: null, rcp: null, san118: 0, attivati: {} };
    }
    function salva() { try { sessionStorage.setItem(CHIAVE, JSON.stringify(st)); } catch (e) { /* niente */ } }
    function carica() {
        try { const s = JSON.parse(sessionStorage.getItem(CHIAVE) || "null"); if (s && s.chiamante) st = Object.assign(nuovoStato(), s); } catch (e) { /* niente */ }
    }

    const prot = () => protocolli.find(p => p.id === st.prot) || null;
    const lista = v => Array.isArray(v) ? v : (v == null || v === "" ? [] : [v]);
    // la condizione "se" è vera quando, per ogni domanda citata, la risposta è fra quelle elencate
    // "se": tutte le condizioni devono valere; un elenco di blocchi = basta uno (oppure);
    // chiave con "!" davanti = la risposta NON deve essere fra quelle elencate (vale anche se non c'è risposta)
    const vale = se => Object.entries(se).every(([id, valori]) => id[0] === "!"
        ? !lista(st.risposte[id.slice(1)]).some(v => valori.includes(v))
        : lista(st.risposte[id]).some(v => valori.includes(v)));
    const soddisfa = se => !se || (Array.isArray(se) ? se.some(vale) : vale(se));

    function domandeVisibili(p) { return p ? p.domande.filter(d => soddisfa(d.se)) : []; }
    function opzioniScelte(p) {
        const out = [];
        domandeVisibili(p).forEach(d => (d.opzioni || []).forEach(o => { if (lista(st.risposte[d.id]).includes(o.t)) out.push(o); }));
        return out;
    }
    // Protocollo (domande guidate) collegato a un codice STAT-Ri; senza protocollo: domande generiche
    function protocolloPer(codice) {
        return protocolli.find(p => p.codice === codice || (p.alternative || []).includes(codice)) || protocolli.find(p => p.id === "altro");
    }
    function codiceAutomatico(p) {
        if (!p) return "";
        let c = st.base || p.codice;
        opzioniScelte(p).forEach(o => { if (o.codice) c = o.codice; });
        return c;
    }
    const codiceAttivo = () => st.codice || codiceAutomatico(prot());
    // Regola generale: persone colpite o coinvolte = EMERGENZA SANITARIA (118)
    function sanitario() {
        const p = prot();
        if (!p) return { attiva: false, motivi: [] };
        const motivi = opzioniScelte(p).filter(o => o.sanitario).map(o => o.critico || o.t);
        return { attiva: !!p.sanitario || motivi.length > 0, motivi: [...new Set(motivi)] };
    }
    // il 118 risulta allertato se l'operatore lo ha segnato o se il chiamante ha detto che è già stato chiamato
    const allertato118 = () => !!st.san118 || !!(st.attivati || {}).san || lista(st.risposte.sanitario).includes("Sì");
    // Ambienti (mare, lago, fiume, montagna, grotta, pozzo…): allerta in cima con le attivazioni da confermare
    let ambienti = {}, attivazioni = {};
    function ambientiAttivi() {
        const p = prot();
        if (!p) return [];
        const k = [...(p.ambiente ? [p.ambiente] : []), ...opzioniScelte(p).map(o => o.ambiente).filter(Boolean)];
        return [...new Set(k)].filter(x => ambienti[x]).map(x => ambienti[x]);
    }
    const inAcqua = () => ambientiAttivi().length > 0;
    const daAttivare = () => [...new Set(ambientiAttivi().flatMap(a => a.attiva))];
    const oraDi = t => new Date(t).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
    function bloccoAcqua() {
        const am = ambientiAttivi();
        if (!am.length) return "";
        const at = st.attivati || {};
        return `<div class="tel-acqua" role="alert">
            ${am.map(a => `<div class="tel-acqua-t">${esc(a.titolo)}</div><div class="tel-acqua-n">${esc(a.nota)}</div>`).join("")}
            <div class="tel-acqua-b">${daAttivare().map(k => `<button type="button" class="tel-btn${at[k] ? " fatto" : ""}" data-attiva="${k}">${at[k] ? "✓ " + esc(attivazioni[k] || k) + " · " + oraDi(at[k]) : "Attiva " + esc(attivazioni[k] || k)}</button>`).join("")}</div>
        </div>`;
    }
    function bloccoSanitario() {
        const s = sanitario();
        if (!s.attiva || inAcqua()) return "";
        if (allertato118()) return `<div class="tel-san ok">🚑 Emergenza sanitaria · ✓ 118 ${st.san118 ? "allertato alle " + new Date(st.san118).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }) : "già allertato dal chiamante"}</div>`;
        return `<div class="tel-san" role="alert">
            <div class="tel-san-t">🚑 EMERGENZA SANITARIA · allertare il 118</div>
            ${s.motivi.length ? `<div class="tel-san-m">${s.motivi.map(esc).join(" · ")}</div>` : ""}
            <button type="button" class="tel-btn tel-san-b" data-az="san118">✓ 118 allertato</button>
        </div>`;
    }
    // Elenco veicoli (incidente stradale): [{targa, alim, modello}]; l'alimentazione genera elementi critici e IPA
    const ALIMENTAZIONI = ["Benzina", "Diesel", "GPL", "Metano", "Elettrica", "Ibrida", "Idrogeno", "Non so"];
    const CRIT_ALIM = { GPL: "Veicolo a GPL", Metano: "Veicolo a metano", Elettrica: "Veicolo elettrico", Ibrida: "Veicolo ibrido", Idrogeno: "Veicolo a idrogeno" };
    const veicoliDi = d => (Array.isArray(st.risposte[d.id]) && typeof st.risposte[d.id][0] === "object") ? st.risposte[d.id] : [];
    function testoRisposta(d) {
        if (d.tipo === "veicoli") return veicoliDi(d).map((v, i) => `${i + 1}) ${v.targa || "targa n.d."} – ${v.alim || "alim. n.d."}${v.modello ? " – " + v.modello : ""}`).join("; ");
        return lista(st.risposte[d.id]).join(", ");
    }
    function aggiornaAlim(d) { st.risposte[d.id + "_alim"] = [...new Set(veicoliDi(d).map(v => v.alim).filter(Boolean))]; }
    const critici = () => {
        const p = prot();
        const da = opzioniScelte(p).filter(o => o.critico).map(o => o.critico);
        if (p) domandeVisibili(p).filter(d => d.tipo === "veicoli").forEach(d => veicoliDi(d).forEach(v => { if (CRIT_ALIM[v.alim]) da.push(CRIT_ALIM[v.alim]); }));
        return [...new Set(da)];
    };
    // IPA in vigore: frase di apertura, quelle del protocollo (nell'ordine della scheda) e, a domande finite, le istruzioni finali
    function istruzioni() {
        const p = prot();
        if (!p) return [];
        // nell'ordine della scheda: è la sequenza in cui vanno dette
        const pr = p.istruzioni.filter(i => soddisfa(i.se));
        const fin = st.passo === 2 || !domandaCorrente(p) ? (p.finali || finali).filter(i => soddisfa(i.se)) : [];
        return [...(apertura ? [apertura] : []), ...pr, ...fin];
    }
    function descrTipologia(c) { const t = perCodice.get(String(c)); return t ? `${t.codice} - ${t.descrizione}` : (c ? String(c) : "da scegliere"); }

    function rigaChiamante() {
        const C = st.chiamante;
        return C.nome || C.tel ? `CHIAMANTE: ${[C.nome, C.tel ? "tel. " + C.tel : ""].filter(Boolean).join(" - ")}` : "";
    }
    function testoSO115() {
        const p = prot(), r = [];
        const ora = new Date(st.inizio).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
        r.push(`TIPOLOGIA: ${descrTipologia(codiceAttivo())}`);
        r.push(`ORA CHIAMATA: ${ora}`);
        if (rigaChiamante()) r.push(rigaChiamante());
        if (inAcqua()) {
            const at = st.attivati || {};
            r.push(`${ambientiAttivi().map(a => a.titolo.replace(/^\S+ /, "")).join(" + ")}: ${daAttivare().map(k => `${(attivazioni[k] || k).replace(/^[^A-Za-zÀ-ú]+/, "")} ${at[k] ? "attivato alle " + oraDi(at[k]) : "DA ATTIVARE"}`).join("; ")}`);
        } else if (sanitario().attiva) r.push(`EMERGENZA SANITARIA: ${allertato118() ? (st.san118 ? "118 allertato alle " + new Date(st.san118).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }) : "118 già allertato dal chiamante") : "118 DA ALLERTARE"}`);
        const cr = critici();
        if (cr.length) r.push(`ELEMENTI CRITICI: ${cr.join("; ")}`);
        const notizie = domandeVisibili(p).map(d => {
            const v = testoRisposta(d);
            return v ? `${d.tipo === "veicoli" ? "Veicoli" : d.testo.replace(/\?$/, "")}: ${v}` : "";
        }).filter(Boolean);
        if (notizie.length) r.push(`NOTIZIE: ${notizie.join(". ")}.`);
        if (st.rcp) r.push(`RCP GUIDATA AL TELEFONO: avviata alle ${new Date(st.rcp).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}`);
        const dette = istruzioni().filter(i => st.dette[i.t] && i !== apertura).map(i => `«${i.t}»`);
        if (dette.length) r.push(`IPA DATE AL CHIAMANTE: ${dette.join(" ")}`);
        return r.join("\n");
    }

    // ---------- disegno ----------
    function render() {
        if (!box) return;
        const p = prot();
        const puoAvanti = st.passo < PASSI.length - 1 && !(st.passo === 0 && !p);
        box.innerHTML = `<div id="tel-app">
            <div class="tel-nav">
                <button type="button" class="tel-nb" data-az="indietro" ${st.passo === 0 ? "disabled" : ""}>◀ Indietro</button>
                <div class="tel-nl">${st.passo + 1}/${PASSI.length} · ${PASSI[st.passo]}<span class="tel-timer" id="tel-timer"></span></div>
                <button type="button" class="tel-nb tel-nb-reset" data-az="nuova" title="Nuova chiamata: azzera tutto (reset dati)" aria-label="Nuova chiamata, reset dati">↺<span> Reset</span></button>
                <button type="button" class="tel-nb tel-nb-avanti" data-az="avanti" ${puoAvanti ? "" : "disabled"}>Avanti ▶</button>
            </div>
            <div class="tel-passi">${PASSI.map((n, i) => `<button type="button" class="tel-passo${i === st.passo ? " on" : i < st.passo ? " done" : ""}" data-passo="${i}" title="${esc(n)}" aria-label="${esc(n)}"></button>`).join("")}</div>
            ${p && st.passo > 0 ? `<div class="tel-testata">${esc(p.id === "altro" ? (ICONA_GRUPPO[(perCodice.get(codiceAttivo()) || {gruppo: {}}).gruppo.codice] || p.icona) : p.icona)} <strong>${esc(descrTipologia(codiceAttivo()))}</strong></div>` : ""}
            ${p && st.passo > 0 ? bloccoStrumenti() : ""}
            <div class="tel-corpo">${[passoTipologia, passoDomande, passoFinale][st.passo]()}</div>
            <div class="tel-piede">
                <span>Bozza da validare: domande e istruzioni scritte per FireOps · tipologie STAT-Ri</span>

            </div>
        </div>`;
        aggiornaTimer();
    }

    function campo(id, etichetta, valore, extra) {
        return `<label class="tel-et" for="tel-${id}">${etichetta}</label><input id="tel-${id}" data-chiamante="${id}" value="${esc(valore)}" autocomplete="off" ${extra || ""}>`;
    }
    function gruppi() {
        const m = new Map();
        tipologie.forEach(t => {
            const g = t.gruppo || { codice: "", descrizione: "Altro" };
            if (!ORDINE_GRUPPI.includes(g.codice)) return;
            if (!m.has(g.codice)) m.set(g.codice, { codice: g.codice, nome: g.descrizione, tipi: [] });
            m.get(g.codice).tipi.push(t);
        });
        return ORDINE_GRUPPI.filter(c => m.has(c)).map(c => m.get(c));
    }
    const guidata = codice => { const p = protocolloPer(codice); return p && p.id !== "altro"; };
    function bottoneTipologia(t) {
        return `<button type="button" class="tel-tipo${t.codice === st.base ? " on" : ""}" data-cod="${esc(t.codice)}">
            <span class="tel-tipo-cod">${esc(t.codice)}</span>
            <span><strong>${esc(t.descrizione)}</strong><small>${guidata(t.codice) ? "★ domande guidate" : "domande generiche"}</small></span>
        </button>`;
    }
    // ---- Tipologia suggerita dalle parole del chiamante (db/parolechiave.json) ----
    let paroleChiave = {}, generiche = new Set();
    // Frasi apprese: quando una frase non viene riconosciuta e l'operatore sceglie la tipologia, la frase si salva
    // (foglio DB_Frasi_Telefonata, tramite la Web App di FireOps: vedi apps-script/utilizzo.gs) e da lì vale per tutti.
    const WEBAPP = "https://script.google.com/macros/s/AKfycbyp6jQ331Yk5q7_hkM74ZyhUh1c3zQUJG7SpuoE18HslBO36YKSTYIQf-z7gSwXR4Yv/exec";
    let apprese = [];
    const VUOTE = new Set("il lo la i gli le un uno una di da in con su per tra fra e ed o che non si mi ti ci vi ne del della dei delle nel nella sul sulla al alla ho ha hanno sono sta stanno c e era mio mia suo sua qui li la c'e lei lui".split(" "));
    const significative = t => normTesto(t).trim().split(" ").filter(w => w.length >= 4 && !VUOTE.has(w) && !generiche.has(w));
    function caricaApprese() {
        fetch(WEBAPP + "?" + new URLSearchParams({ utilizzo: "1", giorni: "-1" }))
            .then(r => r.ok ? r.json() : null)
            .then(j => { if (j && Array.isArray(j.frasi)) { apprese = j.frasi.map(f => ({ frase: normTesto(f.frase).trim(), codice: String(f.codice) })).filter(f => f.frase); if (st.passo === 0 && box) { const el = box.querySelector("#tel-elenco"); if (el) el.innerHTML = elencoTipologie(); } } })
            .catch(() => { /* senza rete restano solo le parole chiave */ });
    }
    function salvaFrase(frase, codice) {
        const f = normTesto(frase).trim();
        if (!f || /^\d+$/.test(f) || f.length < 4) return;
        apprese.push({ frase: f, codice });   // vale subito su questa postazione
        const c = window.FireOpsComandoAttivo;
        try {
            fetch(WEBAPP, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain" },
                body: JSON.stringify({ foglio: "DB_Utilizzo", tipo: "frase_telefonata", frase: f, codice, comando: (c && c.Comando) || "" }) }).catch(() => {});
        } catch (e) { /* niente */ }
    }
    const normTesto = t => " " + String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim() + " ";
    // Radice: toglie le desinenze più comuni (serpente/serpenti -> serpent, bruciando/bruciato -> bruci)
    const DESINENZE = ["mente", "ando", "endo", "ato", "ata", "ati", "ate", "ito", "ita", "iti", "ite", "uto", "uta", "i", "e", "o", "a"];
    function radice(w) {
        for (const d of DESINENZE) if (w.length - d.length >= 4 && w.endsWith(d)) return w.slice(0, -d.length);
        return w;
    }
    // un errore di battitura (lettera sbagliata, mancante, in più o due lettere invertite), solo per parole lunghe
    function quasiUguali(a, b) {
        if (a === b) return true;
        if (a.length < 6 || b.length < 6 || Math.abs(a.length - b.length) > 1) return false;
        let i = 0;
        while (i < a.length && i < b.length && a[i] === b[i]) i++;
        if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
        return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
    }
    // stessa parola: uguale, inizio di parola (>= 4 lettere), stessa radice o un errore di battitura
    const stessaParola = (w, k) => w === k || (k.length >= 4 && w.startsWith(k)) || (k.length >= 4 && radice(w) === radice(k)) || quasiUguali(w, k);
    let sinonimi = [];
    // aggiunge alle parole del chiamante i sinonimi delle parole riconosciute
    function conSinonimi(parole) {
        const out = new Set(parole);
        // le parole generiche (fuoco, incendio, puzza…) non si espandono: sommerebbero punti senza dire nulla di più
        sinonimi.forEach(g => { if (g.some(s => parole.some(w => stessaParola(w, s)))) g.forEach(s => { if (!generiche.has(s)) out.add(s); }); });
        return [...out];
    }
    function suggerisci(testo) {
        const q0 = normTesto(testo), parole = conSinonimi(q0.trim().split(" ").filter(Boolean));
        const q = q0 + parole.join(" ") + " ";
        if (!parole.length) return [];
        const esiti = [];
        Object.entries(paroleChiave).forEach(([cod, lista]) => {
            if (!perCodice.has(cod)) return;
            let punti = 0; const trovate = [], radici = new Set();
            lista.forEach(k => {
                const kn = normTesto(k).trim();
                if (!kn) return;
                if (!kn.includes(" ")) { const r = radice(kn); if (radici.has(r)) return; }   // allagato/allagata contano una volta
                const ok = kn.includes(" ")
                    ? q.includes(" " + kn + " ")
                    : parole.some(w => stessaParola(w, kn));   // brucia = bruciando, vespa = vespe, ascensre = ascensore
                if (ok) { punti += generiche.has(kn) ? 0.3 : (kn.includes(" ") ? 2 : 1); trovate.push(k); if (!kn.includes(" ")) radici.add(radice(kn)); }
            });
            if (punti) esiti.push({ t: perCodice.get(cod), punti: punti + (guidata(cod) ? 0.5 : 0), trovate });
        });
        // frasi apprese dalla sala: frase uguale = molto forte; parole significative in comune = un po'
        const sigQ = significative(testo + " " + parole.join(" "));
        apprese.forEach(a => {
            if (!perCodice.has(a.codice)) return;
            let p = 0;
            if (q.includes(" " + a.frase + " ")) p = 3;
            else { const comuni = significative(a.frase).filter(w => sigQ.some(x => stessaParola(x, w))); if (comuni.length) p = 1.2 * comuni.length; }
            if (!p) return;
            let e = esiti.find(x => x.t.codice === a.codice);
            if (!e) { e = { t: perCodice.get(a.codice), punti: guidata(a.codice) ? 0.5 : 0, trovate: [] }; esiti.push(e); }
            e.punti += p;
            if (!e.trovate.includes("frase appresa")) e.trovate.push("frase appresa");
        });
        return esiti.sort((a, b) => b.punti - a.punti).slice(0, 5);
    }
    function elencoTipologie() {
        const q = filtro.trim().toLowerCase();
        if (q) {
            const sug = /^\d+$/.test(q) ? [] : suggerisci(q);
            const gia = new Set(sug.map(x => x.t.codice));
            const ok = gruppi().flatMap(g => g.tipi).filter(t => !gia.has(t.codice) && (t.codice === q || `${t.codice} ${t.descrizione} ${t.gruppo.descrizione}`.toLowerCase().includes(q)));
            const htmlSug = sug.length ? `<div class="tel-sug-t">💡 Suggerite da quello che dice il chiamante</div>
                <div class="tel-tipi">${sug.map(x => bottoneTipologia(x.t).replace("</small>", ` · riconosciuto: ${esc(x.trovate.slice(0, 4).join(", "))}</small>`).replace('class="tel-tipo', 'class="tel-tipo tel-sug')).join("")}</div>` : "";
            const htmlOk = ok.length ? `${sug.length ? '<div class="tel-sug-t">Altre tipologie con queste parole</div>' : ""}<div class="tel-tipi">${ok.map(bottoneTipologia).join("")}</div>` : "";
            if (htmlSug || htmlOk) return htmlSug + htmlOk + `<details class="tel-altre"${st.gruppo ? " open" : ""}><summary>Non è nessuna di queste? Scegli dalla categoria</summary>${vistaCategorie()}</details>`;
            return `<p class="tel-nota">Nessuna tipologia riconosciuta per «${esc(filtro)}». Scegli dalla categoria: la frase verrà salvata con la tipologia scelta e la prossima volta la riconosco.</p>${vistaCategorie()}`;
        }
        return vistaCategorie();
    }
    function vistaCategorie() {
        const g = gruppi().find(x => x.codice === st.gruppo);
        if (g) {
            const tipi = [...g.tipi].sort((a, b) => guidata(b.codice) - guidata(a.codice));
            return `<button type="button" class="tel-btn tel-indietro-cat" data-gruppo="">← Tutte le categorie</button>
                <div class="tel-cat-titolo">${ICONA_GRUPPO[g.codice] || ""} ${esc(g.nome)}</div>
                <div class="tel-tipi">${tipi.map(bottoneTipologia).join("")}</div>`;
        }
        return `<div class="tel-tipi">${gruppi().map(x => `<button type="button" class="tel-tipo tel-cat" data-gruppo="${esc(x.codice)}">
            <span class="tel-tipo-ic">${ICONA_GRUPPO[x.codice] || "📋"}</span>
            <span><strong>${esc(x.nome)}</strong><small>${x.tipi.length} tipologie${x.tipi.some(t => guidata(t.codice)) ? " · ★ con domande guidate" : ""}</small></span>
        </button>`).join("")}</div>`;
    }
    function passoTipologia() {
        return `<p class="tel-guida">Che cosa sta succedendo? Scrivi le parole del chiamante: ti propongo la tipologia. Oppure scegli categoria e tipologia STAT-Ri.</p>
            <input type="search" id="tel-filtro" placeholder="Cosa dice il chiamante? (es. puzza di gas in cucina, cavallo nel fosso) o codice" value="${esc(filtro)}" autocomplete="off">
            <div id="tel-elenco" class="tel-elenco">${elencoTipologie()}</div>${bloccoGuide()}`;
    }
    function selectCodice() {
        const auto = codiceAutomatico(prot());
        const gruppi = new Map();
        tipologie.forEach(t => { const g = t.gruppo ? t.gruppo.descrizione : "Altro"; if (!gruppi.has(g)) gruppi.set(g, []); gruppi.get(g).push(t); });
        return `<label class="tel-et" for="tel-codice">Tipologia STAT-Ri</label>
            <select id="tel-codice">
                <option value="">${auto ? `Automatica: ${esc(descrTipologia(auto))}` : "— scegli la tipologia —"}</option>
                ${[...gruppi].map(([g, ts]) => `<optgroup label="${esc(g)}">${ts.map(t => `<option value="${esc(t.codice)}"${st.codice === t.codice ? " selected" : ""}>${esc(t.codice)} - ${esc(t.descrizione)}</option>`).join("")}</optgroup>`).join("")}
            </select>`;
    }
    function rigaDomanda(d) {
        const v = st.risposte[d.id];
        let corpo;
        if (d.tipo === "veicoli") {
            const vv = veicoliDi(d).length ? veicoliDi(d) : [{ targa: "", alim: "", modello: "" }];
            corpo = `<div class="tel-veic">${vv.map((x, i) => `<div class="tel-veic-r">
                <span class="tel-veic-n">${i + 1}</span>
                <input data-veic="${i}|targa" value="${esc(x.targa)}" placeholder="Targa" autocomplete="off" autocapitalize="characters" spellcheck="false">
                <select data-veic="${i}|alim"><option value="">Alimentazione</option>${ALIMENTAZIONI.map(a => `<option${x.alim === a ? " selected" : ""}>${a}</option>`).join("")}</select>
                <input data-veic="${i}|modello" value="${esc(x.modello)}" placeholder="Marca e modello" autocomplete="off">
                <button type="button" class="tel-veic-x" data-veic-del="${i}" title="Togli questo veicolo" aria-label="Togli il veicolo ${i + 1}">✕</button>
            </div>`).join("")}
            <button type="button" class="tel-btn" data-veic-add="${esc(d.id)}">+ Aggiungi veicolo</button></div>`;
        } else if (d.tipo === "testo" || d.tipo === "numero") {
            corpo = `<input class="tel-risp-in" data-dom="${esc(d.id)}" value="${esc(v || "")}" ${d.tipo === "numero" ? 'inputmode="numeric"' : ""} autocomplete="off">`;
        } else {
            corpo = `<div class="tel-opz">${d.opzioni.map(o => `<button type="button" class="tel-op${lista(v).includes(o.t) ? " on" : ""}${o.critico ? " crit" : ""}" data-dom="${esc(d.id)}" data-val="${esc(o.t)}">${esc(o.t)}</button>`).join("")}</div>`;
        }
        return `<div class="tel-dom${v != null && lista(v).length ? " risposta" : ""}"><div class="tel-dom-t">${esc(d.testo)}${d.multi ? ' <small>(anche più di una)</small>' : ""}</div>${corpo}</div>`;
    }
    function bloccoIstruzioni(conSpunte) {
        const ist = istruzioni();
        if (!ist.length) return "";
        return `<div class="tel-ist"><div class="tel-ist-t">📢 Istruzioni Pre‑Arrivo (IPA)</div><ol>${ist.map(i => `<li>${conSpunte
            ? `<label><input type="checkbox" data-detta="${esc(i.t)}"${st.dette[i.t] ? " checked" : ""}> <span>${badgeCat(i)}${esc(i.t)}</span></label>` : esc(i.t)}</li>`).join("")}</ol></div>`;
    }
    const rcpAttiva = () => { const p = prot(); return !!(p && p.rcp && soddisfa(p.rcp.se)); };
    function bloccoRcp() {
        if (!rcpAttiva()) return "";
        const r = prot().rcp;
        return `<div class="tel-rcp">
            <div class="tel-ist-t">❤️ RCP guidata · compressioni ${r.frequenza}/min</div>
            <div class="tel-rcp-riga">
                <button type="button" class="tel-rcp-vai${rcp.on ? " on" : ""}" data-az="rcp">${rcp.on ? "■ Ferma" : "▶ Avvia metronomo"}</button>
                <div class="tel-rcp-cerchio" id="tel-rcp-cerchio">${rcp.on ? (rcp.n % 30) || 30 : "♥"}</div>
                <div class="tel-rcp-dati"><div><strong id="tel-rcp-num">${rcp.n}</strong> compressioni</div><div id="tel-rcp-tempo">${fmt(rcp.on ? Date.now() - rcp.t0 : 0)}</div></div>
            </div>
            <label class="tel-rcp-suono"><input type="checkbox" id="tel-rcp-suono"${rcp.suono ? " checked" : ""}> Suono (il chiamante lo sente dal vivavoce)</label>
            <div class="tel-rcp-avviso" id="tel-rcp-avviso" aria-live="assertive"></div>
            <div class="tel-ist-t" style="margin-top:8px">IPA · da leggere al chiamante</div>
            <ol>${r.passi.map(x => `<li>${esc(x)}</li>`).join("")}</ol>
        </div>`;
    }
    const fmt = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
    function suona(freq, durata, volume) {
        if (!rcp.suono || !rcp.audio) return;
        const a = rcp.audio, o = a.createOscillator(), g = a.createGain(), t = a.currentTime;
        o.frequency.value = freq; o.type = "square";
        g.gain.setValueAtTime(volume, t); g.gain.exponentialRampToValueAtTime(0.0001, t + durata);
        o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + durata + 0.02);
    }
    function battito() {
        if (!rcp.on) return;
        rcp.n++;
        const el = id => box && box.querySelector("#" + id);
        const c = el("tel-rcp-cerchio");
        if (c) { c.textContent = (rcp.n % 30) || 30; c.classList.remove("batte"); void c.offsetWidth; c.classList.add("batte"); }
        if (el("tel-rcp-num")) el("tel-rcp-num").textContent = rcp.n;
        const trascorso = Date.now() - rcp.t0;
        if (el("tel-rcp-tempo")) el("tel-rcp-tempo").textContent = fmt(trascorso);
        const blocchi = Math.floor(trascorso / 120000);
        if (blocchi > rcp.ultimoCambio) {
            rcp.ultimoCambio = blocchi;
            suona(520, 0.5, 0.35);
            if (el("tel-rcp-avviso")) el("tel-rcp-avviso").textContent = `⏱ ${blocchi * 2} minuti: se c'è un'altra persona, cambio di chi fa le compressioni (senza fermarsi).`;
        } else {
            suona(1100, 0.05, 0.25);
        }
        // passo fisso dall'avvio: il ritmo non deriva anche se il browser ritarda un colpo
        const passo = 60000 / prot().rcp.frequenza;
        rcp.prossimo += passo;
        rcp.timer = setTimeout(battito, Math.max(0, rcp.prossimo - performance.now()));
    }
    function avviaRcp() {
        if (rcp.on) { fermaRcp(); render(); return; }
        try { rcp.audio = rcp.audio || new (window.AudioContext || window.webkitAudioContext)(); rcp.audio.resume(); } catch (e) { rcp.audio = null; }
        rcp.on = true; rcp.n = 0; rcp.t0 = Date.now(); rcp.ultimoCambio = 0;
        rcp.prossimo = performance.now();
        if (!st.rcp) { st.rcp = Date.now(); salva(); }
        render();
        battito();
    }
    function fermaRcp() { rcp.on = false; clearTimeout(rcp.timer); }

    function bloccoCritici() {
        const c = critici();
        return c.length ? `<div class="tel-crit"><div class="tel-ist-t">⚠ Elementi critici</div><ul>${c.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>` : "";
    }
    // Domande una alla volta: quelle già fatte restano come riga riassuntiva (toccandola si corregge),
    // sotto compare solo la domanda corrente; le successive arrivano man mano.
    const fatta = d => !!(st.conf || {})[d.id];
    function domandaCorrente(p) {
        const vis = domandeVisibili(p);
        if (st.modifica) { const d = vis.find(x => x.id === st.modifica); if (d) return d; }
        return vis.find(d => !fatta(d)) || null;
    }
    function rigaFatta(d) {
        const v = testoRisposta(d);
        const crit = (d.opzioni || []).some(o => o.critico && lista(st.risposte[d.id]).includes(o.t));
        return `<button type="button" class="tel-fatta${crit ? " crit" : ""}" data-riapri="${esc(d.id)}" title="Tocca per cambiare la risposta">
            <span class="tel-fatta-d">${esc(d.testo)}</span><span class="tel-fatta-r">${v ? esc(v) : "— saltata"}</span><span class="tel-fatta-e" aria-hidden="true">✎</span></button>`;
    }
    function domandaAttiva(d, n, tot) {
        const v = st.risposte[d.id];
        const libera = d.tipo === "testo" || d.tipo === "numero" || d.tipo === "veicoli";
        const conferma = libera || d.multi || d.tipo === "veicoli";
        return `<div class="tel-dom tel-dom-attiva" id="tel-dom-attiva">
            <div class="tel-dom-n">Domanda ${n} di ${tot}</div>
            ${rigaDomanda(d).replace(/^<div class="tel-dom[^"]*">/, "<div>")}
            <div class="tel-azioni">
                ${conferma ? `<button type="button" class="tel-btn tel-btn-prim" data-conferma="${esc(d.id)}" ${d.multi && !lista(v).length ? "disabled" : ""}>${libera ? "Avanti ▶" : "Fatto ▶"}</button>` : ""}
                <button type="button" class="tel-btn" data-salta="${esc(d.id)}">Salta</button>
            </div>
        </div>`;
    }
    function passoDomande() {
        const p = prot();
        if (!p) return `<p class="tel-guida">Scegli prima la tipologia.</p>`;
        const vis = domandeVisibili(p), cor = domandaCorrente(p);
        const prima = cor ? vis.slice(0, vis.indexOf(cor)) : vis;
        const dopoFatte = cor && st.modifica ? vis.slice(vis.indexOf(cor) + 1).filter(fatta) : [];
        const fine = !cor ? `<div class="tel-finite">✓ Domande completate · <a href="#" data-az="avanti">vai a IPA e testo SO115</a></div><div class="tel-dom">${selectCodice()}</div>` : "";
        // Tutto in un'unica colonna, nell'ordine in cui serve: RCP (se c'è arresto), azioni critiche,
        // risposte già date, istruzioni da dire ORA (appena una risposta le fa scattare), domanda corrente.
        return `${bloccoAcqua()}${bloccoSanitario()}${bloccoRcp()}${p.nota ? `<div class="tel-nota-op">ℹ️ <b>Nota per l'operatore</b> ${esc(p.nota)}</div>` : ""}${bloccoCritici()}
            ${prima.map(rigaFatta).join("")}
            ${bloccoDaDire()}
            ${cor ? domandaAttiva(cor, vis.indexOf(cor) + 1, vis.length) : ""}${dopoFatte.map(rigaFatta).join("")}${fine}
            ${bloccoDette()}${bloccoGuide()}`;
    }
    // guide per l'operatore (non sono IPA): sempre consultabili in fondo alle domande
    function bloccoGuide() {
        if (!guide.length) return "";
        return guide.map(g => `<details class="tel-guida-op"><summary>📘 Guida per l'operatore: ${esc(g.titolo)}</summary>
            ${g.sezioni.map(s => `<div class="tel-ist-t">${esc(s.titolo)}</div><ul>${s.voci.map(v => `<li>${esc(v)}</li>`).join("")}</ul>`).join("")}
            ${g.fonte ? `<p class="tel-nota">Fonte: ${esc(g.fonte)}</p>` : ""}</details>`).join("");
    }
    // istruzioni che valgono ora e non sono ancora state date: ben in vista, ognuna con "✓ Detto"
    function bloccoDaDire() {
        const da = istruzioni().filter(i => !st.dette[i.t]);
        if (!da.length) return "";
        // "NUOVA" sulle istruzioni comparse con l'ultima risposta (le prime, appena scelta la tipologia, non lo sono)
        st.viste = st.viste || {};
        const prime = !Object.keys(st.viste).length;
        const nuove = new Set(prime ? [] : da.filter(i => !st.viste[i.t]).map(i => i.t));
        da.forEach(i => { st.viste[i.t] = true; });
        return `<div class="tel-dadire" role="alert">
            <div class="tel-dadire-t">📢 IPA · Istruzioni Pre‑Arrivo da dare subito</div>
            ${da.map(i => `<div class="tel-dadire-r cat-${esc(i.cat || "generica")}${nuove.has(i.t) ? " nuova" : ""}"><span>${badgeCat(i)}${nuove.has(i.t) ? '<em class="tel-nuova">NUOVA</em> ' : ""}${esc(i.t)}</span><button type="button" class="tel-btn tel-btn-prim" data-detto="${esc(i.t)}">✓ Detto</button></div>`).join("")}
            ${da.length > 1 ? `<button type="button" class="tel-btn tel-dadire-tutte" data-detto-tutte="1">✓ Dette tutte</button>` : ""}
            ${legenda()}
        </div>`;
    }
    const badgeCat = i => `<em class="tel-ipacat cat-${esc(i.cat || "generica")}">${esc(categorie[i.cat || "generica"] || "")}</em>`;
    const legenda = () => `<div class="tel-legenda">${ORDINE_CAT.map(c => `<span class="tel-ipacat cat-${c}">${esc(categorie[c] || c)}</span>`).join("")}</div>`;
    function bloccoDette() {
        const fatte = istruzioni().filter(i => st.dette[i.t]);
        return fatte.length ? `<details class="tel-dette"><summary>✓ IPA già date (${fatte.length})</summary><ol>${fatte.map(i => `<li>${esc(i.t)}</li>`).join("")}</ol></details>` : "";
    }
    const d0 = () => "";
    function chiudiDomanda(id) {
        st.conf = st.conf || {}; st.conf[id] = true;
        if (st.modifica === id) st.modifica = "";
        if (rcp.on && !rcpAttiva()) fermaRcp();
        salva(); render();
        const a = box.querySelector("#tel-dom-attiva");
        if (a) { a.scrollIntoView({ block: "nearest" }); const i = a.querySelector(".tel-risp-in"); if (i) i.focus({ preventScroll: true }); }
    }
    function passoFinale() {
        if (st.testo == null) st.testo = testoSO115();
        return `<div class="tel-due">
            <div>${bloccoAcqua()}${bloccoSanitario()}${bloccoRcp()}${bloccoCritici()}${(() => { const n = istruzioni().filter(i => !st.dette[i.t]).length; return n ? `<div class="tel-dadire" role="alert"><div class="tel-dadire-t">⚠ ${n === 1 ? "1 IPA non ancora data" : n + " IPA non ancora date"}</div><div class="tel-nota" style="margin:0">Sono quelle senza spunta qui sotto: dalle al chiamante prima di chiudere.</div></div>` : ""; })()}${bloccoIstruzioni(true)}<p class="tel-nota">Spunta le IPA che hai dato: finiscono nel testo per SO115.</p></div>
            <div>
                <label class="tel-et" for="tel-testo">Testo da incollare in SO115</label>
                <textarea id="tel-testo" rows="12">${esc(st.testo)}</textarea>
                <div class="tel-azioni">
                    <button type="button" class="tel-btn tel-btn-prim" data-az="copia">📋 Copia testo</button>
                    <button type="button" class="tel-btn" data-az="rigenera">↻ Rigenera dal modulo</button>
                </div>
                <div class="tel-esito" id="tel-esito" aria-live="polite"></div>
                <div class="tel-chiamante">
                    <div class="tel-ist-t">📞 Chiamante (facoltativo)</div>
                    <div class="tel-griglia">
                        <div>${campo("nome", "Nominativo", st.chiamante.nome)}</div>
                        <div>${campo("tel", "Numero di telefono", st.chiamante.tel, 'inputmode="tel" placeholder="Es. 3331234567"')}</div>
                    </div>
                    <div class="tel-azioni">
                        <button type="button" class="tel-btn" data-az="messaggistica" ${st.chiamante.tel.replace(/\D/g, "") ? "" : "disabled"}>📨 Passa il numero alla Messaggistica</button>
                    </div>
                    <div class="tel-esito" id="tel-esito-msg" aria-live="polite"></div>
                </div>
            </div>
        </div>`;
    }

    function aggiornaTimer() {
        const el = box && box.querySelector("#tel-timer");
        if (!el) return;
        const s = Math.max(0, Math.floor((Date.now() - st.inizio) / 1000));
        el.textContent = ` · ⏱ ${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
    }

    // ---------- eventi ----------
    function vai(n) {
        st.passo = Math.max(0, Math.min(PASSI.length - 1, n));
        if (st.passo === 2) st.testo = testoSO115();
        salva(); render();
        box.querySelector("#tel-app").scrollIntoView({ block: "nearest" });
    }

    // ---------- Strumenti collegati: link utili e pagine di FireOps per tipologia, risposte e ambiente ----------
    let linkUtili = null;
    function strumenti() {
        const p = prot();
        if (!p) return [];
        const tutti = [...(p.strumenti || []), ...opzioniScelte(p).flatMap(o => o.strumenti || []), ...ambientiAttivi().flatMap(a => a.strumenti || [])];
        const visti = new Set();
        return tutti.filter(x => { const k = x.pagina || x.link; if (visti.has(k)) return false; visti.add(k); return true; });
    }
    // {{LAT}}/{{LNG}} con le coordinate del Comando attivo (come in Link utili)
    function conCoordinate(url) {
        if (!url || !url.includes("{{LAT}}")) return url;
        const c = window.FireOpsComandoAttivo;
        const pp = c && c["Coordinate"] ? String(c["Coordinate"]).split(",").map(x => parseFloat(x.trim())) : [];
        if (pp.length !== 2 || pp.some(Number.isNaN)) return url.replace(/[?#].*$/, "");
        return url.split("{{LAT}}").join(pp[0]).split("{{LNG}}").join(pp[1]);
    }
    function bloccoStrumenti() {
        const lst = strumenti();
        if (!lst.length) return "";
        return `<div class="tel-strum"><span class="tel-strum-t">🔗 Strumenti collegati</span>${lst.map(x => {
            if (x.pagina) return `<button type="button" class="tel-strum-b int" data-pagina="${esc(x.pagina)}"${x.riempi ? ` data-riempi="${esc(x.riempi)}"` : ""} title="Apre la pagina di FireOps nell'altro pannello">📂 ${esc(x.nome)}</button>`;
            const l = (linkUtili || []).find(u => u.Nome === x.link);
            if (!l) return "";
            return `<a class="tel-strum-b" href="${esc(conCoordinate(l.URL))}" target="_blank" rel="noopener" title="${esc(l.Nota || l.Nome)}">↗ ${esc(l.Nome)}</a>`;
        }).join("")}</div>`;
    }
    // apre una pagina di FireOps nel pannello che non mostra il Sistema di gestione della chiamata
    function apriPagina(id) {
        const sel = ["select-pannello-destra", "select-pannello-sinistra"].map(i => document.getElementById(i)).filter(Boolean);
        if (sel.some(x => x.value === id)) return true;
        const altro = sel.find(x => x.value !== "gestione-fpds") || sel[0];
        if (!altro || !altro.querySelector(`option[value="${id}"]`)) return false;
        altro.value = id; altro.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
    }
    // Sostanze pericolose: compila Kemler e ONU letti dal pannello arancione ("33 / 1203")
    function riempiSostanze() {
        const txt = lista(st.risposte.pannello).join(" ");
        const m = txt.toUpperCase().match(/(X?\d{2,3})\D+(\d{4})/);
        if (!m) return;
        setTimeout(() => {
            const k = document.getElementById("sp-kemler"), o = document.getElementById("sp-onu");
            if (!k || !o) return;
            k.value = m[1]; k.dispatchEvent(new Event("input", { bubbles: true }));
            o.value = m[2]; o.dispatchEvent(new Event("input", { bubbles: true }));
        }, 400);
    }

    // Mette il numero nel campo della Messaggistica e, se non è aperta in nessun pannello,
    // la apre nell'altro pannello (quello che non mostra il Sistema di gestione della chiamata)
    function passaAMessaggistica() {
        const esito = box.querySelector("#tel-esito-msg");
        let num = st.chiamante.tel.replace(/[^\d+]/g, "");
        num = num.replace(/^(\+39|0039)/, "").replace(/\D/g, "");
        const campoMsg = document.getElementById("msg-numero");
        if (!num || !campoMsg) { if (esito) esito.textContent = "Messaggistica non disponibile in questa pagina."; return; }
        campoMsg.value = num;
        campoMsg.dispatchEvent(new Event("input", { bubbles: true }));
        const sel = ["select-pannello-destra", "select-pannello-sinistra"].map(id => document.getElementById(id)).filter(Boolean);
        if (!sel.some(s => s.value === "messaggistica")) {
            const altro = sel.find(s => s.value !== "gestione-fpds") || sel[0];
            if (altro) { altro.value = "messaggistica"; altro.dispatchEvent(new Event("change", { bubbles: true })); }
        }
        if (esito) esito.textContent = `Numero ${num} inserito in Messaggistica (prefisso: controllalo lì).`;
    }

    function collega() {
        box.addEventListener("click", e => {
            const t = e.target;
            const az = t.closest("[data-az]");
            if (az) {
                if (az.tagName === "A") e.preventDefault();
                const a = az.dataset.az;
                if (a === "indietro") return vai(st.passo - 1);
                if (a === "avanti") return vai(st.passo + 1);
                if (a === "nuova") {
                    if (st.prot || st.chiamante.tel || st.chiamante.nome) { if (!confirm("Azzerare la chiamata in corso e iniziarne una nuova?")) return; }
                    fermaRcp(); st = nuovoStato(); filtro = ""; salva(); render(); return;
                }
                if (a === "messaggistica") { return passaAMessaggistica(); }
                if (a === "rcp") { return avviaRcp(); }
                if (a === "san118x") { st.san118 = Date.now(); st.testo = null; salva(); render(); return; }
                if (a === "rigenera") { st.testo = testoSO115(); salva(); render(); return; }
                if (a === "copia") {
                    const txt = box.querySelector("#tel-testo").value;
                    const esito = box.querySelector("#tel-esito");
                    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject())
                        .then(() => { esito.textContent = "Copiato: incollalo in SO115."; })
                        .catch(() => { box.querySelector("#tel-testo").select(); esito.textContent = "Copia non riuscita: testo selezionato, premi Ctrl+C."; });
                    return;
                }
            }
            const ps = t.closest("[data-passo]");
            if (ps) { const n = +ps.dataset.passo; if (n < 1 || prot()) vai(n); return; }
            const gr = t.closest("[data-gruppo]");
            if (gr) { st.gruppo = gr.dataset.gruppo; salva(); box.querySelector("#tel-elenco").innerHTML = elencoTipologie(); return; }
            const tc = t.closest("[data-cod]");
            if (tc) {
                const cod = tc.dataset.cod, p = protocolloPer(cod);
                // frase non riconosciuta (o riconosciuta male): si salva con la tipologia scelta dall'operatore
                if (filtro.trim() && !/^\d+$/.test(filtro.trim())) { const sug = suggerisci(filtro); if (!sug.length || sug[0].t.codice !== cod) salvaFrase(filtro, cod); }
                if (st.base !== cod) {
                    st.base = cod; st.gruppo = (perCodice.get(cod) || { gruppo: {} }).gruppo.codice || st.gruppo;
                    if (st.prot !== p.id) { st.risposte = {}; st.dette = {}; st.viste = {}; st.conf = {}; st.modifica = ""; }
                    st.prot = p.id; st.codice = "";
                    // la tipologia scelta risponde già alla domanda che la individua (es. 365 → "Cassonetto o rifiuti")
                    p.domande.forEach(d => (d.opzioni || []).forEach(o => {
                        if (o.codice === cod) { st.risposte[d.id] = d.multi ? [...new Set(lista(st.risposte[d.id]).concat(o.t))] : o.t; (st.conf = st.conf || {})[d.id] = true; }
                    }));
                }
                filtro = "";
                return vai(1);
            }
            const op = t.closest(".tel-op");
            if (op) {
                const d = prot().domande.find(x => x.id === op.dataset.dom), v = op.dataset.val;
                if (d.multi) {
                    const l = lista(st.risposte[d.id]);
                    st.risposte[d.id] = l.includes(v) ? l.filter(x => x !== v) : l.concat(v);
                    if (rcp.on && !rcpAttiva()) fermaRcp();
                    salva(); render(); return;
                }
                st.risposte[d.id] = v;   // scelta singola: si passa subito alla domanda dopo
                return chiudiDomanda(d.id);
            }
            const va = t.closest("[data-veic-add]"), vdel = t.closest("[data-veic-del]");
            if (va || vdel) {
                const d = prot().domande.find(x => x.tipo === "veicoli" && domandeVisibili(prot()).includes(x));
                const vv = veicoliDi(d).length ? veicoliDi(d).slice() : [{ targa: "", alim: "", modello: "" }];
                if (va) vv.push({ targa: "", alim: "", modello: "" }); else vv.splice(+vdel.dataset.veicDel, 1);
                st.risposte[d.id] = vv.length ? vv : []; aggiornaAlim(d); salva(); render();
                const r = box.querySelectorAll(".tel-veic-r"); if (va && r.length) r[r.length - 1].querySelector("input").focus();
                return;
            }
            const pg = t.closest("[data-pagina]");
            if (pg) { if (apriPagina(pg.dataset.pagina) && pg.dataset.riempi === "pannello") riempiSostanze(); return; }
            const atv = t.closest("[data-attiva]");
            if (atv) { st.attivati = st.attivati || {}; const k = atv.dataset.attiva; st.attivati[k] = st.attivati[k] ? 0 : Date.now(); st.testo = null; salva(); render(); return; }
            if (t.closest('[data-az="san118"]')) { st.san118 = Date.now(); st.testo = null; salva(); render(); return; }
            const dt = t.closest("[data-detto]");
            if (dt) { st.dette[dt.dataset.detto] = true; st.testo = null; salva(); render(); return; }
            if (t.closest("[data-detto-tutte]")) { istruzioni().forEach(i => { st.dette[i.t] = true; }); st.testo = null; salva(); render(); return; }
            const ri = t.closest("[data-riapri]");
            if (ri) { st.modifica = ri.dataset.riapri; salva(); render(); const a = box.querySelector("#tel-dom-attiva"); if (a) a.scrollIntoView({ block: "nearest" }); return; }
            const cf = t.closest("[data-conferma]");
            if (cf) return chiudiDomanda(cf.dataset.conferma);
            const sl = t.closest("[data-salta]");
            if (sl) { st.risposte[sl.dataset.salta] = d0(sl.dataset.salta); return chiudiDomanda(sl.dataset.salta); }
        });
        box.addEventListener("keydown", e => {
            if (e.key === "Enter" && e.target.classList.contains("tel-risp-in")) { e.preventDefault(); chiudiDomanda(e.target.dataset.dom); }
        });
        box.addEventListener("input", e => {
            const t = e.target;
            if (t.dataset.veic) {
                const [i, campo] = t.dataset.veic.split("|"), d = prot().domande.find(x => x.tipo === "veicoli" && domandeVisibili(prot()).includes(x));
                const vv = veicoliDi(d).length ? veicoliDi(d) : [{ targa: "", alim: "", modello: "" }];
                if (campo === "targa") { const pos = t.selectionStart; t.value = t.value.toUpperCase().replace(/\s+/g, ""); try { t.setSelectionRange(pos, pos); } catch (er) { /* niente */ } }
                vv[+i][campo] = t.value; st.risposte[d.id] = vv; aggiornaAlim(d); salva();
                if (campo === "alim") render();   // l'alimentazione cambia elementi critici e IPA
                return;
            }
            if (t.id === "tel-filtro") { filtro = t.value; box.querySelector("#tel-elenco").innerHTML = elencoTipologie(); return; }
            if (t.dataset.chiamante) {
                st.chiamante[t.dataset.chiamante] = t.value;
                // aggiorna solo la riga CHIAMANTE del testo, senza perdere le correzioni fatte a mano
                const ta = box.querySelector("#tel-testo");
                if (ta) {
                    const righe = ta.value.split("\n").filter(r => !r.startsWith("CHIAMANTE:"));
                    const i = righe.findIndex(r => r.startsWith("ORA CHIAMATA:"));
                    if (rigaChiamante()) righe.splice(i >= 0 ? i + 1 : righe.length, 0, rigaChiamante());
                    ta.value = st.testo = righe.join("\n");
                }
                const b = box.querySelector('[data-az="messaggistica"]');
                if (b) b.disabled = !st.chiamante.tel.replace(/\D/g, "");
                salva(); return;
            }
            if (t.classList.contains("tel-risp-in")) { st.risposte[t.dataset.dom] = t.value; salva(); return; }
            if (t.id === "tel-testo") { st.testo = t.value; salva(); }
        });
        box.addEventListener("change", e => {
            const t = e.target;
            if (t.id === "tel-rcp-suono") { rcp.suono = t.checked; return; }
            if (t.id === "tel-codice") { st.codice = t.value; salva(); render(); return; }
            if (t.dataset.detta != null) { st.dette[t.dataset.detta] = t.checked; st.testo = testoSO115(); salva(); render(); }
        });
    }

    function monta() {
        box = document.querySelector("#gestione-fpds .pagina-box");
        if (!box || box.dataset.tel) return;
        box.dataset.tel = "1";
        box.innerHTML = `<p class="pagina-nota">Caricamento protocolli…</p>`;
        carica();
        const v = window.FIREOPS_VERSIONE || Date.now();
        Promise.all([
            fetch(`db/telefonata.json?v=${v}`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
            fetch(`db/tipologieStatri.json?v=${v}`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
            fetch(`db/linkUtili.json?v=${v}`).then(r => r.ok ? r.json() : []).catch(() => []),
            fetch(`db/parolechiave.json?v=${v}`).then(r => r.ok ? r.json() : {}).catch(() => ({}))
        ]).then(([pr, tp, lu, pc]) => {
            paroleChiave = (pc && pc.parole) || {};
            caricaApprese();
            generiche = new Set(((pc && pc.generiche) || []).map(x => normTesto(x).trim()));
            sinonimi = ((pc && pc.sinonimi) || []).map(g => g.map(x => normTesto(x).trim()).filter(Boolean));
            linkUtili = Array.isArray(lu) ? lu : [];
            protocolli = pr.protocolli || [];
            apertura = pr.apertura || null; finali = pr.finali || []; categorie = pr.categorie || {}; guide = pr.guide || [];
            ambienti = pr.ambienti || {}; attivazioni = pr.attivazioni || {};
            tipologie = tp || [];
            perCodice = new Map(tipologie.map(t => [String(t.codice), t]));
            collega();
            render();
            timer = setInterval(aggiornaTimer, 1000);
        }).catch(err => {
            console.error("Sistema di gestione della chiamata: dati non disponibili", err);
            box.innerHTML = `<p class="pagina-nota">Protocolli non disponibili: ricarica la pagina.</p>`;
        });
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", monta);
    else monta();
})();
