# FantaList · 2026/27

Applicazione della lega **FantaFantastiche 2026** (Campionato Frizzantino Strafiziante) per la
squadra **BEERMINGHAM**: listone degli svincolati per l’asta, rose e crediti di tutte le squadre,
calendario, risultati e classifica. Tutto è esportabile.

## Pagine

| Percorso          | Contenuto                                                                                                                                                                                                                                                                  |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`               | Home di Beermingham: posizione, punti, crediti, forma, prossima partita con precedenti, ultimi risultati, ultima giornata, mini classifica e crediti di tutti per l’asta.                                                                                                  |
| `/listone`        | Listone degli svincolati con filtri e stato d’asta.                                                                                                                                                                                                                        |
| `/squadre`        | Tutte le fantasquadre: crediti, posizione, punti, forma; ordinabili.                                                                                                                                                                                                       |
| `/squadre/:id`    | Scheda squadra: rosa per ruolo con subtotali (`?ordine=costo\|fvm\|nome`) e calendario con risultati (`?tab=calendario`). Selettore e frecce per passare alle altre squadre.                                                                                               |
| `/calendario`     | Le 35 giornate, filtrabili per squadra e stato (`?squadra=beermingham&stato=giocate`), salto rapido a ogni giornata (`#giornata-13`).                                                                                                                                      |
| `/classifica`     | Classifica completa (G, V, N, P, GF, GS, DR, forma, Pt totali, Pt) e classifica a una giornata passata (`?giornata=5`) con le variazioni di posizione.                                                                                                                     |
| `/asta/modello`   | Giocatori e punti attesi per l’asta di riparazione: di default i liberi, ordinabili per ogni colonna, con dettaglio giornata per giornata e confronto con un nostro giocatore (`?chi=tutti&ordine=fv&verso=asc&mio=…&vs=…`).                                               |
| `/asta/avversari` | Previsione delle altre squadre: scenario più probabile con svincoli e acquisti coerenti per ruolo, crediti all’asta e prezzi previsti (`?rimborso=meta\|quotazione\|pieno\|nessuno`).                                                                                      |
| `/asta/piano`     | Il nostro piano e la scheda per il giorno dell’asta: svincoli decisi/tenuti/lasciati al piano, obiettivi per ruolo con rilancio massimo, chi chiamare quando tocca a noi, acquisti segnati salvati nel browser (`?prudenza=bassa\|media\|alta`). `/asta/scheda` porta qui. |
| `/asta/scambi`    | Confronto per gli scambi N contro M con un verdetto unico sul totale della rosa (titolari pesano tutto, panchina poco) e, in fondo, scambi da proporre che a loro sembrano buoni per FVM ma che il modello dà a nostro favore (`?squadra=…&diamo=…&riceviamo=…`).          |

La navigazione è nella barra in alto da desktop e nella tab bar in basso da smartphone; ogni vista
ha un URL condivisibile e Indietro/Avanti ripristinano la posizione.

**Esporta** (rose, crediti, calendari, classifica): Excel (CSV con `;` e virgola decimale),
condivisione nativa (WhatsApp, Telegram…) dove disponibile, copia testo, file `.txt` e stampa/PDF
con impaginazione chiara.

## Avvio

Con Node.js 22 (almeno 22.12) e npm:

```bash
npm install
npm start
```

Apri `http://localhost:4200`. Puoi usare anche `npx ng serve` oppure `ng serve` con CLI globale.
Il JSON è già incluso: **non occorrono Python e OCR per usare l’app**.

## Funzionalità

- Angular 21, standalone OnPush, TypeScript strict e stato con Signals.
- Tailwind CSS 4.3 con temi chiaro, scuro e automatico, senza librerie UI.
- Ricerca per nome e squadra senza distinzione di maiuscole e accenti.
- Macro ruoli, sottoruoli e squadre multipli, intervalli FVM/quotazione, ordinamento e chip rimovibili.
- Card su smartphone e tablet; da 1024px tabella e sidebar. Viene renderizzata solo la vista pertinente.
- Bottom sheet con bozza, Applica/Reset, Escape, backdrop, focus confinato e blocco dello scroll.
- Dettagli espandibili con entrambi i valori del documento, ruoli completi e indice originale.
- Stato **Disponibile / Chiamato / Acquistato**, modificabile da card e tabella e indipendente dai filtri.
- Tema e stato d’asta persistono in localStorage. Le schede dello stesso browser sincronizzano lo stato
  d’asta. Il salvataggio è locale: non si trasferisce automaticamente ad altri dispositivi.
- Skeleton, stato vuoto, gestione errori e pulsante Riprova.

I filtri sono condivisibili e ripristinabili dalla URL:

```text
/listone?role=A&roles=Pc&team=Inter&minFvm=50&sort=fvm-desc
```

Parametri: `role`, `roles`, `team`, `q`, `minFvm`, `maxFvm`, `minQuotation`, `maxQuotation`, `sort`.
I multiselect usano valori separati da virgola. Reset filtri non cancella lo stato d’asta.

## Dati

### Lega (`public/data/league.json`)

- `league`: nome, competizione, budget (500), `myTeamId` (`beermingham`) e data di aggiornamento.
- `teams`: 10 squadre con sigla, allenatori, crediti residui, colore e rosa di 28 calciatori
  (ruolo, nome, squadra, Q. att., FVMp, V. acq.). Per ogni squadra spesi + crediti = 500.
- `rounds`: 35 giornate (giornata di Serie A = giornata + 3) con le partite; `result` è `null`
  finché non si gioca, altrimenti `{ homeGoals, awayGoals, homeScore, awayScore }`.

La classifica non è salvata: si calcola dai risultati (3 punti a vittoria, 1 a pareggio; a parità
Pt totali, differenza reti, gol fatti). **Per aggiornare dopo una giornata** basta compilare i
`result` di quella giornata; dopo l’asta si aggiornano `roster` e `credits`. Il file è validato al
caricamento e un dato malformato mostra un errore invece di sparire.

### Listone (`public/data/players.json`)

Sorgente dei valori: `public/data/lista.pdf` (Listone Calciatori 2026/27, sei pagine immagine).
Il frontend carica `/data/players.json` e non esegue PDF parsing o OCR.

Il dataset contiene solo i **201 calciatori rimasti**: 88 difensori,
94 centrocampisti e 19 attaccanti (nessun portiere), 20 squadre e 11 sottoruoli.
Sono esclusi i giocatori con quotazione 1 (tranne Cataldi, Marusic, Otoa, Parisi, Stankovic A. e
Tchato), quelli con FVM 2 e quelli assenti dal listone (Grandu, Obric, Lovric, Wiafe, Pellegri e
Skjellerup). Nomi, squadre e sottoruoli seguono la lista dei rimasti; quotazioni e FVM vengono dal
listone.

- **FVM**: `value` è il valore principale del listone **raddoppiato**; `secondaryValue` è il valore
  tra parentesi del documento, invariato.
- **Quotazione**: entrambi i valori come nel documento.

L’indice è progressivo per categoria nell’ordine del listone, quindi non corrisponde al numero `#`
del PDF. Gli ID derivano da macro ruolo, nome e squadra, per cui lo stato d’asta salvato resta valido
per i giocatori già presenti. Filtri e ordinamenti usano `value`.

### Riprodurre l’importazione (solo sviluppo, Windows)

Python 3.12+, OCR Windows con lingua inglese disponibile e Node.js:

```bash
python -m pip install --target .local-tools/pdf -r scripts/requirements.txt
npm install --prefix .local-tools/ocr --no-audit --no-fund tesseract.js@7.0.0
npm run data:import
```

L’importazione genera il listone completo, non la lista filtrata dei rimasti.
Il comando renderizza il PDF, esegue OCR Windows e Tesseract locale, riconcilia le righe e applica le
correzioni verificate in `scripts/ocr-corrections.json`. Al primo utilizzo Tesseract scarica il modello
inglese nella cache locale. Gli strumenti e gli intermedi restano in `.local-tools`, esclusa da Git
e dal bundle. Nessun servizio riceve le pagine del PDF.

Per riutilizzare l’OCR completato dello stesso PDF:

```bash
python scripts/import_players.py --reuse-ocr
```

Cache e correzioni sono vincolate all’hash SHA-256 del PDF. Un nuovo documento richiede una nuova verifica.
Righe malformate, indici mancanti o duplicati e conteggi inattesi interrompono l’importazione.
Il JSON viene sostituito soltanto dopo la validazione completa.

Consulta [l’audit del dataset](scripts/DATASET_AUDIT.md) e il campione riproducibile in
`scripts/dataset-report.json`.

## Asta di riparazione

Il modello (`src/app/features/auction/models/expected-points.ts`) legge:

- `public/data/stats.json`: statistiche di stagione da [fantacalcio.it](https://www.fantacalcio.it/statistiche-serie-a), abbinate agli id del listone;
- `public/data/serie-a.json`: rigoristi e piazzati da [fantacalcio.it](https://www.fantacalcio.it/rigoristi-serie-a) e il calendario di Serie A da [openfootball](https://github.com/openfootball/football.json);
- `public/data/asta.json`: data dell’asta, regola del rimborso, infortuni lunghi, coppe con date e turnover.

Per ogni giornata di lega dopo l’asta stima la probabilità di voto (presenze, infortuni, squalifiche,
turnover nei 5 giorni attorno a una coppa) e il fantavoto atteso (voto, gol, assist, rigori,
cartellini, modificatore della difesa; casa/trasferta e forza dell’avversario). I portieri sono esclusi.
Gol, assist e voto sono avvicinati a quelli tipici del “pedigree” del giocatore (ruolo e percentile
di FVM, calibrati sulla stagione): chi porta bonus non viene giudicato solo su qualche mese storto.

La previsione degli avversari (`src/app/features/auction/models/market.ts`) stima gli svincoli di ogni
squadra (chi vale meno di un rimpiazzo prendibile a poco, chi è fuori per la stagione) e simula 400
volte l’asta a voce: vince chi rilancia di più e paga 1 credito più del secondo. Il rimborso degli
svincoli è uno scenario finché la regola non è nota. Per ogni squadra la pagina mostra lo scenario
più frequente nelle simulazioni, con gli acquisti fatti in quelle stesse simulazioni: tanti quanti gli
svincoli, ruolo per ruolo.

Il nostro piano (`src/app/features/auction/models/plan.ts`) dà a ogni ruolo un valore che pesa per
intero i titolari e poco le riserve, trova con la programmazione dinamica gli acquisti migliori nei
crediti (i prezzi sono quelli che battono gli altri nella simulazione). Parte dalle nostre scelte
(`ourChoices` in `asta.json`: svincoli sicuri e giocatori da non toccare, modificabili dalla pagina) e
aggiunge uno svincolo alla volta finché fa guadagnare almeno 4 punti. “Fino a” è il prezzo oltre il
quale conviene il piano senza quel giocatore; si ricalcola a ogni acquisto segnato.

Per aggiornare i dati con Claude Code c’è la skill `aggiorna-dati-asta` (`.claude/skills/`): scarica le
pagine con `scripts/asta/fetch-fantacalcio.mjs`, ricostruisce i file con
`scripts/asta/build_asta_data.py`, confronta con `scripts/asta/diff_stats.py` e chiede all’utente le
informazioni che mancano (rimborso degli svincoli, data dell’asta, rose cambiate).

## Verifiche

```bash
npm run data:validate
npm run test:import
npm run test:unit
npm run test:e2e
npm run format:check
npm run build
```

I test unitari usano Karma/Jasmine e Chrome Headless. I test end-to-end usano Chrome installato
(`channel: chrome`), avviano l’app su `127.0.0.1:4201` e verificano dataset reale, responsive,
asta, persistenza, URL, filtri, errori e accessibilità con axe.
Screenshot e tracce sono in `test-results/`, esclusa da Git.

`npm run format` applica `.prettierrc.json`. Il repository non ha ESLint:
i controlli statici sono TypeScript strict e i template strict Angular.

## Build e struttura

`ng build` genera la SPA in `dist/fanta-list/browser`. Non sono configurati SSR, prerender, backend
o autenticazione. Sul server statico conserva `data/players.json` e configura il fallback delle rotte
su `index.html`.

```text
src/app/core/                         tema
src/app/features/players/models/      modelli, validazione e URL
src/app/features/players/services/    caricamento, filtri Signals e asta
src/app/features/players/components/  card, tabella, filtri e stato
src/app/features/players/pages/       pagina e bottom sheet
public/data/                         PDF e dataset statico
scripts/                             importazione, correzioni e audit
e2e/                                 verifiche nel browser
```
