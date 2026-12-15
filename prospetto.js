/*!
 * FireOps VVF — prospetto.js — Prospetto specializzati (ex Prospetto disponibilità; index.html e index-bis.html)
 * Dipendenze: fireops-core.js (window.FireOps.turniDelGiorno) · script.js (window.FireOpsComandoAttivo)
 * Markup:     sezione #prospetto-disponibilita di index.html / index-bis.html (il contenuto lo costruisce questo file in #pros-app)
 * Stile:      style.css, sezione "PROSPETTO DISPONIBILITA'"
 *
 * COSA FA
 *  - Legge da PUMA (foglio "PUMA VVF Database Personale", scheda "Elenco_Personale", tutti i comandi)
 *    il personale con qualifica, comando e corsi in possesso; per chi si e' registrato piu' volte vale
 *    la registrazione piu' recente. L'email non si chiede; il codice fiscale (attaccato al nominativo
 *    nella colonna B) serve solo a riconoscere i doppioni e viene scartato subito.
 *  - Filtra per comando, un corso alla volta (elenco a comparsa), qualifica e testo.
 *  - Turno e salto turno su PUMA non ci sono: si impostano qui, persona per persona, e si salvano
 *    sul foglio Google "DB_Turni_Personale" (apps-script/prospetto.gs, Web App di Messaggistica),
 *    con una copia locale per lavorare anche senza rete. Modificare turni e salti richiede la password
 *    (scheda "Gestione personale"), che controlla lo script sul foglio.
 *  - Nella Gestione personale ogni persona ha, settore per settore (SAF, SSA, NBCR, ...), i ruoli Magazziniere,
 *    Magazziniere di turno, Responsabile operativo provinciale o Non operativo; il non operativo di un settore
 *    esce da prospetto e richiamo quando si sceglie un corso di quel settore.
 *  - Nella Gestione personale si aggiungono anche nominativi che non sono su PUMA, con qualifica, cellulare e corsi.
 *  - Schede, in quest'ordine: Gestione personale, Prospetto, Richiamo. Prospetto (colonne A, B, C, D, G, N.O. con qualifica e nominativo), Gestione personale (turni e salti, con password),
 *    Richiamo specializzati (adesso / +12 / +24 ore: turno libero e salti del turno, del precedente e del seguente).
 */
(function () {
'use strict';
const NS = (window.FireOps = window.FireOps || {});
if (NS.Prospetto) return;

/* ============================== COSTANTI ============================== */

const SHEET_ID = '1WHGKaawomU_jMuO6FnwzYidou-fmpc0ndeE0aiEMYP4';
// scheda "Elenco_Personale": tutti i comandi, una riga per registrazione, la piu' recente in alto
const GID = '84413100';
// A Data · B "Cognome Nome - Codice Fiscale" · C Comando · D Qualifica · F Cellulare · G Corsi (l'email, colonna E, non si chiede)
const QUERY = 'select A,B,C,D,F,G';
const URL_PUMA = 'https://docs.google.com/spreadsheets/d/' + SHEET_ID + '/gviz/tq?tqx=out:csv&headers=1&gid=' + GID +
  '&tq=' + encodeURIComponent(QUERY);
/* Prima scelta: l'esportazione CSV del foglio, colonne A:G come sono scritte. gviz invece "indovina" il tipo di
   ogni colonna: se quasi tutti i cellulari sono numeri, quelli scritti come testo ("+39 …", "366 …") arrivano VUOTI.
   Se l'esportazione non risponde si torna a gviz. */
const URL_PUMA_CSV = 'https://docs.google.com/spreadsheets/d/' + SHEET_ID + '/export?format=csv&gid=' + GID + '&range=A1:G';

const WEBAPP = 'https://script.google.com/macros/s/AKfycbyp6jQ331Yk5q7_hkM74ZyhUh1c3zQUJG7SpuoE18HslBO36YKSTYIQf-z7gSwXR4Yv/exec';
const LS_TURNI = 'fireops_prospetto_turni';   // copia locale {chiavePersona: {t: 'A', s: '4', ts: ms}}
const LS_CODA = 'fireops_prospetto_coda';     // chiavi modificate e non ancora salvate sul foglio
const SYNC_MS = 120000;                       // ogni quanto si rilegge il foglio
const LS_FILTRI = 'fireops_prospetto_filtri';
// A B C D = turnisti (12/24-12/48, con salto turno)
// M N = 12/36 diurni: M nei giorni del turno B o D, N in quelli del turno A o C (08-20), mai la domenica
// E F H I = 24/72: 24 ore dalle 08 del giorno del turno A (E), B (F), C (H), D (I) alle 08 del giorno dopo
// G = giornaliero (lun-ven, 08-20) · NO = Non Operativo
const TURNI = ['A', 'B', 'C', 'D', 'M', 'N', 'E', 'F', 'H', 'I', 'G', 'NO'];
const DIURNI_1236 = {M: ['B', 'D'], N: ['A', 'C']};
const TURNI_2472 = {E: 'A', F: 'B', H: 'C', I: 'D'};
const NOME_TURNO = t => t === 'NO' ? 'N.O.' : t;
const DESCR_TURNO = {M: '12/36 diurno B-D, no domenica', N: '12/36 diurno A-C, no domenica', E: '24/72 (giorno A)', F: '24/72 (giorno B)', H: '24/72 (giorno C)', I: '24/72 (giorno D)', G: 'giornaliero lun-ven', NO: 'Non operativo'};
const NOME_TURNO_LUNGO = t => t === 'NO' ? 'N.O. – Non operativo' : t + (DESCR_TURNO[t] ? ' – ' + DESCR_TURNO[t] : '');
const SENZA_SALTO = t => !['A', 'B', 'C', 'D'].includes(t);   // il salto turno c'e' solo per A B C D
const SS_PWD = 'fireops_prospetto_pwd2';                  // password per Comando della Gestione personale (solo per questa sessione)
const SALTI = ['1', '2', '3', '4', '5', '6', '7', '8'];
const ORDINE_QUAL = ['D', 'DS', 'IA', 'CR', 'CSE', 'CS', 'VC', 'VESC', 'VE', 'VF'];
// SETTORI (come la colonna "Categoria" della scheda Formazione di PUMA): ogni corso appartiene a un settore
const SETTORI = [
  ['SAF', 'SAF (Speleo Alpino Fluviale)', /^(saf|negh|evac)/],
  ['SSA', 'SSA (Soccorso Subacqueo e Acquatico)', /^(atp|sfa|smzt)/],
  ['USAR', 'USAR (Urban Search And Rescue)', /^usar/],
  ['TPSS', 'TPSS (Primo Soccorso Sanitario)', /^tpss/],
  ['OSO', 'OSO (Operatore Sala Operativa)', /^oso/],
  ['TAS', 'TAS (Topografia Applicata al Soccorso)', /^tas/],
  ['CFBT', 'CFBT (Compartment Fire Behaviour)', /^cfbt/],
  ['NBCR', 'NBCR (Nucleare Biologico Chimico Radiologico)', /^nbcr/],
  ['SAPR', 'SAPR (Sistemi Aeromobili a Pilotaggio Remoto)', /^s?apr/],
  ['K9', 'Cinofili K9', /^cinofil/],
  ['PT', 'Patenti terrestri', /^patenteterrestre/],
  ['MMT', 'Macchine movimento terra', /^mmt|^movimentoterra/],
  ['PN', 'Patenti nautiche', /^patentenautica/]
];
const NOME_SETTORE = Object.fromEntries(SETTORI.map(([k, n]) => [k, n]));
function settoreDi(corso) {
  // si guarda la sigla prima della parentesi: "SA (Soccorritore Acquatico)" -> "sa"
  const sig = norm(String(corso || '').split('(')[0]), tutto = norm(corso);
  if (sig === 'sa' || sig === 'atp' || sig === 'sfa' || sig === 'smzt') return 'SSA';
  for (const [k, , re] of SETTORI) if (re.test(sig) || re.test(tutto)) return k;
  return '';
}
function settoriDi(p) { return Array.from(new Set(p.corsi.map(settoreDi).filter(Boolean))); }
// RUOLI per settore: una persona puo' averne piu' d'uno; N.O. (non operativo per quel settore) esclude gli altri
// in quest'ordine anche negli elenchi: col settore scelto, prima il funzionario, poi ROP, magazziniere generale, magazziniere di turno
const RUOLI = [['FUN', 'Funzionario di settore', 'Funz.'], ['ROP', 'Responsabile operativo provinciale', 'ROP'], ['MAG', 'Magazziniere generale', 'Mag. gen.'],
  ['RDT', 'Responsabile di turno', 'Resp. turno'], ['MAGT', 'Magazziniere di turno', 'Mag. turno'], ['NO', 'Non operativo', 'N.O.']];
const ORDINE_RUOLI = ['FUN', 'ROP', 'MAG', 'RDT', 'MAGT'];
// I ruoli si danno per SETTORE (chiave "SAF") oppure per un SINGOLO CORSO (chiave "c:" + nome del corso):
// cosi' si nomina p.es. un ROP solo per SAF BASICO, o si mette una persona non operativa solo per un'abilitazione.
const PRE_CORSO = 'c:';
function etichettaChiave(k) { return k.startsWith(PRE_CORSO) ? siglaCorso(k.slice(PRE_CORSO.length)) : k; }
// posizione di una persona negli elenchi del settore scelto: il suo ruolo piu' alto (99 = nessun ruolo)
function rangoRuolo(p, settore) {
  if (!settore) return 99;
  const l = ruoliDi(p, settore), i = ORDINE_RUOLI.findIndex(x => l.includes(x));
  return i < 0 ? 99 : i;
}
const NOME_RUOLO = Object.fromEntries(RUOLI.map(([k, n]) => [k, n]));
const SIGLA_RUOLO = Object.fromEntries(RUOLI.map(([k, , s]) => [k, s]));
// senza settore: tutti i ruoli grezzi {chiave: [...]}; con il settore: quelli del settore piu' quelli del corso
// scelto (se il corso e' di quel settore). N.O. vince sugli altri.
function ruoliDi(p, settore, corso) {
  const r = (turni[p.k] || {}).r || {};
  if (!settore) return r;
  if (corso === undefined) corso = f.corso && settoreDi(f.corso) === settore ? f.corso : '';
  const l = (r[settore] || []).concat(corso ? (r[PRE_CORSO + corso] || []) : []);
  return l.includes('NO') ? ['NO'] : RUOLI.map(x => x[0]).filter(x => l.includes(x));
}
function nonOperativo(p, settore) { return !!settore && ruoliDi(p, settore).includes('NO'); }
// etichette dei ruoli: per un settore solo i suoi, senza settore tutti con la sigla del settore
function htmlRuoli(p, settore) {
  if (settore) return ruoliDi(p, settore).map(x => `<span class="pros-ruolo r-${x}" title="${esc(NOME_RUOLO[x] + ' · ' + NOME_SETTORE[settore])}">${esc(SIGLA_RUOLO[x])}</span>`).join('');
  return Object.entries(ruoliDi(p)).flatMap(([st, l]) => l.map(x => `<span class="pros-ruolo r-${x}" title="${esc(NOME_RUOLO[x] + ' · ' + (NOME_SETTORE[st] || (st.startsWith(PRE_CORSO) ? 'solo ' + st.slice(PRE_CORSO.length) : st)))}">${esc(SIGLA_RUOLO[x])} ${esc(etichettaChiave(st))}</span>`)).join('');
}
function testoRuoli(p, settore) {
  const r = ruoliDi(p);
  return Object.entries(r).filter(([st]) => !settore || st === settore || (st.startsWith(PRE_CORSO) && settoreDi(st.slice(PRE_CORSO.length)) === settore))
    .flatMap(([st, l]) => l.map(x => NOME_RUOLO[x] + ' ' + etichettaChiave(st))).join(', ');
}
let modRuoli = null;       // gestione: chiave della persona di cui si stanno modificando i ruoli per settore
const NOMI_STATO = {servizio: 'In servizio', salto: 'Salto turno', libero: 'Libero', no: 'Non operativo', nd: 'Turno da impostare'};

/* ============================== STATO ============================== */

let root = null;
let nRegistrazioni = 0;     // righe lette da PUMA (una persona puo' essersi registrata piu' volte)
let righePuma = [];        // personale letto da PUMA (deduplicato)
let righe = [];
let rimossi = [];          // persone tolte a mano dal prospetto (turni[k].x = '1')            // PUMA + nominativi aggiunti a mano (vedi ricomponi)
let modMan = null;         // gestione: chiave del nominativo manuale in modifica, 'nuovo' per uno nuovo
let carico = {stato: 'vuoto', errore: '', ora: null};
let turni = leggi(LS_TURNI, {});
// il settore APR ora si chiama SAPR: i ruoli gia' salvati sotto "APR" passano a "SAPR"
function ruoliSapr(r) {
  if (!r || typeof r !== 'object') return r;
  if (r.APR && !r.SAPR) { r.SAPR = r.APR; delete r.APR; }
  Object.keys(r).forEach(k => { if (k.startsWith('c:')) { const n = 'c:' + corsoSapr(k.slice(2)); if (n !== k) { if (!r[n]) r[n] = r[k]; delete r[k]; } } });
  return r;
}
Object.values(turni).forEach(v => { if (v) ruoliSapr(v.r); });
let coda = leggi(LS_CODA, []);                // [chiave, ...]
let sync = {stato: '', errore: '', ora: null};
let nomi = {};                                // chiave → {comando, cognome, nome} per l'invio al foglio
// password per Comando: {comandoNormalizzato: password, '*': password generale}; restano solo in questa sessione
let pwds = (() => { try { return JSON.parse(sessionStorage.getItem(SS_PWD) || '{}') || {}; } catch (e) { return {}; } })();
let sblocco = {stato: '', errore: ''};   // '', 'verifica', 'ok', 'err'
function comandoDiChiave(k) { return String(k || '').split('|')[2] || ''; }
function pwdPer(cn) { return pwds[cn] || pwds['*'] || ''; }
function puoModificare(k) { return !!pwdPer(comandoDiChiave(k)); }
/* Numeri di telefono: al posto del numero c'e' una cornetta. Rossa = numero nascosto, verde = numero
   in vista. Se ne vede UNO alla volta: aprire un numero chiude quello di prima.
   Il numero si vede intero, anche senza password. */
let numeroAperto = null;
const ultime4 = c => String(c || '').replace(/\D/g, '').slice(-4);
const telMascherato = c => c ? '••• ' + ultime4(c) : '';
const ICO_TEL = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"/></svg>';
/* Dopo 30 secondi il numero aperto si richiude da solo (cornetta di nuovo rossa) */
const TEMPO_NUMERO = 30000;
let timerNumero = null;
function apriNumero(k) {
  numeroAperto = numeroAperto === k ? null : k;
  clearTimeout(timerNumero);
  if (numeroAperto) timerNumero = setTimeout(() => {
    numeroAperto = null;
    if (root) disegna();
    if (typeof popup !== 'undefined' && popup && !popup.hidden) disegnaPopup();
  }, TEMPO_NUMERO);
}
function htmlTel(p, conCopia) {
  if (!p.cell) return '';
  const on = numeroAperto === p.k;
  const btn = `<button type="button" class="pros-cornetta ${on ? 'on' : 'off'}" data-vedi="${esc(p.k)}" aria-pressed="${on}" title="${on ? 'Nascondi il numero' : 'Mostra il numero'}">${ICO_TEL}</button>`;
  if (!on) return btn;
  const num = `<a class="pros-tel-num" href="tel:${esc(p.cell)}">${esc(p.cell)}</a>`
    + (conCopia ? ` <button type="button" class="pros-mini" data-copia="${esc(p.cell)}" title="Copia il numero">📋</button>` : '');
  return btn + ' ' + num;
}
const telCsv = p => p.cell || '';
function sbloccato() { return eDirezione(f.comando) ? !!pwds['*'] : !!pwdPer(normComando(f.comando)); }
let cella = null;                                     // prospetto: {corso, turno} di cui mostrare i nomi
const f = Object.assign({comando: '', data: '', fascia: fasciaAdesso(), corso: '', qual: '', testo: '', stato: '', scheda: 'prospetto', quando: 0, senzaTurno: false},
  leggi(LS_FILTRI, {}), {data: dataAdesso(), fascia: fasciaAdesso()});
delete f.corsi; delete f.tutti;   // filtri della prima versione (piu' corsi insieme)
f.stato = '';   // il filtro per stato della prima versione non c'e' piu'
if (f.corso) f.corso = corsoSapr(f.corso);   // corso scelto quando si chiamava ancora APR

/* ============================== UTILITA' ============================== */

function leggi(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
function scrivi(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage pieno o bloccato */ } }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c])); }
function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, ''); }
function normComando(s) { return norm(String(s || '').replace(/^\s*(comando|direzione)\s+(provinciale\s+)?(vvf\s+)?(di\s+)?/i, '')); }
function oggiISO() { return new Date().toLocaleDateString('sv-SE', {timeZone: 'Europe/Rome'}); }
function oraRoma() { return +new Date().toLocaleString('en-GB', {timeZone: 'Europe/Rome', hour: '2-digit', hour12: false}) % 24; }
function fasciaAdesso() { const h = oraRoma(); return (h >= 8 && h < 20) ? 'giorno' : 'notte'; }
// fra mezzanotte e le 8 il turno di notte in corso e' quello montato la sera prima
function dataAdesso() { return oraRoma() < 8 ? new Date(Date.now() - 864e5).toLocaleDateString('sv-SE', {timeZone: 'Europe/Rome'}) : oggiISO(); }
function salvaFiltri() { scrivi(LS_FILTRI, {comando: f.comando, corso: f.corso, qual: f.qual, stato: f.stato, scheda: f.scheda, ordine: f.ordine, vista: f.vista, gSett: f.gSett}); }
// chiave della persona: cognome|nome|comando (niente cellulare: la chiave finisce sul foglio)
function chiave(p) { return norm(p.cognome).slice(0, 60) + '|' + norm(p.nome).slice(0, 60) + '|' + normComando(p.comando).slice(0, 60); }
/* ---- codice fiscale: si controlla e se ne tiene solo l'impronta (hash), mai il codice ---- */
function cfPulito(cf) { return String(cf || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function cfValido(cf) {
  cf = cfPulito(cf);
  if (!/^[A-Z]{6}[0-9LMNPQRSTUV]{2}[ABCDEHLMPRST][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]$/.test(cf)) return false;
  const DISP = [1, 0, 5, 7, 9, 13, 15, 17, 19, 21, 2, 4, 18, 20, 11, 3, 6, 8, 12, 14, 16, 10, 22, 25, 24, 23];
  let t = 0;
  for (let i = 0; i < 15; i++) {
    const c = cf[i], v = /\d/.test(c) ? +c : c.charCodeAt(0) - 65;
    t += i % 2 === 0 ? DISP[v] : v;
  }
  return String.fromCharCode(65 + t % 26) === cf[15];
}
function hashCf(cf) {
  cf = cfPulito(cf);
  if (!cf) return '';
  let h1 = 0xdeadbeef ^ 31, h2 = 0x41c6ce57 ^ 31;
  for (const ch of 'fireops|' + cf) { const c = ch.charCodeAt(0); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}
// nome per il confronto dei doppioni: parole normalizzate in ordine alfabetico ("Mario Rossi" = "Rossi Mario")
function nomeConfronto(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z]+/).filter(Boolean).sort().join(' '); }
function titolo(s) { return String(s || '').trim().toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()); }

// CSV con virgolette (formato gviz)
function parseCSV(t) {
  const out = []; let r = [], c = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { r.push(c); c = ''; }
    else if (ch === '\n') { r.push(c); out.push(r); r = []; c = ''; }
    else if (ch !== '\r') c += ch;
  }
  if (c || r.length) { r.push(c); out.push(r); }
  return out;
}

// "TPSS (Tecniche ..., ...), SAF (...) BASICO, " → ['TPSS (...)', 'SAF (...) BASICO']
// le virgole dentro le parentesi non separano
function dividiCorsi(s) {
  const out = []; let liv = 0, c = '';
  for (const ch of String(s || '')) {
    if (ch === '(') liv++;
    if (ch === ')') liv = Math.max(0, liv - 1);
    if ((ch === ',' || ch === ';') && liv === 0) { if (c.trim()) out.push(c.trim()); c = ''; } else c += ch;
  }
  if (c.trim()) out.push(c.trim());
  return out.map(x => corsoSapr(x.replace(/\s+/g, ' '))).filter(c => !corsoEscluso(c));
}
// i corsi "APR ..." si chiamano "SAPR ..." (Sistemi Aeromobili a Pilotaggio Remoto)
function corsoSapr(c) { return String(c).replace(/^\s*APR\b/i, 'SAPR').replace(/\(\s*Aeromobili a Pilotaggio Remoto\s*\)/i, '(Sistemi Aeromobili a Pilotaggio Remoto)'); }
// corsi di PUMA da non usare nel prospetto (non si mostrano e non si filtrano)
const CORSI_ESCLUSI = ['saf1a'];
function corsoEscluso(c) { const n = norm(c); return CORSI_ESCLUSI.some(x => n.includes(x)); }
function siglaCorso(c) { const m = String(c).match(/^([^(]+?)\s*\(/); const rest = String(c).replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim(); return m ? rest : c; }

/* ============================== DATI PUMA ============================== */

async function carica() {
  carico = {stato: 'carico', errore: '', ora: carico.ora}; disegna();
  try {
    let tab = null;
    try {
      const r = await fetch(URL_PUMA_CSV + '&_=' + Date.now(), {cache: 'no-store'});
      const t = r.ok ? await r.text() : '';
      if (t && !/^\s*</.test(t)) tab = parseCSV(t).map(c => [c[0], c[1], c[2], c[3], c[5], c[6]]);   // A,B,C,D,F,G come la query
    } catch (e) { /* si prova con gviz */ }
    if (!tab) {
      const r = await fetch(URL_PUMA + '&_=' + Date.now(), {cache: 'no-store'});
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const testo = await r.text();
      if (/^\s*</.test(testo)) throw new Error('il foglio PUMA non e\' leggibile (non condiviso con link?)');
      tab = parseCSV(testo);
    }
    const celPer = new Map();   // persona -> numero della registrazione piu' recente che ce l'ha
    tab.slice(1).forEach(c => {
      const nc = String(c[1] || ''), i = nc.lastIndexOf(' - ');
      const id = (i > 0 ? nc.slice(i + 3).trim().toUpperCase() : '') || norm(i > 0 ? nc.slice(0, i) : nc);
      const cel = String(c[4] || '').replace(/[^\d+]/g, '');
      if (id && cel.replace(/\D/g, '').length >= 6 && !celPer.has(id)) celPer.set(id, cel);
    });
    const mappa = new Map(), visti = new Set();
    tab.slice(1).forEach(c => {
      // "Cognome Nome - CODICEFISCALE": il codice fiscale serve solo a riconoscere le registrazioni
      // ripetute della stessa persona e poi si butta (non si mostra, non si salva)
      const nc = String(c[1] || ''), i = nc.lastIndexOf(' - ');
      const nominativo = (i > 0 ? nc.slice(0, i) : nc).trim(), cf = (i > 0 ? nc.slice(i + 3) : '').trim().toUpperCase();
      if (!nominativo) return;
      const id = cf || norm(nominativo);
      if (visti.has(id)) return;              // c'e' gia' la registrazione piu' recente (il foglio e' ordinato dalla piu' nuova)
      visti.add(id);
      const p = {cognome: titolo(nominativo), nome: '', cell: celPer.get(id) || String(c[4] || '').replace(/[^\d+]/g, ''),
        qual: (c[3] || '').trim().toUpperCase(), qualPuma: (c[3] || '').trim().toUpperCase(), comando: (c[2] || '').trim().replace(/\s+/g, ' '), corsi: dividiCorsi(c[5])};
      p.corsiPuma = p.corsi;
      p.cfh = hashCf(cf);
      p.k = chiave(p);
      // stesso nome e stesso Comando ma codice fiscale diverso: omonimo (o CF sbagliato su PUMA) -> chiave a parte, si segnala nei doppioni
      if (mappa.has(p.k) && p.cfh && mappa.get(p.k).cfh !== p.cfh) { const [a, , c3] = p.k.split('|'); p.k = a + '|o' + p.cfh.slice(0, 8) + '|' + c3; }
      if (!mappa.has(p.k)) mappa.set(p.k, p);
    });
    righePuma = Array.from(mappa.values());
    nRegistrazioni = tab.length - 1;
    ricomponi();
    scrivi(LS_TURNI, turni);
    carico = {stato: 'ok', errore: '', ora: new Date()};
    if (!f.comando) f.comando = comandoDefault();
    if (corsoEscluso(f.corso)) f.corso = '';   // filtro salvato su un corso che non si usa piu'
  } catch (e) {
    carico = {stato: 'err', errore: e.message || String(e), ora: carico.ora};
  }
  disegna();
  if (carico.stato === 'ok') { scaricaTurni(); invia(); }
}

/* ============================== NOMINATIVI AGGIUNTI A MANO ==============================
 * Chi non e' su PUMA si aggiunge dalla Gestione personale. Sta nella stessa voce dei turni, con in piu'
 *   m: '1' (attivo) / '0' (eliminato) · n: nominativo · com: comando · q: qualifica · c: cellulare · corsi: [..]
 * e viaggia sul foglio come le altre voci (vince la modifica piu' recente).
 */
function corsiDaTesto(v) { return (Array.isArray(v) ? v : String(v || '').split('|').map(x => x.trim()).filter(Boolean)).map(corsoSapr).filter(c => !corsoEscluso(c)); }
function ricomponi() {
  const man = Object.entries(turni).filter(([, v]) => v && v.m === '1').map(([k, v]) => ({
    k, manuale: true, cognome: v.n || '', nome: '', cell: v.c || '', qual: String(v.q || '').toUpperCase(), comando: v.com || '', corsi: corsiDaTesto(v.corsi), cfh: v.cfh || ''
  }));
  const pumaK = new Set(righePuma.map(p => p.k));
  // corsi aggiunti a mano dalla Gestione personale: si sommano a quelli di PUMA
  righePuma.forEach(p => { const qx = (turni[p.k] || {}).qx; p.qual = qx || p.qualPuma || p.qual; });
  righePuma.forEach(p => {
    const v = turni[p.k] || {}, cx = corsiDaTesto(v.cx), ct = new Set(Array.isArray(v.ct) ? v.ct : []);
    p.corsi = Array.from(new Set((p.corsiPuma || p.corsi).filter(c => !ct.has(c)).concat(cx))); p.cx = cx; p.ct = Array.from(ct);
  });
  man.forEach(p => { const cx = corsiDaTesto((turni[p.k] || {}).cx); if (cx.length) p.corsi = Array.from(new Set(p.corsi.concat(cx))); p.cx = cx; });
  const tutte = righePuma.concat(man.filter(p => !pumaK.has(p.k)));
  // persone rimosse a mano dal prospetto: fuori da tutte le schede, si possono ripristinare dalla Gestione
  rimossi = tutte.filter(p => (turni[p.k] || {}).x === '1');
  righe = tutte.filter(p => (turni[p.k] || {}).x !== '1');
  righe.forEach(p => { nomi[p.k] = {comando: p.comando, cognome: p.cognome, nome: p.nome}; p.od = (turni[p.k] || {}).od === '1'; });
}
/* ---- doppioni: stesso codice fiscale (certo, blocca l'inserimento) o stesso nome (solo avviso: c'e' chi usa un alias) ----
   Gruppi per CF: sempre. Gruppi per nome: se c'e' almeno uno aggiunto a mano, oppure sono di PUMA nello stesso Comando;
   spariscono quando tutti sono segnati "persone diverse" (od). */
function duplicati(elenco) {
  const l = elenco || righe, gruppi = [], giaCf = new Set();
  const perCf = new Map();
  l.forEach(p => { if (p.cfh) { if (!perCf.has(p.cfh)) perCf.set(p.cfh, []); perCf.get(p.cfh).push(p); } });
  perCf.forEach(g => { if (g.length > 1) { gruppi.push({tipo: 'cf', persone: g}); g.forEach(p => giaCf.add(p.k)); } });
  const perNome = new Map();
  l.forEach(p => { const n = nomeConfronto(p.cognome + ' ' + p.nome); if (!n) return; if (!perNome.has(n)) perNome.set(n, []); perNome.get(n).push(p); });
  perNome.forEach(g => {
    if (g.length < 2 || g.every(p => giaCf.has(p.k))) return;
    if (g.every(p => p.od)) return;
    const conMano = g.some(p => p.manuale), stessoCmd = new Set(g.map(p => normComando(p.comando))).size < g.length;
    if (conMano || stessoCmd) gruppi.push({tipo: 'nome', persone: g});
  });
  return gruppi;
}
// tutti i doppioni del personale che si sta guardando (Comando o Direzione scelti)
function duplicatiQui() {
  const qui = p => !f.comando || (eDirezione(f.comando) ? comandiDellaDirezione(f.comando.slice(PRE_DIR.length)).has(normComando(p.comando)) : normComando(p.comando) === normComando(f.comando));
  return duplicati().filter(g => g.persone.some(p => qui(p)));
}
// chi aggiunto a mano confluisce in una persona di PUMA: turno, salto, ruoli e corsi in piu' passano a PUMA, poi si elimina
function unisciAPuma(kMan, kPuma) {
  const m = turni[kMan] || {}, pu = righe.find(x => x.k === kPuma);
  if (!pu || !puoModificare(kMan) || !puoModificare(kPuma)) return false;
  const dest = Object.assign({t: '', s: ''}, turni[kPuma]);
  if (!dest.t && m.t) { dest.t = m.t; dest.s = m.s || ''; }
  if (m.r && Object.keys(m.r).length) { dest.r = Object.assign({}, m.r, dest.r || {}); }
  const extra = corsiDaTesto(m.corsi).filter(c => !(pu.corsiPuma || []).includes(c));
  if (extra.length) dest.cx = Array.from(new Set(corsiDaTesto(dest.cx).concat(extra)));
  dest.ts = Date.now();
  turni[kPuma] = dest; metti(kPuma);
  turni[kMan] = Object.assign({}, m, {m: '0', t: '', s: '', ts: Date.now()}); metti(kMan);
  scrivi(LS_TURNI, turni); ricomponi(); programmaInvio();
  return true;
}
// "sono persone diverse": nessuno del gruppo viene piu' segnalato (finche' non arriva un altro con lo stesso nome)
function segnaDiversi(chiavi) {
  chiavi.filter(puoModificare).forEach(k => { turni[k] = Object.assign({t: '', s: ''}, turni[k], {od: '1', ts: Date.now()}); metti(k); });
  scrivi(LS_TURNI, turni); ricomponi(); programmaInvio();
}
// controllo mentre si inserisce a mano: chi c'e' gia' con lo stesso CF o lo stesso nome
function controlloInserimento(nome, cf, kEscludi) {
  const h = cf ? hashCf(cf) : '', n = nomeConfronto(nome);
  const tutti = righe.concat(rimossi).filter(p => p.k !== kEscludi);
  return {
    cf: h ? tutti.filter(p => p.cfh === h) : [],
    nome: n ? tutti.filter(p => nomeConfronto(p.cognome + ' ' + p.nome) === n) : []
  };
}
const descriviPersona = p => `${p.qual ? p.qual + ' ' : ''}${p.cognome}${p.nome ? ' ' + p.nome : ''} · ${p.comando || '—'} · ${p.manuale ? 'aggiunto a mano' : 'PUMA'}${rimossi.includes(p) ? ' (tolto dal prospetto)' : ''}`;
function chiaveManuale(nominativo, comando) {
  return norm(nominativo).slice(0, 50) + '|m' + Date.now().toString(36) + '|' + normComando(comando).slice(0, 60);
}
function salvaManuale(k, d) {
  if (!puoModificare(k)) return false;
  const prima = turni[k] || {};
  turni[k] = {t: d.t || '', s: SENZA_SALTO(d.t) ? '' : (d.s || ''), ts: Date.now(), m: '1',
    n: d.n, com: d.com, q: d.q, c: d.c, corsi: d.corsi};
  if (prima.r) turni[k].r = prima.r;
  const cfh = d.cfh || prima.cfh; if (cfh) turni[k].cfh = cfh;
  if (d.od || prima.od === '1') turni[k].od = '1';
  if (prima.x === '1') turni[k].x = '1';
  if (prima.m === '1' && prima.t === turni[k].t && prima.s === turni[k].s) { /* solo anagrafica */ }
  scrivi(LS_TURNI, turni); metti(k); ricomponi(); programmaInvio();
  return true;
}
function eliminaManuale(k) {
  if (!puoModificare(k) || !turni[k] || turni[k].m !== '1') return;
  turni[k] = Object.assign({}, turni[k], {m: '0', t: '', s: '', ts: Date.now()});
  scrivi(LS_TURNI, turni); metti(k); ricomponi(); programmaInvio();
}

/* ============================== FOGLIO TURNI (Apps Script) ============================== */

function metti(k) { if (!coda.includes(k)) coda.push(k); scrivi(LS_CODA, coda); }
async function chiedi(url, opz, ms) {
  const ctrl = new AbortController(), tm = setTimeout(() => ctrl.abort(), ms || 20000);
  try {
    const r = await fetch(url, Object.assign({signal: ctrl.signal}, opz));
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    if (!j || !j.ok) throw new Error((j && j.errore) || 'risposta non valida');
    return j;
  } finally { clearTimeout(tm); }
}
// legge dal foglio i turni del comando scelto; per ogni persona vince la modifica piu' recente
async function scaricaTurni() {
  try {
    const j = await chiedi(WEBAPP + '?turniPersonale=' + encodeURIComponent(eDirezione(f.comando) ? '' : normComando(f.comando)) + '&_=' + Date.now(), {cache: 'no-store'});
    let cambi = 0;
    Object.entries(j.turni || {}).forEach(([k, v]) => {
      const loc = turni[k];
      if (coda.includes(k) && loc && (loc.ts || 0) >= (v.ts || 0)) return;   // la mia modifica deve ancora partire
      if (!loc || (v.ts || 0) > (loc.ts || 0)) {
        turni[k] = {t: v.t || '', s: v.s || '', ts: v.ts || 0};
        if (v.r && typeof v.r === 'object' && Object.keys(v.r).length) turni[k].r = ruoliSapr(v.r);
        if (v.cx) turni[k].cx = corsiDaTesto(v.cx);
        if (v.qx) turni[k].qx = String(v.qx).toUpperCase();
        if (v.x === '1') turni[k].x = '1';
        if (v.cfh) turni[k].cfh = String(v.cfh);
        if (v.od === '1') turni[k].od = '1';
        if (v.ct) turni[k].ct = String(v.ct).split('|').map(x => corsoSapr(x.trim())).filter(Boolean);
        if (v.m === '1' || v.m === '0') Object.assign(turni[k], {m: v.m, n: v.n || '', com: v.com || '', q: v.q || '', c: v.c || '', corsi: corsiDaTesto(v.corsi)});
        cambi++;
      }
    });
    if (cambi) { scrivi(LS_TURNI, turni); ricomponi(); }
    sync = {stato: coda.length ? 'attesa' : 'ok', errore: '', ora: new Date()};
  } catch (e) {
    sync = {stato: 'err', errore: e.name === 'AbortError' ? 'tempo scaduto' : (e.message || String(e)), ora: sync.ora};
  }
  ridisegna();
}
let timerInvio = null, inviando = false;
// ridisegno chiesto dalla sincronizzazione: non mentre si compila il modulo del nominativo (si perderebbe quanto scritto)
function ridisegna() {
  if (modMan && root && root.querySelector('#pros-man-form')) return;
  if (root && root.contains(document.activeElement) && document.activeElement.tagName === 'SELECT') return;   // menu aperto
  if (cfg && document.activeElement && document.activeElement.closest && document.activeElement.closest('.pros-cfg')) return;   // si sta scrivendo una password
  disegna();
}
function programmaInvio() { clearTimeout(timerInvio); timerInvio = setTimeout(invia, 1500); }
function salvaPwds() { try { sessionStorage.setItem(SS_PWD, JSON.stringify(pwds)); } catch (e) { /* niente */ } }
async function sblocca(v) {
  const cn = eDirezione(f.comando) ? '' : normComando(f.comando);   // regione intera: solo la password universale
  if (!v) return;
  sblocco = {stato: 'verifica', errore: ''}; disegna();
  try {
    const j = await chiedi(WEBAPP, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify({foglio: 'DB_Turni_Personale', comando: cn, password: v, verifica: true})}, 20000);
    pwds[j.generale ? '*' : cn] = v;
    if (j.super) pwds['**'] = v;   // super password: può anche configurare i Comandi che usano SP
    salvaPwds(); sblocco = {stato: 'ok', errore: ''};
    if (coda.length) invia();
  } catch (e) {
    sblocco = {stato: 'err', errore: e.name === 'AbortError' ? 'tempo scaduto' : (e.message || String(e))};
  }
  disegna();
}
// blocca il Comando scelto (e la password generale, se c'era)
function blocca() { delete pwds[normComando(f.comando)]; delete pwds['*']; delete pwds['**']; cfg = null; salvaPwds(); sblocco = {stato: '', errore: ''}; modMan = null; modRuoli = null; disegna(); }
/* ---- Configurazione dei Comandi che usano SP (solo con una super password) ----
   Legge e scrive il foglio nascosto DB_Password_Comandi tramite la Web App: password vuota = Comando non abilitato. */
let cfg = null;   // null | {stato: 'carico'|'ok'|'err', comandi: [], errore, filtro, salvo}
async function cfgRichiesta(corpo) {
  return chiedi(WEBAPP, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'},
    body: JSON.stringify(Object.assign({foglio: 'DB_Turni_Personale', password: pwds['**']}, corpo))}, 25000);
}
async function cfgApri() {
  cfg = {stato: 'carico', comandi: (cfg && cfg.comandi) || [], errore: '', filtro: (cfg && cfg.filtro) || ''}; disegna();
  try { const j = await cfgRichiesta({config: 'leggi'}); cfg.comandi = j.comandi || []; cfg.stato = 'ok'; }
  catch (e) { cfg.stato = 'err'; cfg.errore = e.name === 'AbortError' ? 'tempo scaduto' : (e.message || String(e)); }
  disegna();
}
async function cfgSalva(comando, password, note) {
  cfg.salvo = comando; cfg.errore = ''; disegna();
  try {
    await cfgRichiesta({config: 'scrivi', voci: [{comando, password, note}]});
    // si rilegge dal foglio: lo stato a schermo è quello vero, non quello che si sperava di aver scritto
    const j = await cfgRichiesta({config: 'leggi'}); cfg.comandi = j.comandi || cfg.comandi;
    comandiSP = cfg.comandi.filter(x => x.attivo).map(x => normComando(x.comando)); scrivi(LS_SP, comandiSP); applicaAbilitazione();
  } catch (e) { cfg.errore = comando + ': ' + (e.message || String(e)); }
  cfg.salvo = ''; disegna();
}
async function cfgSalvaTanti(voci, etichetta) {
  cfg.salvo = etichetta; cfg.errore = ''; disegna();
  try {
    await cfgRichiesta({config: 'scrivi', voci});
    const j = await cfgRichiesta({config: 'leggi'}); cfg.comandi = j.comandi || cfg.comandi;
    comandiSP = cfg.comandi.filter(x => x.attivo).map(x => normComando(x.comando)); scrivi(LS_SP, comandiSP); applicaAbilitazione();
  } catch (e) { cfg.errore = e.message || String(e); }
  cfg.salvo = ''; disegna();
}
function htmlConfig() {
  if (!cfg) return '';
  const t = norm(cfg.filtro || '');
  const lista = cfg.comandi.filter(c => !t || norm(c.comando).includes(t));
  const attivi = cfg.comandi.filter(c => c.attivo).length;
  const riga = c => `<tr data-cfg="${esc(c.comando)}" class="${c.attivo ? 'attivo' : ''}">
      <td><b>${esc(c.comando)}</b></td>
      <td>${c.attivo ? '🟢 Usa SP' : '⚪ Non abilitato'}</td>
      <td><input type="text" class="pros-cfg-pw" value="${esc(c.password)}" placeholder="password (min 4)" autocomplete="off" spellcheck="false"></td>
      <td><input type="text" class="pros-cfg-note" value="${esc(c.note)}" placeholder="note (referente, data…)"></td>
      <td class="pros-cfg-az">${cfg.salvo === c.comando ? '⏳'
        : `<button type="button" class="pros-mini" data-cfg-salva="1">💾 Salva</button>${c.attivo && attivi > 1 ? '<button type="button" class="pros-mini" data-cfg-off="1">Disattiva</button> <button type="button" class="pros-mini" data-cfg-solo="1" title="Disattiva tutti gli altri Comandi">⭐ Solo questo</button>' : c.attivo ? '<span class="pros-nota" title="Deve restare almeno un Comando abilitato">ultimo abilitato</span>' : ''}`}</td></tr>`;
  return `<div class="pros-cfg">
    <div class="pros-cfg-testa"><b>⚙️ Comandi che usano SP</b> <span>${attivi} abilitati su ${cfg.comandi.length}</span>
      <input type="search" id="pros-cfg-filtro" placeholder="Cerca un Comando…" value="${esc(cfg.filtro || '')}">
      <button type="button" class="pros-mini" id="pros-cfg-ricarica">↻</button>
      <button type="button" class="pros-mini" id="pros-cfg-chiudi">✕ Chiudi</button></div>
    <p class="pros-nota">Un Comando con la password può modificare turni, salti e ruoli del suo personale; senza password (vuota) non è abilitato. Le password stanno nel foglio nascosto e protetto, mai sul sito.</p>
    ${cfg.stato === 'carico' && !cfg.comandi.length ? '<p class="pros-nota">⏳ Carico l’elenco…</p>' : ''}
    ${cfg.stato === 'err' || cfg.errore ? '<p class="pros-sync err">⚠️ ' + esc(cfg.errore) + '</p>' : ''}
    ${lista.length ? `<div class="pros-cfg-tab"><table><thead><tr><th>Comando</th><th>Stato</th><th>Password</th><th>Note</th><th></th></tr></thead><tbody>${lista.map(riga).join('')}</tbody></table></div>` : ''}
  </div>`;
}

/* Finestra con i corsi di una persona, divise per settore (come i ruoli) */
function mostraAbilitazioni(k) {
  const p = righe.find(x => x.k === k);
  if (!p) return;
  const vecchia = document.getElementById('pros-abil-pop'); if (vecchia) vecchia.remove();
  const perSett = new Map();
  p.corsi.slice().sort((a, b) => a.localeCompare(b, 'it')).forEach(c => {
    const s = settoreDi(c) || 'ALTRO';
    if (!perSett.has(s)) perSett.set(s, []);
    perSett.get(s).push(c);
  });
  const ordine = SETTORI.map(x => x[0]).concat(['ALTRO']).filter(s => perSett.has(s));
  const aMano = new Set(p.cx || []);
  const puo = puoModificare(k);
  const tolti = (p.ct || []).filter(c => (p.corsiPuma || []).includes(c));
  const box = document.createElement('div');
  box.id = 'pros-abil-pop';
  box.className = 'pros-abil-pop';
  box.innerHTML = `<div class="pros-abil-box" role="dialog" aria-label="Corsi">
    <div class="pros-abil-testa"><div><b>${esc(p.cognome)} ${esc(p.nome)}</b> <span class="q">${esc(p.qual)}</span>
      <div class="pros-nota">${esc(p.comando)} · ${p.corsi.length} ${p.corsi.length === 1 ? 'corso' : 'corsi'}</div></div>
      <button type="button" class="pros-mini" data-abil-chiudi="1">✕ Chiudi</button></div>
    <div class="pros-abil-elenco">${ordine.map(s => `<div class="pros-abil-sett"><h4><span>${esc(s === 'ALTRO' ? 'Altri corsi' : (NOME_SETTORE[s] || s))}</span><em>${perSett.get(s).length}</em></h4><ul>${perSett.get(s).map(c =>
      `<li class="${c === f.corso ? 'on' : ''}">${esc(c)}${aMano.has(c) ? ' <span class="pros-nota">✍️ aggiunto a mano</span>' : ''}${puo ? ` <button type="button" class="pros-mini danger" data-togli-corso="${esc(c)}" title="Togli il corso">✕</button>` : ''}</li>`).join('')}</ul></div>`).join('')}</div>
    ${tolti.length ? `<div class="pros-abil-tolti"><b>Corsi di PUMA tolti a mano:</b> ${tolti.map(c => `<span>${esc(c)}${puo ? ` <button type="button" class="pros-mini" data-rimetti-corso="${esc(c)}">↩</button>` : ''}</span>`).join(' · ')}</div>` : ''}
    ${puo ? '' : '<p class="pros-nota">🔒 Sblocca il Comando per togliere corsi.</p>'}
  </div>`;
  box.addEventListener('click', e => {
    if (e.target === box || e.target.closest('[data-abil-chiudi]')) { box.remove(); return; }
    const t = e.target.closest('[data-togli-corso]'), r = e.target.closest('[data-rimetti-corso]');
    if (t && confirm('Togliere il corso "' + t.dataset.togliCorso + '" a ' + p.cognome + '?')) { cambiaCorsoGriglia(k, t.dataset.togliCorso, false); disegna(); mostraAbilitazioni(k); }
    if (r) { cambiaCorsoGriglia(k, r.dataset.rimettiCorso, true); disegna(); mostraAbilitazioni(k); }
  });
  document.body.appendChild(box);
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') { const x = document.getElementById('pros-abil-pop'); if (x) x.remove(); } });

function scorriForm() { const x = root.querySelector('#pros-man-form'); if (x) { x.scrollIntoView({block: 'nearest'}); const i = x.querySelector('input[name=n]'); if (i) i.focus(); } }
async function invia() {
  if (inviando || !coda.length) return;
  // le modifiche partono Comando per Comando, ognuno con la sua password; senza password restano in attesa
  const gruppi = {};
  coda.forEach(k => { const cn = comandoDiChiave(k); if (pwdPer(cn)) (gruppi[cn] = gruppi[cn] || []).push(k); });
  if (!Object.keys(gruppi).length) return;
  inviando = true;
  sync.stato = 'invio'; ridisegna();
  let errore = '';
  for (const [cn, tutte] of Object.entries(gruppi)) {
    const chiavi = tutte.slice(0, 500);
    const voci = chiavi.map(k => {
      const v = turni[k] || {t: '', s: '', ts: Date.now()}, n = nomi[k] || {};
      const voce = {k, comando: n.comando || v.com || '', cognome: n.cognome || v.n || '', nome: n.nome || '', t: v.t || '', s: v.s || '', ts: v.ts || Date.now(), r: v.r || {}, cx: corsiDaTesto(v.cx), qx: v.qx || '', x: v.x === '1' ? '1' : '', ct: Array.isArray(v.ct) ? v.ct : [], cfh: v.cfh || '', od: v.od === '1' ? '1' : ''};
      if (v.m === '1' || v.m === '0') Object.assign(voce, {m: v.m, comando: v.com || '', cognome: v.n || '', q: v.q || '', c: v.c || '', corsi: Array.from(new Set(corsiDaTesto(v.corsi).concat(corsiDaTesto(v.cx))))});
      return voce;
    });
    try {
      await chiedi(WEBAPP, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify({foglio: 'DB_Turni_Personale', comando: cn, password: pwdPer(cn), voci})}, 30000);
      coda = coda.filter(k => !chiavi.includes(k)); scrivi(LS_CODA, coda);
    } catch (e) {
      errore = e.name === 'AbortError' ? 'tempo scaduto' : (e.message || String(e));
      if (/password/i.test(errore)) { delete pwds[pwds[cn] ? cn : '*']; salvaPwds(); sblocco = {stato: 'err', errore}; }   // password cambiata sul foglio: si richiede
    }
  }
  inviando = false;
  sync = errore ? {stato: 'err', errore, ora: sync.ora} : {stato: coda.length ? 'attesa' : 'ok', errore: '', ora: new Date()};
  ridisegna();
  if (!errore && coda.some(k => pwdPer(comandoDiChiave(k)))) programmaInvio();
}
// ruoli di una persona in un settore (lista vuota = nessun ruolo)
function impostaRuoli(k, settore, lista) {
  if (!puoModificare(k) || !settore) return;
  const r = Object.assign({}, (turni[k] || {}).r);
  const l = lista.includes('NO') ? ['NO'] : RUOLI.map(x => x[0]).filter(x => lista.includes(x));
  if (l.length) r[settore] = l; else delete r[settore];
  turni[k] = Object.assign({t: '', s: ''}, turni[k], {r, ts: Date.now()});
  scrivi(LS_TURNI, turni); metti(k); programmaInvio();
}
// qualifica: per chi e' su PUMA si salva solo se diversa da quella di PUMA; per i nominativi a mano cambia la loro
function impostaQualifica(k, q) {
  if (!puoModificare(k)) return;
  const v = Object.assign({t: '', s: ''}, turni[k], {ts: Date.now()});
  const p = righe.find(x => x.k === k);
  if (v.m === '1') v.q = q;
  else if (p && q === p.qualPuma) delete v.qx;
  else v.qx = q;
  turni[k] = v;
  scrivi(LS_TURNI, turni); metti(k); ricomponi(); programmaInvio();
}
// togliere / rimettere una persona nel prospetto (anche chi e' su PUMA)
function impostaEscluso(k, si) {
  if (!puoModificare(k)) return;
  const v = Object.assign({t: '', s: ''}, turni[k], {ts: Date.now()});
  if (si) v.x = '1'; else delete v.x;
  turni[k] = v;
  scrivi(LS_TURNI, turni); metti(k); ricomponi(); programmaInvio();
}
// corsi di PUMA tolti a mano a una persona
function impostaCorsiTolti(k, lista) {
  if (!puoModificare(k)) return;
  turni[k] = Object.assign({t: '', s: ''}, turni[k], {ct: Array.from(new Set(lista)).slice(0, 60), ts: Date.now()});
  scrivi(LS_TURNI, turni); metti(k); ricomponi(); programmaInvio();
}
// corsi aggiunti a mano a una persona (anche a chi e' su PUMA)
function impostaCorsiExtra(k, lista) {
  if (!puoModificare(k)) return;
  const l = Array.from(new Set(lista.map(x => String(x).trim()).filter(Boolean))).slice(0, 40);
  turni[k] = Object.assign({t: '', s: ''}, turni[k], {cx: l, ts: Date.now()});
  scrivi(LS_TURNI, turni); metti(k); ricomponi(); programmaInvio();
}
// modifica di turno/salto di una persona: copia locale subito, foglio appena possibile
function impostaTurno(k, t, s) {
  if (!puoModificare(k)) return;
  turni[k] = Object.assign({}, turni[k], {t: t || '', s: SENZA_SALTO(t) ? '' : (s || ''), ts: Date.now()});
  scrivi(LS_TURNI, turni); metti(k); programmaInvio();
}

/* DIREZIONI REGIONALI: nel menu Comando c'e' anche "Direzione X – tutta la regione" (valore "DIR:X"):
 * il personale registrato presso la Direzione piu' quello di tutti i Comandi della regione.
 * E' la scelta predefinita quando in BIS si entra con una Direzione regionale. */
const PRE_DIR = 'DIR:';
function eDirezione(v) { return String(v || '').startsWith(PRE_DIR); }
function direzioniRegionali() {
  const s = new Set();
  (window.FireOpsComandi || []).forEach(c => { if (c['Direzione VVF']) s.add(c['Direzione VVF']); });
  return Array.from(s).sort((a, b) => a.localeCompare(b, 'it'));
}
function comandiDellaDirezione(dir) {
  const n = new Set((window.FireOpsComandi || []).filter(c => c['Direzione VVF'] === dir).map(c => normComando(c.Comando)));
  n.add(normComando('Direzione ' + dir));
  return n;
}
function nomeScelta(v) { return !v ? 'Tutti i comandi' : eDirezione(v) ? 'Direzione ' + v.slice(PRE_DIR.length) + ' – tutta la regione' : v; }
function comandoDefault() {
  const a = window.FireOpsComandoAttivo;
  if (a && a.tipo === 'direzione' && a['Direzione VVF']) return PRE_DIR + a['Direzione VVF'];
  const n = a && normComando(a.Comando);
  if (!n) return '';
  const trovato = comandi().find(c => normComando(c) === n);
  return trovato || '';
}
function comandi() {
  const s = new Map();
  righe.forEach(p => { const n = normComando(p.comando); if (n && !s.has(n)) s.set(n, p.comando); });
  return Array.from(s.values()).sort((a, b) => a.localeCompare(b, 'it'));
}

/* ============================== TURNI ============================== */

function siglaFascia() {
  const [a, m, g] = f.data.split('-').map(Number);
  const T = NS.turniDelGiorno ? NS.turniDelGiorno(a, m, g) : null;
  return T ? String(T[f.fascia] || '') : '';
}
function statoPersona(p, sigla) {
  const t = turni[p.k];
  if (!t || !t.t) return 'nd';
  if (t.t === 'NO') return 'no';
  if (t.t === 'G') {
    const gs = new Date(f.data + 'T12:00:00Z').getUTCDay();
    return (f.fascia === 'giorno' && gs >= 1 && gs <= 5) ? 'servizio' : 'libero';
  }
  if (DIURNI_1236[t.t] || TURNI_2472[t.t]) {
    const lg = siglaDi(f.data, 'giorno').charAt(0);   // turno diurno della data scelta
    if (!lg) return 'nd';
    if (DIURNI_1236[t.t]) return f.fascia === 'giorno' && DIURNI_1236[t.t].includes(lg) && !domenica(f.data) ? 'servizio' : 'libero';
    return lg === TURNI_2472[t.t] ? 'servizio' : 'libero';   // 24 ore: giorno e notte di quella data
  }
  if (!sigla) return 'nd';
  if (sigla.charAt(0).toUpperCase() !== t.t) return 'libero';
  return (t.s && sigla.slice(1) === String(t.s)) ? 'salto' : 'servizio';
}

/* ============================== RICHIAMO SPECIALIZZATI ============================== */
// I turni sono di 12 ore: giorno 08-20 e notte 20-08. Per un istante si cercano il turno in
// servizio, quello prima (smontante) e quello dopo (montante); la lettera che manca e' il turno libero.

const GIORNI_BREVI = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
function spostaGiorno(iso, n) { const [a, m, g] = iso.split('-').map(Number); return new Date(Date.UTC(a, m - 1, g + n)).toISOString().slice(0, 10); }
function siglaDi(iso, fascia) {
  const [a, m, g] = iso.split('-').map(Number);
  const T = NS.turniDelGiorno ? NS.turniDelGiorno(a, m, g) : null;
  return T ? String(T[fascia] || '').toUpperCase() : '';
}
// componenti dell'ora di Roma per un istante
function romaDi(ms) {
  const parti = {};
  new Intl.DateTimeFormat('en-GB', {timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'})
    .formatToParts(new Date(ms)).forEach(x => { parti[x.type] = x.value; });
  return {iso: parti.year + '-' + parti.month + '-' + parti.day, h: +parti.hour % 24, min: parti.minute};
}
function turnoAlMomento(ms) {
  const r = romaDi(ms);
  let iso = r.iso, fascia;
  if (r.h < 8) { iso = spostaGiorno(r.iso, -1); fascia = 'notte'; }   // la notte e' del giorno in cui e' montata
  else fascia = r.h < 20 ? 'giorno' : 'notte';
  const prec = fascia === 'giorno' ? {iso: spostaGiorno(iso, -1), fascia: 'notte'} : {iso, fascia: 'giorno'};
  const succ = fascia === 'giorno' ? {iso, fascia: 'notte'} : {iso: spostaGiorno(iso, 1), fascia: 'giorno'};
  const sel = {iso, fascia};
  [sel, prec, succ].forEach(x => { x.sigla = siglaDi(x.iso, x.fascia); x.l = x.sigla.charAt(0); x.n = x.sigla.slice(1); });
  const liberi = ['A', 'B', 'C', 'D'].filter(l => ![sel.l, prec.l, succ.l].includes(l));
  const gs = new Date(iso + 'T12:00:00Z').getUTCDay();
  // giornalieri G: richiamabili di giorno (tutti i giorni) e il sabato notte; non le altre notti,
  // per lo stacco di 12 ore prima del rientro (finestra del fine settimana: sabato 08:00 - domenica 20:00)
  const gRichiamo = fascia === 'giorno' || gs === 6;
  return {ms, roma: r, sel, prec, succ, liberi, gServizio: fascia === 'giorno' && gs >= 1 && gs <= 5, gRichiamo};
}
// gruppo di richiamo di una persona: libero, saltoSel, saltoPrec, saltoSucc, oppure non richiamabile
function gruppoRichiamo(p, T) {
  const t = turni[p.k];
  if (!t || !t.t) return 'nd';
  if (t.t === 'NO') return 'no';                  // non operativo: non si richiama
  if (t.t === 'G') return T.gRichiamo ? 'libero' : 'stacco';
  if (DIURNI_1236[t.t] || TURNI_2472[t.t]) return statoSpeciale(t.t, T);
  const s = String(t.s || '');
  if (t.t === T.sel.l) return s && s === T.sel.n ? 'saltoSel' : 'servizio';
  if (t.t === T.prec.l) return s && s === T.prec.n ? 'saltoPrec' : 'smontante';
  if (t.t === T.succ.l) return s && s === T.succ.n ? 'saltoSucc' : 'montante';
  return 'libero';
}
// 12/36 diurni e 24/72 in un istante: servizio, smontante (appena finito), montante (sta per montare) o libero
const domenica = iso => new Date(iso + 'T12:00:00Z').getUTCDay() === 0;
function statoSpeciale(tt, T) {
  const giornoDi = iso => siglaDi(iso, 'giorno').charAt(0);
  const oggi = T.sel.iso, ieri = spostaGiorno(oggi, -1), domani = spostaGiorno(oggi, 1);
  if (DIURNI_1236[tt]) {
    const lavora = iso => DIURNI_1236[tt].includes(giornoDi(iso)) && !domenica(iso);   // la domenica no
    if (T.sel.fascia === 'giorno') return lavora(oggi) ? 'servizio' : 'libero';
    if (lavora(oggi)) return 'smontante';    // notte dopo il suo diurno
    if (lavora(domani)) return 'montante';   // notte prima del suo diurno
    return 'libero';
  }
  const l = TURNI_2472[tt];   // 24 ore dalle 08 del giorno del turno l
  if (giornoDi(oggi) === l) return 'servizio';                       // giorno o notte di quella data
  if (T.sel.fascia === 'giorno' && giornoDi(ieri) === l) return 'smontante';
  if (T.sel.fascia === 'notte' && giornoDi(domani) === l) return 'montante';
  return 'libero';
}
function etichettaTurno(x) { return x.l ? 'turno ' + x.l + ' ' + (x.fascia === 'giorno' ? 'diurno' : 'notturno') + ' (' + x.sigla + ')' : '—'; }
function quandoTesto(T) {
  const d = new Date(T.roma.iso + 'T12:00:00Z');
  return GIORNI_BREVI[d.getUTCDay()] + ' ' + T.roma.iso.slice(8, 10) + '/' + T.roma.iso.slice(5, 7) + ' ore ' + String(T.roma.h).padStart(2, '0') + ':' + T.roma.min;
}

/* ============================== FILTRI ============================== */

function delComando() {
  if (eDirezione(f.comando)) { const set = comandiDellaDirezione(f.comando.slice(PRE_DIR.length)); return righe.filter(p => set.has(normComando(p.comando))); }
  const n = normComando(f.comando); return n ? righe.filter(p => normComando(p.comando) === n) : righe;
}
function filtrati(sigla) {
  const testo = norm(f.testo);
  const l = delComando().filter(p => {
    if (f.qual && p.qual !== f.qual) return false;
    if (f.corso && !p.corsi.includes(f.corso)) return false;
    if (testo && !norm(p.cognome + p.nome + p.cell).includes(testo)) return false;
    if (f.stato && statoPersona(p, sigla) !== f.stato) return false;
    return true;
  });
  // Gestione personale: per qualifica (come prima, predefinito) oppure in ordine alfabetico, a scelta
  if (f.ordine === 'alfabetico') return l.sort((a, b) => a.cognome.localeCompare(b.cognome, 'it') || a.nome.localeCompare(b.nome, 'it'));
  return ordina(l);
}

/* ============================== DISEGNO ============================== */

function disegna() {
  if (!root) return;
  const base = delComando();
  const corsiDisp = Array.from(new Set(base.flatMap(p => p.corsi))).sort((a, b) => a.localeCompare(b, 'it'));
  const qualDisp = Array.from(new Set(base.map(p => p.qual).filter(Boolean))).sort((a, b) => {
    const qa = ORDINE_QUAL.indexOf(a), qb = ORDINE_QUAL.indexOf(b); return (qa < 0 ? 99 : qa) - (qb < 0 ? 99 : qb) || a.localeCompare(b);
  });
  const statoCarico = carico.stato === 'carico' ? '<span class="pros-sync">⏳ Lettura da PUMA…</span>'
    : carico.stato === 'err' ? '<span class="pros-sync err">⚠️ PUMA non raggiungibile: ' + esc(carico.errore) + '</span>'
    : '';   // a lettura riuscita non si scrive niente: restano solo attesa ed errori
  const ora = d => d ? ' · ' + d.toLocaleTimeString('it-IT', {hour: '2-digit', minute: '2-digit'}) : '';
  const statoSync = sync.stato === 'err' ? '<span class="pros-sync err">⚠️ Foglio turni: ' + esc(sync.errore) + (coda.length ? ' (' + coda.length + ' modifiche in attesa)' : '') + '</span>'
    : sync.stato === 'invio' ? '<span class="pros-sync">⏳ Salvo i turni sul foglio…</span>'
    : coda.length ? '<span class="pros-sync">⏳ ' + coda.length + ' modifiche da salvare' + (coda.some(k => !pwdPer(comandoDiChiave(k))) ? ' (sblocca il Comando nella Gestione personale)' : '') + '</span>'
    : '';
  const stati = statoCarico + statoSync;
  const schede = `<div class="pros-schede" role="tablist">
    <button type="button" class="pros-scheda${f.scheda === 'gestione' ? ' on' : ''}" data-scheda="gestione">${sbloccato() ? '🔓' : '🔒'} Gestione personale</button>
    <button type="button" class="pros-scheda${f.scheda === 'prospetto' ? ' on' : ''}" data-scheda="prospetto">📋 Prospetto specializzati</button>
    <button type="button" class="pros-scheda${f.scheda === 'richiamo' ? ' on' : ''}" data-scheda="richiamo">📞 Richiamo specializzati</button>
  </div>`;
  const corpo = f.scheda === 'richiamo' ? htmlRichiamo(corsiDisp, qualDisp, base, stati)
    : f.scheda === 'gestione' ? htmlGestione(corsiDisp, qualDisp, base, stati)
    : htmlProspetto(corsiDisp, qualDisp, base, stati);
  const g0 = root.querySelector('.pros-griglia-wrap'), scorr = g0 ? [g0.scrollLeft, g0.scrollTop] : null;
  root.innerHTML = schede + corpo;
  const g1 = root.querySelector('.pros-griglia-wrap');
  if (g1 && scorr) { g1.scrollLeft = scorr[0]; g1.scrollTop = scorr[1]; }
  pareggiaTeste();
  if (popup && !popup.hidden) disegnaPopup();
}
// stessa altezza per le intestazioni delle colonne e per i riquadri in testa (responsabile e magazziniere
// di turno), cosi' il personale sotto parte alla stessa altezza in tutti i turni
function pareggiaTeste() {
  const cont = root && root.querySelector('.pros-colonne');
  if (!cont) return;
  ['.pros-col > h4', '.pros-magt.rdt', '.pros-magt.mt'].forEach(sel => {
    const el = Array.from(cont.querySelectorAll(sel));
    el.forEach(x => { x.style.minHeight = ''; });
    if (getComputedStyle(cont).gridTemplateColumns.split(' ').length < 2) return;   // telefono: colonne una sotto l'altra
    const h = Math.max(0, ...el.map(x => x.offsetHeight));
    el.forEach(x => { x.style.minHeight = h + 'px'; });
  });
}
let timerPareggia = null;
window.addEventListener('resize', () => { clearTimeout(timerPareggia); timerPareggia = setTimeout(pareggiaTeste, 150); });

/* ---------- scheda PROSPETTO: colonne A, B, C, D, G, N.O. con sotto qualifica e nominativo ---------- */
const COLONNE = ['A', 'B', 'C', 'D', 'M', 'N', 'E', 'F', 'H', 'I', 'G', 'NO', ''];   // '' = turno non impostato
const COLONNE_SE_PIENE = ['M', 'N', 'E', 'F', 'H', 'I', ''];   // si mostrano solo se c'e' qualcuno
function htmlProspetto(corsiDisp, qualDisp, base, stati) {
  const settore = settoreDi(f.corso);
  // con un settore scelto: funzionari, ROP e magazzinieri generali del settore vanno nella FASCIA in alto
  // (anche senza il corso preciso), i magazzinieri di turno in testa alla colonna del loro turno
  const ruoloAlto = p => settore && !nonOperativo(p, settore) && rangoRuolo(p, settore) <= 2;
  const fascia = settore ? ordina(base.filter(ruoloAlto)) : [];
  // nelle colonne (e nei conteggi) solo chi HA il corso scelto: chi ha un ruolo nel settore ma non il corso
  // compare nella fascia o in testa alla colonna del suo turno con l'etichetta "senza corso", e non si conta
  const conRuolo = p => !!settore && ruoliDi(p, settore).some(x => x !== 'NO');
  const haCorso = p => !f.corso || p.corsi.includes(f.corso);
  const pers = base.filter(p => (!f.qual || p.qual === f.qual) && haCorso(p));
  const senzaCorso = settore ? base.filter(p => conRuolo(p) && !haCorso(p)) : [];
  // con un corso scelto, chi e' non operativo per il suo settore va nella colonna N.O.
  const turnoDi = p => { if (nonOperativo(p, settore)) return 'NO'; const t = turni[p.k]; return t && TURNI.includes(t.t) ? t.t : ''; };
  const col = {}; COLONNE.forEach(t => { col[t] = []; });
  pers.forEach(p => col[turnoDi(p)].push(p));
  const scCol = {}; COLONNE.forEach(t => { scCol[t] = []; });
  senzaCorso.forEach(p => scCol[turnoDi(p)].push(p));
  const etSenzaCorso = p => haCorso(p) ? '' : ' <span class="pros-nocorso" title="Ha il ruolo nel settore ma non il corso ' + esc(f.corso) + ': non conta nel prospetto">senza corso</span>';
  const adesso = turnoAlMomento(Date.now());
  const intest = t => t === '' ? 'Senza turno' : t === 'NO' ? 'Non operativo' : NOME_TURNO(t) + (DESCR_TURNO[t] ? ' · ' + DESCR_TURNO[t] : '');
  const colonne = COLONNE.filter(t => !COLONNE_SE_PIENE.includes(t) || col[t].length || scCol[t].length);
  const turnoTesto = p => { const t = turni[p.k] || {}; return t.t ? NOME_TURNO(t.t) + (t.s || '') : '—'; };
  const voce = (p, t, extra) => {
    const tt = turni[p.k] || {}, inSalto = t === adesso.sel.l && tt.s && String(tt.s) === adesso.sel.n;
    const aperto = numeroAperto === p.k;
    return `<li class="pros-cliccabile${inSalto ? ' salto' : ''}${extra ? ' ' + extra : ''}${aperto ? ' aperto' : ''}" data-num="${esc(p.k)}" title="${esc(p.corsi.join(', '))}"><span class="q">${esc(p.qual)}</span> <span class="n">${esc(p.cognome)}${etSenzaCorso(p)}</span>${tt.s && t !== 'NO' ? `<span class="s">${esc(t + tt.s)}</span>` : ''}${t === 'NO' && tt.t && tt.t !== 'NO' ? `<span class="s" title="Turno ${esc(NOME_TURNO(tt.t))}${tt.s ? ', salto ' + esc(tt.s) : ''}: non operativo per ${esc(NOME_SETTORE[settore] || '')}">${esc(NOME_TURNO(tt.t) + (tt.s || ''))}</span>` : ''}${f.comando && !eDirezione(f.comando) ? '' : `<span class="c">${esc(p.comando)}</span>`}</li>`;
  };
  const righeFascia = [['FUN', 'Funzionari del settore'], ['ROP', 'Responsabile operativo provinciale'], ['MAG', 'Magazziniere generale']]
    .map(([r, tit]) => [tit, fascia.filter(p => ORDINE_RUOLI[rangoRuolo(p, settore)] === r)]);
  const operativi = TURNI.filter(t => t !== 'NO').reduce((n, t) => n + col[t].length, 0);
  const htmlFascia = settore ? `
  <div class="pros-fascia-settore">
    <div class="tit">Settore <b>${esc(NOME_SETTORE[settore])}</b></div>
    <div class="pros-fascia-corpo"><div class="pros-fascia-righe">
    ${righeFascia.map(([tit, l]) => `
    <div class="riga"><div class="ruolo">${esc(tit)}</div><div class="nomi">${l.length ? l.map(p => `<span class="pers" title="${esc(p.corsi.join(', '))}"><span class="q">${esc(p.qual)}</span> <b>${esc(p.cognome)}</b>${etSenzaCorso(p)} <span class="t">${esc(turnoTesto(p))}</span>${f.comando && !eDirezione(f.comando) ? '' : ` <span class="c">${esc(p.comando)}</span>`}</span>`).join('') : '<span class="pros-nota">— non assegnato (scheda Gestione personale, ✏️ Ruoli)</span>'}</div></div>`).join('')}
    </div>
    <div class="pros-totale" title="Persone con ${esc(f.corso || 'il corso')} nei turni A, B, C, D e G (esclusi non operativi e senza turno)">
      <div class="n">${operativi}</div><div class="et">operativi</div>
      <div class="dett">${col.NO.length} non operativi${col[''].length ? ' · ' + col[''].length + ' senza turno' : ''}</div>
    </div></div>
  </div>` : '';
  return `
  <div class="pros-testa">
    ${selectComando()}
    ${selectCorso(corsiDisp, base)}
    <label>Qualifica <select id="pros-qual"><option value="">Tutte</option>${qualDisp.map(q => `<option${q === f.qual ? ' selected' : ''}>${esc(q)}</option>`).join('')}</select></label>
    <div class="pros-sigla">Adesso: <b>${esc(etichettaTurno(adesso.sel))}</b></div>
    <div class="pros-stati">${stati}</div>
  </div>
  ${htmlFascia}
  ${pers.length || fascia.length || senzaCorso.length ? `
  <div class="pros-colonne" style="--n:${colonne.length}">
    ${colonne.map(t => {
      // in testa alla colonna responsabile di turno e magazziniere di turno del settore, poi il resto del personale
      const inTesta = x => settore ? ordina(col[t].concat(scCol[t]).filter(p => ruoliDi(p, settore).includes(x))) : [];
      const rdt = inTesta('RDT'), magt = inTesta('MAGT');
      const resto = ordina(col[t].filter(p => !magt.includes(p) && !rdt.includes(p)));
      const testa = (et, l, cl) => `<div class="pros-magt ${cl}"><div class="et">${et}</div>${l.length ? `<ol>${l.map(p => voce(p, t, 'magt' + (haCorso(p) ? '' : ' nocorso'))).join('')}</ol>` : '<div class="vuoto">—</div>'}</div>`;
      return `
    <div class="pros-col t-${t || 'nd'}${t === 'NO' ? ' no' : ''}${t === '' ? ' nd' : ''}${t === adesso.sel.l ? ' servizio' : ''}">
      <h4>${esc(intest(t))} <span class="pros-quanti">${col[t].length}</span>${t === adesso.sel.l ? '<small>in servizio · salta il ' + esc(adesso.sel.n) + '</small>' : (DIURNI_1236[t] || TURNI_2472[t]) && statoSpeciale(t, adesso) === 'servizio' ? '<small>in servizio</small>' : t === 'G' && adesso.gServizio ? '<small>in servizio</small>' : ''}</h4>
      ${settore && !['NO', ''].includes(t) ? testa('Responsabile di turno', rdt, 'rdt') + testa('Magazziniere di turno', magt, 'mt') : ''}
      <ol class="pros-resto">${resto.map(p => voce(p, t)).join('') || '<li class="vuota">—</li>'}</ol>
    </div>`; }).join('')}
  </div>
  <p class="pros-nota">${pers.length} persone${f.corso ? ' con ' + esc(f.corso) + ' (settore ' + esc(NOME_SETTORE[settore] || '—') + '): in alto funzionari, ROP e magazziniere generale del settore (presenti anche nella colonna del loro turno se hanno il corso; chi ha il ruolo ma non il corso è segnato "senza corso" e non si conta); in testa a ogni turno il responsabile e il magazziniere di turno; chi è non operativo per il settore o per quel corso sta nella colonna Non operativo' : ''}. In grigio chi adesso è in salto turno. Turni, salti e ruoli si impostano nella scheda 🔒 Gestione personale.</p>`
  : `<div class="pros-vuoto">${carico.stato === 'ok' ? 'Nessuna persona con questi filtri.' : carico.stato === 'err' ? 'Dati PUMA non disponibili.' : 'Caricamento…'}</div>`}`;
}
// ordine degli elenchi: col corso scelto prima i ruoli del settore (funzionario, ROP, mag. generale, mag. di turno),
// poi per qualifica e cognome
function ordina(l) {
  const settore = settoreDi(f.corso);
  return l.slice().sort((a, b) => {
    const ra = rangoRuolo(a, settore), rb = rangoRuolo(b, settore);
    if (ra !== rb) return ra - rb;
    const qa = ORDINE_QUAL.indexOf(a.qual), qb = ORDINE_QUAL.indexOf(b.qual);
    return (qa < 0 ? 99 : qa) - (qb < 0 ? 99 : qb) || a.cognome.localeCompare(b.cognome, 'it');
  });
}

/* ---------- scheda GESTIONE PERSONALE: turno e salto, modificabili con la password ---------- */
function htmlGestione(corsiDisp, qualDisp, base, stati) {
  let elenco = filtrati('');
  if (f.senzaTurno) elenco = elenco.filter(p => !(turni[p.k] && turni[p.k].t));
  const cn = normComando(f.comando), aperto = sbloccato();
  const lucchetto = aperto
    ? `<div class="pros-lucchetto ok">🔓 Modifiche abilitate per ${pwds['**'] ? 'tutti i Comandi (super password)' : pwds['*'] ? 'tutti i Comandi (password generale)' : esc(nomeScelta(f.comando))} in questa sessione ${pwds['**'] ? '<button type="button" class="pros-mini" id="pros-cfg-apri">⚙️ Comandi che usano SP</button> ' : ''}<button type="button" class="pros-mini" id="pros-blocca">🔒 Blocca</button></div>${htmlConfig()}`
    : !cn ? `<div class="pros-lucchetto">🔒 Scegli un Comando qui sotto per sbloccare le modifiche con la sua password.</div>`
    : `<form class="pros-lucchetto" id="pros-sblocca" autocomplete="off">🔒 Per modificare turni e salti di <b>${esc(nomeScelta(f.comando))}</b>${eDirezione(f.comando) ? ' (tutta la regione: serve la password universale)' : ''} inserisci la password del Comando
        <input type="text" id="pros-pwd" class="pros-pwd-mask" placeholder="Password" autocomplete="off" autocapitalize="off" spellcheck="false" name="fo-${Date.now().toString(36)}" data-lpignore="true" data-1p-ignore"${sblocco.stato === 'verifica' ? ' disabled' : ''}>
        <button type="submit" class="pros-btn"${sblocco.stato === 'verifica' ? ' disabled' : ''}>${sblocco.stato === 'verifica' ? '⏳ Verifico…' : 'Sblocca'}</button>
        ${sblocco.stato === 'err' ? '<span class="pros-sync err">⚠️ ' + esc(sblocco.errore) + '</span>' : ''}</form>`;
  const dis = aperto ? '' : ' disabled';
  const cmdN = normComando(f.comando);
  const rimossiQui = rimossi.filter(p => !f.comando || (eDirezione(f.comando) ? comandiDellaDirezione(f.comando.slice(PRE_DIR.length)).has(normComando(p.comando)) : normComando(p.comando) === cmdN));
  const tuttiCorsi = Array.from(new Set(righe.flatMap(p => p.corsi))).sort((a, b) => a.localeCompare(b, 'it'));
  const doppi = duplicatiQui(), inDoppio = new Map();
  doppi.forEach(g => g.persone.forEach(p => inDoppio.set(p.k, g.tipo === 'cf' || inDoppio.get(p.k) === true ? true : 'nome')));
  return `
  <div class="pros-avviso">Personale e corsi arrivano da PUMA; <b>turno e salto turno</b> non sono su PUMA: si impostano qui e si salvano sul foglio Google (DB_Turni_Personale), così li ritrovano tutti i PC.</div>
  ${lucchetto}
  <div class="pros-testa">
    ${selectComando()}
    ${selectCorso(corsiDisp, base)}
    <div class="pros-stati">${stati}</div>
  </div>
  <div class="pros-barra">
    <input type="search" id="pros-testo" placeholder="Cerca cognome, nome o cellulare" value="${esc(f.testo)}">
    <select id="pros-qual"><option value="">Tutte le qualifiche</option>${qualDisp.map(q => `<option${q === f.qual ? ' selected' : ''}>${esc(q)}</option>`).join('')}</select>
    <label class="pros-ordine">Ordina <select id="pros-ordine"><option value="qualifica"${f.ordine !== 'alfabetico' ? ' selected' : ''}>per qualifica</option><option value="alfabetico"${f.ordine === 'alfabetico' ? ' selected' : ''}>alfabetico</option></select></label>
    <label class="pros-chk"><input type="checkbox" id="pros-senza"${f.senzaTurno ? ' checked' : ''}> solo senza turno</label>
    <span class="pros-vista"><button type="button" class="pros-btn${f.vista !== 'griglia' ? ' on' : ''}" data-vista="elenco">📋 Elenco</button><button type="button" class="pros-btn${f.vista === 'griglia' ? ' on' : ''}" data-vista="griglia">▦ Griglia corsi e funzioni</button></span>
    <button type="button" class="pros-btn" id="pros-aggiorna">🔄 Aggiorna da PUMA</button>
    <button type="button" class="pros-btn" id="pros-csv"${elenco.length ? '' : ' disabled'}>⬇️ CSV</button>
    <button type="button" class="pros-btn" id="pros-esporta">💾 Esporta turni</button>
    <button type="button" class="pros-btn" id="pros-importa"${dis}>📂 Importa turni</button>
    <button type="button" class="pros-btn danger" id="pros-reset">🗑️ Reset dati</button>
    <input type="file" id="pros-file" accept=".json,application/json" hidden>
    <button type="button" class="pros-btn pri" id="pros-man-nuovo"${dis}>➕ Aggiungi nominativo</button>
    ${rimossiQui.length ? `<button type="button" class="pros-btn${f.vediRimossi ? ' on' : ''}" id="pros-rimossi">♻️ Rimossi (${rimossiQui.length})</button>` : ''}
  </div>
  ${htmlDoppioni(doppi, aperto)}
  ${f.vediRimossi && rimossiQui.length ? `<div class="pros-box pros-rimossi"><b>Persone tolte dal prospetto</b> <span class="pros-nota">— non compaiono in Prospetto, Richiamo e finestra SP</span>
    <ul>${rimossiQui.map(p => `<li><span class="q">${esc(p.qual)}</span> <b>${esc(p.cognome)}</b> ${esc(p.nome)}${p.manuale ? ' <span class="pros-man">✍️</span>' : ''}${aperto ? ` <button type="button" class="pros-mini" data-ripristina="${esc(p.k)}">↩ Ripristina</button>` : ''}</li>`).join('')}</ul></div>` : ''}
  ${aperto && modMan ? htmlFormManuale(tuttiCorsi) : ''}
  ${elenco.length && f.vista === 'griglia' ? htmlGriglia(elenco, tuttiCorsi) : elenco.length ? `
  <div class="pros-tabwrap"><table class="pros-tab${aperto ? '' : ' bloccata'}">
    <thead><tr><th>Personale</th><th>Qual.</th><th>Corsi</th><th class="pros-col-tel">Telefono</th><th class="c">Turno</th><th class="c">Salto</th><th>Ruoli per settore</th>${aperto ? '<th class="c">Togli</th>' : ''}</tr></thead>
    <tbody>${elenco.map(p => {
      const t = turni[p.k] || {};
      return `<tr data-k="${esc(p.k)}" class="${t.t === 'NO' ? 'st-no' : t.t ? '' : 'st-nd'}${modRuoli === p.k ? ' aperta' : ''}">
        <td data-l="Personale">${inDoppio.has(p.k) ? `<span class="pros-doppio${inDoppio.get(p.k) === true ? ' certo' : ''}" title="${inDoppio.get(p.k) === true ? 'Stesso codice fiscale di un altro nominativo' : 'Stesso nome di un altro nominativo'}: vedi «Possibili doppioni»">⚠️</span> ` : ''}<b>${esc(p.cognome)}</b> ${esc(p.nome)}${p.manuale ? ` <span class="pros-man">✍️ aggiunto a mano</span>${aperto ? ` <button type="button" class="pros-mini" data-man-mod="${esc(p.k)}" title="Modifica">✏️</button> <button type="button" class="pros-mini danger" data-man-del="${esc(p.k)}" title="Elimina">🗑️</button>` : ''}` : ''}${f.comando && !eDirezione(f.comando) ? '' : `<div class="pros-com">${esc(p.comando)}</div>`}</td>
        <td data-l="Qualifica">${aperto ? `<select data-qual="1" title="${p.qualPuma && p.qual !== p.qualPuma ? 'Su PUMA: ' + esc(p.qualPuma) : 'Qualifica'}">${Array.from(new Set(QUAL_MAN.concat(p.qual ? [p.qual] : []))).map(q => `<option${q === p.qual ? ' selected' : ''}>${esc(q)}</option>`).join('')}</select>${p.qualPuma && p.qual !== p.qualPuma ? `<div class="pros-com">PUMA: ${esc(p.qualPuma)}</div>` : ''}` : esc(p.qual)}</td>
        <td data-l="Corsi">${p.corsi.length || (p.ct || []).length ? `<button type="button" class="pros-abil${f.corso && p.corsi.includes(f.corso) ? ' on' : ''}" data-abil="${esc(p.k)}" title="Vedi i corsi">🎓 <b>${p.corsi.length}</b> ${p.corsi.length === 1 ? 'corso' : 'corsi'}</button>` : '<span class="pros-nota">—</span>'}</td>
        <td data-l="Telefono" class="pros-col-tel">${p.cell ? `<a class="pros-tel-num" href="tel:${esc(p.cell)}">${esc(p.cell)}</a>` : '<span class="pros-nota">—</span>'}</td>
        <td data-l="Turno" class="c"><select data-campo="t"${dis}><option value="">—</option>${TURNI.map(x => `<option value="${x}"${x === t.t ? ' selected' : ''}>${esc(NOME_TURNO_LUNGO(x))}</option>`).join('')}</select></td>
        <td data-l="Salto" class="c"><select data-campo="s"${SENZA_SALTO(t.t) || !aperto ? ' disabled' : ''}><option value="">—</option>${SALTI.map(x => `<option${x === String(t.s || '') ? ' selected' : ''}>${x}</option>`).join('')}</select></td>
        <td data-l="Ruoli"><div class="pros-ruoli-cella">${aperto ? `<button type="button" class="pros-mini" data-ruoli="${esc(p.k)}" title="Ruoli per settore">${modRuoli === p.k ? '✕ Chiudi' : '✏️ Ruoli'}</button> ` : ''}${htmlRuoli(p, '') || '<span class="pros-nota">—</span>'}</div></td>
        ${aperto ? `<td data-l="" class="c">${p.manuale ? '' : `<button type="button" class="pros-mini danger" data-rimuovi="${esc(p.k)}" title="Togli ${esc(p.cognome)} dal prospetto (si può ripristinare)">🗑️</button>`}</td>` : ''}
      </tr>${aperto && modRuoli === p.k ? htmlRigaRuoli(p) : ''}`;
    }).join('')}</tbody></table></div>`
    : `<div class="pros-vuoto">${carico.stato === 'ok' ? 'Nessuna persona con questi filtri.' : carico.stato === 'err' ? 'Dati PUMA non disponibili.' : 'Caricamento…'}</div>`}`;
}

/* ---------- GRIGLIA: corsi e funzioni da spuntare, una riga per persona ----------
   Nome bloccato a sinistra, colonne che scorrono; in alto i settori, sotto i corsi del settore e poi
   le sue funzioni (Funz., ROP, Mag. gen., Resp. turno, Mag. turno, N.O.). I corsi di PUMA sono spuntati
   e fissi (si cambiano su PUMA); si aggiungono o tolgono quelli messi a mano. */
const MAX_GRIGLIA = 400;
function colonneGriglia(tuttiCorsi) {
  const per = new Map();
  tuttiCorsi.forEach(c => { const st = settoreDi(c) || 'ALTRO'; if (!per.has(st)) per.set(st, []); per.get(st).push(c); });
  return SETTORI.map(x => x[0]).concat(['ALTRO'])
    .filter(st => per.has(st) || st !== 'ALTRO')
    .map(st => ({st, corsi: (per.get(st) || []).sort((a, b) => a.localeCompare(b, 'it')), ruoli: st === 'ALTRO' ? [] : ['*']}))   // le 6 funzioni stanno in una colonna sola, con menu a scelta multipla
    .filter(g => g.corsi.length || g.ruoli.length);
}
function htmlGriglia(elenco, tuttiCorsi) {
  if (elenco.length > MAX_GRIGLIA) return `<div class="pros-vuoto">${elenco.length} persone: troppe per la griglia. Scegli un Comando o filtra per qualifica o nome.</div>`;
  /* Meno colonne: con un corso scelto in alto si vede solo quel corso (con le funzioni del suo settore);
     altrimenti si può scegliere un settore qui sotto */
  const tutte = colonneGriglia(tuttiCorsi);
  const stCorso = f.corso ? (settoreDi(f.corso) || 'ALTRO') : '';
  const gr = stCorso ? tutte.filter(g => g.st === stCorso).map(g => Object.assign({}, g, {corsi: g.corsi.filter(c => c === f.corso)}))
    : f.gSett ? tutte.filter(g => g.st === f.gSett) : tutte;
  const selSett = `<label class="pros-gsett">Colonne <select id="pros-gsett"${stCorso ? ' disabled' : ''}>
      <option value="">Tutti i settori (${tutte.length})</option>
      ${tutte.map(g => `<option value="${esc(g.st)}"${g.st === f.gSett ? ' selected' : ''}>${esc(g.st === 'ALTRO' ? 'Altri corsi' : (NOME_SETTORE[g.st] || g.st))} · ${g.corsi.length} corsi</option>`).join('')}
    </select></label>${stCorso ? ` <span class="pros-nota">Solo il corso <b>${esc(siglaCorso(f.corso))}</b> e le funzioni del settore ${esc(stCorso)} (corso scelto in alto: "Tutti i corsi" per tornare ai settori)</span>` : ''}`;
  const testa1 = gr.map((g, i) => `<th class="gs g${i % 2}" colspan="${g.corsi.length + g.ruoli.length}" title="${esc(NOME_SETTORE[g.st] || 'Altri corsi')}">${esc(g.st === 'ALTRO' ? 'Altri' : g.st)}</th>`).join('');
  const testa2 = gr.map((g, i) => g.corsi.map((c, j) => `<th class="gc g${i % 2}${j === 0 ? ' inizio' : ''}${c === f.corso ? ' scelto' : ''}" title="${esc(c)}"><span>${esc(siglaCorso(c))}</span></th>`).join('')
    + g.ruoli.map(() => `<th class="gr gf g${i % 2}${!g.corsi.length ? ' inizio' : ''} primo-ruolo" title="Funzioni nel settore ${esc(NOME_SETTORE[g.st] || g.st)}: Funzionario, ROP, Magazziniere generale, Responsabile di turno, Magazziniere di turno, Non operativo"><span>Funzioni ${esc(g.st)}</span></th>`).join('')).join('');
  const riga = p => {
    const ok = puoModificare(p.k), r = (turni[p.k] || {}).r || {};
    const puma = new Set(p.manuale ? [] : (p.corsiPuma || []));
    const celle = gr.map((g, i) => g.corsi.map((c, j) => {
      const ha = p.corsi.includes(c), fisso = puma.has(c), no = ha && (r[PRE_CORSO + c] || []).includes('NO'), tolto = !ha && fisso;
      const tit = c + (fisso ? ' · da PUMA' : '') + (no ? ' · NON OPERATIVO per questo corso' : ha ? '' : ' · non posseduto')
        + (ok ? (no ? ' — tocca per ' + (fisso ? 'renderlo operativo' : 'toglierlo') : ha ? ' — tocca per segnarlo non operativo' : ' — tocca per aggiungerlo') : '');
      return `<td class="g${i % 2}${j === 0 ? ' inizio' : ''}${ha ? ' si' : ''}${no ? ' nocorso' : ''}${fisso ? ' puma' : ''}"><button type="button" class="gcorso ${no ? 'no' : ha ? 'ha' : tolto ? 'tolto' : 'vuoto'}" data-gc="${esc(c)}"${ok ? '' : ' disabled'} title="${esc(tolto ? c + ' · di PUMA, TOLTO a mano' + (ok ? ' — tocca per rimetterlo' : '') : tit)}">${no ? 'N.O.' : ha ? '✓' : tolto ? '✕' : ''}</button></td>`;
    }).join('') + g.ruoli.map(() => {
      const l = r[g.st] || [], no = l.includes('NO');
      const testo = no ? 'N.O. settore' : l.map(x => SIGLA_RUOLO[x]).join(' · ');
      return `<td class="ruolo gf g${i % 2}${!g.corsi.length ? ' inizio' : ''} primo-ruolo${l.length ? ' si' : ''}${no ? ' no-settore' : ''}"><button type="button" class="gfunz${no ? ' no' : l.length ? ' ha' : ''}" data-gf="${esc(g.st)}"${ok ? '' : ' disabled'} title="${esc((l.length ? testo : 'Nessuna funzione') + ' · ' + (NOME_SETTORE[g.st] || g.st) + (ok ? ' — tocca per scegliere' : ''))}">${esc(testo || '—')} <i>▾</i></button></td>`;
    }).join('')).join('');
    return `<tr data-k="${esc(p.k)}"><th class="nome"><span class="q">${esc(p.qual)}</span> <b>${esc(p.cognome)}</b> ${esc(p.nome)}${p.manuale ? ' ✍️' : ''}</th>${celle}</tr>`;
  };
  return `<div class="pros-griglia-filtri">${selSett}</div>
  <p class="pros-nota pros-griglia-nota">Tocca la casella di un <b>corso</b>: vuota → <span class="leg ha">✓</span> posseduto → <span class="leg no">N.O.</span> non operativo <b>solo per quel corso</b> → tolto (anche i corsi di PUMA: un altro tocco li rimette). La colonna <b>Funzioni</b> di ogni settore apre un menu a scelta multipla (Funz., ROP, Mag. gen., Resp. turno, Mag. turno); <span class="leg nos">N.O. settore</span> rende non operativi per <b>tutto il settore</b>. ${sbloccato() ? '' : '<b>🔒 Sblocca il Comando con la password per modificare.</b>'}</p>
  <div class="pros-griglia-wrap"><table class="pros-griglia">
    <thead><tr><th class="nome angolo" rowspan="2">Personale</th>${testa1}</tr><tr>${testa2}</tr></thead>
    <tbody>${elenco.map(riga).join('')}</tbody></table></div>`;
}
/* Menu delle funzioni di un settore, a scelta multipla: si apre sopra la casella e salva a ogni spunta */
function apriMenuFunzioni(btn) {
  chiudiMenuFunzioni();
  const tr = btn.closest('tr[data-k]'); if (!tr) return;
  const k = tr.dataset.k, st = btn.dataset.gf;
  if (!puoModificare(k)) return;
  const att = ((turni[k] || {}).r || {})[st] || [];
  const m = document.createElement('div');
  m.id = 'pros-menu-funz'; m.className = 'pros-menu-funz';
  m.innerHTML = `<div class="tit">Funzioni · ${esc(NOME_SETTORE[st] || st)}</div>`
    + RUOLI.map(([x, n]) => `<label class="${x === 'NO' ? 'no' : ''}"><input type="checkbox" value="${x}"${att.includes(x) ? ' checked' : ''}> ${esc(x === 'NO' ? 'Non operativo per tutto il settore' : n)}</label>`).join('')
    + `<button type="button" class="pros-mini" data-chiudi="1">✓ Fatto</button>`;
  document.body.appendChild(m);
  const rc = btn.getBoundingClientRect();
  m.style.left = Math.max(6, Math.min(window.innerWidth - m.offsetWidth - 6, rc.left)) + 'px';
  m.style.top = (rc.bottom + m.offsetHeight + 6 > window.innerHeight ? rc.top - m.offsetHeight - 4 : rc.bottom + 4) + 'px';
  m.addEventListener('change', e => {
    const boxes = Array.from(m.querySelectorAll('input'));
    if (e.target.checked && e.target.value === 'NO') boxes.forEach(x => { if (x !== e.target) x.checked = false; });
    if (e.target.checked && e.target.value !== 'NO') boxes.forEach(x => { if (x.value === 'NO') x.checked = false; });
    impostaRuoli(k, st, boxes.filter(x => x.checked).map(x => x.value));
    const l = ((turni[k] || {}).r || {})[st] || [], no = l.includes('NO');
    btn.innerHTML = esc(no ? 'N.O. settore' : (l.map(x => SIGLA_RUOLO[x]).join(' · ') || '—')) + ' <i>▾</i>';
    btn.className = 'gfunz' + (no ? ' no' : l.length ? ' ha' : '');
    btn.parentElement.classList.toggle('si', l.length > 0); btn.parentElement.classList.toggle('no-settore', no);
  });
  m.addEventListener('click', e => { if (e.target.closest('[data-chiudi]')) chiudiMenuFunzioni(); });
  setTimeout(() => document.addEventListener('pointerdown', fuoriMenu, true), 0);
}
function fuoriMenu(e) { const m = document.getElementById('pros-menu-funz'); if (m && !m.contains(e.target)) chiudiMenuFunzioni(); }
function chiudiMenuFunzioni() {
  const m = document.getElementById('pros-menu-funz'); if (m) m.remove();
  document.removeEventListener('pointerdown', fuoriMenu, true);
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') chiudiMenuFunzioni(); });

function cambiaCorsoGriglia(k, corso, si) {
  const p = righe.find(x => x.k === k);
  if (!p || !puoModificare(k)) return;
  if (p.manuale) {
    const v = turni[k] || {}, l = corsiDaTesto(v.corsi);
    const nuovi = si ? Array.from(new Set(l.concat([corso]))) : l.filter(c => c !== corso);
    salvaManuale(k, {n: v.n, q: v.q, c: v.c, com: v.com, t: v.t, s: v.s, corsi: nuovi});   // CF e altro restano
  } else {
    const v = turni[k] || {}, cx = corsiDaTesto(v.cx), ct = Array.isArray(v.ct) ? v.ct : [];
    const diPuma = (p.corsiPuma || []).includes(corso);
    if (si) {
      if (diPuma) impostaCorsiTolti(k, ct.filter(c => c !== corso));      // un corso di PUMA tolto torna
      else impostaCorsiExtra(k, cx.concat([corso]));
    } else {
      if (cx.includes(corso)) impostaCorsiExtra(k, cx.filter(c => c !== corso));
      if (diPuma) impostaCorsiTolti(k, ct.concat([corso]));               // un corso di PUMA si toglie solo qui
    }
  }
}

// riga sotto la persona: per ogni settore Magazziniere / Mag. di turno / ROP / Non operativo
function htmlRigaRuoli(p) {
  const propri = settoriDi(p), r = ruoliDi(p);
  const altri = SETTORI.map(x => x[0]).filter(k => !propri.includes(k));
  // una riga di scelte: chiave = settore ("SAF") o singolo corso ("c:SAF (...) BASICO")
  const riga = (k, titolo, sotto, classe) => {
    const l = r[k] || [], no = l.includes('NO');
    return `<div class="pros-settore${classe ? ' ' + classe : ''}${no ? ' no' : ''}${l.length && !no ? ' ha' : ''}" data-settore="${esc(k)}">
      <div class="nome">${titolo} <small>${esc(sotto)}</small></div>
      <div class="scelte">${RUOLI.map(([x, n]) => `<label class="pros-chk r-${x}"><input type="checkbox" data-ruolo="${x}"${l.includes(x) ? ' checked' : ''}${no && x !== 'NO' ? ' disabled' : ''}> ${esc(n)}</label>`).join('')}</div>
    </div>`;
  };
  // le righe dei singoli corsi stanno chiuse sotto il settore (aperte se uno di quei corsi ha gia' un ruolo)
  const settore = k => {
    const corsi = p.corsi.filter(c => settoreDi(c) === k);
    const aperto = corsi.some(c => r[PRE_CORSO + c]);
    return riga(k, `<b>${esc(k)}</b>`, NOME_SETTORE[k].replace(/^\S+\s*/, '').replace(/[()]/g, ''), '') +
      (corsi.length ? `<details class="pros-solo-corso"${aperto ? ' open' : ''}><summary>↳ ruoli solo per un corso di ${esc(k)} (${corsi.length})</summary>${corsi.map(c => riga(PRE_CORSO + c, `↳ solo <b>${esc(siglaCorso(c))}</b>`, p.cx.includes(c) ? 'corso aggiunto a mano' : '', 'corso')).join('')}</details>` : '');
  };
  const senzaSettore = p.corsi.filter(c => !settoreDi(c));
  const tutti = Array.from(new Set(righe.flatMap(x => x.corsi))).filter(c => !p.corsi.includes(c)).sort((a, b) => a.localeCompare(b, 'it'));
  return `<tr class="pros-riga-ruoli" data-k="${esc(p.k)}"><td colspan="8">
    <div class="pros-ruoli-box">
      <div class="pros-ruoli-tit">Ruoli di <b>${esc(p.cognome)}</b> <span class="pros-nota">— per tutto il settore o solo per un corso (righe ↳). "Non operativo" toglie la persona dal prospetto e dal richiamo di quel settore o di quel corso</span></div>
      ${propri.length ? propri.map(settore).join('') : '<div class="pros-nota">Nessun settore dai corsi.</div>'}
      ${senzaSettore.map(c => riga(PRE_CORSO + c, `<b>${esc(siglaCorso(c))}</b>`, 'corso senza settore', 'corso')).join('')}
      ${altri.length ? `<details${altri.some(k => r[k]) ? ' open' : ''}><summary>Altri settori (senza corsi)</summary>${altri.map(k => riga(k, `<b>${esc(k)}</b>`, NOME_SETTORE[k].replace(/^\S+\s*/, '').replace(/[()]/g, ''), '')).join('')}</details>` : ''}
      <div class="pros-cx">
        <div class="pros-ruoli-tit">Corsi aggiunti a mano <span class="pros-nota">— oltre a quelli di PUMA</span></div>
        <div class="pros-cx-elenco">${p.cx.length ? p.cx.map(c => `<span class="pros-chip on">${esc(c)} <button type="button" class="pros-x" data-cx-del="${esc(c)}" title="Togli questo corso">✕</button></span>`).join('') : '<span class="pros-nota">nessuno</span>'}</div>
        <div class="pros-cx-nuovo">
          <select class="pros-cx-sel"><option value="">— scegli un corso —</option>${tutti.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select>
          <input type="text" class="pros-cx-testo" maxlength="120" placeholder="oppure scrivi un corso non in elenco">
          <button type="button" class="pros-btn pri" data-cx-add="1">➕ Aggiungi corso</button>
        </div>
      </div>
    </div></td></tr>`;
}
// modulo per aggiungere (o modificare) un nominativo che non e' su PUMA
const QUAL_MAN = ['VF', 'VE', 'VESC', 'VC', 'CS', 'CSE', 'CR', 'IA', 'DS', 'D'];
function htmlDoppioni(doppi, aperto) {
  if (!doppi.length) return '';
  const riga = (p, g) => {
    const t = turni[p.k] || {}, pu = g.persone.filter(x => !x.manuale);
    const puo = aperto && puoModificare(p.k);
    const azioni = !puo ? '' : p.manuale
      ? (pu.length ? pu.map(x => `<button type="button" class="pros-mini pri" data-unisci="${esc(p.k)}" data-in="${esc(x.k)}" title="Turno, salto, ruoli e corsi in più passano a quello di PUMA; questo si elimina">🔗 Unisci a PUMA${pu.length > 1 ? ' (' + esc(x.comando) + ')' : ''}</button>`).join(' ') : '')
        + ` <button type="button" class="pros-mini danger" data-man-del="${esc(p.k)}">🗑️ Elimina</button>`
      : `<button type="button" class="pros-mini danger" data-rimuovi="${esc(p.k)}">🗑️ Togli</button>`;
    return `<li><span class="pros-orig ${p.manuale ? 'man' : 'puma'}">${p.manuale ? '✍️ a mano' : 'PUMA'}</span> <span class="q">${esc(p.qual)}</span> <b>${esc(p.cognome)}</b> ${esc(p.nome)}
      <span class="pros-nota">${esc(p.comando)}${t.t ? ' · turno ' + esc(NOME_TURNO(t.t)) + (t.s ? ' salto ' + esc(t.s) : '') : ''}${p.corsi.length ? ' · ' + p.corsi.length + ' corsi' : ''}${p.cfh ? '' : ' · senza CF'}</span> ${azioni}</li>`;
  };
  return `<div class="pros-box pros-doppioni"><b>⚠️ Possibili doppioni (${doppi.length})</b> <span class="pros-nota">— ${aperto ? 'risolvi: unisci chi è aggiunto a mano alla persona di PUMA, elimina o togli il doppione, oppure conferma che sono persone diverse' : '🔒 sblocca il Comando per risolverli'}</span>
    ${doppi.map(g => `<div class="pros-doppio-gr ${g.tipo}"><div class="pros-doppio-tit">${g.tipo === 'cf' ? '🔴 Stesso codice fiscale — è sicuramente la stessa persona' : '🟠 Stesso nome — verifica se è la stessa persona'}</div>
      <ul>${g.persone.map(p => riga(p, g)).join('')}</ul>
      ${aperto && g.tipo === 'nome' ? `<button type="button" class="pros-mini" data-diversi="${esc(g.persone.map(p => p.k).join('\n'))}">✓ Sono persone diverse</button>` : ''}</div>`).join('')}
  </div>`;
}
// avviso immediato mentre si scrive nel modulo "Nuovo nominativo"
function avvisoInserimento(form) {
  const box = form.querySelector('#pros-man-avviso'); if (!box) return {cf: [], nome: []};
  const nome = form.querySelector('[name=n]').value, cfIn = form.querySelector('[name=cf]'), cf = cfPulito(cfIn.value);
  const r = controlloInserimento(nome, cf.length === 16 ? cf : '', modMan === 'nuovo' ? '' : modMan);
  const righeAvv = [];
  if (cf.length === 16 && !cfValido(cf)) righeAvv.push('⚠️ Codice fiscale non valido (controlla le lettere e i numeri).');
  if (r.cf.length) righeAvv.push('⛔ <b>Codice fiscale già presente:</b> ' + r.cf.map(p => esc(descriviPersona(p))).join('; ') + '. Non si può inserire due volte.');
  const soloNome = r.nome.filter(p => !r.cf.includes(p));
  if (soloNome.length) righeAvv.push('⚠️ <b>Stesso nome già presente:</b> ' + soloNome.map(p => esc(descriviPersona(p))).join('; ') + '. Puoi salvare lo stesso: controlla solo che non sia la stessa persona (il blocco è solo sul codice fiscale).');
  box.innerHTML = righeAvv.join('<br>'); box.hidden = !righeAvv.length;
  box.classList.toggle('blocco', !!r.cf.length);
  cfIn.setCustomValidity(cf && (cf.length !== 16 || !cfValido(cf)) ? 'Codice fiscale non valido' : '');
  return r;
}
function htmlFormManuale(tuttiCorsi) {
  const v = modMan !== 'nuovo' && turni[modMan] ? turni[modMan] : {};
  const com = v.com || f.comando || comandoDefault() || '';
  const scelti = new Set(corsiDaTesto(v.corsi));
  const extra = Array.from(scelti).filter(c => !tuttiCorsi.includes(c));
  return `<form class="pros-box pros-man-form" id="pros-man-form" autocomplete="off">
    <h4>${modMan === 'nuovo' ? '➕ Nuovo nominativo' : '✏️ Modifica nominativo'} <small>(per chi non è su PUMA)</small></h4>
    <div class="pros-campi">
      <label>Cognome e nome <input type="text" name="n" required maxlength="80" value="${esc(v.n || '')}" placeholder="Rossi Mario"></label>
      <label>Codice fiscale <input type="text" name="cf" maxlength="16" autocapitalize="characters" spellcheck="false"${modMan === 'nuovo' || !v.cfh ? ' required' : ''} placeholder="${v.cfh ? 'già registrato · lascia vuoto' : 'RSSMRA80A01H501U'}" style="text-transform:uppercase"></label>
      <label>Qualifica <select name="q">${QUAL_MAN.map(q => `<option${q === String(v.q || 'VF').toUpperCase() ? ' selected' : ''}>${q}</option>`).join('')}</select></label>
      <label>Cellulare <input type="tel" name="c" maxlength="20" value="${esc(v.c || '')}" placeholder="333 1234567"></label>
      <label>Comando <select name="com">${Array.from(new Set(comandi().concat(com ? [com] : []))).filter(c => pwdPer(normComando(c))).sort((a, b) => a.localeCompare(b, 'it')).map(c => `<option${c === com ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      <label>Turno <select name="t"><option value="">—</option>${TURNI.map(x => `<option value="${x}"${x === v.t ? ' selected' : ''}>${esc(NOME_TURNO_LUNGO(x))}</option>`).join('')}</select></label>
      <label>Salto <select name="s"><option value="">—</option>${SALTI.map(x => `<option${x === String(v.s || '') ? ' selected' : ''}>${x}</option>`).join('')}</select></label>
    </div>
    <p class="pros-nota pros-cf-nota">🔐 Il codice fiscale non viene salvato: se ne tiene solo un'impronta cifrata per riconoscere i doppioni (anche con PUMA).</p>
    <div id="pros-man-avviso" class="pros-man-avviso" role="alert" hidden></div>
    <div class="pros-lab">Corsi</div>
    <div class="pros-man-corsi">${tuttiCorsi.concat(extra).map(c => `<label class="pros-chk"><input type="checkbox" name="corso" value="${esc(c)}"${scelti.has(c) ? ' checked' : ''}> ${esc(c)}</label>`).join('')}</div>
    <label class="pros-man-altro">Altro corso non in elenco <input type="text" name="altro" maxlength="120" placeholder="es. TAS2 (Topografia Applicata al Soccorso)"></label>
    <div class="pros-barra">
      <button type="submit" class="pros-btn pri">💾 Salva</button>
      <button type="button" class="pros-btn" id="pros-man-annulla">Annulla</button>
    </div>
  </form>`;
}
function selectComando() {
  return `<label>Comando
      <select id="pros-comando"><option value="">Tutti i comandi</option>
        <optgroup label="Comandi e personale delle Direzioni">${comandi().map(c => `<option${c === f.comando ? ' selected' : ''}>${esc(c)}</option>`).join('')}</optgroup>
        <optgroup label="Direzioni regionali – tutta la regione">${direzioniRegionali().map(d => `<option value="${esc(PRE_DIR + d)}"${PRE_DIR + d === f.comando ? ' selected' : ''}>Direzione ${esc(d)} – tutta la regione</option>`).join('')}</optgroup>
      </select></label>`;
}
// sta nella stessa riga del Comando, dentro la testata
function selectCorso(corsiDisp, base) {
  return `<label class="pros-corso-riga">Corso
      <select id="pros-corso"${corsiDisp.length ? '' : ' disabled'}>
        <option value="">${corsiDisp.length ? 'Tutti i corsi (' + corsiDisp.length + ')' : (carico.stato === 'ok' ? 'Nessun corso registrato' : 'In attesa dei dati PUMA')}</option>
        ${corsiDisp.map(c => `<option value="${esc(c)}"${c === f.corso ? ' selected' : ''}>${esc(c)} — ${base.filter(p => p.corsi.includes(c)).length}</option>`).join('')}
      </select></label>`;
}
const GRUPPI_RICHIAMO = ['libero', 'saltoSel', 'saltoPrec', 'saltoSucc'];
function elencoRichiamo(T) {
  const g = {libero: [], saltoSel: [], saltoPrec: [], saltoSucc: [], nd: []};
  const s = f.stato; f.stato = ''; const l = filtrati(''); f.stato = s;
  const settore = settoreDi(f.corso);
  l.forEach(p => { if (nonOperativo(p, settore)) return; const x = gruppoRichiamo(p, T); if (g[x]) g[x].push(p); });
  return g;
}
function titoliRichiamo(T) {
  return {
    libero: 'Personale in turno libero: <b>' + (T.liberi.join(', ') || '—') + '</b> (tutti i salti)' + (T.gRichiamo ? ' e giornalieri G' : '') + ' · 12/36 (M N) e 24/72 (E F H I) fuori servizio, non smontanti né montanti',
    saltoSel: 'Personale in salto turno del turno selezionato: <b>' + esc(T.sel.sigla) + '</b>',
    saltoPrec: 'Personale in salto turno del turno precedente: <b>' + esc(T.prec.sigla) + '</b>',
    saltoSucc: 'Personale in salto turno del turno seguente: <b>' + esc(T.succ.sigla) + '</b>'
  };
}
function htmlRop(base) {
/* Il ROP del settore del corso scelto, sempre in cima; il numero dietro la cornetta rossa/verde come gli altri */
  const settoreR = settoreDi(f.corso);
  const rop = settoreR ? ordina(base.filter(p => !nonOperativo(p, settoreR) && ruoliDi(p, settoreR, f.corso).includes('ROP'))) : [];
  return !f.corso ? '' : `<div class="pros-rop">
    <div class="pros-rop-tit">ROP · Responsabile operativo provinciale <b>${esc(NOME_SETTORE[settoreR] || settoreR || '')}</b></div>
    ${rop.length ? rop.map(p => { const t = turni[p.k] || {};
      return `<div class="pros-rop-voce"><span class="q">${esc(p.qual)}</span> <b>${esc(p.cognome)}</b> ${esc(p.nome)}
        <span class="t">${esc(t.t ? NOME_TURNO(t.t) + (t.s ? ' · salto ' + t.s : '') : 'turno non impostato')}</span>
        ${p.cell ? `<span class="pros-rop-tel">${htmlTel(p, true)}</span>` : '<span class="pros-nota">numero non presente</span>'}</div>`; }).join('')
      : '<div class="pros-nota">Nessun ROP assegnato per questo settore (scheda 🔒 Gestione personale → ✏️ Ruoli).</div>'}
  </div>`;
}
function htmlRichiamo(corsiDisp, qualDisp, base, stati) {
  const T = turnoAlMomento(Date.now() + f.quando * 3600e3);
  const boxRop = htmlRop(base);
  /* Il Comando qui non si sceglie: è quello attivo di FireOps */
  const cmdFisso = comandoDefault();
  if (cmdFisso && f.comando !== cmdFisso) { f.comando = cmdFisso; salvaFiltri(); setTimeout(() => { disegna(); scaricaTurni(); }, 0); }
  const htmlComando = cmdFisso ? `<label>Comando<div class="pros-cmd-fisso" title="Il Comando attivo di FireOps (si cambia dal menu ☰)">${esc(nomeScelta(cmdFisso))}</div></label>` : selectComando();
  const g = elencoRichiamo(T), tit = titoliRichiamo(T);
  const totale = GRUPPI_RICHIAMO.reduce((n, k) => n + g[k].length, 0);
  const riga = p => {
    const t = turni[p.k] || {};
    return `<tr><td data-l="Qualifica" class="q">${esc(p.qual)}</td>
      <td data-l="Nome" title="${esc(p.corsi.join(', '))}"><b>${esc(p.cognome)}</b> ${esc(p.nome)} ${htmlRuoli(p, settoreDi(f.corso))}${f.comando && !eDirezione(f.comando) ? '' : `<div class="pros-com">${esc(p.comando)}</div>`}</td>
      <td data-l="Numero" class="pros-col-tel">${p.cell ? htmlTel(p) : '<span class="pros-nota">—</span>'}</td>
      <td data-l="Turno" class="c">${esc(NOME_TURNO(t.t || '—'))}</td>
      <td data-l="Salto" class="c">${esc(t.s || '—')}</td></tr>`;
  };
  return `
  <div class="pros-testa">
    ${htmlComando}
    ${selectCorso(corsiDisp, base)}
    <div class="pros-fasce">
      ${[[0, 'Adesso'], [12, '+12 ore'], [24, '+24 ore']].map(([h, n]) => `<button type="button" class="pros-fascia${f.quando === h ? ' on' : ''}" data-quando="${h}">${n}</button>`).join('')}
    </div>
    <div class="pros-sigla">${esc(quandoTesto(T))}: <b>${esc(etichettaTurno(T.sel))}</b>
      <span>· prima ${esc(T.prec.sigla)} · dopo ${esc(T.succ.sigla)}</span></div>
    <div class="pros-stati">${stati}</div>
  </div>
  <div class="pros-barra">
    <select id="pros-qual"><option value="">Tutte le qualifiche</option>${qualDisp.map(q => `<option${q === f.qual ? ' selected' : ''}>${esc(q)}</option>`).join('')}</select>
    <span class="pros-nota">${totale} richiamabili${f.corso ? ' con ' + esc(siglaCorso(f.corso)) + ' (esclusi i non operativi del settore ' + esc(settoreDi(f.corso) || '—') + ')' : ''}${g.nd.length ? ' · <b>' + g.nd.length + '</b> senza turno impostato (scheda Gestione personale)' : ''}</span>
    <button type="button" class="pros-btn" id="pros-csv-richiamo"${totale ? '' : ' disabled'}>⬇️ CSV richiamo</button>
  </div>
  ${boxRop}
  ${GRUPPI_RICHIAMO.map(k => `
  <div class="pros-gruppo pros-g-${k}">
    <h4>${tit[k]} <span class="pros-quanti">${g[k].length}</span></h4>
    ${g[k].length ? `<div class="pros-tabwrap"><table class="pros-tab pros-tab-r"><thead><tr><th>Qualifica</th><th>Nome</th><th class="pros-col-tel">Numero</th><th class="c">Turno</th><th class="c">Salto</th></tr></thead><tbody>${ordina(g[k]).map(riga).join('')}</tbody></table></div>`
      : '<div class="pros-nota pros-nessuno">Nessuno' + (carico.stato === 'ok' ? '' : ' (in attesa dei dati PUMA)') + '</div>'}
  </div>`).join('')}`;
}
function esportaRichiamo() {
  const T = turnoAlMomento(Date.now() + f.quando * 3600e3), g = elencoRichiamo(T), tit = titoliRichiamo(T);
  const q = v => '"' + String(v == null ? '' : v).replace(/<[^>]+>/g, '').replace(/"/g, '""') + '"';
  const out = [[quandoTesto(T) + ' - ' + etichettaTurno(T.sel) + (f.corso ? ' - corso ' + f.corso : '')].map(q).join(';'),
    ['Gruppo', 'Qualifica', 'Nome', 'Numero', 'Turno', 'Salto', 'Ruoli', 'Comando', 'Corsi'].map(q).join(';')];
  const st = settoreDi(f.corso);
  GRUPPI_RICHIAMO.forEach(k => ordina(g[k]).forEach(p => { const t = turni[p.k] || {}; out.push([tit[k], p.qual, p.cognome, telCsv(p), NOME_TURNO(t.t || ''), t.s || '', testoRuoli(p, st), p.comando, p.corsi.join(' | ')].map(q).join(';')); }));
  scarica('richiamo_' + T.roma.iso + '_' + String(T.roma.h).padStart(2, '0') + '.csv', '\ufeff' + out.join('\r\n'), 'text/csv;charset=utf-8');
}

/* ============================== AZIONI ============================== */

function scarica(nome, testo, tipo) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([testo], {type: tipo}));
  a.download = nome; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function esportaCSV() {
  const sigla = siglaFascia();
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const righeCsv = [['Personale', 'Qualifica', 'Comando', 'Cellulare', 'Corsi', 'Turno', 'Salto', 'Ruoli per settore'].map(q).join(';')];
  filtrati(sigla).forEach(p => { const t = turni[p.k] || {}; righeCsv.push([p.cognome, p.qual, p.comando, telCsv(p), p.corsi.join(' | '), NOME_TURNO(t.t || ''), t.s || '', testoRuoli(p, '')].map(q).join(';')); });
  scarica('personale_turni_' + oggiISO() + '.csv', '﻿' + righeCsv.join('\r\n'), 'text/csv;charset=utf-8');
}
function importa(file) {
  const r = new FileReader();
  r.onload = () => {
    try {
      if (!sbloccato()) throw new Error('sblocca prima il Comando nella Gestione personale con la sua password');
      const d = JSON.parse(r.result), dati = d && d.turni ? d.turni : d;
      if (!dati || typeof dati !== 'object') throw new Error('file non valido');
      let n = 0;
      const valide = new Set(righe.map(p => p.k));
      Object.entries(dati).forEach(([k, v]) => {
        if (!v || !TURNI.includes(v.t) || !valide.has(k)) return;   // solo persone presenti su PUMA, con la chiave attuale
        impostaTurno(k, v.t, SALTI.includes(String(v.s)) ? String(v.s) : ''); n++;
      });
      disegna(); alert('Importati i turni di ' + n + ' persone: vengono salvati anche sul foglio.');
    } catch (e) { alert('Importazione non riuscita: ' + e.message); }
  };
  r.readAsText(file);
}

function eventi() {
  root.addEventListener('click', e => {
    if (e.target.closest('a')) return;   // il link tel: chiama e basta
    const b = e.target.closest('button');
    if (!b) {
      const li = e.target.closest('li[data-num]');
      if (li) { apriNumero(li.dataset.num); disegna(); }
      return;
    }
    if (b.dataset.vedi) { apriNumero(b.dataset.vedi); disegna(); return; }
    if (b.dataset.abil) { mostraAbilitazioni(b.dataset.abil); return; }
    if (b.dataset.gf) { apriMenuFunzioni(b); return; }
    if (b.dataset.rimuovi) {
      const p = righe.find(x => x.k === b.dataset.rimuovi);
      if (p && confirm('Togliere ' + p.cognome + ' ' + p.nome + ' dal prospetto?\nNon comparirà più in Prospetto, Richiamo e finestra SP. Si può ripristinare da "♻️ Rimossi".')) { impostaEscluso(p.k, true); disegna(); }
      return;
    }
    if (b.dataset.unisci) {
      const m = turni[b.dataset.unisci] || {}, pu = righe.find(x => x.k === b.dataset.in);
      if (pu && confirm('Unire «' + (m.n || '') + '» (aggiunto a mano) a «' + pu.cognome + '» di PUMA?\nTurno, salto, ruoli e corsi in più passano a quello di PUMA; quello a mano viene eliminato.')) { unisciAPuma(b.dataset.unisci, b.dataset.in); disegna(); }
      return;
    }
    if (b.dataset.diversi) { segnaDiversi(b.dataset.diversi.split('\n')); disegna(); return; }
    if (b.dataset.ripristina) { impostaEscluso(b.dataset.ripristina, false); disegna(); return; }
    if (b.id === 'pros-rimossi') { f.vediRimossi = !f.vediRimossi; disegna(); return; }
    if (b.dataset.gc !== undefined) {
      const trg = b.closest('tr[data-k]'); if (!trg || !puoModificare(trg.dataset.k)) return;
      const k = trg.dataset.k, c = b.dataset.gc, p = righe.find(x => x.k === k);
      if (!p) return;
      const ha = p.corsi.includes(c), no = ((turni[k] || {}).r || {})[PRE_CORSO + c] || [];
      if (!ha) cambiaCorsoGriglia(k, c, true);                                  // vuoto -> posseduto
      else if (!no.includes('NO')) impostaRuoli(k, PRE_CORSO + c, ['NO']);       // posseduto -> non operativo per il corso
      else { impostaRuoli(k, PRE_CORSO + c, []); cambiaCorsoGriglia(k, c, false); }   // -> tolto (anche se di PUMA: si rimette con un altro tocco)
      disegna();
      return;
    }
    if (b.dataset.vista) { f.vista = b.dataset.vista; salvaFiltri(); disegna(); return; }
    if (b.dataset.copia) {
      const v = b.dataset.copia;
      const fatto = () => { b.textContent = '✅'; setTimeout(() => { b.textContent = '📋'; }, 1200); };
      if (NS.copiaTesto) NS.copiaTesto(e, v);   // stessa copia del resto del sito (anche nell'app Android)
      else if (navigator.clipboard) navigator.clipboard.writeText(v).then(fatto, () => {});
      return;
    }
    if (b.dataset.fascia) { f.fascia = b.dataset.fascia; disegna(); return; }
    if (b.dataset.scheda) { f.scheda = b.dataset.scheda; salvaFiltri(); disegna(); return; }
    if (b.dataset.cella !== undefined) {
      const c = {corso: b.dataset.ccorso, turno: b.dataset.cella};
      cella = cella && cella.corso === c.corso && cella.turno === c.turno ? null : c; disegna(); return;
    }
    if (b.dataset.quando !== undefined) { f.quando = +b.dataset.quando; disegna(); return; }
    if (b.dataset.stato) { f.stato = f.stato === b.dataset.stato ? '' : b.dataset.stato; salvaFiltri(); disegna(); return; }
    if (b.dataset.cxAdd || b.dataset.cxDel) {
      const tr2 = b.closest('tr[data-k]'); if (!tr2) return;
      const k = tr2.dataset.k, att = corsiDaTesto((turni[k] || {}).cx);
      if (b.dataset.cxDel) { impostaCorsiExtra(k, att.filter(c => c !== b.dataset.cxDel)); disegna(); return; }
      const sel = tr2.querySelector('.pros-cx-sel'), txt = tr2.querySelector('.pros-cx-testo');
      const nuovo = String((txt && txt.value.trim()) || (sel && sel.value) || '').replace(/\s+/g, ' ');
      if (!nuovo) return;
      impostaCorsiExtra(k, att.concat([nuovo])); disegna();
      return;
    }
    if (b.dataset.ruoli) { modRuoli = modRuoli === b.dataset.ruoli ? null : b.dataset.ruoli; disegna(); return; }
    if (b.dataset.manMod) { modMan = b.dataset.manMod; disegna(); scorriForm(); return; }
    if (b.dataset.manDel) {
      const v = turni[b.dataset.manDel];
      if (v && confirm('Eliminare ' + (v.n || 'questo nominativo') + ' dal personale aggiunto a mano?')) { eliminaManuale(b.dataset.manDel); if (modMan === b.dataset.manDel) modMan = null; disegna(); }
      return;
    }
    if (b.dataset.cfgSolo) {
      const tr = b.closest('tr[data-cfg]'); if (!tr) return;
      const altri = cfg.comandi.filter(x => x.attivo && x.comando !== tr.dataset.cfg);
      if (!altri.length || !confirm('Lasciare abilitato a SP solo ' + tr.dataset.cfg + '?\nVengono disattivati (password cancellata) ' + altri.length + ' Comandi:\n' + altri.map(x => x.comando).join(', '))) return;
      cfgSalvaTanti(altri.map(x => ({comando: x.comando, password: '', note: x.note || ''})), tr.dataset.cfg);
      return;
    }
    if (b.dataset.cfgSalva || b.dataset.cfgOff) {
      const tr = b.closest('tr[data-cfg]'); if (!tr) return;
      const pw = b.dataset.cfgOff ? '' : tr.querySelector('.pros-cfg-pw').value.replace(/\s/g, '');
      if (pw && pw.length < 4) { alert('La password deve avere almeno 4 caratteri.'); return; }
      if (!pw && cfg.comandi.filter(x => x.attivo && x.comando !== tr.dataset.cfg).length === 0) { alert('Deve restare almeno un Comando abilitato a SP.'); return; }
      if (b.dataset.cfgOff && !confirm('Disattivare SP per ' + tr.dataset.cfg + '? La sua password viene cancellata.')) return;
      cfgSalva(tr.dataset.cfg, pw, tr.querySelector('.pros-cfg-note').value.trim());
      return;
    }
    switch (b.id) {
      case 'pros-man-nuovo': modMan = 'nuovo'; disegna(); scorriForm(); break;
      case 'pros-man-annulla': modMan = null; disegna(); break;
      case 'pros-aggiorna': carica(); break;
      case 'pros-blocca': blocca(); break;
      case 'pros-cfg-apri': cfgApri(); break;
      case 'pros-cfg-ricarica': cfgApri(); break;
      case 'pros-cfg-chiudi': cfg = null; disegna(); break;
      case 'pros-csv-richiamo': esportaRichiamo(); break;
      case 'pros-csv': esportaCSV(); break;
      case 'pros-esporta': scarica('fireops_turni_personale_' + oggiISO() + '.json', JSON.stringify({tipo: 'fireops-prospetto-turni', creato: new Date().toISOString(), turni}, null, 1), 'application/json'); break;
      case 'pros-importa': root.querySelector('#pros-file').click(); break;
      case 'pros-reset':
        // azzera filtri e copia locale; i turni sul foglio restano e si riscaricano
        if (confirm('Azzerare filtri e copia locale dei turni? I turni salvati sul foglio Google restano e vengono riscaricati.' + (coda.length ? '\n\nATTENZIONE: ' + coda.length + ' modifiche non ancora salvate sul foglio andranno perse.' : ''))) {
          turni = {}; coda = []; scrivi(LS_TURNI, turni); scrivi(LS_CODA, coda);
          Object.assign(f, {corso: '', qual: '', testo: '', stato: '', data: dataAdesso(), fascia: fasciaAdesso(), comando: comandoDefault()});
          try { localStorage.removeItem(LS_FILTRI); } catch (er) { /* niente */ }
          disegna(); scaricaTurni();
        }
        break;
    }
  });
  root.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'pros-comando') { sblocco = {stato: '', errore: ''}; f.comando = t.value; f.corso = ''; f.qual = ''; cella = null; salvaFiltri(); disegna(); scaricaTurni(); return; }
    if (t.id === 'pros-corso') { f.corso = t.value; cella = null; salvaFiltri(); disegna(); return; }
    if (t.id === 'pros-senza') { f.senzaTurno = t.checked; disegna(); return; }
    if (t.id === 'pros-gsett') { f.gSett = t.value; salvaFiltri(); disegna(); return; }
    if (t.id === 'pros-ordine') { f.ordine = t.value; salvaFiltri(); disegna(); return; }
    if (t.id === 'pros-data') { if (t.value) { f.data = t.value; disegna(); } return; }
    if (t.id === 'pros-qual') { f.qual = t.value; salvaFiltri(); disegna(); return; }
    if (t.id === 'pros-file') { if (t.files[0]) importa(t.files[0]); t.value = ''; return; }
    if (t.dataset.gc !== undefined) {
      const tr4 = t.closest('tr[data-k]'); if (!tr4) return;
      cambiaCorsoGriglia(tr4.dataset.k, t.dataset.gc, t.checked);
      t.parentElement.classList.toggle('si', t.checked);
      return;
    }
    if (t.dataset.gr) {
      const tr5 = t.closest('tr[data-k]'); if (!tr5) return;
      const st = t.dataset.gs, boxes = Array.from(tr5.querySelectorAll('input[data-gr][data-gs="' + st + '"]'));
      if (t.checked && t.dataset.gr === 'NO') boxes.forEach(x => { if (x !== t) x.checked = false; });
      if (t.checked && t.dataset.gr !== 'NO') boxes.forEach(x => { if (x.dataset.gr === 'NO') x.checked = false; });
      impostaRuoli(tr5.dataset.k, st, boxes.filter(x => x.checked).map(x => x.dataset.gr));
      boxes.forEach(x => x.parentElement.classList.toggle('si', x.checked));
      return;
    }
    if (t.dataset.qual) { const tr3 = t.closest('tr[data-k]'); if (tr3) { impostaQualifica(tr3.dataset.k, t.value); disegna(); } return; }
    if (t.dataset.ruolo) {
      const box = t.closest('.pros-settore'), tr2 = t.closest('tr[data-k]');
      if (!box || !tr2) return;
      let lista = Array.from(box.querySelectorAll('input[data-ruolo]:checked')).map(x => x.dataset.ruolo);
      if (t.dataset.ruolo === 'NO' && t.checked) lista = ['NO'];
      impostaRuoli(tr2.dataset.k, box.dataset.settore, lista); disegna();
      return;
    }
    const tr = t.closest('tr[data-k]');
    if (tr && t.dataset.campo) {
      const k = tr.dataset.k, v = Object.assign({t: '', s: ''}, turni[k]);
      v[t.dataset.campo] = t.value;
      impostaTurno(k, v.t, v.s); disegna();
    }
  });
  root.addEventListener('submit', e => {
    if (e.target.id === 'pros-man-form') {
      e.preventDefault();
      const fd = new FormData(e.target), n = String(fd.get('n') || '').trim().replace(/\s+/g, ' ');
      if (!n) return;
      const corsi = fd.getAll('corso').map(String);
      String(fd.get('altro') || '').split(/[,;]/).map(x => x.trim()).filter(Boolean).forEach(x => { if (!corsi.includes(x)) corsi.push(x); });
      const com = String(fd.get('com') || '');
      const cf = cfPulito(fd.get('cf'));
      if (cf && !cfValido(cf)) { alert('Il codice fiscale ' + cf + ' non è valido.'); return; }
      if (!cf && (modMan === 'nuovo' || !(turni[modMan] || {}).cfh)) { alert('Inserisci il codice fiscale: serve a evitare i doppioni.'); return; }
      const ctl = controlloInserimento(n, cf, modMan === 'nuovo' ? '' : modMan);
      if (ctl.cf.length) { alert('⛔ Codice fiscale già presente:\n\n' + ctl.cf.map(descriviPersona).join('\n') + '\n\nNon si può inserire due volte la stessa persona.' + (ctl.cf.some(p => !p.manuale) ? ' È già su PUMA: modifica quella.' : '')); return; }
      // stesso nome: solo avviso (c'e' chi usa un alias), il blocco e' solo sul codice fiscale
      const k = modMan === 'nuovo' ? chiaveManuale(n, com) : modMan;
      salvaManuale(k, {n: titolo(n), q: String(fd.get('q') || ''), c: String(fd.get('c') || '').replace(/[^\d+ ]/g, '').trim(), com, t: String(fd.get('t') || ''), s: String(fd.get('s') || ''), corsi, cfh: cf ? hashCf(cf) : ''});
      modMan = null; disegna();
      return;
    }
    if (e.target.id !== 'pros-sblocca') return;
    e.preventDefault();
    const x = root.querySelector('#pros-pwd'); sblocca(x ? x.value : '');
  });
  root.addEventListener('input', e => {
    if (e.target.closest && e.target.closest('#pros-man-form') && /^(n|cf)$/.test(e.target.name || '')) { avvisoInserimento(e.target.closest('#pros-man-form')); return; }
    if (e.target.id === 'pros-cfg-filtro' && cfg) {
      cfg.filtro = e.target.value; const pos = e.target.selectionStart;
      disegna(); const x = root.querySelector('#pros-cfg-filtro'); if (x) { x.focus(); x.setSelectionRange(pos, pos); }
      return;
    }
    if (e.target.id === 'pros-testo') {
      f.testo = e.target.value; const pos = e.target.selectionStart;
      disegna(); const x = root.querySelector('#pros-testo'); if (x) { x.focus(); x.setSelectionRange(pos, pos); }
    }
  });
  document.addEventListener('fireops:comando-attivo-cambiato', () => { const c = comandoDefault(); if (c) { f.comando = c; f.corso = ''; f.qual = ''; salvaFiltri(); disegna(); scaricaTurni(); } });
  window.addEventListener('online', () => { if (coda.length) invia(); });
  // nel richiamo "adesso" scorre: si ridisegna ogni minuto (solo se la scheda e' visibile e nessun menu e' aperto)
  setInterval(() => {
    const sez = document.getElementById('prospetto-disponibilita');
    if (f.scheda === 'richiamo' && sez && sez.offsetParent !== null && !root.contains(document.activeElement)) disegna();
  }, 60000);
  // il foglio si rilegge ogni tanto (altri PC possono aver cambiato i turni) e si ritenta l'invio
  setInterval(() => {
    if (carico.stato !== 'ok' || document.hidden) return;
    if (coda.length) invia();
    const sez = document.getElementById('prospetto-disponibilita');
    if (sez && sez.offsetParent !== null) scaricaTurni();
  }, SYNC_MS);
}

/* ============================== AVVIO ============================== */

let avviato = false;
function avvia() {
  root = document.getElementById('pros-app');
  if (!root || avviato) return;
  avviato = true;
  ricomponi(); eventi(); disegna();
  // si legge PUMA solo quando la scheda viene aperta la prima volta: sono migliaia di righe
  const sez = document.getElementById('prospetto-disponibilita');
  const parti = () => { if (carico.stato === 'vuoto') carica(); };
  if (sez && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(v => { if (v.some(x => x.isIntersecting)) { io.disconnect(); parti(); } });
    io.observe(sez);
  } else parti();
}

/* ============================== FINESTRA RAPIDA "SPECIALIZZATI" ==============================
 * Tasto SP nell'intestazione (al posto degli 8 Passi): una finestra con il corso da scegliere e tre colonne
 * (adesso, tra 12 ore, tra 24 ore) con il personale richiamabile, come nella scheda Richiamo.
 * Usa il Comando attivo; il corso scelto qui e' lo stesso del Prospetto.
 */
let popup = null;
let popQuando = 'tutti';   // finestra: 'tutti' = tre colonne, oppure '0' / '12' / '24' = una sola
function richiamoPer(ore) {
  const T = turnoAlMomento(Date.now() + ore * 3600e3);
  const salva = {qual: f.qual, testo: f.testo};
  f.qual = ''; f.testo = '';
  const g = elencoRichiamo(T);
  Object.assign(f, salva);
  return {T, g};
}
function disegnaPopup() {
  if (!popup) return;
  const corpo = popup.querySelector('.pros-pop-corpo'), sel = popup.querySelector('#pros-pop-corso'), com = popup.querySelector('.pros-pop-com');
  if (!f.comando && carico.stato === 'ok') f.comando = comandoDefault();
  com.textContent = nomeScelta(f.comando);
  const base = delComando();
  const corsiDisp = Array.from(new Set(base.flatMap(p => p.corsi))).sort((a, b) => a.localeCompare(b, 'it'));
  sel.innerHTML = `<option value="">${corsiDisp.length ? '— scegli il corso —' : (carico.stato === 'ok' ? 'Nessun corso' : 'Lettura da PUMA…')}</option>` +
    corsiDisp.map(c => `<option value="${esc(c)}"${c === f.corso ? ' selected' : ''}>${esc(c)} — ${base.filter(p => p.corsi.includes(c)).length}</option>`).join('');
  if (carico.stato !== 'ok') { corpo.innerHTML = `<div class="pros-vuoto">${carico.stato === 'err' ? '⚠️ PUMA non raggiungibile: ' + esc(carico.errore) : '⏳ Lettura del personale da PUMA…'}</div>`; return; }
  if (!f.corso) { corpo.innerHTML = '<div class="pros-vuoto">Scegli il corso per vedere chi è richiamabile adesso, tra 12 e tra 24 ore.</div>'; return; }
  const nomiGr = T => ({libero: 'Turno libero ' + (T.liberi.join(', ') || '—') + (T.gRichiamo ? ' e giornalieri' : ''), saltoSel: 'Salto ' + T.sel.sigla + ' (in turno)', saltoPrec: 'Salto ' + T.prec.sigla + ' (turno prima)', saltoSucc: 'Salto ' + T.succ.sigla + ' (turno dopo)'});
  const momenti = [[0, 'Adesso'], [12, 'Tra 12 ore'], [24, 'Tra 24 ore']].filter(([ore]) => popQuando === 'tutti' || String(ore) === popQuando);
  corpo.innerHTML = htmlRop(delComando()) + `<div class="pros-pop-colonne${momenti.length === 1 ? ' una' : ''}${momenti.length === 3 ? ' tre' : ''}">${momenti.map(([ore, tit]) => {
    const {T, g} = richiamoPer(ore), ng = nomiGr(T);
    const tot = GRUPPI_RICHIAMO.reduce((n, k) => n + g[k].length, 0);
    return `<div class="pros-pop-col${ore === 0 ? ' adesso' : ''}">
      <h3>${tit} <span class="pros-quanti">${tot}</span><small>${esc(quandoTesto(T))} · ${esc(etichettaTurno(T.sel))}</small></h3>
      ${GRUPPI_RICHIAMO.map(k => `<div class="pros-pop-gr pros-g-${k}"><div class="gt">${esc(ng[k])} <span>${g[k].length}</span></div>
        ${g[k].length ? `<ul>${ordina(g[k]).map(p => { const t = turni[p.k] || {};
          return `<li><span class="q">${esc(p.qual)}</span> <b>${esc(p.cognome)}</b> <span class="t">${esc(NOME_TURNO(t.t || '') + (t.s || ''))}</span>${p.cell ? ' ' + htmlTel(p) : ''}</li>`; }).join('')}</ul>` : '<div class="vuoto">—</div>'}</div>`).join('')}
    </div>`; }).join('')}</div>
    <p class="pros-nota">Solo chi ha il corso scelto e un turno impostato; esclusi i non operativi del settore o del corso. Turni e salti si impostano in Prospetto specializzati → Gestione personale.</p>`;
}
function apriPopup() {
  if (!popup) {
    popup = document.createElement('div');
    popup.id = 'pros-popup'; popup.className = 'pros-pop'; popup.hidden = true;
    popup.innerHTML = `<div class="pros-pop-box" role="dialog" aria-label="Specializzati disponibili">
      <div class="pros-pop-testa">
        <div class="tit">Specializzati disponibili <span class="pros-pop-com"></span></div>
        <label>Corso <select id="pros-pop-corso"></select></label>
        <label class="pros-pop-quando">Quando <select id="pros-pop-quando">
          <option value="tutti">Adesso, 12 e 24 ore</option><option value="0">Adesso</option><option value="12">Tra 12 ore</option><option value="24">Tra 24 ore</option>
        </select></label>
        <button type="button" class="pros-pop-apri" title="Apre il Prospetto specializzati nel pannello sinistro e chiude questa finestra">📋 Apri Prospetto specializzati</button>
        <button type="button" class="pros-pop-x" title="Chiudi (Esc)">✕</button>
      </div>
      <div class="pros-pop-corpo"></div>
    </div>`;
    document.body.appendChild(popup);
    popup.addEventListener('click', e => {
      if (e.target.closest('.pros-pop-apri')) { apriSezione(); return; }
      if (e.target === popup || e.target.closest('.pros-pop-x')) chiudiPopup();
    });
    popup.querySelector('#pros-pop-quando').addEventListener('change', e => { popQuando = e.target.value; disegnaPopup(); });
    popup.querySelector('#pros-pop-corso').addEventListener('change', e => { f.corso = e.target.value; cella = null; salvaFiltri(); disegna(); disegnaPopup(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && popup && !popup.hidden) chiudiPopup(); });
  }
  popup.hidden = false;
  document.body.classList.add('pros-pop-aperto');
  if (carico.stato === 'vuoto' || carico.stato === 'err') carica(); else scaricaTurni();
  disegnaPopup();
}
// porta il Prospetto specializzati nel pannello sinistro (se non e' gia' aperto) sulla scheda Prospetto, col corso scelto
function apriSezione() {
  const sez = document.getElementById('prospetto-disponibilita');
  const sel = document.getElementById('select-pannello-sinistra');
  const giaAperta = sez && sez.closest('.pannello');
  if (!giaAperta && sel) {
    sel.value = 'prospetto-disponibilita';
    sel.dispatchEvent(new Event('change', {bubbles: true}));
  }
  f.scheda = 'prospetto'; salvaFiltri(); disegna();
  chiudiPopup();
  if (sez) setTimeout(() => sez.scrollIntoView({block: 'start'}), 200);
}
function chiudiPopup() { if (popup) popup.hidden = true; document.body.classList.remove('pros-pop-aperto'); }
document.addEventListener('click', e => {
  if (e.target.closest('#btn-specializzati')) { apriPopup(); return; }
  const v = e.target.closest('.pros-pop [data-vedi]');
  if (v) { apriNumero(v.dataset.vedi); disegnaPopup(); }
});

NS.Prospetto = {avvia, carica, scaricaTurni, apriPopup, _turno: turnoAlMomento, _dati: () => ({righe, turni, f, carico, coda, sync})};
/* ============================== COMANDI ABILITATI A SP ==============================
 * Un Comando senza password sul foglio (DB_Password_Comandi) non usa SP: per lui spariscono il tasto SP e la
 * voce "Prospetto specializzati" dai menu. Per una Direzione basta un suo Comando abilitato.
 * L'elenco (solo i nomi, mai le password) arriva dalla Web App e resta in memoria per l'uso senza rete;
 * se non si e' mai potuto leggere, non si nasconde niente.
 */
const LS_SP = 'fireops_sp_comandi';
let comandiSP = leggi(LS_SP, null);
const opzioniTolte = new Map();   // select -> {opt, prima}
function spAbilitato() {
  if (!Array.isArray(comandiSP)) return true;
  const a = window.FireOpsComandoAttivo;
  if (!a) return true;
  if (a.tipo === 'direzione') return (a.comandiDirezione || []).some(n => comandiSP.includes(normComando(n)));
  return comandiSP.includes(normComando(a.Comando));
}
function applicaAbilitazione() {
  const ok = spAbilitato();
  const btn = document.getElementById('btn-specializzati');
  if (btn) { btn.hidden = !ok; btn.style.display = ok ? '' : 'none'; }
  if (!ok && popup) chiudiPopup();
  document.querySelectorAll('select').forEach(sel => {
    const opt = sel.querySelector('option[value="prospetto-disponibilita"]');
    if (!ok && opt) {
      if (sel.value === 'prospetto-disponibilita') { sel.value = 'homepage'; sel.dispatchEvent(new Event('change', {bubbles: true})); }
      opzioniTolte.set(sel, {opt, prima: opt.nextSibling}); opt.remove();
    } else if (ok && !opt && opzioniTolte.has(sel)) {
      const t = opzioniTolte.get(sel); sel.insertBefore(t.opt, t.prima && t.prima.parentNode === sel ? t.prima : null); opzioniTolte.delete(sel);
    }
  });
}
async function scaricaComandiSP() {
  try {
    const j = await chiedi(WEBAPP + '?turniPersonale=&comandiSP=1&_=' + Date.now(), {cache: 'no-store'}, 15000);
    if (Array.isArray(j.comandi)) { comandiSP = j.comandi.map(normComando); scrivi(LS_SP, comandiSP); }
  } catch (e) { /* senza rete: vale l'ultimo elenco letto */ }
  applicaAbilitazione();
}
document.addEventListener('fireops:comando-attivo-cambiato', () => setTimeout(applicaAbilitazione, 0));
function avviaAbilitazione() { applicaAbilitazione(); scaricaComandiSP(); setTimeout(applicaAbilitazione, 1500); }
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', avviaAbilitazione); else avviaAbilitazione();

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', avvia); else avvia();
})();
