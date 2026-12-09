/* FireOps VVF - Rapporti di intervento (uso personale)
 *
 * Progetto Apps Script A PARTE, collegato al foglio Google "FireOps Rapporti" (NON quello della Web App
 * di Messaggistica/Locator/SAR: qui ci sono dati personali degli interventi).
 *
 * Cosa fa
 *  - Bot Telegram (webhook): tutto quello che mandi (testo, vocali, foto, video, documenti, posizioni,
 *    messaggi inoltrati) finisce nel rapporto ATTIVO. I vocali vengono trascritti.
 *  - Comandi: /nuovo [titolo], /elenco, /apri <n>, /attivo, /annulla, /compila, /chiudi, /aiuto
 *  - L'AI (Gemini, Groq o Mistral: il primo con la chiave che risponde) compila i campi della scheda STAT-RI.
 *  - La pagina rapporti.html del repo legge e salva i rapporti passando da qui, con la CHIAVE.
 *
 * Installazione (una volta sola)
 *  1) Crea un foglio Google vuoto "FireOps Rapporti" > Estensioni > Apps Script > incolla questo file.
 *  2) Impostazioni progetto (ingranaggio) > Proprieta' script, aggiungi:
 *       TG_TOKEN     token del bot dato da BotFather
 *       TG_CHAT_ID   il tuo ID Telegram (solo tu puoi usare il bot)
 *       CHIAVE       una password a scelta: la inserisci una volta nella pagina rapporti.html
 *       CLAUDE_KEY / GEMINI_KEY / GROQ_KEY / MISTRAL_KEY   almeno una (si provano in quest'ordine)
 *       Per trascrivere i vocali serve GROQ_KEY o GEMINI_KEY (Claude non ascolta l'audio).
 *     PULIZIA_GIORNI (di base 15): dopo quanti giorni dalla chiusura di un rapporto si cancellano i suoi file da Drive.
 *     TIENI_VOCALI = 1 per tenere su Drive anche l'audio dei vocali trascritti (di base si tiene solo se la trascrizione fallisce).
 *     ANONIMIZZA = 0 per mandare all'AI i testi senza togliere i dati personali (di base vengono tolti).
 *     Facoltative: CLAUDE_MODELLO, GEMINI_MODELLO, GROQ_MODELLO, MISTRAL_MODELLO, WHISPER_MODELLO.
 *  3) Esegui una volta la funzione setup() (menu in alto: scegli "setup", poi "Esegui", e autorizza).
 *  4) Distribuisci > Nuova distribuzione > Applicazione web: Esegui come "Me", Accesso "Chiunque".
 *     Copia l'URL .../exec e mettilo nella proprieta' script URL_WEBAPP.
 *  5) Esegui una volta collegaBot(): collega il bot a questo script. Scrivi /aiuto al bot per provare.
 *  Ogni volta che cambi il codice: Distribuisci > Gestisci distribuzioni > matita > Nuova versione
 *  (l'URL resta lo stesso).
 */

const RAP_FUSO_ = "Europe/Rome";
const RAP_F_RAPPORTI_ = "Rapporti";
const RAP_F_MATERIALE_ = "Materiale";
const RAP_BASE_ = ["ID", "Titolo", "Stato", "Creato", "Aggiornato"];
const RAP_MAT_ = ["IDMat", "Rapporto", "UpdateID", "Data", "Tipo", "Mittente", "DataOriginale", "Testo", "FileID", "FileURL", "Escluso"];

/* Voci della scheda STAT-RI web, nell'ordine della scheda. Per aggiungere una voce basta aggiungerla qui:
 * la colonna nel foglio si crea da sola (le colonne si cercano per nome, l'ordine nel foglio non conta).
 * tipo: "riga" = campo breve, "testo" = relazione (riscritto in modo forbito). */
const RAP_CAMPI_ = [
  // Dati generali
  {k: "numero", s: "Dati generali", l: "Numero scheda", t: "riga", h: "Numero della scheda / intervento"},
  {k: "data", s: "Dati generali", l: "Data intervento", t: "riga", h: "gg/mm/aaaa"},
  {k: "sede", s: "Dati generali", l: "Sede di servizio", t: "riga", h: "Es. Centrale (FO.1000)"},
  {k: "funzionario", s: "Dati generali", l: "Funzionario di guardia", t: "riga", h: "COGNOME NOME"},
  // Dati temporali
  {k: "oraChiamata", s: "Dati temporali", l: "Istante della chiamata", t: "riga", h: "gg/mm/aaaa hh:mm"},
  {k: "oraUscita", s: "Dati temporali", l: "Uscita dalla sede", t: "riga", h: "gg/mm/aaaa hh:mm (o: proveniente da altro intervento)"},
  {k: "oraArrivo", s: "Dati temporali", l: "Arrivo sul luogo", t: "riga", h: "gg/mm/aaaa hh:mm"},
  {k: "oraPartenza", s: "Dati temporali", l: "Partenza dal luogo", t: "riga", h: "gg/mm/aaaa hh:mm"},
  {k: "oraRientro", s: "Dati temporali", l: "Rientro in sede", t: "riga", h: "gg/mm/aaaa hh:mm (o: rediretto su altro intervento)"},
  // Codici
  {k: "codLuogo", s: "Codici intervento", l: "Luogo", t: "riga", h: "Es. Strade e/o piazze cittadine"},
  {k: "codTipologia", s: "Codici intervento", l: "Tipologia", t: "riga", h: "Es. Alberi pericolanti"},
  {k: "codSostanza", s: "Codici intervento", l: "Sostanza", t: "riga", h: "Es. Alberi"},
  {k: "codCausa", s: "Codici intervento", l: "Causa", t: "riga", h: "Es. Non potute accertare nell'immediatezza dell'evento"},
  // Localizzazione
  {k: "comune", s: "Dati localizzazione", l: "Comune", t: "riga", h: "Es. BAGNO DI ROMAGNA (FC)"},
  {k: "indirizzo", s: "Dati localizzazione", l: "Indirizzo", t: "riga", h: "Via / strada"},
  {k: "civico", s: "Dati localizzazione", l: "Numero civico", t: "riga", h: ""},
  {k: "km", s: "Dati localizzazione", l: "Chilometro", t: "riga", h: ""},
  {k: "ubicazione", s: "Dati localizzazione", l: "Palazzina / Scala / Piano / Interno", t: "riga", h: ""},
  {k: "proprietario", s: "Dati localizzazione", l: "Propr./Titol./Rag. Soc.", t: "riga", h: ""},
  {k: "richiedente", s: "Dati localizzazione", l: "Richiedente", t: "riga", h: "COGNOME NOME (qualifica/ente)"},
  {k: "telefono1", s: "Dati localizzazione", l: "Recapito telefonico 1", t: "riga", h: ""},
  {k: "telefono2", s: "Dati localizzazione", l: "Recapito telefonico 2", t: "riga", h: ""},
  // Enti, personale, mezzi
  {k: "enti", s: "Enti intervenuti", l: "Enti intervenuti", t: "riga", h: "Polizia di Stato, Polizia Locale, Carabinieri, ASL/118, ..."},
  {k: "ros", s: "Personale partecipante", l: "R.O.S.", t: "riga", h: "COGNOME NOME"},
  {k: "capoPartenza", s: "Personale partecipante", l: "Capo partenza", t: "riga", h: "COGNOME NOME"},
  {k: "autisti", s: "Personale partecipante", l: "Autisti", t: "riga", h: "COGNOME NOME, ..."},
  {k: "altroPersonale", s: "Personale partecipante", l: "Altro personale", t: "riga", h: "COGNOME NOME, ..."},
  {k: "funzionari", s: "Personale partecipante", l: "Funzionari", t: "riga", h: "COGNOME NOME"},
  {k: "mezzi", s: "Automezzi", l: "Automezzi utilizzati dalla squadra", t: "riga", h: "Sigla e targa, es. APS 24034"},
  // Voci SI/NO della scheda
  {k: "infortuniPersonale", s: "Voci SI/NO", l: "Infortuni o decessi tra il personale", t: "riga", h: "NO / SI e chi"},
  {k: "evacuazioni", s: "Voci SI/NO", l: "Evacuazioni / allontanamenti persone", t: "riga", h: "NO / SI: quante, precauzionale o no"},
  {k: "danniCivili", s: "Voci SI/NO", l: "Infortuni o decessi tra i civili", t: "riga", h: "NO / SI"},
  {k: "anzianiDisabili", s: "Voci SI/NO", l: "Persone anziane e/o disabili coinvolte", t: "riga", h: "NO / SI"},
  {k: "prevenzione", s: "Voci SI/NO", l: "Prevenzione incendi (attività soggetta / segnalazione)", t: "riga", h: "NO / SI"},
  {k: "viabilita", s: "Voci SI/NO", l: "Viabilità e trasporti (chiusura strade, autostrade, ferrovie)", t: "riga", h: "NO / SI: quale e per quanto"},
  {k: "mezziAerei", s: "Voci SI/NO", l: "Interventi mezzi aerei", t: "riga", h: "NO / COAU / regionali / elicottero VVF"},
  {k: "schedeSpecialistiche", s: "Voci SI/NO", l: "Schede specialistiche", t: "riga", h: "SAF, Sommozzatori, TAS, SAPR, ..."},
  // Relazione di intervento
  {k: "situazioneArrivo", s: "Relazione di intervento", l: "Informazioni e situazione all'arrivo sul posto", t: "testo",
    h: "Si descriva la situazione rilevata all'arrivo sul posto e si riportino tutte le informazioni acquisite"},
  {k: "siProvvedevaA", s: "Relazione di intervento", l: "In considerazione di quanto sopra si provvedeva a", t: "testo",
    h: "Si descrivano le azioni intraprese per la risoluzione dell'intervento"},
  {k: "risultati", s: "Relazione di intervento", l: "Risultati ottenuti", t: "testo",
    h: "Elencare tutti i risultati ottenuti durante l'intervento"},
  {k: "danni", s: "Relazione di intervento", l: "Danni a persone, beni, risorse ambientali o naturali", t: "testo",
    h: "Si descrivano i danni occorsi a persone, beni, risorse ambientali e/o naturali"},
  {k: "personeInfortunate", s: "Relazione di intervento", l: "Persone infortunate e/o decedute", t: "testo",
    h: "Si riportino i dati delle persone infortunate e/o decedute"},
  {k: "causa", s: "Relazione di intervento", l: "Presumibile causa del sinistro", t: "testo",
    h: "Si precisino quali sono le cause presumibili che hanno determinato l'evento incidentale"},
  {k: "provvedimentiTutela", s: "Relazione di intervento", l: "Provvedimenti di tutela adottati", t: "testo",
    h: "Si riepiloghino i provvedimenti adottati a tutela della pubblica e privata incolumità"},
  {k: "attivitaPG", s: "Relazione di intervento", l: "Attività di Polizia Giudiziaria", t: "testo",
    h: "Si evidenzino tutti gli adempimenti di polizia giudiziaria messi in atto"},
  {k: "informativaAG", s: "Relazione di intervento", l: "Inviata informativa all'Autorità Giudiziaria", t: "riga", h: "NO / SI"},
  // Ultime sezioni
  {k: "personeIdentificate", s: "Persone identificate", l: "Persone identificate", t: "testo",
    h: "Nominativo, data e luogo di nascita, residenza, documento, ruolo (proprietario, conducente, testimone...)"},
  {k: "segnalazione", s: "Segnalazione d'intervento", l: "Segnalazione d'intervento", t: "testo",
    h: "Segnalazioni da inoltrare (Comune, Ufficio Tecnico, Prevenzione Incendi, ...) e motivo"},
  {k: "allegati", s: "Allegati", l: "Allegati", t: "testo", h: "Elenco di foto e documenti da allegare"}
];

const RAP_QUALIFICHE_ = "VF, VE, VESC (vigile del fuoco esperto scatto convenzionale), VC, CS, CSE, CR, IA (ispettore antincendi), D (direttore)";

/* ============================== proprieta' e fogli ============================== */

function rapProp_(n) {
  try { return String(PropertiesService.getScriptProperties().getProperty(n) || "").trim(); } catch (e) { return ""; }
}
function rapSetProp_(n, v) { PropertiesService.getScriptProperties().setProperty(n, String(v)); }

function rapSS_() {
  const id = rapProp_("FOGLIO_ID");
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

// foglio con intestazioni: aggiunge le colonne che mancano (cosi' le voci nuove si aggiungono da sole)
function rapFoglio_(nome, colonne) {
  const ss = rapSS_();
  let sh = ss.getSheetByName(nome);
  if (!sh) { sh = ss.insertSheet(nome); sh.appendRow(colonne); sh.setFrozenRows(1); return sh; }
  const lc = Math.max(1, sh.getLastColumn());
  const testa = sh.getRange(1, 1, 1, lc).getValues()[0].map(String);
  const mancano = colonne.filter(c => testa.indexOf(c) < 0);
  if (mancano.length) sh.getRange(1, testa.filter(String).length + 1, 1, mancano.length).setValues([mancano]);
  return sh;
}
function rapTesta_(sh) {
  return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
}
function rapColonneRapporti_() { return RAP_BASE_.concat(RAP_CAMPI_.map(c => c.k)); }

function rapOra_() { return Utilities.formatDate(new Date(), RAP_FUSO_, "dd/MM/yyyy HH:mm:ss"); }
function rapData_(sec) { return Utilities.formatDate(new Date(sec * 1000), RAP_FUSO_, "dd/MM/yyyy HH:mm"); }

/* ============================== installazione ============================== */

function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss) rapSetProp_("FOGLIO_ID", ss.getId());
  rapFoglio_(RAP_F_RAPPORTI_, rapColonneRapporti_());
  rapFoglio_(RAP_F_MATERIALE_, RAP_MAT_);
  const vuoto = rapSS_().getSheetByName("Foglio1") || rapSS_().getSheetByName("Sheet1");
  if (vuoto && vuoto.getLastRow() === 0 && rapSS_().getSheets().length > 1) rapSS_().deleteSheet(vuoto);
  rapCartella_();
  // pulizia notturna di Drive (rapporti chiusi da piu' di PULIZIA_GIORNI giorni)
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === "pulisciDrive"))
    ScriptApp.newTrigger("pulisciDrive").timeBased().everyDays(1).atHour(3).create();
  if (!rapProp_("TG_SEGRETO")) rapSetProp_("TG_SEGRETO", Utilities.getUuid().replace(/-/g, ""));
  const manca = ["TG_TOKEN", "TG_CHAT_ID", "CHIAVE"].filter(p => !rapProp_(p));
  if (!rapProp_("CLAUDE_KEY") && !rapProp_("GEMINI_KEY") && !rapProp_("GROQ_KEY") && !rapProp_("MISTRAL_KEY")) manca.push("CLAUDE_KEY o GEMINI_KEY o GROQ_KEY o MISTRAL_KEY");
  Logger.log(manca.length ? "Fatto. Mancano ancora le proprieta' script: " + manca.join(", ") : "Fatto: tutto pronto.");
}

// collega il bot a questa Web App (serve URL_WEBAPP). Il parametro tg segreto evita messaggi falsi.
function collegaBot() {
  const url = rapProp_("URL_WEBAPP") || ScriptApp.getService().getUrl();
  if (!url) throw new Error("Manca URL_WEBAPP nelle proprieta' script");
  if (!rapProp_("TG_SEGRETO")) rapSetProp_("TG_SEGRETO", Utilities.getUuid().replace(/-/g, ""));
  const r = rapTg_("setWebhook", {url: url + "?tg=" + rapProp_("TG_SEGRETO"), allowed_updates: ["message"], drop_pending_updates: true});
  rapTg_("setMyCommands", {commands: [
    {command: "nuovo", description: "Apre un nuovo rapporto (es. /nuovo Albero via Battisti)"},
    {command: "attivo", description: "Rapporto su cui sto scrivendo"},
    {command: "elenco", description: "Ultimi rapporti"},
    {command: "apri", description: "Torna su un rapporto (es. /apri 3)"},
    {command: "annulla", description: "Toglie l'ultimo messaggio aggiunto"},
    {command: "compila", description: "L'AI compila la scheda"},
    {command: "chiudi", description: "Chiude il rapporto attivo"},
    {command: "aiuto", description: "Come funziona"}
  ]});
  Logger.log(JSON.stringify(r));
  Logger.log(JSON.stringify(rapTg_("getWebhookInfo", {})));
}

function scollegaBot() { Logger.log(JSON.stringify(rapTg_("deleteWebhook", {}))); }

function rapCartella_() {
  const id = rapProp_("CARTELLA_ID");
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* cancellata: se ne crea un'altra */ } }
  const c = DriveApp.createFolder("FireOps Rapporti - allegati");
  rapSetProp_("CARTELLA_ID", c.getId());
  return c;
}
function rapCartellaRapporto_(idRap) {
  const padre = rapCartella_();
  const it = padre.getFoldersByName(idRap);
  return it.hasNext() ? it.next() : padre.createFolder(idRap);
}

/* ============================== rapporti ============================== */

function rapLeggiTutti_() {
  const sh = rapFoglio_(RAP_F_RAPPORTI_, rapColonneRapporti_());
  const n = sh.getLastRow();
  if (n < 2) return [];
  const testa = rapTesta_(sh);
  return sh.getRange(2, 1, n - 1, testa.length).getDisplayValues().map((r, i) => {
    const o = {_riga: i + 2};
    testa.forEach((h, j) => { if (h) o[h] = r[j]; });
    return o;
  }).filter(o => o.ID);
}

function rapTrova_(idOnum) {
  const tutti = rapLeggiTutti_();
  const s = String(idOnum || "").trim().toUpperCase();
  if (!s) return null;
  let r = tutti.find(o => o.ID.toUpperCase() === s);
  if (!r && /^\d+$/.test(s)) {
    // solo il numero: il piu' recente che finisce con quel progressivo
    r = tutti.slice().reverse().find(o => Number(o.ID.split("-").pop()) === Number(s));
  }
  return r || null;
}

function rapNuovo_(titolo) {
  const sh = rapFoglio_(RAP_F_RAPPORTI_, rapColonneRapporti_());
  const anno = Utilities.formatDate(new Date(), RAP_FUSO_, "yyyy");
  const nAnno = rapLeggiTutti_().filter(o => o.ID.indexOf("R-" + anno + "-") === 0)
    .reduce((m, o) => Math.max(m, Number(o.ID.split("-").pop()) || 0), 0);
  const id = "R-" + anno + "-" + ("00" + (nAnno + 1)).slice(-3);
  const testa = rapTesta_(sh);
  const riga = testa.map(h => ({ID: id, Titolo: titolo || "", Stato: "aperto", Creato: rapOra_(), Aggiornato: rapOra_()}[h] || ""));
  sh.getRange(sh.getLastRow() + 1, 1, 1, testa.length).setNumberFormat("@").setValues([riga]);
  rapSetProp_("ATTIVO", id);
  return id;
}

function rapAggiorna_(id, valori) {
  const sh = rapFoglio_(RAP_F_RAPPORTI_, rapColonneRapporti_());
  const r = rapTrova_(id);
  if (!r) throw new Error("Rapporto " + id + " non trovato");
  const testa = rapTesta_(sh);
  const consentite = ["Titolo", "Stato"].concat(RAP_CAMPI_.map(c => c.k));
  Object.keys(valori).forEach(k => {
    if (consentite.indexOf(k) < 0) return;
    const j = testa.indexOf(k);
    if (j >= 0) sh.getRange(r._riga, j + 1).setNumberFormat("@").setValue(String(valori[k] == null ? "" : valori[k]));
  });
  const ja = testa.indexOf("Aggiornato");
  if (ja >= 0) sh.getRange(r._riga, ja + 1).setValue(rapOra_());
}

function rapMateriale_(id, ancheEsclusi) {
  const sh = rapFoglio_(RAP_F_MATERIALE_, RAP_MAT_);
  const n = sh.getLastRow();
  if (n < 2) return [];
  const testa = rapTesta_(sh);
  return sh.getRange(2, 1, n - 1, testa.length).getDisplayValues().map((r, i) => {
    const o = {_riga: i + 2};
    testa.forEach((h, j) => { if (h) o[h] = r[j]; });
    return o;
  }).filter(o => o.Rapporto === id && (ancheEsclusi || o.Escluso !== "1"));
}

function rapAggiungiMateriale_(m) {
  const sh = rapFoglio_(RAP_F_MATERIALE_, RAP_MAT_);
  const testa = rapTesta_(sh);
  m.IDMat = m.IDMat || Utilities.getUuid().slice(0, 8);
  m.Data = m.Data || rapOra_();
  const riga = testa.map(h => m[h] == null ? "" : String(m[h]));
  sh.getRange(sh.getLastRow() + 1, 1, 1, testa.length).setNumberFormat("@").setValues([riga]);
  rapAggiorna_(m.Rapporto, {});
  return m.IDMat;
}

function rapSegnaMateriale_(idMat, escluso) {
  const sh = rapFoglio_(RAP_F_MATERIALE_, RAP_MAT_);
  const testa = rapTesta_(sh);
  const n = sh.getLastRow();
  if (n < 2) return;
  const ids = sh.getRange(2, 1, n - 1, 1).getValues().map(r => String(r[0]));
  const i = ids.indexOf(String(idMat));
  if (i < 0) throw new Error("Elemento non trovato");
  sh.getRange(i + 2, testa.indexOf("Escluso") + 1).setValue(escluso ? "1" : "");
}


// cancella DEFINITIVAMENTE un file o una cartella di Drive (il cestino occupa spazio anche lui).
// Se non riesce, lo mette almeno nel cestino.
function rapCancellaDrive_(id) {
  if (!id) return;
  const r = UrlFetchApp.fetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(id) + "?supportsAllDrives=true", {
    method: "delete", headers: {Authorization: "Bearer " + ScriptApp.getOAuthToken()}, muteHttpExceptions: true
  });
  if (r.getResponseCode() === 204 || r.getResponseCode() === 404) return;
  console.log("Drive delete " + r.getResponseCode() + ": " + r.getContentText().slice(0, 200));
  try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { try { DriveApp.getFolderById(id).setTrashed(true); } catch (x) {} }
}

// toglie i file di un rapporto (foto, video, documenti, vocali) lasciando testi e trascrizioni
function rapSvuotaAllegati_(idRap) {
  const sh = rapFoglio_(RAP_F_MATERIALE_, RAP_MAT_);
  const testa = rapTesta_(sh);
  const n = sh.getLastRow();
  let tolti = 0;
  if (n > 1) {
    const cR = testa.indexOf("Rapporto"), cF = testa.indexOf("FileID"), cU = testa.indexOf("FileURL"), cT = testa.indexOf("Testo");
    const v = sh.getRange(2, 1, n - 1, testa.length).getValues();
    v.forEach((r, i) => {
      if (String(r[cR]) !== idRap || !r[cF]) return;
      rapCancellaDrive_(String(r[cF]));
      sh.getRange(i + 2, cF + 1).setValue("");
      sh.getRange(i + 2, cU + 1).setValue("");
      sh.getRange(i + 2, cT + 1).setNumberFormat("@").setValue(String(r[cT] || "") + (r[cT] ? " " : "") + "(file eliminato)");
      tolti++;
    });
  }
  try { const it = rapCartella_().getFoldersByName(idRap); while (it.hasNext()) rapCancellaDrive_(it.next().getId()); } catch (e) {}
  return tolti;
}

// ogni notte: i rapporti CHIUSI da piu' di PULIZIA_GIORNI giorni (di base 15) perdono i file su Drive.
// Testi, trascrizioni e campi della scheda restano nel foglio.
function pulisciDrive() {
  const giorni = Number(rapProp_("PULIZIA_GIORNI") || 15);
  const limite = Date.now() - giorni * 86400000;
  const lock = LockService.getScriptLock();
  lock.waitLock(60000);
  try {
    rapLeggiTutti_().forEach(r => {
      if (r.Stato !== "chiuso") return;
      const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(r.Aggiornato || "");
      const quando = m ? new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])).getTime() : 0;
      if (quando && quando < limite) {
        const n = rapSvuotaAllegati_(r.ID);
        if (n) console.log(r.ID + ": eliminati " + n + " file");
      }
    });
  } finally { lock.releaseLock(); }
}

// elimina un elemento del materiale (e il suo file su Drive, definitivamente)
function rapEliminaMateriale_(idMat) {
  const sh = rapFoglio_(RAP_F_MATERIALE_, RAP_MAT_);
  const testa = rapTesta_(sh);
  const n = sh.getLastRow();
  if (n < 2) throw new Error("Elemento non trovato");
  const righe = sh.getRange(2, 1, n - 1, testa.length).getValues();
  const i = righe.findIndex(r => String(r[0]) === String(idMat));
  if (i < 0) throw new Error("Elemento non trovato");
  const fileId = String(righe[i][testa.indexOf("FileID")] || "");
  if (fileId) rapCancellaDrive_(fileId);
  sh.deleteRow(i + 2);
}

// elimina un rapporto intero: riga, materiale e file su Drive (definitivamente)
function rapEliminaRapporto_(id) {
  const r = rapTrova_(id);
  if (!r) throw new Error("Rapporto non trovato");
  rapSvuotaAllegati_(r.ID);
  const sh = rapFoglio_(RAP_F_MATERIALE_, RAP_MAT_);
  const n = sh.getLastRow();
  if (n > 1) {
    const col = rapTesta_(sh).indexOf("Rapporto");
    const v = sh.getRange(2, col + 1, n - 1, 1).getValues();
    for (let i = v.length - 1; i >= 0; i--) if (String(v[i][0]) === r.ID) sh.deleteRow(i + 2);
  }
  rapFoglio_(RAP_F_RAPPORTI_, rapColonneRapporti_()).deleteRow(r._riga);
  if (rapProp_("ATTIVO") === r.ID) rapSetProp_("ATTIVO", "");
}


/* ============================== scheda intervento inoltrata ==============================
 * Il messaggio della scheda (Intervento / Numero / Squadra / Capo partenza / Richiedente / Tipologia /
 * Note / Coordinate / Indirizzo) apre da solo un rapporto con i campi gia' compilati, senza AI.
 * Se esiste gia' un rapporto con lo stesso numero e anno, si torna su quello. */
function rapLeggiScheda_(t) {
  t = String(t || "").replace(/`/g, "").replace(/\r/g, "");
  if (!/Numero:\s*\d+/i.test(t) || !/(Richiedente|Tipologia intervento|Capo partenza)/i.test(t)) return null;
  const righe = t.split("\n").map(x => x.trim());
  const dopo = (titolo, fino) => {   // righe sotto un'intestazione, fino alla successiva
    const i = righe.findIndex(x => new RegExp("^" + titolo + "\\b", "i").test(x));
    if (i < 0) return [];
    const out = [];
    for (let j = i + 1; j < righe.length; j++) {
      if (fino.test(righe[j])) break;
      if (righe[j]) out.push(righe[j]);
    }
    return out;
  };
  const INTEST = /^(Intervento|Richiedente|Tipologia intervento|Note|Coordinate|Indirizzo|Telefono:|Squadra:|Capo partenza:|Numero:)/i;
  const o = {};
  let m = /Numero:\s*(\d+)(?:\s*del\s*(\d{1,2}\/\d{1,2}\/\d{4})(?:\s+(\d{1,2}[:.]\d{2}))?)?/i.exec(t);
  if (m) { o.numero = m[1]; o.data = m[2] || ""; o.ora = (m[3] || "").replace(".", ":"); }
  if ((m = /Squadra:\s*(.+)/i.exec(t))) o.squadra = m[1].trim();
  if ((m = /Capo partenza:\s*(.+)/i.exec(t))) o.capoPartenza = m[1].trim();
  if ((m = /Telefono:\s*([+\d][\d\s./-]{5,})/i.exec(t))) o.telefono = m[1].trim();
  const ric = dopo("Richiedente", INTEST);
  if (ric.length) o.richiedente = ric[0];
  const tip = dopo("Tipologia intervento", INTEST);
  if (tip.length) o.tipologia = tip[0];
  o.note = dopo("Note", /^(Coordinate|Indirizzo)/i).join("\n");
  if ((m = /Lat\.?\s*=\s*(-?\d+[.,]\d+)\s*Long\.?\s*=\s*(-?\d+[.,]\d+)/i.exec(t))) { o.lat = m[1].replace(",", "."); o.lon = m[2].replace(",", "."); }
  const ind = dopo("Indirizzo", /^(Coordinate|Note|Richiedente|Tipologia)/i);
  if (ind.length) {
    const a = ind[0].replace(/^[_\s]+/, "");
    const c = /^(.*?),\s*([\dA-Za-z\/]+)\s*$/.exec(a);
    o.indirizzo = c ? c[1].trim() : a;
    o.civico = c ? c[2] : "";
    if (ind[1]) {
      const cm = /^(\d{5})?\s*(.+?)\s+([A-Z]{2})$/.exec(ind[1].replace(/^[_\s]+/, ""));
      o.comune = cm ? cm[2] + " (" + cm[3] + ")" : ind[1];
    }
  }
  return o;
}

function rapApriDaScheda_(chat, sc, testoOriginale, mat) {
  const anno = (sc.data || "").split("/")[2] || "";
  let r = rapLeggiTutti_().find(x => sc.numero && x.numero === sc.numero && (!anno || (x.data || "").split("/")[2] === anno));
  let nuovo = false;
  if (!r) {
    const titolo = [sc.tipologia, (sc.indirizzo || "").split("-")[0].replace(/^_/, ""), sc.comune].filter(Boolean).join(" - ");
    rapNuovo_(titolo);
    r = rapTrova_(rapProp_("ATTIVO"));
    nuovo = true;
  } else rapSetProp_("ATTIVO", r.ID);
  const v = {
    numero: sc.numero, data: sc.data, oraChiamata: sc.data && sc.ora ? sc.data + " " + sc.ora : "",
    capoPartenza: sc.capoPartenza, richiedente: sc.richiedente, telefono1: sc.telefono, codTipologia: sc.tipologia,
    indirizzo: sc.indirizzo, civico: sc.civico, comune: sc.comune
  };
  // i campi gia' scritti a mano non si toccano
  Object.keys(v).forEach(k => { if (!v[k] || (r[k] || "").trim()) delete v[k]; });
  rapAggiorna_(r.ID, v);
  rapAggiungiMateriale_(Object.assign({}, mat, {Rapporto: r.ID, Tipo: "scheda intervento" + (mat.Mittente ? " inoltrato" : ""), Testo: testoOriginale +
    (sc.lat ? "\nPosizione: " + sc.lat + ", " + sc.lon : "")}));
  rapScrivi_(chat, (nuovo ? "📂 Aperto " : "▶️ Torno su ") + r.ID + " — intervento n. " + sc.numero + (sc.data ? " del " + sc.data : "") + "\n" +
    (Object.keys(v).length ? "Compilati: " + Object.keys(v).map(k => (RAP_CAMPI_.find(c => c.k === k) || {}).l || k).join(", ") : "Campi gia' compilati, non li ho toccati") +
    (sc.squadra ? "\nSquadra: " + sc.squadra : "") + "\nOra mandami il resto (vocali, foto, messaggi).");
}

/* ============================== Telegram ============================== */

function rapTg_(metodo, dati) {
  const tok = rapProp_("TG_TOKEN");
  if (!tok) throw new Error("Manca TG_TOKEN");
  const r = UrlFetchApp.fetch("https://api.telegram.org/bot" + tok + "/" + metodo, {
    method: "post", contentType: "application/json", payload: JSON.stringify(dati), muteHttpExceptions: true
  });
  let d;
  try { d = JSON.parse(r.getContentText()); } catch (e) { d = {ok: false, description: r.getContentText().slice(0, 200)}; }
  if (!d.ok) console.log("Telegram " + metodo + " errore: " + (d.description || r.getResponseCode()));
  return d;
}

function rapScrivi_(chat, testo) {
  // i messaggi lunghi si spezzano (limite Telegram 4096)
  for (let i = 0; i < testo.length; i += 3900) {
    rapTg_("sendMessage", {chat_id: chat, text: testo.slice(i, i + 3900), disable_web_page_preview: true});
  }
}

// modalita' diagnosi (/diagnosi): per 15 minuti ogni passaggio viene scritto anche in chat
let RAP_DIAG_CHAT_ = "";
function rapPasso_(t) {
  console.log(t);
  if (RAP_DIAG_CHAT_) try { rapTg_("sendMessage", {chat_id: RAP_DIAG_CHAT_, text: "🔧 " + String(t).slice(0, 3500)}); } catch (e) {}
}

function rapDiagnosi_(chat) {
  RAP_DIAG_CHAT_ = chat;
  CacheService.getScriptCache().put("diag", "1", 900);
  const ok = x => "✅ " + x, ko = x => "❌ " + x;
  const r = [];
  ["TG_TOKEN", "TG_CHAT_ID", "CHIAVE", "URL_WEBAPP", "TG_SEGRETO", "FOGLIO_ID", "CARTELLA_ID"].forEach(n => r.push(rapProp_(n) ? ok(n) : ko(n + " manca")));
  ["CLAUDE_KEY", "GEMINI_KEY", "GROQ_KEY", "MISTRAL_KEY"].forEach(n => { if (rapProp_(n)) r.push(ok(n + " (" + rapProp_(n).length + " caratteri)")); });
  try { const me = rapTg_("getMe", {}); r.push(me.ok ? ok("bot @" + me.result.username) : ko("getMe: " + me.description)); } catch (e) { r.push(ko("Telegram: " + e.message)); }
  try { const f = rapCartella_().createFile(Utilities.newBlob("prova", "text/plain", "prova.txt")); f.setTrashed(true); r.push(ok("Drive: scrittura")); } catch (e) { r.push(ko("Drive: " + e.message)); }
  try { rapSS_().getName(); r.push(ok("Foglio")); } catch (e) { r.push(ko("Foglio: " + e.message)); }
  if (rapProp_("GEMINI_KEY")) {
    try { const t = rapGeminiConRiserva_(rapProp_("GEMINI_KEY"), [{text: "Rispondi solo: OK"}], false); r.push(ok("Gemini risponde: " + t.trim().slice(0, 40))); }
    catch (e) { r.push(ko("Gemini: " + e.message)); }
  }
  rapScrivi_(chat, "🔧 Diagnosi\n" + r.join("\n") + "\n\nPer 15 minuti scrivo qui ogni passaggio: ora mandami un vocale breve.");
}

function rapScaricaTg_(fileId) {
  const f = rapTg_("getFile", {file_id: fileId});
  if (!f.ok) throw new Error("File non scaricabile (oltre 20 MB?)");
  const r = UrlFetchApp.fetch("https://api.telegram.org/file/bot" + rapProp_("TG_TOKEN") + "/" + f.result.file_path, {muteHttpExceptions: true});
  if (r.getResponseCode() !== 200) throw new Error("Download non riuscito");
  return {blob: r.getBlob(), percorso: f.result.file_path};
}

function rapSalvaFile_(idRap, blob, nome) {
  blob.setName(nome);
  const f = rapCartellaRapporto_(idRap).createFile(blob);
  return {id: f.getId(), url: f.getUrl()};
}

const RAP_AIUTO_ = [
  "📝 FireOps Rapporti di intervento",
  "",
  "Tutto quello che mi mandi finisce nel rapporto attivo: testi, vocali (li trascrivo), foto, video, documenti, posizioni e messaggi inoltrati da altre chat.",
  "",
  "/nuovo titolo — apre un rapporto nuovo",
  "/attivo — dice su quale rapporto sto scrivendo",
  "/elenco — ultimi rapporti",
  "/apri 3 — torna sul rapporto n. 3",
  "/annulla — toglie l'ultimo messaggio aggiunto",
  "/compila — l'AI compila la scheda STAT-RI",
  "/chiudi — chiude il rapporto attivo",
  "",
  "Poi apri la pagina Rapporti di FireOps per rivedere i campi e copiarli in STAT-RI."
].join("\n");

function rapGestisciMessaggio_(m) {
  const chat = String(m.chat && m.chat.id);
  const io = rapProp_("TG_CHAT_ID");
  if (!io) { rapScrivi_(chat, "Il tuo ID Telegram e' " + chat + ". Mettilo nella proprieta' script TG_CHAT_ID."); return; }
  if (chat !== io) { console.log("messaggio da " + chat + " ignorato (TG_CHAT_ID = " + io + ")"); return; }   // il bot risponde solo a te

  if (CacheService.getScriptCache().get("diag")) RAP_DIAG_CHAT_ = chat;
  const testo = String(m.text || "");
  if (testo.charAt(0) === "/") { rapComando_(chat, testo); return; }

  // scheda dell'intervento inoltrata: apre (o riprende) il rapporto con i campi compilati
  const scheda = rapLeggiScheda_(testo || m.caption);
  if (scheda) {
    const mat0 = {UpdateID: m.message_id};
    const fo0 = m.forward_origin;
    if (fo0) {
      const u0 = fo0.sender_user;
      mat0.Mittente = u0 ? [u0.first_name, u0.last_name].filter(Boolean).join(" ") : fo0.sender_user_name || (fo0.chat && fo0.chat.title) || (fo0.sender_chat && fo0.sender_chat.title) || "inoltrato";
      if (fo0.date) mat0.DataOriginale = rapData_(fo0.date);
    }
    rapApriDaScheda_(chat, scheda, testo || m.caption, mat0);
    return;
  }

  let id = rapProp_("ATTIVO");
  if (!id || !rapTrova_(id)) {
    id = rapNuovo_("");
    rapScrivi_(chat, "📂 Nessun rapporto aperto: ho aperto " + id + ". Con /nuovo titolo puoi aprirne uno con il nome.");
  }

  const mat = {Rapporto: id, UpdateID: m.message_id};
  // messaggio inoltrato: chi l'ha scritto e quando
  const fo = m.forward_origin;
  if (fo) {
    const u = fo.sender_user;
    mat.Mittente = u ? [u.first_name, u.last_name].filter(Boolean).join(" ") + (u.username ? " (@" + u.username + ")" : "")
      : fo.sender_user_name || (fo.chat && fo.chat.title) || (fo.sender_chat && fo.sender_chat.title) || "inoltrato";
    if (fo.date) mat.DataOriginale = rapData_(fo.date);
  } else if (m.forward_date) {
    const u = m.forward_from;
    mat.Mittente = u ? [u.first_name, u.last_name].filter(Boolean).join(" ") : m.forward_sender_name || (m.forward_from_chat && m.forward_from_chat.title) || "inoltrato";
    mat.DataOriginale = rapData_(m.forward_date);
  }

  let risposta = "";
  try {
    if (m.voice || m.audio || m.video_note) {
      const v = m.voice || m.audio || m.video_note;
      rapPasso_("vocale: scarico " + v.file_id + " (" + (v.mime_type || "?") + ", " + (v.file_size || "?") + " byte)");
      const d = rapScaricaTg_(v.file_id);
      rapPasso_("vocale: scaricato " + d.percorso + " (" + d.blob.getBytes().length + " byte), trascrivo con " + (rapProp_("GROQ_KEY") ? "Groq" : "Gemini"));
      const est = (d.percorso.split(".").pop() || "ogg").toLowerCase();
      let tr = "";
      try { tr = rapTrascrivi_(d.blob, m.video_note ? "video/mp4" : (v.mime_type || "audio/ogg")); } catch (e) { tr = ""; risposta = "⚠️ Trascrizione non riuscita: " + e.message; rapPasso_("trascrizione: " + e.message); }
      rapPasso_("vocale: trascritto " + tr.length + " caratteri");
      if (!tr && !risposta) risposta = "⚠️ Trascrizione vuota (audio non capito?)";
      // l'audio si tiene su Drive solo se la trascrizione non e' riuscita (o con TIENI_VOCALI = 1): risparmia spazio
      let salvato = {id: "", url: ""};
      if (!tr || rapProp_("TIENI_VOCALI") === "1") salvato = rapSalvaFile_(id, d.blob, (m.video_note ? "videonota_" : "vocale_") + m.message_id + "." + est);
      Object.assign(mat, {Tipo: m.video_note ? "videonota" : "vocale", Testo: tr, FileID: salvato.id, FileURL: salvato.url});
      if (tr) risposta = "🎙️ Trascritto: «" + (tr.length > 600 ? tr.slice(0, 600) + "…" : tr) + "»";
    } else if (m.photo) {
      const p = m.photo[m.photo.length - 1];
      const d = rapScaricaTg_(p.file_id);
      const s = rapSalvaFile_(id, d.blob, "foto_" + m.message_id + ".jpg");
      Object.assign(mat, {Tipo: "foto", Testo: m.caption || "", FileID: s.id, FileURL: s.url});
      risposta = "📷 Foto salvata";
    } else if (m.video || m.document || m.animation) {
      const f = m.video || m.document || m.animation;
      const d = rapScaricaTg_(f.file_id);
      const nome = f.file_name || ((m.video ? "video_" : "file_") + m.message_id + "." + (d.percorso.split(".").pop() || "bin"));
      const s = rapSalvaFile_(id, d.blob, nome);
      Object.assign(mat, {Tipo: m.video ? "video" : "documento", Testo: m.caption || nome, FileID: s.id, FileURL: s.url});
      risposta = m.video ? "🎬 Video salvato" : "📎 Documento salvato";
    } else if (m.location) {
      const l = m.location;
      Object.assign(mat, {Tipo: "posizione", Testo: "Posizione: " + l.latitude.toFixed(6) + ", " + l.longitude.toFixed(6) +
        (m.venue ? " — " + m.venue.title + ", " + m.venue.address : "")});
      risposta = "📍 Posizione salvata";
    } else if (m.contact) {
      const c = m.contact;
      Object.assign(mat, {Tipo: "contatto", Testo: "Contatto: " + [c.first_name, c.last_name].filter(Boolean).join(" ") + " " + (c.phone_number || "")});
      risposta = "👤 Contatto salvato";
    } else if (testo || m.caption) {
      Object.assign(mat, {Tipo: "testo", Testo: testo || m.caption});
      risposta = "✅ Aggiunto";
    } else {
      rapScrivi_(chat, "Questo tipo di messaggio non lo so salvare.");
      return;
    }
  } catch (e) {
    rapPasso_("errore: " + e.message + "\n" + e.stack);
    rapScrivi_(chat, "❌ Non sono riuscito a salvarlo: " + e.message);
    return;
  }
  if (mat.Mittente) mat.Tipo += " inoltrato";
  rapPasso_("salvo nel foglio");
  rapAggiungiMateriale_(mat);
  rapPasso_("rispondo");
  rapScrivi_(chat, risposta + " → " + id + (mat.Mittente ? " (da " + mat.Mittente + ")" : ""));
}

function rapComando_(chat, testo) {
  const cmd = testo.split(/\s+/)[0].replace(/@.*/, "").toLowerCase();
  const arg = testo.slice(testo.split(/\s+/)[0].length).trim();
  if (cmd === "/start" || cmd === "/aiuto" || cmd === "/help") { rapScrivi_(chat, RAP_AIUTO_); return; }
  if (cmd === "/diagnosi") { rapDiagnosi_(chat); return; }
  if (cmd === "/nuovo") { const id = rapNuovo_(arg); rapScrivi_(chat, "📂 Aperto " + id + (arg ? " — " + arg : "") + ". Mandami pure il materiale."); return; }
  if (cmd === "/attivo") {
    const r = rapTrova_(rapProp_("ATTIVO"));
    rapScrivi_(chat, r ? "Sto scrivendo su " + r.ID + (r.Titolo ? " — " + r.Titolo : "") + " (" + rapMateriale_(r.ID).length + " elementi)" : "Nessun rapporto aperto. Usa /nuovo.");
    return;
  }
  if (cmd === "/elenco") {
    const t = rapLeggiTutti_().slice(-10).reverse();
    const att = rapProp_("ATTIVO");
    rapScrivi_(chat, t.length ? t.map(o => (o.ID === att ? "▶️ " : "• ") + o.ID + (o.Titolo ? " — " + o.Titolo : "") + " [" + o.Stato + "]").join("\n") + "\n\n/apri <numero> per tornarci" : "Nessun rapporto.");
    return;
  }
  if (cmd === "/apri") {
    const r = rapTrova_(arg);
    if (!r) { rapScrivi_(chat, "Non trovo il rapporto " + arg + ". Guarda /elenco."); return; }
    rapSetProp_("ATTIVO", r.ID);
    if (r.Stato === "chiuso") rapAggiorna_(r.ID, {Stato: "aperto"});
    rapScrivi_(chat, "▶️ Ora scrivo su " + r.ID + (r.Titolo ? " — " + r.Titolo : ""));
    return;
  }
  if (cmd === "/annulla") {
    const id = rapProp_("ATTIVO");
    const mat = id ? rapMateriale_(id) : [];
    if (!mat.length) { rapScrivi_(chat, "Niente da togliere."); return; }
    const ult = mat[mat.length - 1];
    rapSegnaMateriale_(ult.IDMat, true);
    rapScrivi_(chat, "↩️ Tolto: " + ult.Tipo + (ult.Testo ? " «" + ult.Testo.slice(0, 80) + "»" : ""));
    return;
  }
  if (cmd === "/compila") {
    const id = arg ? (rapTrova_(arg) || {}).ID : rapProp_("ATTIVO");
    if (!id) { rapScrivi_(chat, "Nessun rapporto da compilare."); return; }
    try {
      const n = rapCompila_(id, null);
      rapScrivi_(chat, "✅ " + id + ": compilati " + n + " campi. Rivedili nella pagina Rapporti di FireOps.");
    } catch (e) { rapScrivi_(chat, "❌ AI non riuscita: " + e.message); }
    return;
  }
  if (cmd === "/chiudi") {
    const id = rapProp_("ATTIVO");
    if (!id) { rapScrivi_(chat, "Nessun rapporto aperto."); return; }
    rapAggiorna_(id, {Stato: "chiuso"});
    rapSetProp_("ATTIVO", "");
    rapScrivi_(chat, "🔒 Chiuso " + id + ". Con /apri lo riapri.");
    return;
  }
  rapScrivi_(chat, "Comando non riconosciuto. /aiuto");
}

/* ============================== AI ============================== */

function rapGemini_(modello, chiave, parti, json) {
  rapPasso_("Gemini: chiamo " + modello);
  const corpo = {contents: [{role: "user", parts: parti}], generationConfig: {temperature: 0.3}};
  if (json) corpo.generationConfig.responseMimeType = "application/json";
  const r = UrlFetchApp.fetch("https://generativelanguage.googleapis.com/v1beta/models/" + modello + ":generateContent?key=" + encodeURIComponent(chiave), {
    method: "post", contentType: "application/json", payload: JSON.stringify(corpo), muteHttpExceptions: true
  });
  const d = JSON.parse(r.getContentText() || "{}");
  if (r.getResponseCode() !== 200) throw new Error("Gemini " + r.getResponseCode() + ": " + ((d.error && d.error.message) || "").slice(0, 160));
  const c = d.candidates && d.candidates[0] && d.candidates[0].content;
  const t = c && c.parts ? c.parts.map(p => p.text || "").join("") : "";
  if (!t) throw new Error("Gemini: risposta vuota");
  return t;
}

function rapGeminiConRiserva_(chiave, parti, json) {
  const modelli = [rapProp_("GEMINI_MODELLO") || "gemini-flash-latest", "gemini-3.8-flash", "gemini-2.5-flash"];
  let err;
  for (let i = 0; i < modelli.length; i++) {
    try { return rapGemini_(modelli[i], chiave, parti, json); } catch (e) { err = e; if (!/40[04]/.test(e.message)) break; }
  }
  throw err;
}

function rapOpenAI_(p, chiave, sistema, utente, json) {
  const url = p === "groq" ? "https://api.groq.com/openai/v1/chat/completions" : "https://api.mistral.ai/v1/chat/completions";
  const modello = p === "groq" ? (rapProp_("GROQ_MODELLO") || "llama-3.3-70b-versatile") : (rapProp_("MISTRAL_MODELLO") || "mistral-small-latest");
  const corpo = {model: modello, temperature: 0.3, messages: [{role: "system", content: sistema}, {role: "user", content: utente}]};
  if (json) corpo.response_format = {type: "json_object"};
  const r = UrlFetchApp.fetch(url, {
    method: "post", contentType: "application/json", headers: {Authorization: "Bearer " + chiave},
    payload: JSON.stringify(corpo), muteHttpExceptions: true
  });
  const d = JSON.parse(r.getContentText() || "{}");
  if (r.getResponseCode() !== 200) throw new Error(p + " " + r.getResponseCode() + ": " + ((d.error && d.error.message) || "").slice(0, 160));
  return d.choices[0].message.content;
}

function rapClaude_(chiave, sistema, utente, json) {
  const corpo = {model: rapProp_("CLAUDE_MODELLO") || "claude-sonnet-5-5", max_tokens: 8000, temperature: 0.3, system: sistema,
    messages: [{role: "user", content: utente + (json ? "\n\nRispondi solo con il JSON, senza altro testo." : "")}]};
  const r = UrlFetchApp.fetch("https://api.anthropic.com/v1/messages", {
    method: "post", contentType: "application/json", muteHttpExceptions: true,
    headers: {"x-api-key": chiave, "anthropic-version": "2023-06-01"}, payload: JSON.stringify(corpo)
  });
  const d = JSON.parse(r.getContentText() || "{}");
  if (r.getResponseCode() !== 200) throw new Error("Claude " + r.getResponseCode() + ": " + ((d.error && d.error.message) || "").slice(0, 160));
  return (d.content || []).map(c => c.text || "").join("");
}

// prova i servizi in ordine (quelli con la chiave): se uno fallisce o ha finito la quota, passa al successivo
function rapAI_(sistema, utente, json) {
  const ordine = [["claude", "CLAUDE_KEY"], ["gemini", "GEMINI_KEY"], ["groq", "GROQ_KEY"], ["mistral", "MISTRAL_KEY"]].filter(x => rapProp_(x[1]));
  if (!ordine.length) throw new Error("manca una chiave AI nelle proprieta' script");
  const errori = [];
  for (let i = 0; i < ordine.length; i++) {
    const p = ordine[i][0], k = rapProp_(ordine[i][1]);
    try {
      return p === "claude" ? rapClaude_(k, sistema, utente, json) : p === "gemini" ? rapGeminiConRiserva_(k, [{text: sistema + "\n\n" + utente}], json) : rapOpenAI_(p, k, sistema, utente, json);
    } catch (e) { errori.push(e.message); }
  }
  throw new Error(errori.join(" | "));
}

// vocale -> testo: Whisper su Groq se c'e' la chiave, altrimenti Gemini (che capisce l'audio)
function rapTrascrivi_(blob, mime) {
  const groq = rapProp_("GROQ_KEY");
  const prompt = "Vigili del fuoco, rapporto di intervento. Sigle: VVF, APS, ABP, AS, AF, SAF, TAS, SAPR, NBCR, CS, CR, VF, VE, VESC, ROS, 118, COAU, DOS.";
  if (groq) {
    try {
      const nome = "audio." + (/mp4/.test(mime) ? "mp4" : /mpeg|mp3/.test(mime) ? "mp3" : /m4a|aac/.test(mime) ? "m4a" : "ogg");
      const r = UrlFetchApp.fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
        method: "post", headers: {Authorization: "Bearer " + groq}, muteHttpExceptions: true,
        payload: {file: blob.copyBlob().setName(nome), model: rapProp_("WHISPER_MODELLO") || "whisper-large-v3-turbo", language: "it", prompt: prompt, response_format: "json"}
      });
      if (r.getResponseCode() === 200) return String(JSON.parse(r.getContentText()).text || "").trim();
      if (!rapProp_("GEMINI_KEY")) throw new Error("Groq " + r.getResponseCode());
    } catch (e) { if (!rapProp_("GEMINI_KEY")) throw e; }
  }
  const gem = rapProp_("GEMINI_KEY");
  if (!gem) throw new Error("serve GROQ_KEY o GEMINI_KEY per trascrivere");
  return rapGeminiConRiserva_(gem, [
    {text: "Trascrivi fedelmente in italiano questo messaggio vocale. Scrivi solo il testo parlato, senza commenti. " + prompt},
    {inline_data: {mime_type: (mime || "audio/ogg").split(";")[0], data: Utilities.base64Encode(blob.getBytes())}}
  ], false).trim();
}

function rapSistema_(anonimo) {
  return (anonimo ? ["ATTENZIONE: i dati personali sono stati sostituiti da segnaposto tra virgolette basse, es. «P1» (persona), «T1» (telefono), «TG1» (targa), «CF1», «E1», «D1», «DOC1», «IB1». Riportali IDENTICI, con le virgolette basse, dove servono (es. \"il sig. «P2»\", campo richiedente: \"«P2»\"). Non modificarli, non tradurli, non inventarne di nuovi. Un segnaposto «P» puo' essere anche un luogo o un ente: usalo come nel materiale."] : []).concat([
    "Sei un Capo Squadra esperto del Corpo Nazionale dei Vigili del Fuoco e redigi la scheda di intervento STAT-RI.",
    "Ricevi il materiale raccolto sull'intervento (messaggi, trascrizioni di vocali con possibili errori di dettatura, messaggi inoltrati da colleghi o enti, didascalie di foto, posizioni) e i valori gia' presenti nei campi.",
    "REGOLE:",
    "1. Usa SOLO informazioni presenti nel materiale o nei campi gia' compilati. Non inventare mai nomi, orari, indirizzi, targhe, numeri o fatti. Se un'informazione manca lascia la stringa vuota.",
    "2. I valori gia' presenti nei campi sono stati scritti o corretti dall'operatore: mantienine il contenuto, integrali con le informazioni nuove e migliorane solo la forma.",
    "3. Correggi gli errori di dettatura in base al contesto (es. 'WWF' = 'VVF', sigle dei mezzi e qualifiche). Qualifiche VVF: " + RAP_QUALIFICHE_ + ".",
    "4. Campi di tipo 'testo' (relazione): italiano formale tecnico-amministrativo, forbito ma chiaro, in forma impersonale e all'imperfetto narrativo tipico dei rapporti VVF (es. 'Giunti sul posto si constatava...', 'si provvedeva a...', 'si procedeva al...'). Frasi complete e ordinate cronologicamente, senza elenchi puntati (in 'Risultati ottenuti' sono ammessi brevi punti). Nessuna ripetizione tra un campo e l'altro: ogni informazione va nel campo a cui appartiene.",
    "5. Campi di tipo 'riga': solo il dato, breve. Nominativi in MAIUSCOLO come COGNOME NOME. Date gg/mm/aaaa, orari gg/mm/aaaa hh:mm. Per le voci SI/NO scrivi 'NO' solo se il materiale lo dice o e' evidente, altrimenti lascia vuoto.",
    "6. Dati di persone (nomi, documenti, telefoni) riportali esattamente come nel materiale.",
    "7. Il materiale marcato come inoltrato riporta il mittente: usalo per attribuire correttamente le informazioni (es. richiedente, ente)."
  ]).join("\n");
}

function rapTestoMateriale_(mat, an) {
  return mat.map((x, i) => "[" + (i + 1) + "] " + (x.DataOriginale || x.Data) + " — " + x.Tipo +
    (x.Mittente ? " da " + an.noto(x.Mittente) : "") + ": " + (an.maschera(x.Testo) || "(nessun testo)")).join("\n");
}

/* ============================== anonimizzazione ==============================
 * Prima di mandare i testi all'AI si sostituiscono i dati personali con segnaposto («P1», «T1»...),
 * poi nella risposta si rimettono i dati veri. Proprieta' script ANONIMIZZA = "0" per spegnerla.
 * Si mascherano: telefoni, email, codici fiscali, targhe civili, IBAN, date di nascita, numeri di documento,
 * mittenti dei messaggi inoltrati, nominativi in MAIUSCOLO (es. ROSSI MARIO), coppie di parole con l'iniziale
 * maiuscola (es. Mario Rossi) e i nomi dopo sig./sig.ra/dott./proprietario/richiedente/conducente...
 * Anche qualche nome di luogo puo' finire mascherato: non e' un problema, viene rimesso uguale.
 */
const RAP_NO_MASCHERA_ = ("VIA VIALE PIAZZA PIAZZALE CORSO STRADA STRADALE STATALE PROVINCIALE COMUNALE VICOLO LARGO LOCALITA LOC FRAZIONE " +
  "SP SS SR SC SPN KM VVF VV FF VF VE VESC VC CS CSE CR IA DVD D ROS APS ABP AS AF AG AV AA AGP AUTOSCALA AUTOPOMPA AUTOBOTTE " +
  "SAF TAS SAPR NBCR USAR GOS NIA DOS COAU TPSS OSO CFBT SMZT K9 APR SO SOR CO 118 112 115 ASL AUSL ARPA ARPAE ENEL HERA SNAM ANAS RFI " +
  "TELECOM TIM ITALGAS POLIZIA STATO LOCALE MUNICIPALE PROVINCIALE CARABINIERI GUARDIA FINANZA COSTIERA FORESTALE PROTEZIONE CIVILE " +
  "VIGILI FUOCO VIGILE CORPO NAZIONALE COMANDO DIREZIONE REGIONALE CENTRALE DISTACCAMENTO SEDE COMUNE PREFETTURA QUESTURA PROCURA " +
  "UFFICIO TECNICO SERVIZIO SANITARIO SOCCORSO ALPINO EMERGENZA REGIONE PROVINCIA AUTOSTRADA AUTOSTRADE SUPERSTRADA FERROVIA " +
  "NO SI ND NON RISPOSTA ALLEGATI RAPPORTO INTERVENTO SCHEDA STAT RI ITALIA EMILIA ROMAGNA FORLI CESENA FC FO RN RA BO " +
  "LUNEDI MARTEDI MERCOLEDI GIOVEDI VENERDI SABATO DOMENICA GENNAIO FEBBRAIO MARZO APRILE MAGGIO GIUGNO LUGLIO AGOSTO SETTEMBRE " +
  "OTTOBRE NOVEMBRE DICEMBRE ORE CIRCA NOTE OK SOS GPS WHATSAPP TELEGRAM").split(" ");

// parole comuni che dopo "proprietario", "richiedente"... non sono un nome
const RAP_PAROLE_COMUNI_ = /^(del|della|dello|dei|degli|delle|dell|di|da|dal|dalla|che|non|era|sono|aveva|ha|hanno|riferiva|riferisce|dichiarava|dichiara|presente|assente|sul|sulla|nel|nella|con|per|tra|fra|anche|gia|già|stesso|stessa|del|immobile|abitazione|edificio|fondo|terreno|veicolo|mezzo|auto|casa|comune|comunale|tecnico|sconosciuto|ignoto|non|forse|il|lo|la|gli|le|un|una|uno|ed|e|o|a|al|alla|ai|agli|alle|in|su|sig|signor|signora)$/i;

function rapAnonimo_() {
  const attivo = rapProp_("ANONIMIZZA") !== "0";
  const mappa = {}, inversa = {}, conta = {};
  const norm = v => v.toUpperCase().replace(/[\s.\-\/]+/g, " ").trim();
  function segnaposto(tipo, vero) {
    const k = tipo + "|" + norm(vero);
    if (!mappa[k]) { conta[tipo] = (conta[tipo] || 0) + 1; mappa[k] = "«" + tipo + conta[tipo] + "»"; inversa[mappa[k]] = vero.trim(); }
    return mappa[k];
  }
  const stop = {};
  RAP_NO_MASCHERA_.forEach(w => { stop[w] = 1; });
  const parolaStop = w => !!stop[w.toUpperCase().normalize("NFD").replace(/[̀-ͯ']/g, "")];
  const MAI = "A-ZÀÈÉÌÒÙ", MIN = "a-zàèéìòù";
  const reCapsGruppo = new RegExp("\\b[" + MAI + "][" + MAI + "']{2,}(?:\\s+[" + MAI + "][" + MAI + "']{2,}){1,3}\\b", "g");
  const reIniziali = new RegExp("\\b[" + MAI + "][" + MIN + "']{1,}(?:\\s+[" + MAI + "][" + MIN + "']{1,}){1,3}\\b", "g");
  const reDopoCue = new RegExp("\\b(sig\\.?(?:ra|na)?|signor[ae]?|dott\\.?(?:ssa)?|dr\\.?|avv\\.?|geom\\.?|ing\\.?|arch\\.?|propriet[aà]ri[oa]|richiedent[ei]|conducent[ei]|testimon[ei]|tecnico|titolare|inquilin[oa]|nominat[oa]|tale)\\s+((?:[" + MAI + "][" + MAI + MIN + "']+\\s*){1,3})", "gi");

  function maschera(t) {
    t = String(t == null ? "" : t);
    if (!attivo || !t) return t;
    t = t.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, m => segnaposto("E", m));
    t = t.replace(/\bIT\d{2}[A-Z]\d{10}[0-9A-Z]{12}\b/gi, m => segnaposto("IB", m));
    t = t.replace(/\b[A-Z]{6}\s?\d{2}[A-Z]\d{2}\s?[A-Z]\d{3}[A-Z]\b/gi, m => segnaposto("CF", m));
    t = t.replace(/(?:\+|00)?(?:39[\s.]?)?\b(?:3\d{2}|0\d{1,3})[\s.\/-]?\d{2,4}[\s.\/-]?\d{2,5}(?:[\s.\/-]?\d{1,4})?\b/g,
      m => m.replace(/\D/g, "").length >= 8 && !/^\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}$/.test(m.trim()) ? segnaposto("T", m) : m);
    // targhe civili italiane (le targhe VF dei mezzi restano)
    t = t.replace(/\b(?!VF)[A-HJ-NPR-Z]{2}\s?\d{3}\s?[A-HJ-NPR-Z]{2}\b/g, m => segnaposto("TG", m));
    t = t.replace(/\b(nat[oa]\s+(?:a\s+[^,;\n]{2,40}?\s+)?il\s+)(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})/gi, (m, a, d) => a + segnaposto("D", d));
    t = t.replace(/\b((?:patente|carta d'identit[aà]|c\.?\s?i\.?|passaporto|documento)\s+(?:n\.?|nr\.?|numero)?\s*)([A-Z0-9]{5,12})\b/gi, (m, a, n) => a + segnaposto("DOC", n));
    t = t.replace(/\b((?:residente|domiciliat[oa]|abitante)\s+(?:in|a)\s+)([^,;\n]{3,60})/gi, (m, a, ind) => a + segnaposto("IND", ind));
    t = t.replace(reDopoCue, (m, cue, nome) => {
      // dopo sig./proprietario... si prendono solo le parole che iniziano davvero con la maiuscola
      const parole = [];
      const tutte = nome.trim().split(/\s+/);
      for (let i = 0; i < tutte.length; i++) {
        const w = tutte[i];
        if (!new RegExp("^[" + MAI + "]").test(w) || parolaStop(w)) break;
        parole.push(w);
      }
      if (!parole.length) return m;
      const resto = nome.trim().split(/\s+/).slice(parole.length).join(" ");
      return cue + " " + segnaposto("P", parole.join(" ")) + (resto ? " " + resto : "") + (/\s$/.test(nome) ? " " : "");
    });
    // nomi scritti in minuscolo dopo proprietario/richiedente/sig... (es. "proprietario agnoletti matteo")
    t = t.replace(/\b(sig\.?(?:ra|na)?|signor[ae]?|propriet[aà]ri[oa]|richiedent[ei]|conducent[ei]|testimon[ei]|titolare|inquilin[oa])\s+([a-zàèéìòù]{3,}(?:\s+[a-zàèéìòù]{3,})?)\b/gi, (m, cue, nome) => {
      const prime = nome.split(/\s+/);
      if (RAP_PAROLE_COMUNI_.test(prime[0])) return m;
      const tenute = RAP_PAROLE_COMUNI_.test(prime[1] || "") ? prime.slice(0, 1) : prime;
      return cue + " " + segnaposto("P", tenute.join(" ")) + (tenute.length < prime.length ? " " + prime.slice(tenute.length).join(" ") : "");
    });
    t = t.replace(reCapsGruppo, m => m.split(/\s+/).some(parolaStop) ? m : segnaposto("P", m));
    t = t.replace(reIniziali, (m, pos, tutto) => {
      if (m.split(/\s+/).some(parolaStop)) return m;
      return segnaposto("P", m);
    });
    return t;
  }
  // nomi gia' noti (mittenti dei messaggi inoltrati): si mascherano ovunque compaiano
  function noto(nome) {
    nome = String(nome || "").replace(/\s*\(@[^)]*\)\s*/g, " ").trim();
    if (!attivo || nome.length < 3 || nome === "inoltrato") return nome;
    return segnaposto("P", nome);
  }
  function rimetti(t) {
    if (!attivo || !t) return t;
    return String(t).replace(/[«\[]{1,2}\s*([A-Z]{1,3}\d+)\s*[»\]]{1,2}/g, (m, k) => inversa["«" + k + "»"] || m);
  }
  return {attivo: attivo, maschera: maschera, noto: noto, rimetti: rimetti, mappa: () => inversa};
}

// testo mandato all'AI (gia' anonimizzato): lo stesso che si vede con "Cosa vede l'AI" nella pagina
function rapPrompt_(r, mat, campi, an) {
  // prima i nomi noti, cosi' nel testo vengono riconosciuti anche se scritti in minuscolo
  mat.forEach(x => { if (x.Mittente) an.noto(x.Mittente); });
  const schema = campi.filter(c => c.k !== "allegati").map(c => '- "' + c.k + '" (' + c.t + "): " + c.l + (c.h ? " — " + c.h : "") +
    (r[c.k] ? "\n    valore attuale: " + an.maschera(r[c.k]) : "")).join("\n");
  return "TITOLO: " + (an.maschera(r.Titolo) || "-") + "\n\nMATERIALE:\n" + (rapTestoMateriale_(mat, an) || "(nessuno)") +
    "\n\nCAMPI DA COMPILARE:\n" + schema +
    "\n\nRispondi SOLO con un oggetto JSON che ha come chiavi esattamente i nomi tra virgolette qui sopra e come valori stringhe.";
}

// compila tutti i campi (soloCampo = null) o uno solo. Ritorna quanti campi ha scritto.
function rapCompila_(id, soloCampo) {
  const r = rapTrova_(id);
  if (!r) throw new Error("Rapporto non trovato");
  const mat = rapMateriale_(id);
  const campi = soloCampo ? RAP_CAMPI_.filter(c => c.k === soloCampo) : RAP_CAMPI_;
  if (!campi.length) throw new Error("Campo sconosciuto");
  if (!mat.length && !campi.some(c => r[c.k])) throw new Error("nel rapporto non c'e' ancora materiale");

  // allegati: l'elenco dei file lo conosce lo script, non serve l'AI
  const allegati = mat.filter(x => x.FileID && !/vocale|videonota/.test(x.Tipo)).map(x => x.Tipo.replace(" inoltrato", "") + (x.Testo && x.Tipo.indexOf("vocale") < 0 ? " — " + x.Testo : "") + " (" + (x.DataOriginale || x.Data) + ")");

  const an = rapAnonimo_();
  const utente = rapPrompt_(r, mat, campi, an);
  const valori = {};
  if (campi.some(c => c.k !== "allegati")) {
    let testo = rapAI_(rapSistema_(an.attivo), utente, true).trim().replace(/^```(json)?/i, "").replace(/```$/, "").trim();
    const d = JSON.parse(testo.slice(testo.indexOf("{"), testo.lastIndexOf("}") + 1));
    campi.forEach(c => { if (c.k !== "allegati" && typeof d[c.k] === "string") valori[c.k] = an.rimetti(d[c.k].trim()); });
  }
  if (campi.some(c => c.k === "allegati") && allegati.length) valori.allegati = allegati.join("\n");
  // non si cancella mai un campo gia' scritto con una risposta vuota
  Object.keys(valori).forEach(k => { if (!valori[k] && r[k]) delete valori[k]; });
  rapAggiorna_(id, valori);
  return Object.keys(valori).filter(k => valori[k]).length;
}

/* ============================== coda dei lavori lenti ============================== */

function rapInCoda_(updateId, m) {
  const chat = String(m.chat && m.chat.id);
  if (rapProp_("TG_CHAT_ID") && chat !== rapProp_("TG_CHAT_ID")) return;   // estranei: nemmeno in coda
  PropertiesService.getScriptProperties().setProperty("Q_" + ("000000000000" + updateId).slice(-12), JSON.stringify(m));
  const testo = String(m.text || "");
  rapScrivi_(chat, m.voice || m.audio || m.video_note ? "🎙️ Ricevuto, trascrivo…" : /^\/compila/i.test(testo) ? "✨ Ricevuto, compilo…" :
    /^\/diagnosi/i.test(testo) ? "🔧 Avvio la diagnosi…" : "📥 Ricevuto, salvo…");
  rapAvviaCoda_();
}

function rapAvviaCoda_() {
  const gia = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === "lavoraCoda");
  if (!gia) ScriptApp.newTrigger("lavoraCoda").timeBased().after(1000).create();
}

// la esegue da sola un attivatore a tempo, subito dopo l'arrivo di un vocale/foto/comando lento
function lavoraCoda() {
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === "lavoraCoda") ScriptApp.deleteTrigger(t); });
  const inizio = Date.now();
  const props = PropertiesService.getScriptProperties();
  const lock = LockService.getScriptLock();
  for (;;) {
    const chiavi = Object.keys(props.getProperties()).filter(k => k.indexOf("Q_") === 0).sort();
    if (!chiavi.length) return;
    if (Date.now() - inizio > 4 * 60 * 1000) { rapAvviaCoda_(); return; }   // si continua nel giro dopo
    const k = chiavi[0];
    let m = null;
    try { m = JSON.parse(props.getProperty(k)); } catch (e) { m = null; }
    props.deleteProperty(k);
    if (!m) continue;
    try {
      lock.waitLock(60000);
      rapGestisciMessaggio_(m);
    } catch (err) {
      console.log("errore coda: " + err.message + "\n" + err.stack);
      try { rapScrivi_(String(m.chat.id), "❌ Errore: " + err.message); } catch (x) {}
    } finally { try { lock.releaseLock(); } catch (x) {} }
  }
}

/* ============================== Web App ============================== */

function rapJson_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function rapOkTg_() { return HtmlService.createHtmlOutput("ok"); }

function rapChiaveOk_(k) {
  const c = rapProp_("CHIAVE");
  return !!c && String(k || "") === c;
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (!rapChiaveOk_(p.k)) return rapJson_({ok: false, errore: "chiave"});
  try {
    if (p.azione === "elenco") {
      return rapJson_({ok: true, attivo: rapProp_("ATTIVO"), rapporti: rapLeggiTutti_().reverse().map(o => ({
        ID: o.ID, Titolo: o.Titolo, Stato: o.Stato, Creato: o.Creato, Aggiornato: o.Aggiornato,
        data: o.data, comune: o.comune, indirizzo: o.indirizzo, codTipologia: o.codTipologia
      }))});
    }
    if (p.azione === "rapporto") {
      const r = rapTrova_(p.id);
      if (!r) return rapJson_({ok: false, errore: "Rapporto non trovato"});
      delete r._riga;
      return rapJson_({ok: true, campi: RAP_CAMPI_, rapporto: r, attivo: rapProp_("ATTIVO"),
        materiale: rapMateriale_(r.ID, true).map(x => { delete x._riga; return x; })});
    }
    if (p.azione === "anteprima") {
      const r = rapTrova_(p.id);
      if (!r) return rapJson_({ok: false, errore: "Rapporto non trovato"});
      const an = rapAnonimo_();
      const testo = rapPrompt_(r, rapMateriale_(r.ID), RAP_CAMPI_, an);
      return rapJson_({ok: true, anonimo: an.attivo, testo: testo, sostituiti: Object.keys(an.mappa()).length});
    }
    if (p.azione === "file") {
      // solo file che stanno nel materiale dei rapporti
      const sh = rapFoglio_(RAP_F_MATERIALE_, RAP_MAT_);
      const col = rapTesta_(sh).indexOf("FileID") + 1;
      const ids = sh.getLastRow() > 1 ? sh.getRange(2, col, sh.getLastRow() - 1, 1).getValues().map(x => String(x[0])) : [];
      if (!p.id || ids.indexOf(String(p.id)) < 0) return rapJson_({ok: false, errore: "File non trovato"});
      const f = DriveApp.getFileById(p.id);
      const b = f.getBlob();
      if (b.getBytes().length > 8 * 1024 * 1024) return rapJson_({ok: false, errore: "File troppo grande: aprilo da Drive", url: f.getUrl()});
      return rapJson_({ok: true, mime: b.getContentType(), dati: Utilities.base64Encode(b.getBytes())});
    }
    return rapJson_({ok: true, campi: RAP_CAMPI_});
  } catch (err) { return rapJson_({ok: false, errore: err.message}); }
}

function doPost(e) {
  const p = (e && e.parameter) || {};
  let dati = {};
  try { dati = JSON.parse((e && e.postData && e.postData.contents) || "{}"); } catch (x) { dati = {}; }

  // ---- aggiornamento dal bot Telegram ----
  // Si risponde con HtmlService: ContentService fa un redirect 302 che Telegram considera un errore
  // (rimanda i messaggi e rallenta la consegna dei successivi).
  if (dati.update_id !== undefined) {
    if (!rapProp_("TG_SEGRETO") || p.tg !== rapProp_("TG_SEGRETO")) return rapOkTg_();
    // Telegram puo' rimandare lo stesso aggiornamento: si lavora una volta sola
    const cache = CacheService.getScriptCache();
    const chiaveU = "u" + dati.update_id;
    if (cache.get(chiaveU)) { console.log("aggiornamento " + dati.update_id + " gia' lavorato: salto"); return rapOkTg_(); }
    console.log("aggiornamento " + dati.update_id + ": " + Object.keys(dati.message || {}).join(","));
    cache.put(chiaveU, "1", 21600);
    const m = dati.message;
    if (!m) return rapOkTg_();
    // Telegram vuole una risposta in pochi secondi: vocali, foto, file e AI si mettono in coda
    // e li lavora lavoraCoda() subito dopo, cosi' il bot non resta bloccato.
    const lento = m.voice || m.audio || m.video_note || m.photo || m.video || m.document || m.animation ||
      /^\/(compila|diagnosi)\b/i.test(String(m.text || ""));
    const lock = LockService.getScriptLock();
    if (lento || !lock.tryLock(20000)) {
      rapInCoda_(dati.update_id, m);
      return rapOkTg_();
    }
    try {
      rapGestisciMessaggio_(m);
    } catch (err) {
      console.log("errore: " + err.message + "\n" + err.stack);
      try { rapScrivi_(String(m.chat.id), "❌ Errore: " + err.message); } catch (x) {}
    } finally { try { lock.releaseLock(); } catch (x) {} }
    return rapOkTg_();
  }

  // ---- richieste della pagina rapporti.html ----
  if (!rapChiaveOk_(dati.k)) return rapJson_({ok: false, errore: "chiave"});
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
    if (dati.azione === "nuovo") return rapJson_({ok: true, id: rapNuovo_(String(dati.titolo || ""))});
    if (dati.azione === "salva") { rapAggiorna_(dati.id, dati.valori || {}); return rapJson_({ok: true}); }
    if (dati.azione === "attiva") {
      const r = rapTrova_(dati.id);
      if (!r) throw new Error("Rapporto non trovato");
      rapSetProp_("ATTIVO", r.ID);
      if (r.Stato === "chiuso") rapAggiorna_(r.ID, {Stato: "aperto"});
      return rapJson_({ok: true});
    }
    if (dati.azione === "nota") {
      if (!rapTrova_(dati.id)) throw new Error("Rapporto non trovato");
      rapAggiungiMateriale_({Rapporto: dati.id, Tipo: "nota", Testo: String(dati.testo || "").slice(0, 20000)});
      return rapJson_({ok: true});
    }
    if (dati.azione === "svuotaAllegati") { return rapJson_({ok: true, n: rapSvuotaAllegati_(dati.id)}); }
    if (dati.azione === "eliminaMat") { rapEliminaMateriale_(dati.idMat); return rapJson_({ok: true}); }
    if (dati.azione === "eliminaRapporto") { rapEliminaRapporto_(dati.id); return rapJson_({ok: true}); }
    if (dati.azione === "escludi") { rapSegnaMateriale_(dati.idMat, !!dati.escluso); return rapJson_({ok: true}); }
    if (dati.azione === "compila") {
      lock.releaseLock();   // l'AI puo' metterci un po': non si blocca il bot nel frattempo
      const n = rapCompila_(dati.id, dati.campo || null);
      const r = rapTrova_(dati.id); delete r._riga;
      return rapJson_({ok: true, n: n, rapporto: r});
    }
    return rapJson_({ok: false, errore: "azione sconosciuta"});
  } catch (err) {
    return rapJson_({ok: false, errore: err.message});
  } finally { try { lock.releaseLock(); } catch (x) {} }
}
