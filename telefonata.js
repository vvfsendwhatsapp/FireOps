/*!
 * FireOps VVF — telefonata.js — "Gestore telefonata" (BIS), in stile FPDS
 * Dati:    db/telefonata.json (protocolli: domande chiave e istruzioni al chiamante, BOZZA)
 *          db/tipologieStatri.json (codici e descrizioni delle tipologie STAT-Ri)
 * Markup:  #gestione-fpds .pagina-box
 * Stile:   style.css, sezione "GESTORE TELEFONATA (telefonata.js)"
 *
 * Wizard in 4 passi: 1 luogo e chiamante (prima di tutto, se la linea cade si sa dove andare),
 * 2 tipologia, 3 domande chiave (con le istruzioni da dare che compaiono mentre si risponde),
 * 4 istruzioni e testo da incollare in SO115.
 * La chiamata in corso resta in sessionStorage (sopravvive a un ricaricamento della pagina,
 * non resta sulla postazione); "Nuova chiamata" azzera tutto.
 */
(function () {
    "use strict";

    const CHIAVE = "fireops-telefonata";
    const PASSI = ["Luogo e chiamante", "Tipologia", "Domande chiave", "Istruzioni e testo SO115"];
    let protocolli = [], tipologie = [], perCodice = new Map();
    let st = nuovoStato();
    let box = null, timer = 0;

    const esc = t => String(t == null ? "" : t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]));

    function nuovoStato() {
        return { inizio: Date.now(), passo: 0, luogo: { indirizzo: "", comune: "", riferimenti: "", nome: "", tel: "" },
            prot: "", codice: "", risposte: {}, dette: {}, testo: null };
    }
    function salva() { try { sessionStorage.setItem(CHIAVE, JSON.stringify(st)); } catch (e) { /* niente */ } }
    function carica() {
        try { const s = JSON.parse(sessionStorage.getItem(CHIAVE) || "null"); if (s && s.luogo) st = Object.assign(nuovoStato(), s); } catch (e) { /* niente */ }
    }

    const prot = () => protocolli.find(p => p.id === st.prot) || null;
    const lista = v => Array.isArray(v) ? v : (v == null || v === "" ? [] : [v]);
    // la condizione "se" è vera quando, per ogni domanda citata, la risposta è fra quelle elencate
    const soddisfa = se => !se || Object.entries(se).every(([id, valori]) => lista(st.risposte[id]).some(v => valori.includes(v)));

    function domandeVisibili(p) { return p ? p.domande.filter(d => soddisfa(d.se)) : []; }
    function opzioniScelte(p) {
        const out = [];
        domandeVisibili(p).forEach(d => (d.opzioni || []).forEach(o => { if (lista(st.risposte[d.id]).includes(o.t)) out.push(o); }));
        return out;
    }
    function codiceAutomatico(p) {
        if (!p) return "";
        let c = p.codice;
        opzioniScelte(p).forEach(o => { if (o.codice) c = o.codice; });
        return c;
    }
    const codiceAttivo = () => st.codice || codiceAutomatico(prot());
    const critici = () => [...new Set(opzioniScelte(prot()).filter(o => o.critico).map(o => o.critico))];
    const istruzioni = () => { const p = prot(); return p ? p.istruzioni.filter(i => soddisfa(i.se)) : []; };
    function descrTipologia(c) { const t = perCodice.get(String(c)); return t ? `${t.codice} - ${t.descrizione}` : (c ? String(c) : "da scegliere"); }

    function testoSO115() {
        const p = prot(), L = st.luogo, r = [];
        const ora = new Date(st.inizio).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
        r.push(`TIPOLOGIA: ${descrTipologia(codiceAttivo())}`);
        const luogo = [L.indirizzo, L.comune].filter(Boolean).join(", ");
        r.push(`LUOGO: ${luogo || "non indicato"}${L.riferimenti ? ` (rif.: ${L.riferimenti})` : ""}`);
        if (L.nome || L.tel) r.push(`CHIAMANTE: ${[L.nome, L.tel ? "tel. " + L.tel : ""].filter(Boolean).join(" - ")}`);
        r.push(`ORA CHIAMATA: ${ora}`);
        const cr = critici();
        if (cr.length) r.push(`ELEMENTI CRITICI: ${cr.join("; ")}`);
        const notizie = domandeVisibili(p).map(d => {
            const v = lista(st.risposte[d.id]).join(", ");
            return v ? `${d.testo.replace(/\?$/, "")}: ${v}` : "";
        }).filter(Boolean);
        if (notizie.length) r.push(`NOTIZIE: ${notizie.join(". ")}.`);
        const dette = istruzioni().filter(i => st.dette[i.t]).map(i => i.t.replace(/\.$/, ""));
        if (dette.length) r.push(`ISTRUZIONI DATE AL CHIAMANTE: ${dette.join("; ")}.`);
        return r.join("\n");
    }

    // ---------- disegno ----------
    function render() {
        if (!box) return;
        const p = prot();
        const puoAvanti = st.passo < PASSI.length - 1 && !(st.passo === 1 && !p);
        box.innerHTML = `<div id="tel-app">
            <div class="tel-nav">
                <button type="button" class="tel-nb" data-az="indietro" ${st.passo === 0 ? "disabled" : ""}>◀ Indietro</button>
                <div class="tel-nl">${st.passo + 1}/${PASSI.length} · ${PASSI[st.passo]}<span class="tel-timer" id="tel-timer"></span></div>
                <button type="button" class="tel-nb tel-nb-avanti" data-az="avanti" ${puoAvanti ? "" : "disabled"}>Avanti ▶</button>
            </div>
            <div class="tel-passi">${PASSI.map((n, i) => `<button type="button" class="tel-passo${i === st.passo ? " on" : i < st.passo ? " done" : ""}" data-passo="${i}" title="${esc(n)}" aria-label="${esc(n)}"></button>`).join("")}</div>
            ${p && st.passo > 1 ? `<div class="tel-testata">${esc(p.icona)} <strong>${esc(descrTipologia(codiceAttivo()))}</strong>${st.luogo.indirizzo || st.luogo.comune ? ` · ${esc([st.luogo.indirizzo, st.luogo.comune].filter(Boolean).join(", "))}` : ""}</div>` : ""}
            <div class="tel-corpo">${[passoLuogo, passoTipologia, passoDomande, passoFinale][st.passo]()}</div>
            <div class="tel-piede">
                <span>Bozza da validare: domande e istruzioni scritte per FireOps · tipologie STAT-Ri</span>
                <button type="button" class="tel-btn" data-az="nuova">↺ Nuova chiamata (reset dati)</button>
            </div>
        </div>`;
        aggiornaTimer();
    }

    function campo(id, etichetta, valore, extra) {
        return `<label class="tel-et" for="tel-${id}">${etichetta}</label><input id="tel-${id}" data-luogo="${id}" value="${esc(valore)}" autocomplete="off" ${extra || ""}>`;
    }
    function passoLuogo() {
        const L = st.luogo;
        return `<p class="tel-guida">Chiedi <strong>subito dove</strong>: se la linea cade, la squadra sa comunque dove andare.</p>
            <div class="tel-griglia">
                <div class="tel-largo">${campo("indirizzo", "Indirizzo e numero civico (o strada e km)", L.indirizzo, 'placeholder="Es. Via Roma 12 / A14 km 75 dir. Bologna"')}</div>
                <div>${campo("comune", "Comune / frazione", L.comune)}</div>
                <div>${campo("riferimenti", "Riferimenti (incrocio, piano, accesso)", L.riferimenti)}</div>
                <div>${campo("nome", "Nome del chiamante", L.nome)}</div>
                <div>${campo("tel", "Telefono per richiamare", L.tel, 'inputmode="tel"')}</div>
            </div>`;
    }
    function passoTipologia() {
        return `<p class="tel-guida">Che cosa sta succedendo?</p>
            <div class="tel-tipi">${protocolli.map(p => `<button type="button" class="tel-tipo${p.id === st.prot ? " on" : ""}" data-prot="${esc(p.id)}">
                <span class="tel-tipo-ic">${esc(p.icona)}</span>
                <span><strong>${esc(p.nome)}</strong><small>${p.codice ? esc(descrTipologia(p.codice)) : "scegli il codice STAT-Ri al passo dopo"}</small></span>
            </button>`).join("")}</div>`;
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
        if (d.tipo === "testo" || d.tipo === "numero") {
            corpo = `<input class="tel-risp-in" data-dom="${esc(d.id)}" value="${esc(v || "")}" ${d.tipo === "numero" ? 'inputmode="numeric"' : ""} autocomplete="off">`;
        } else {
            corpo = `<div class="tel-opz">${d.opzioni.map(o => `<button type="button" class="tel-op${lista(v).includes(o.t) ? " on" : ""}${o.critico ? " crit" : ""}" data-dom="${esc(d.id)}" data-val="${esc(o.t)}">${esc(o.t)}</button>`).join("")}</div>`;
        }
        return `<div class="tel-dom${v != null && lista(v).length ? " risposta" : ""}"><div class="tel-dom-t">${esc(d.testo)}${d.multi ? ' <small>(anche più di una)</small>' : ""}</div>${corpo}</div>`;
    }
    function bloccoIstruzioni(conSpunte) {
        const ist = istruzioni();
        if (!ist.length) return "";
        return `<div class="tel-ist"><div class="tel-ist-t">📢 Da dire al chiamante</div><ol>${ist.map(i => `<li>${conSpunte
            ? `<label><input type="checkbox" data-detta="${esc(i.t)}"${st.dette[i.t] ? " checked" : ""}> ${esc(i.t)}</label>` : esc(i.t)}</li>`).join("")}</ol></div>`;
    }
    function bloccoCritici() {
        const c = critici();
        return c.length ? `<div class="tel-crit"><div class="tel-ist-t">⚠ Elementi critici</div><ul>${c.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>` : "";
    }
    function passoDomande() {
        const p = prot();
        if (!p) return `<p class="tel-guida">Scegli prima la tipologia.</p>`;
        return `<div class="tel-due">
            <div>${domandeVisibili(p).map(rigaDomanda).join("")}<div class="tel-dom">${selectCodice()}</div></div>
            <div class="tel-lato">${bloccoCritici()}${bloccoIstruzioni(false)}</div>
        </div>`;
    }
    function passoFinale() {
        if (st.testo == null) st.testo = testoSO115();
        return `<div class="tel-due">
            <div>${bloccoCritici()}${bloccoIstruzioni(true)}<p class="tel-nota">Spunta le istruzioni che hai dato: finiscono nel testo per SO115.</p></div>
            <div>
                <label class="tel-et" for="tel-testo">Testo da incollare in SO115</label>
                <textarea id="tel-testo" rows="12">${esc(st.testo)}</textarea>
                <div class="tel-azioni">
                    <button type="button" class="tel-btn tel-btn-prim" data-az="copia">📋 Copia testo</button>
                    <button type="button" class="tel-btn" data-az="rigenera">↻ Rigenera dal modulo</button>
                </div>
                <div class="tel-esito" id="tel-esito" aria-live="polite"></div>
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
        if (st.passo === 3) st.testo = testoSO115();
        salva(); render();
        box.querySelector("#tel-app").scrollIntoView({ block: "nearest" });
    }

    function collega() {
        box.addEventListener("click", e => {
            const t = e.target;
            const az = t.closest("[data-az]");
            if (az) {
                const a = az.dataset.az;
                if (a === "indietro") return vai(st.passo - 1);
                if (a === "avanti") return vai(st.passo + 1);
                if (a === "nuova") {
                    if (st.prot || st.luogo.indirizzo) { if (!confirm("Azzerare la chiamata in corso e iniziarne una nuova?")) return; }
                    st = nuovoStato(); salva(); render(); return;
                }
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
            if (ps) { const n = +ps.dataset.passo; if (n < 2 || prot()) vai(n); return; }
            const pr = t.closest("[data-prot]");
            if (pr) {
                if (st.prot !== pr.dataset.prot) { st.prot = pr.dataset.prot; st.risposte = {}; st.dette = {}; st.codice = ""; }
                return vai(2);
            }
            const op = t.closest(".tel-op");
            if (op) {
                const d = prot().domande.find(x => x.id === op.dataset.dom), v = op.dataset.val;
                if (d.multi) {
                    const l = lista(st.risposte[d.id]);
                    st.risposte[d.id] = l.includes(v) ? l.filter(x => x !== v) : l.concat(v);
                } else {
                    st.risposte[d.id] = st.risposte[d.id] === v ? "" : v;
                }
                salva(); render(); return;
            }
        });
        box.addEventListener("input", e => {
            const t = e.target;
            if (t.dataset.luogo) { st.luogo[t.dataset.luogo] = t.value; salva(); return; }
            if (t.classList.contains("tel-risp-in")) { st.risposte[t.dataset.dom] = t.value; salva(); return; }
            if (t.id === "tel-testo") { st.testo = t.value; salva(); }
        });
        box.addEventListener("change", e => {
            const t = e.target;
            if (t.id === "tel-codice") { st.codice = t.value; salva(); render(); return; }
            if (t.dataset.detta != null) { st.dette[t.dataset.detta] = t.checked; st.testo = testoSO115(); salva(); render(); }
        });
        box.addEventListener("keydown", e => {
            if (e.key === "Enter" && e.target.matches("input[data-luogo]")) { e.preventDefault(); const ins = [...box.querySelectorAll("input[data-luogo]")]; const i = ins.indexOf(e.target); if (i < ins.length - 1) ins[i + 1].focus(); else vai(1); }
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
            fetch(`db/tipologieStatri.json?v=${v}`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
        ]).then(([pr, tp]) => {
            protocolli = pr.protocolli || [];
            tipologie = tp || [];
            perCodice = new Map(tipologie.map(t => [String(t.codice), t]));
            collega();
            render();
            timer = setInterval(aggiornaTimer, 1000);
        }).catch(err => {
            console.error("Gestore telefonata: dati non disponibili", err);
            box.innerHTML = `<p class="pagina-nota">Protocolli non disponibili: ricarica la pagina.</p>`;
        });
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", monta);
    else monta();
})();
