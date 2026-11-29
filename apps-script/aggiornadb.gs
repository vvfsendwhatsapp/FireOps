/* FireOps - tasto "Aggiorna DB" della pagina Sedi (db/sedi/sedi.html).
 * Fa partire la GitHub Action "Aggiorna DB sedi VVF" (.github/workflows/sedi-vvf.yml)
 * senza passare da GitHub. Il token GitHub sta SOLO nelle Proprieta' script, mai nel codice.
 *
 * Da mettere nello stesso progetto Apps Script della Web App di Messaggistica e Locator
 * (URL ...AKfycbyp6jQ331Yk5q7_hkM74ZyhUh1c3zQUJG7SpuoE18HslBO36YKSTYIQf-z7gSwXR4Yv/exec):
 *
 * 1) Nuovo file nel progetto, nome "aggiornadb", con questo contenuto.
 * 2) Proprieta' script (Impostazioni progetto > Proprieta' script): GITHUB_TOKEN = token GitHub
 *    "fine-grained" con accesso al solo repository vvfsendwhatsapp/FireOps e permesso
 *    "Actions: Read and write" (nient'altro).
 * 3) Dentro doGet(e), in cima, aggiungere:
 *      if (e.parameter && e.parameter.aggiornaSedi) return rispostaJson_(avviaAggiornamentoSedi_());
 * 4) Distribuisci di nuovo la Web App ("Gestisci distribuzioni" > modifica > "Nuova versione").
 *
 * L'URL della Web App e' pubblico: per non far partire l'aggiornamento a raffica,
 * non riparte se ce n'e' gia' uno in corso o se l'ultimo e' partito da meno di 10 minuti.
 */
const AGGDB_REPO = "vvfsendwhatsapp/FireOps";
const AGGDB_WORKFLOW = "sedi-vvf.yml";
const AGGDB_RAMO = "FireOps";
const AGGDB_PAUSA_MS = 10 * 60 * 1000;

function aggdbChiamata_(metodo, percorso, corpo) {
  const token = PropertiesService.getScriptProperties().getProperty("GITHUB_TOKEN");
  if (!token) throw new Error("token mancante");
  const opzioni = {
    method: metodo,
    muteHttpExceptions: true,
    headers: {
      Authorization: "Bearer " + token,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  };
  if (corpo) { opzioni.contentType = "application/json"; opzioni.payload = JSON.stringify(corpo); }
  return UrlFetchApp.fetch("https://api.github.com/repos/" + AGGDB_REPO + percorso, opzioni);
}

function avviaAggiornamentoSedi_() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return {ok: false, errore: "occupato, riprova fra poco"};
  try {
    const props = PropertiesService.getScriptProperties();
    if (!props.getProperty("GITHUB_TOKEN")) return {ok: false, errore: "token mancante"};

    // Gia' in corso? Allora non se ne avvia un altro
    const r = aggdbChiamata_("get", "/actions/workflows/" + AGGDB_WORKFLOW + "/runs?per_page=1");
    if (r.getResponseCode() === 200) {
      const ultimo = (JSON.parse(r.getContentText()).workflow_runs || [])[0];
      if (ultimo && ultimo.status !== "completed") return {ok: true, gia: true, messaggio: "aggiornamento gia' in corso"};
    }

    const prima = Number(props.getProperty("AGGDB_ULTIMO") || 0);
    if (Date.now() - prima < AGGDB_PAUSA_MS) return {ok: false, errore: "avviato da poco: attendi qualche minuto"};

    const d = aggdbChiamata_("post", "/actions/workflows/" + AGGDB_WORKFLOW + "/dispatches", {ref: AGGDB_RAMO});
    if (d.getResponseCode() !== 204) {
      return {ok: false, errore: "GitHub ha risposto " + d.getResponseCode() + ": " + d.getContentText().slice(0, 200)};
    }
    props.setProperty("AGGDB_ULTIMO", String(Date.now()));
    return {ok: true, messaggio: "aggiornamento avviato"};
  } catch (err) {
    return {ok: false, errore: String(err && err.message || err)};
  } finally {
    lock.releaseLock();
  }
}

// Da eseguire UNA volta dall'editor (menu a tendina accanto a "Esegui"): fa comparire la
// richiesta di autorizzazione per i servizi esterni e prova il token. Avvia davvero
// l'aggiornamento: nel registro deve comparire {"ok":true,...}.
function provaAggiornaDB() {
  Logger.log(JSON.stringify(avviaAggiornamentoSedi_()));
}
