/*!
 * FireOps VVF — linkutili.js — Pagina "Link utili": categorie + link
 * Dipendenze: script.js (window.FireOpsComandoAttivo, evento "fireops:comando-attivo-cambiato")
 * Dati:       db/linkUtili.json (campi Categoria, Sottocategoria, Nome, URL, Nota, Rete, Parole)
 *             Categorie e sottocategorie compaiono nell'ordine del file
 * Markup:     #link-utili-contenuto nella sezione #contatti (il vecchio rendering di script.js
 *             viene sostituito da questo appena compare)
 * Stile:      style.css, sezione "LINK UTILI"
 */
(function () {
    "use strict";

    // Raggruppa l'elenco piatto in { Categoria: { Sottocategoria: [voci] } } mantenendo l'ordine del file
    function luRaggruppa(elenco) {
        const gruppi = new Map();
        elenco.forEach(voce => {
            const cat = voce["Categoria"] || "Altro";
            const sotto = voce["Sottocategoria"] || "";
            if (!gruppi.has(cat)) gruppi.set(cat, new Map());
            const sg = gruppi.get(cat);
            if (!sg.has(sotto)) sg.set(sotto, []);
            sg.get(sotto).push(voce);
        });
        return gruppi;
    }

    // Sostituisce {{LAT}} e {{LNG}} con le coordinate del Comando attivo; "" se non c'è un Comando
    function luCoordinate(url) {
        if (!url || (!url.includes("{{LAT}}") && !url.includes("{{LNG}}"))) return url;
        const c = window.FireOpsComandoAttivo;
        const parti = c && c["Coordinate"] ? String(c["Coordinate"]).split(",").map(s => parseFloat(s.trim())) : [];
        if (parti.length !== 2 || parti.some(n => Number.isNaN(n))) return "";
        return url.split("{{LAT}}").join(parti[0]).split("{{LNG}}").join(parti[1]);
    }

    // La categoria aperta vale solo finché la pagina resta aperta: a ogni avvio tutte le
    // postazioni vedono la stessa pagina (niente preferiti, niente scelte salvate)
    let luScelta = "";
    const luEsc = t => String(t || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]));
    // minuscolo e senza accenti, così "velivolo" trova anche "Velivòli"
    const luNorm = t => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    let luElenco = [];
    let luTesto = "";

    // Icona e colore di ogni categoria (pulsante, titolo e bordo dei link)
    const LU_STILI = {
        "Sala Operativa": ["🚨", "#ef5350"],
        "Mappe e percorsi": ["🗺️", "#4caf50"],
        "Ricerca persona": ["🔎", "#ffca28"],
        "Meteo e viabilità": ["⛅", "#26c6da"],
        "Velivoli e navi": ["🚁", "#42a5f5"],
        "Sostanze pericolose": ["☣️", "#ff9800"],
        "Incidenti stradali": ["🚗", "#ba68c8"],
        "Personale e posta": ["👤", "#7986cb"],
        "Co.Em. e media": ["📷", "#f06292"],
        "Strumenti": ["🔧", "#9e9e9e"]
    };
    const luStile = categoria => LU_STILI[categoria] || ["🔗", "#78909c"];

    // Ambienti di prova: sempre azzurri, per non confonderli con quelli reali
    const LU_COLORE_DEMO = "#29a3ff";
    const luDemo = sotto => /\bDEMO\b/.test(sotto || "");

    function luRender(elenco) {
        const container = document.getElementById("link-utili-contenuto");
        if (!container) return;
        luElenco = Array.isArray(elenco) ? elenco : [];

        if (luElenco.length === 0) {
            container.innerHTML = "<p class=\"pagina-nota\">Nessun link disponibile.</p>";
            return;
        }

        // Struttura fissa (ricerca e categorie) costruita una volta sola; il resto si ridisegna
        if (!container.querySelector(".lu-pagina")) {
            container.innerHTML = `
                <div class="lu-pagina">
                    <input type="search" class="lu-cerca" placeholder="Cerca in tutti i link (es. elicottero, targa, ONU)" aria-label="Cerca in tutti i link">
                    <div class="lu-corpo">
                        <nav class="lu-categorie" aria-label="Categorie"></nav>
                        <div class="lu-elenco" aria-live="polite"></div>
                    </div>
                </div>`;
            const cerca = container.querySelector(".lu-cerca");
            cerca.value = luTesto;
            cerca.addEventListener("input", () => { luTesto = cerca.value; luDisegna(container); });
            const categorie = [...luRaggruppa(luElenco).keys()];
            if (!categorie.includes(luScelta)) luScelta = categorie[0];
            const nav = container.querySelector(".lu-categorie");
            nav.innerHTML = categorie.map(c => {
                const [icona, colore] = luStile(c);
                return `<button type="button" class="lu-cat" data-categoria="${luEsc(c)}" style="--lu-col:${colore}"><span class="lu-icona" aria-hidden="true">${icona}</span><span>${luEsc(c)}</span></button>`;
            }).join("");
            nav.addEventListener("click", ev => {
                const tasto = ev.target.closest(".lu-cat");
                if (!tasto) return;
                luScelta = tasto.dataset.categoria;
                // scegliere una categoria azzera la ricerca
                luTesto = ""; cerca.value = "";
                luDisegna(container);
            });
        }
        luDisegna(container);
    }

    function luTessera(voce, conCategoria) {
        const urlGrezzo = (voce["URL"] || "").trim();
        const url = luCoordinate(urlGrezzo);
        const conCoord = urlGrezzo.includes("{{LAT}}");
        const categoria = voce["Categoria"] || "Altro";
        const sotto = voce["Sottocategoria"] || "";
        const etichette =
            // l'etichetta 📍 è superflua se lo dice già il titolo del gruppo
            (conCoord && (conCategoria || !sotto.startsWith("📍")) ? `<span class="lu-etichetta" title="Si apre sulle coordinate del Comando attivo">📍 Comando</span>` : "")
            + (voce["Rete"] === "VVF" ? `<span class="lu-etichetta" title="Si apre solo dalla rete VVF">rete VVF</span>` : "");
        const nota = url ? voce["Nota"] : (conCoord ? "Seleziona prima un Comando" : "Indirizzo non ancora inserito");
        const corpo = `<span class="lu-testa"><span class="lu-nome">${luEsc(voce["Nome"])}</span>${etichette}</span>`
            + (nota ? `<span class="lu-nota">${luEsc(nota)}</span>` : "")
            + (conCategoria ? `<span class="lu-dove">${luStile(categoria)[0]} ${luEsc(categoria)}</span>` : "");
        const demo = luDemo(sotto);
        const stile = `style="--lu-col:${demo ? LU_COLORE_DEMO : luStile(categoria)[1]}"`;
        const classe = `lu-link${demo ? " lu-demo" : ""}`;
        return url
            ? `<a class="${classe}" ${stile} href="${luEsc(url)}" target="_blank" rel="noopener">${corpo}</a>`
            : `<span class="${classe} lu-disabilitato" ${stile}>${corpo}</span>`;
    }

    function luDisegna(container) {
        const parole = luNorm(luTesto).split(/\s+/).filter(Boolean);
        container.querySelectorAll(".lu-cat").forEach(t => {
            const attiva = !parole.length && t.dataset.categoria === luScelta;
            t.classList.toggle("attiva", attiva);
            t.setAttribute("aria-pressed", attiva ? "true" : "false");
        });
        const griglia = (voci, conCategoria) =>
            `<div class="lu-griglia">${voci.map(v => luTessera(v, conCategoria)).join("")}</div>`;

        let html = "";
        if (parole.length) {
            // Ogni parola scritta deve comparire in nome, descrizione, parole chiave o categoria
            const trovati = luElenco.filter(v => {
                const testoVoce = luNorm([v["Nome"], v["Nota"], v["Parole"], v["Categoria"], v["Sottocategoria"]].join(" "));
                return parole.every(p => testoVoce.includes(p));
            });
            html = trovati.length
                ? `<h4 class="lu-titolo">${trovati.length === 1 ? "1 link trovato" : trovati.length + " link trovati"}</h4>` + griglia(trovati, true)
                : `<p class="pagina-nota">Nessun link trovato per “${luEsc(luTesto.trim())}”. Prova con una parola sola o scegli una categoria.</p>`;
        } else {
            const [icona, colore] = luStile(luScelta);
            html = `<h4 class="lu-titolo" style="--lu-col:${colore}">${icona} ${luEsc(luScelta)}</h4>`;
            (luRaggruppa(luElenco).get(luScelta) || new Map()).forEach((voci, sotto) => {
                if (sotto) html += `<h5 class="lu-sottocategoria${luDemo(sotto) ? " lu-demo" : ""}"${luDemo(sotto) ? ` style="--lu-col:${LU_COLORE_DEMO}"` : ""}>${luEsc(sotto)}</h5>`;
                html += griglia(voci, false);
            });
        }
        container.querySelector(".lu-elenco").innerHTML = html;
    }

    // Avvio: carica l'elenco bis e prende il posto del rendering classico di script.js,
    // anche quando script.js lo ridisegna (cambio Comando)
    function avvia() {
        const container = document.getElementById("link-utili-contenuto");
        if (!container) return;
        fetch("/FireOps/db/linkUtili.json")
            .then(r => { if (!r.ok) throw new Error("linkUtili.json non trovato"); return r.json(); })
            .then(dati => {
                luRender(dati);
                new MutationObserver(() => {
                    if (!container.querySelector(".lu-pagina")) luRender(dati);
                }).observe(container, { childList: true });
                document.addEventListener("fireops:comando-attivo-cambiato", () => luRender(dati));
            })
            .catch(err => console.warn("[linkutili] resta la versione classica:", err.message));
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", avvia);
    else avvia();
})();
