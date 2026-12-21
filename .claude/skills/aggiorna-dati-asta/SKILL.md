---
name: aggiorna-dati-asta
description: Aggiorna i dati del modello per l'asta di riparazione di FantaList (statistiche e rigoristi da fantacalcio.it, calendario di Serie A, infortuni, coppe) e chiede all'utente le informazioni che mancano, come la regola di rimborso degli svincoli o la data dell'asta. Usala quando l'utente chiede di aggiornare i dati dell'asta, le statistiche, gli infortuni o il modello dei punti attesi, oppure a ridosso dell'asta.
---

# Aggiornare i dati dell'asta di riparazione

L'app FantaList calcola i punti attesi di difensori, centrocampisti e attaccanti per l'asta di riparazione della lega "FantaFantastiche 2026". La nostra squadra è **BEERMINGHAM**. Il modello legge quattro file in `public/data/`:

| File | Cosa contiene | Da dove arriva |
|---|---|---|
| `stats.json` | statistiche di stagione per giocatore (Pv, MV, FM, gol, rigori, assist, cartellini) | fantacalcio.it/statistiche-serie-a |
| `serie-a.json` | rigoristi e tiratori di piazzati per squadra, calendario completo di Serie A | fantacalcio.it/rigoristi-serie-a e openfootball |
| `asta.json` | data dell'asta, regola del rimborso, infortuni lunghi, coppe e turnover | a mano, con le risposte dell'utente |
| `listone.json` | il listone completo (540 giocatori) | `lista.pdf` (non va toccato qui) |

L'utente scrive in italiano: rispondigli in italiano, in modo semplice.

## 1. Scarica le pagine di fantacalcio.it

Serve la rete verso `www.fantacalcio.it`. L'ambiente cloud "fanta-list" la permette. Il sito rifiuta `curl`, quindi le pagine si aprono con il browser headless:

```bash
mkdir -p "$SCRATCH/fc"
node scripts/asta/fetch-fantacalcio.mjs "$SCRATCH/fc"
```

`$SCRATCH` è la cartella temporanea della sessione. Il comando stampa lo stato HTTP di ogni pagina: deve essere 200 per tutte e due.

- **Se il comando viene negato da un permesso** o il sito risponde 403: non cercare altre strade. Spiega all'utente che serve il suo permesso per questo comando e aspetta.
- **Se il dominio non è raggiungibile**: probabilmente la sessione non usa l'ambiente "fanta-list". Dillo all'utente.

## 2. Scarica il calendario di Serie A

```bash
curl -sf -o "$SCRATCH/it1.json" https://raw.githubusercontent.com/openfootball/football.json/master/2026-27/it.1.json
```

Lo script controlla che ci siano 380 partite. openfootball ha una data per giornata, non per partita. Se una giornata viene rinviata o spostata, correggi la data a mano in `serie-a.json` dopo il passo 3.

## 3. Ricostruisci i file

Prima conserva una copia del vecchio `stats.json` per il confronto:

```bash
cp public/data/stats.json "$SCRATCH/stats.old.json"
python3 -I scripts/asta/build_asta_data.py \
  --stats "$SCRATCH/fc/statistiche-serie-a.html" \
  --rigoristi "$SCRATCH/fc/rigoristi-serie-a.html" \
  --calendar "$SCRATCH/it1.json" \
  --fetched-at "$(date +%F)"
python3 -I scripts/asta/diff_stats.py "$SCRATCH/stats.old.json" public/data/stats.json
```

Controlla l'output:

- **"listone players without statistics"**: deve restare corto. Oggi c'è solo Dossena del Como. Se sono tanti, il sito ha cambiato i nomi o l'impaginazione.
- **Se lo script si ferma** con "layout probably changed": fantacalcio.it ha cambiato la pagina. Apri l'HTML salvato, aggiorna le espressioni regolari in `build_asta_data.py` e ricontrolla.
- **Giocatori "Spariti" dal confronto**: possono essere andati all'estero o in Serie B. Chiedi all'utente se qualcuno di questi è in una rosa della lega: chi va all'estero viene rimborsato d'ufficio, e questo cambia i crediti di quella squadra in `league.json`.
- **Giocatori "Nuovi"**: arrivati a gennaio. Non sono nel listone. Segnalali all'utente: se ne vale la pena, vanno aggiunti al listone con quotazione e FVM.

## 4. Cerca infortuni e coppe

Con WebSearch cerca:

- infortuni lunghi in Serie A: crociati, stagione finita, stop di più di un mese;
- squadre ancora in Coppa Italia, Champions, Europa e Conference League, con le date delle partite.

Aggiorna `public/data/asta.json`:

- **`injuries`**: `id` del listone, `until` (primo giorno disponibile, `YYYY-MM-DD`, oppure `null` per fine stagione), `note`. Togli chi è guarito.
- **`cups`**: squadre ancora in corsa, con probabilità in `teams`, e date per fase. Quando le date diventano ufficiali, metti `datesEstimated: false`. Quando l'elenco della Coppa Italia è completo, togli `teamsIncomplete`.
- **`updatedAt`**: la data di oggi.

Cita le fonti all'utente.

## 5. Fai le domande che mancano

Usa AskUserQuestion, al massimo 4 domande per volta, e solo per quello che non sai già. Guarda `asta.json` e le note di memoria del progetto. Domande tipiche:

1. **Rimborso agli svincoli**, se `releaseRefund` è `null`: quanti crediti si recuperano svincolando un giocatore? Opzioni: metà del prezzo d'acquisto, la quotazione attuale, il prezzo pieno, niente. Scrivi la risposta in `releaseRefund`, spiegata in parole, e aggiorna `releaseRefundNote`.
2. **Data dell'asta**: è fissata? Se sì, mettila in `auctionDate` e assicurati che sia anche in `auctionDateOptions`.
3. **Rose e crediti**: qualcuno ha già svincolato, o è stato rimborsato per un giocatore andato all'estero? Se sì, aggiorna `public/data/league.json`: rosa e `credits`, con V.acq + crediti = 500.
4. **Risultati della lega**: ci sono giornate giocate da aggiungere in `league.json`?
5. **Le nostre scelte**: chi svincoliamo di sicuro e chi non svincoliamo mai? Aggiorna `ourChoices.release` e `ourChoices.keep` in `asta.json` (id del listone) e la data in `ourChoices.note`.
6. **Altro che solo l'utente sa**: per esempio voci di mercato su chi vuole cosa, o giocatori che l'utente vuole seguire.

Se l'utente non sa rispondere, lascia il valore com'è e vai avanti.

## 6. Verifica e pubblica

```bash
CHROME_BIN=... npx ng test --watch=false --browsers=ChromeHeadless --include='src/app/features/auction/**/*.spec.ts'
npx ng build
```

- `CHROME_BIN` serve solo in un container senza sandbox: usa un wrapper di Chromium con `--no-sandbox`.
- Il test "on the real data" controlla che ogni id in `injuries` esista nel listone e che le classifiche abbiano senso.
- Apri `/asta/modello` e guarda i primi 10 per ruolo: dicono cose sensate?

Poi fai commit e push su `main`. L'utente ha autorizzato il lavoro diretto su main per questo progetto. Il messaggio di commit deve dire la data dei dati, per esempio "Dati asta aggiornati al 2027-01-20". Vercel pubblica da solo.

## 7. Riassunto per l'utente

In poche righe, in italiano:

- a che data sono aggiornati i dati e quante giornate di Serie A coprono;
- chi sale e chi scende di più tra i giocatori liberi e i nostri;
- infortuni nuovi o rientrati;
- cosa resta da sapere, per esempio "manca ancora la regola del rimborso".
