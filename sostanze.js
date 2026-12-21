/*!
 * FireOps VVF — sostanze.js — Pagina "Schede Sostanze Pericolose"
 * Dati:    db/sostanzepericolose.json (Numero scheda ICSC, Nome, Sinonimi, CAS, onu{numero, classe_adr,
 *          kemler, verificato, tipo_match, controllo_adr})
 *          db/adr.json (Tabella A ADR dalla banca dati BAM: per ogni ONU classe, gruppo, Kemler...;
 *          si rigenera con script/adr.py)
 * Markup:  sostituisce il contenuto di #sostanze-pericolose .pagina-box (il vecchio combo di
 *          script.js resta staccato dalla pagina e non fa più nulla)
 * Stile:   style.css, sezione "SOSTANZE PERICOLOSE (sostanze.js)"
 *
 * Una sola ricerca (nome, sinonimo, CAS, n° ONU, n° scheda) con i risultati in elenco;
 * accanto il pannello arancione: si scrivono i due numeri letti sul mezzo, il Kemler viene
 * spiegato e l'ONU cerca la sostanza. Toccando un risultato si vede il riepilogo con i
 * collegamenti (scheda ICSC, ERIC, PubChem) invece di aprire subito un'altra scheda.
 * Niente salvato nel browser: ogni postazione vede la stessa pagina.
 */
(function () {
    "use strict";

    const MAX_RISULTATI = 40;
    let dati = [];
    let selezionata = null;
    let adr = null;          // { edizione, perOnu: Map(onu -> [voci]), voci: [] }

    const esc = t => String(t == null ? "" : t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]));
    // minuscolo, senza accenti e senza punteggiatura superflua: "Acido acetico" = "acido acetico"
    const norm = t => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

    // ---------- ADR: classi e codici di pericolo (Kemler) ----------
    // Denominazioni delle classi ADR (2.1.1.1)
    const CLASSI = {
        "1": "Materie e oggetti esplosivi",
        "2": "Gas",
        "3": "Liquidi infiammabili",
        "4.1": "Solidi infiammabili, materie autoreattive, esplosivi solidi desensibilizzati",
        "4.2": "Materie soggette ad accensione spontanea",
        "4.3": "Materie che a contatto con l'acqua sviluppano gas infiammabili",
        "5.1": "Materie comburenti",
        "5.2": "Perossidi organici",
        "6.1": "Materie tossiche",
        "6.2": "Materie infettanti",
        "7": "Materiali radioattivi",
        "8": "Materie corrosive",
        "9": "Materie e oggetti pericolosi diversi"
    };
    // Colore dell'etichetta di pericolo, per riconoscere la classe a colpo d'occhio
    const COLORE_CLASSE = {
        "1": "#f08a24", "2": "#d63a2f", "3": "#d63a2f", "4.1": "#d63a2f", "4.2": "#d63a2f", "4.3": "#2f6fd6",
        "5.1": "#f2c400", "5.2": "#f2c400", "6.1": "#e8e8e8", "6.2": "#e8e8e8", "7": "#f2c400", "8": "#e8e8e8", "9": "#e8e8e8"
    };

    // Significato delle cifre del numero di identificazione del pericolo (ADR 5.3.2.3.1)
    const CIFRA = {
        "2": "emissione di gas per pressione o reazione chimica",
        "3": "infiammabilità di liquidi (vapori) e gas, o liquido autoriscaldante",
        "4": "infiammabilità di solidi, o solido autoriscaldante",
        "5": "comburente (favorisce l'incendio)",
        "6": "tossicità o pericolo di infezione",
        "7": "radioattività",
        "8": "corrosività",
        "9": "pericolo di reazione violenta spontanea"
    };
    // Codici con significato proprio (ADR 5.3.2.3.2), dove la lettura cifra per cifra non basta
    const KEMLER_SPECIALI = {
        "20": "Gas asfissiante o che non presenta pericolo sussidiario",
        "22": "Gas liquefatto refrigerato, asfissiante",
        "323": "Liquido infiammabile che reagisce con l'acqua emettendo gas infiammabili",
        "333": "Liquido piroforico",
        "362": "Liquido infiammabile, tossico, che reagisce con l'acqua emettendo gas infiammabili",
        "382": "Liquido infiammabile, corrosivo, che reagisce con l'acqua emettendo gas infiammabili",
        "423": "Solido che reagisce con l'acqua emettendo gas infiammabili, o solido infiammabile che reagisce con l'acqua emettendo gas infiammabili",
        "44": "Solido infiammabile che a temperatura elevata si trova allo stato fuso",
        "446": "Solido infiammabile, tossico, che a temperatura elevata si trova allo stato fuso",
        "462": "Solido tossico che reagisce con l'acqua emettendo gas infiammabili",
        "482": "Solido corrosivo che reagisce con l'acqua emettendo gas infiammabili",
        "539": "Perossido organico infiammabile",
        "606": "Materia infettante",
        "623": "Liquido tossico che reagisce con l'acqua emettendo gas infiammabili",
        "642": "Solido tossico che reagisce con l'acqua emettendo gas infiammabili",
        "823": "Liquido corrosivo che reagisce con l'acqua emettendo gas infiammabili",
        "842": "Solido corrosivo che reagisce con l'acqua emettendo gas infiammabili",
        "90": "Materia pericolosa per l'ambiente; materie pericolose diverse",
        "99": "Materie pericolose diverse trasportate a caldo"
    };

    // Restituisce { ok, acqua, righe[] } oppure null se il testo non è un codice plausibile
    function spiegaKemler(testo) {
        const t = String(testo || "").toUpperCase().replace(/\s+/g, "");
        const m = t.match(/^(X?)([0-9]{2,3})$/);
        if (!m) return null;
        const acqua = m[1] === "X";
        const cod = m[2];
        if (!CIFRA[cod[0]]) return { ok: false, acqua, righe: ["La prima cifra deve essere da 2 a 9"] };
        const righe = [];
        if (KEMLER_SPECIALI[cod]) {
            righe.push(KEMLER_SPECIALI[cod]);
        } else {
            const prima = cod[0];
            const resto = cod.slice(1);
            const raddoppiato = resto[0] === prima;
            righe.push(`Pericolo principale: ${CIFRA[prima]}${raddoppiato ? " — <strong>accentuato</strong> (cifra ripetuta)" : ""}`);
            const sussidiari = [];
            for (const c of (raddoppiato ? resto.slice(1) : resto)) {
                if (c === "0" || c === prima) continue;
                if (CIFRA[c]) sussidiari.push(CIFRA[c]);
            }
            if (sussidiari.length) righe.push(`Pericolo sussidiario: ${sussidiari.join("; ")}`);
            else if (resto.endsWith("0") && !raddoppiato) righe.push("Nessun pericolo sussidiario (0)");
        }
        return { ok: true, acqua, righe };
    }

    // ---------- Tabella A ADR ----------
    function caricaAdr(dati) {
        const col = dati.colonne;
        const voci = dati.voci.map(r => {
            const v = {};
            col.forEach((c, i) => { v[c] = r[i]; });
            v._nome = norm(`${v.nome} ${v.descrizione}`);
            return v;
        });
        const perOnu = new Map();
        voci.forEach(v => { if (!perOnu.has(v.onu)) perOnu.set(v.onu, []); perOnu.get(v.onu).push(v); });
        return { edizione: dati.edizione, perOnu, voci };
    }
    const normKemler = k => String(k || "").toUpperCase().replace(/\s+/g, "");

    // Confronto fra i due numeri letti sul pannello arancione e la Tabella A
    function controlloPannello(onu, kemler) {
        if (!adr || !/^[0-9]{4}$/.test(onu)) return "";
        const righe = adr.perOnu.get(onu);
        if (!righe) return `<div class="sp-controllo ko">⚠ L'ONU <strong>${esc(onu)}</strong> non esiste nella Tabella A (${esc(adr.edizione)}): ricontrolla il numero.</div>`;
        const k = normKemler(kemler);
        if (!k || !spiegaKemler(k)) return "";
        const previsti = [...new Set(righe.map(r => normKemler(r.kemler)).filter(Boolean))];
        if (previsti.includes(k)) return `<div class="sp-controllo ok">✓ Kemler ${esc(k)} e ONU ${esc(onu)} sono coerenti con l'${esc(adr.edizione)}.</div>`;
        if (!previsti.length) return `<div class="sp-controllo ko">⚠ Per l'ONU ${esc(onu)} l'ADR non prevede un Kemler: ricontrolla i numeri letti sul pannello.</div>`;
        return `<div class="sp-controllo ko">⚠ Kemler ${esc(k)} non previsto per l'ONU ${esc(onu)} (l'ADR prevede ${previsti.map(esc).join(" o ")}): ricontrolla i numeri letti sul pannello.</div>`;
    }

    const AMBIENTE = { "+": "pericoloso per l'ambiente", "E": "può essere pericoloso per l'ambiente" };
    function rigaAdr(v) {
        const extra = [];
        if (v.gruppo) extra.push(`Gruppo imb. ${esc(v.gruppo)}`);
        if (v.etichette) extra.push(`Etichette ${esc(v.etichette)}`);
        if (v.gallerie && v.gallerie !== "-") extra.push(`Gallerie ${esc(v.gallerie)}`);
        if (AMBIENTE[v.ambiente]) extra.push(AMBIENTE[v.ambiente]);
        return `<div class="sp-adr-riga${v.stato ? " sp-adr-" + (v.stato === "vietato" ? "vietato" : "nonsogg") : ""}">
            <div class="sp-adr-kem" title="Kemler (n° di identificazione del pericolo)">${v.kemler ? esc(v.kemler) : "—"}</div>
            <div class="sp-adr-testo">
                <div class="sp-adr-nome">${esc(v.nome)}${v.descrizione ? ` <span class="sp-adr-descr">${esc(v.descrizione)}</span>` : ""}</div>
                <div class="sp-adr-sotto">${chipClasse(v.classe)} ${extra.join(" · ")}${v.stato === "vietato" ? ' · <strong>trasporto vietato</strong>' : ""}${v.stato === "non soggetto" ? " · non soggetto all'ADR" : ""}</div>
            </div>
        </div>`;
    }
    // Blocco con tutte le voci ADR di un numero ONU (lo stesso ONU può averne più d'una)
    function bloccoAdr(onu, titolo) {
        if (!adr) return "";
        const righe = adr.perOnu.get(onu);
        if (!righe) return "";
        const max = 6;
        const nessunKemler = righe.every(r => !r.kemler);
        return `<div class="sp-adr">
            <div class="sp-adr-titolo">${titolo || `ONU ${esc(onu)} — Tabella A ${esc(adr.edizione)}`}</div>
            ${righe.slice(0, max).map(rigaAdr).join("")}
            ${righe.length > max ? `<div class="sp-adr-altre">+ altre ${righe.length - max} voci con lo stesso numero</div>` : ""}
            ${nessunKemler ? `<div class="sp-adr-altre">Nessun Kemler previsto: la merce non viaggia in cisterna né alla rinfusa (o è di classe 1).</div>` : ""}
        </div>`;
    }

    // ---------- ricerca ----------
    function indicizza(lista) {
        lista.forEach(s => {
            s._nome = norm(s.Nome);
            s._sin = norm(s.Sinonimi);
            s._cas = (s.CAS || "").trim();
            s._onu = s.onu && s.onu.numero ? String(s.onu.numero) : "";
        });
        return lista;
    }

    // Punteggio: corrispondenze esatte sui numeri prima, poi nome che inizia, nome che contiene, sinonimi
    function cerca(testo) {
        const q = norm(testo).trim();
        if (!q) return [];
        const parole = q.split(/\s+/).filter(Boolean);
        const soloCifre = /^[0-9]+$/.test(q);
        const risultati = [];
        for (const s of dati) {
            let p = 0;
            if (soloCifre) {
                if (s._onu === q) p = 1000;
                else if (s.Numero === q.padStart(4, "0")) p = 900;
                else if (s._cas.replace(/-/g, "").startsWith(q)) p = 300;
                else if (s._onu.startsWith(q) && q.length >= 2) p = 200;
            }
            if (!p && /^[0-9]+-[0-9]{2}-[0-9]$/.test(q) && s._cas === q) p = 1000;
            if (!p && /^[0-9-]+$/.test(q) && q.includes("-") && s._cas.startsWith(q)) p = 400;
            if (!p) {
                const tutto = `${s._nome} ${s._sin}`;
                if (!parole.every(w => tutto.includes(w))) continue;
                if (s._nome === q) p = 800;
                else if (s._nome.startsWith(q)) p = 600;
                else if (s._nome.includes(q)) p = 500;
                else if (parole.every(w => s._nome.includes(w))) p = 450;
                else p = 250;
                p -= Math.min(s._nome.length, 60) / 100; // a parità, i nomi più corti prima
            }
            if (p) risultati.push([p, s]);
        }
        return risultati.sort((a, b) => b[0] - a[0]).map(r => r[1]);
    }

    function cercaAdr(testo) {
        const parole = norm(testo).trim().split(/\s+/).filter(Boolean);
        if (!parole.length) return [];
        const visti = new Set();
        return adr.voci.filter(v => {
            if (!parole.every(w => v._nome.includes(w))) return false;
            const k = v.onu + "|" + v.nome;
            if (visti.has(k)) return false;
            visti.add(k);
            return true;
        });
    }
    function rigaAdrConOnu(v) {
        return rigaAdr(v).replace('<div class="sp-adr-nome">', `<div class="sp-adr-nome"><span class="sp-adr-onu">ONU ${esc(v.onu)}</span> `);
    }

    function evidenzia(testo, q) {
        const t = String(testo || "");
        const parole = norm(q).trim().split(/\s+/).filter(w => w.length > 1);
        if (!parole.length) return esc(t);
        const n = norm(t);
        const segna = new Array(t.length).fill(false);
        parole.forEach(w => {
            let i = n.indexOf(w);
            while (i >= 0) { for (let k = i; k < i + w.length; k++) segna[k] = true; i = n.indexOf(w, i + w.length); }
        });
        let out = "", dentro = false;
        for (let i = 0; i < t.length; i++) {
            if (segna[i] && !dentro) { out += "<mark>"; dentro = true; }
            if (!segna[i] && dentro) { out += "</mark>"; dentro = false; }
            out += esc(t[i]);
        }
        return out + (dentro ? "</mark>" : "");
    }

    // ---------- pezzi di interfaccia ----------
    function chipClasse(classe) {
        if (!classe) return "";
        const col = COLORE_CLASSE[classe] || "#999";
        return `<span class="sp-chip sp-chip-classe" style="--sp-col:${col}" title="${esc(CLASSI[classe] || "")}">Classe ${esc(classe)}</span>`;
    }
    const onuConfermato = s => !!(s.onu && (s.onu.verificato || s.onu.controllo_adr === "confermato"));
    function chipOnu(s) {
        if (!s._onu) return "";
        const ok = onuConfermato(s);
        return `<span class="sp-chip sp-chip-onu${ok ? " confermato" : " da-verificare"}" title="${ok ? "Confermato sulla Tabella A ADR" : "Abbinato in automatico, da verificare"}">ONU ${esc(s._onu)}</span>`;
    }

    function rigaRisultato(s, q) {
        const sin = s.Sinonimi ? (s.Sinonimi.length > 120 ? s.Sinonimi.slice(0, 117) + "…" : s.Sinonimi) : "";
        return `<button type="button" class="sp-ris${selezionata === s ? " attivo" : ""}" data-n="${esc(s.Numero)}">
            <span class="sp-ris-nome">${evidenzia(s.Nome, q)}</span>
            <span class="sp-ris-chip">${chipOnu(s)}${chipClasse(s.onu && s.onu.classe_adr)}</span>
            <span class="sp-ris-sotto">Scheda ${esc(s.Numero)}${s.CAS ? ` · CAS ${esc(s.CAS)}` : ""}${sin ? ` · ${evidenzia(sin, q)}` : ""}</span>
        </button>`;
    }

    function linkIcsc(numero) {
        return `https://chemicalsafety.ilo.org/dyn/icsc/showcard.display?p_lang=it&p_card_id=${encodeURIComponent(numero)}&p_version=2`;
    }
    function linkIcscRicerca(testo) {
        const p = new URLSearchParams({ p_lang: "it", p_substance_name: testo, p_cas_no: testo, p_free_text: testo });
        return `https://chemicalsafety.ilo.org/dyn/icsc/showcard.listcards3?${p.toString()}`;
    }
    const LINK_ERIC = "https://www.ericards.net/psp/ericards.psp_search?p_lang=6";

    function testoMessaggio(s) {
        const r = [`Sostanza: ${s.Nome}`];
        if (s.CAS) r.push(`CAS: ${s.CAS}`);
        if (s._onu) r.push(`ONU: ${s._onu}${s.onu.classe_adr ? ` — Classe ADR ${s.onu.classe_adr}` : ""}${onuConfermato(s) ? "" : " (da verificare)"}`);
        if (s.onu && s.onu.kemler) r.push(`Kemler: ${s.onu.kemler}`);
        r.push(`Scheda ICSC ${s.Numero}: ${linkIcsc(s.Numero)}`);
        return r.join("\n");
    }

    function renderDettaglio(box) {
        const s = selezionata;
        if (!s) { box.innerHTML = ""; return; }
        const onu = s.onu || {};
        const classe = onu.classe_adr;
        const kemTutti = String(onu.kemler || "").split("/").map(k => k.trim()).filter(Boolean);
        const kem = kemTutti.length === 1 ? spiegaKemler(kemTutti[0]) : null;
        let righeOnu;
        if (s._onu) {
            righeOnu = `<div class="sp-dati">
                <div><span class="sp-et">N° ONU</span><span class="sp-val">${esc(s._onu)}</span></div>
                <div><span class="sp-et">Kemler</span><span class="sp-val">${onu.kemler ? esc(onu.kemler) : "—"}</span></div>
                ${classe ? `<div><span class="sp-et">Classe ADR</span><span class="sp-val">${chipClasse(classe)} ${esc(CLASSI[classe] || "")}</span></div>` : ""}
            </div>
            ${kem && kem.ok ? `<ul class="sp-kemler-righe">${kem.acqua ? "<li class=\"sp-acqua\">X — reagisce pericolosamente con l'acqua</li>" : ""}${kem.righe.map(r => `<li>${r}</li>`).join("")}</ul>` : ""}
            ${onuConfermato(s)
                ? `<div class="sp-nota-ok">✓ Numero ONU confermato sulla Tabella A ${esc(onu.edizione_adr || "ADR")}: il nome della sostanza corrisponde alla denominazione ADR.</div>`
                : `<div class="sp-avviso">⚠ Numero ONU abbinato in automatico dal nome (${esc(onu.tipo_match || "match automatico")})${onu.controllo_adr === "nome diverso" ? ", e la denominazione ADR non coincide del tutto" : ""}: confrontalo con il pannello arancione, il documento di trasporto o la scheda ERIC prima di usarlo.</div>`}
            ${bloccoAdr(s._onu, `Voci ADR per l'ONU ${esc(s._onu)}`)}`;
        } else {
            righeOnu = `<div class="sp-avviso sp-avviso-neutro">Numero ONU non abbinato a questa scheda: se la sostanza viaggia su strada, leggilo sul pannello arancione o sul documento di trasporto.</div>`;
        }
        box.innerHTML = `<div class="sp-scheda">
            <div class="sp-scheda-testa">
                <div>
                    <div class="sp-scheda-nome">${esc(s.Nome)}</div>
                    <div class="sp-scheda-sotto">Scheda ICSC ${esc(s.Numero)}${s.CAS ? ` · CAS <span class="sp-mono">${esc(s.CAS)}</span>` : " · CAS non presente"}</div>
                </div>
                <button type="button" class="sp-chiudi" data-az="chiudi" title="Chiudi" aria-label="Chiudi">✕</button>
            </div>
            ${s.Sinonimi ? `<div class="sp-sinonimi"><span class="sp-et">Sinonimi</span> ${esc(s.Sinonimi)}</div>` : ""}
            ${righeOnu}
            <div class="sp-azioni">
                <a class="sp-btn sp-btn-prim" href="${linkIcsc(s.Numero)}" target="_blank" rel="noopener">📄 Apri scheda ICSC (italiano)</a>
                <a class="sp-btn" href="${LINK_ERIC}" target="_blank" rel="noopener" data-az="eric">🚚 Schede ERIC${s._onu ? " (copia ONU)" : ""}</a>
                ${s.CAS ? `<a class="sp-btn" href="https://pubchem.ncbi.nlm.nih.gov/#query=${encodeURIComponent(s.CAS)}" target="_blank" rel="noopener">🔬 PubChem (CAS)</a>` : ""}
                <button type="button" class="sp-btn" data-az="copia">📋 Copia per messaggio</button>
            </div>
            <div class="sp-esito" aria-live="polite"></div>
        </div>`;
    }

    async function copia(testo, esito, messaggio) {
        try {
            await navigator.clipboard.writeText(testo);
            if (esito) esito.textContent = messaggio;
        } catch (e) {
            if (esito) esito.textContent = "Copia non riuscita: seleziona il testo a mano.";
        }
    }

    // ---------- pagina ----------
    function monta() {
        const box = document.querySelector("#sostanze-pericolose .pagina-box");
        if (!box || box.dataset.sp) return;
        box.dataset.sp = "1";
        box.innerHTML = `<div id="sp-contenuto">
            <div class="sp-testa"><h3>Schede Sostanze Pericolose</h3><button type="button" class="sp-btn sp-btn-reset" id="sp-reset">↺ Reset dati</button></div>
            <div class="sp-cima">
                <div class="sp-ricerca">
                    <label for="sp-cerca" class="sp-et">Cerca sostanza</label>
                    <input type="search" id="sp-cerca" class="lu-cerca" placeholder="Nome, sinonimo, CAS, n° ONU o n° scheda" autocomplete="off" enterkeyhint="search">
                    <div class="sp-esempi">Es.: <button type="button" data-es="cloro">cloro</button><button type="button" data-es="1005">1005</button><button type="button" data-es="7664-41-7">7664-41-7</button><button type="button" data-es="gpl propano">propano</button></div>
                </div>
                <div class="sp-pannello" title="Pannello arancione ADR: in alto il Kemler, in basso il numero ONU">
                    <span class="sp-et">Pannello arancione</span>
                    <div class="sp-targa">
                        <input id="sp-kemler" inputmode="text" maxlength="4" placeholder="Kemler" aria-label="Codice Kemler (parte alta)" autocomplete="off">
                        <input id="sp-onu" inputmode="numeric" maxlength="4" placeholder="ONU" aria-label="Numero ONU (parte bassa)" autocomplete="off">
                    </div>
                </div>
            </div>
            <div id="sp-controllo"></div>
            <div id="sp-kemler-esito" class="sp-kemler-esito"></div>
            <div id="sp-adr-onu"></div>
            <div id="sp-dettaglio" class="sp-dettaglio"></div>
            <div id="sp-stato" class="sp-stato"></div>
            <div id="sp-risultati" class="sp-risultati"></div>
            <div id="sp-adr-nome"></div>
            <div class="sp-piede">
                <span><span id="sp-copertura">Caricamento schede…</span><span id="sp-fonte-adr"></span></span>
            </div>
        </div>`;

        const el = id => box.querySelector("#" + id);
        const inCerca = el("sp-cerca"), inKem = el("sp-kemler"), inOnu = el("sp-onu");
        const boxRis = el("sp-risultati"), boxStato = el("sp-stato"), boxDett = el("sp-dettaglio"), boxKem = el("sp-kemler-esito");
        const boxAdr = el("sp-adr-onu"), boxAdrNome = el("sp-adr-nome"), boxCtrl = el("sp-controllo");
        let ultimi = [];

        function aggiornaRisultati() {
            const q = inCerca.value.trim();
            if (!dati.length) { boxRis.innerHTML = ""; return; }
            if (!q) {
                ultimi = [];
                boxAdr.innerHTML = "";
                boxAdrNome.innerHTML = "";
                boxRis.innerHTML = "";
                boxStato.innerHTML = selezionata ? "" : `<p class="sp-vuoto">Scrivi il nome della sostanza oppure i numeri del pannello arancione.</p>`;
                return;
            }
            ultimi = cerca(q);
            const qOnu = /^[0-9]{4}$/.test(q) ? q : "";
            const adrNumero = qOnu ? bloccoAdr(qOnu) : "";
            const adrNome = !qOnu && adr && norm(q).length >= 3 ? cercaAdr(q) : [];
            const htmlAdrNome = adrNome.length ? `<div class="sp-adr"><div class="sp-adr-titolo">Voci ADR con questo nome (denominazione inglese)</div>${adrNome.slice(0, 8).map(rigaAdrConOnu).join("")}${adrNome.length > 8 ? `<div class="sp-adr-altre">+ altre ${adrNome.length - 8}</div>` : ""}</div>` : "";
            // se la scheda aperta ha già questo ONU, le voci ADR sono nel riepilogo: niente doppione
            boxAdr.innerHTML = adrNumero && !(selezionata && selezionata._onu === qOnu) ? adrNumero : "";
            boxAdrNome.innerHTML = htmlAdrNome;
            if (!ultimi.length && (adrNumero || htmlAdrNome)) {
                boxStato.innerHTML = `<div class="sp-vuoto">Nessuna scheda ICSC per «${esc(q)}»${adrNumero ? ", ma il numero è nella Tabella A ADR qui sopra" : ""}.
                    <div class="sp-azioni"><a class="sp-btn" href="${linkIcscRicerca(q)}" target="_blank" rel="noopener">🌐 Cerca su ILO</a></div></div>`;
                boxRis.innerHTML = "";
                return;
            }
            if (!ultimi.length) {
                const soloOnu = /^[0-9]{4}$/.test(q);
                boxStato.innerHTML = `<div class="sp-vuoto">Nessuna scheda trovata per «${esc(q)}».${soloOnu ? " Il numero ONU è abbinato solo a una parte delle schede: prova le schede ERIC, che cercano per ONU." : ""}
                    <div class="sp-azioni">
                        <a class="sp-btn" href="${linkIcscRicerca(q)}" target="_blank" rel="noopener">🌐 Cerca su ILO</a>
                        <a class="sp-btn" href="${LINK_ERIC}" target="_blank" rel="noopener" data-copia="${esc(q)}">🚚 Schede ERIC (copia testo)</a>
                    </div></div>`;
                boxRis.innerHTML = "";
                return;
            }
            boxStato.innerHTML = `<div class="sp-conta">${ultimi.length === 1 ? "1 scheda" : `${ultimi.length} schede`}${ultimi.length > MAX_RISULTATI ? ` — mostrate le prime ${MAX_RISULTATI}, aggiungi parole per restringere` : ""}</div>`;
            boxRis.innerHTML = ultimi.slice(0, MAX_RISULTATI).map(s => rigaRisultato(s, q)).join("");
        }

        function scegli(s) {
            selezionata = s;
            renderDettaglio(boxDett);
            aggiornaRisultati();
            boxDett.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }

        function aggiornaControllo() { boxCtrl.innerHTML = controlloPannello(inOnu.value.trim(), inKem.value.trim()); }
        function aggiornaKemler() {
            aggiornaControllo();
            const v = inKem.value.trim();
            if (!v) { boxKem.innerHTML = ""; return; }
            const k = spiegaKemler(v);
            if (!k) { boxKem.innerHTML = `<div class="sp-kemler-box"><strong>Kemler ${esc(v.toUpperCase())}</strong>: scrivi 2 o 3 cifre, con la X davanti se c'è.</div>`; return; }
            boxKem.innerHTML = `<div class="sp-kemler-box${k.acqua ? " acqua" : ""}">
                <strong>Kemler ${esc(v.toUpperCase())}</strong>
                <ul>${k.acqua ? "<li class=\"sp-acqua\">X — reagisce pericolosamente con l'acqua: <strong>non usare acqua</strong> salvo autorizzazione di esperti</li>" : ""}${k.righe.map(r => `<li>${r}</li>`).join("")}</ul>
            </div>`;
        }

        let attesa = 0;
        inCerca.addEventListener("input", () => {
            clearTimeout(attesa);
            attesa = setTimeout(() => {
                if (inOnu.value && inCerca.value.trim() !== inOnu.value.trim()) inOnu.value = "";
                aggiornaRisultati();
            }, 120);
        });
        inCerca.addEventListener("keydown", e => {
            if (e.key === "Enter" && ultimi.length) { e.preventDefault(); scegli(ultimi[0]); }
        });
        inOnu.addEventListener("input", () => {
            inOnu.value = inOnu.value.replace(/[^0-9]/g, "");
            inCerca.value = inOnu.value;
            aggiornaRisultati();
            aggiornaControllo();
            const esatti = ultimi.filter(s => s._onu === inOnu.value);
            if (inOnu.value.length === 4 && esatti.length === 1) scegli(esatti[0]);
        });
        inKem.addEventListener("input", () => {
            inKem.value = inKem.value.toUpperCase().replace(/[^0-9X]/g, "");
            aggiornaKemler();
            if (inKem.value.replace("X", "").length >= 3 && !inOnu.value) inOnu.focus();
        });

        box.addEventListener("click", e => {
            const es = e.target.closest("[data-es]");
            if (es) { inCerca.value = es.dataset.es; inOnu.value = ""; aggiornaRisultati(); inCerca.focus(); return; }
            const ris = e.target.closest(".sp-ris");
            if (ris) { const s = dati.find(x => x.Numero === ris.dataset.n); if (s) scegli(s); return; }
            const az = e.target.closest("[data-az]");
            const esito = box.querySelector(".sp-esito");
            if (az && az.dataset.az === "chiudi") { selezionata = null; renderDettaglio(boxDett); aggiornaRisultati(); return; }
            if (az && az.dataset.az === "copia" && selezionata) { copia(testoMessaggio(selezionata), esito, "Copiato: incollalo in Messaggistica o in chat."); return; }
            if (az && az.dataset.az === "eric" && selezionata && selezionata._onu) { copia(selezionata._onu, esito, `ONU ${selezionata._onu} copiato: incollalo nella ricerca ERIC.`); return; }
            const cp = e.target.closest("[data-copia]");
            if (cp) copia(cp.dataset.copia, null, "");
        });

        el("sp-reset").addEventListener("click", () => {
            inCerca.value = ""; inKem.value = ""; inOnu.value = "";
            selezionata = null;
            renderDettaglio(boxDett);
            aggiornaKemler();
            aggiornaRisultati();
        });

        const v = window.FIREOPS_VERSIONE || Date.now();
        fetch(`db/adr.json?v=${v}`)
            .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
            .then(d => {
                adr = caricaAdr(d);
                el("sp-fonte-adr").innerHTML = ` · Tabella A ${esc(adr.edizione)}: ${adr.perOnu.size} numeri ONU (fonte BAM, banca dati GEFAHRGUT)`;
                aggiornaRisultati();
                aggiornaControllo();
                if (selezionata) renderDettaglio(boxDett);
            })
            .catch(err => console.error("Sostanze pericolose: Tabella A ADR non disponibile", err));
        fetch(`db/sostanzepericolose.json?v=${v}`)
            .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
            .then(lista => {
                dati = indicizza(Array.isArray(lista) ? lista : []);
                const nCas = dati.filter(s => s._cas).length, nOnu = dati.filter(s => s._onu).length;
                el("sp-copertura").innerHTML = `${dati.length} schede ICSC (ILO/OMS) · CAS in ${nCas} · ONU in ${nOnu} (${dati.filter(onuConfermato).length} confermati su ADR)`;
                aggiornaRisultati();
            })
            .catch(err => {
                console.error("Sostanze pericolose: database non disponibile", err);
                el("sp-copertura").textContent = "Database delle schede non disponibile: usa «Cerca su ILO» o le schede ERIC.";
                boxStato.innerHTML = `<div class="sp-azioni"><a class="sp-btn" href="https://chemicalsafety.ilo.org/dyn/icsc/showcard.listcards3?p_lang=it" target="_blank" rel="noopener">🌐 Schede ICSC su ILO</a><a class="sp-btn" href="${LINK_ERIC}" target="_blank" rel="noopener">🚚 Schede ERIC</a></div>`;
            });
    }

    window.FireOpsSostanze = { spiegaKemler };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", monta);
    else monta();
})();
