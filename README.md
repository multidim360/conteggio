# Conta presenze

Pagina web per contare in tempo reale i presenti in una struttura con più auditorium.

- **Amministratore** (`#/admin`): carica le planimetrie (una per auditorium o piano), disegna i settori, modifica nomi e capienze, avvia e programma i conteggi, scarica il PDF di riepilogo. La pagina è divisa nelle schede **Planimetrie/Settori** (disegno, file di configurazione, link per chi conta), **Timer/Conteggi** e **Risultati/Esportazione** (mappe, parziali correggibili, PDF).
- **Chi conta** (link o QR, senza registrazione): sceglie il settore e inserisce o corregge il numero.
- **Totali** per auditorium e generale (solo amministratore), aggiornati in tempo reale.

GitHub Pages pubblica la pagina; i dati condivisi stanno in **Firebase Realtime Database**, perché GitHub Pages da solo non può salvare né sincronizzare dati. Non serve alcuna compilazione.

## Prova subito (modalità demo)

Finché `js/config.js` è vuoto, i dati restano nel browser. In una cartella del progetto:

    python -m http.server 8000

Apri `http://localhost:8000/` e premi **ADMIN** (password di prova `2027`). Il doppio clic su `index.html` non funziona: serve un server).

## 1. Pubblica su GitHub

1. Crea un repository, per esempio `conta-presenze`.
2. Carica il contenuto di questa cartella:

       git init
       git add .
       git commit -m "Prima versione"
       git branch -M main
       git remote add origin https://github.com/TUO-UTENTE/conta-presenze.git
       git push -u origin main

3. **Settings → Pages → Build and deployment**: Source *Deploy from a branch*, branch `main`, cartella `/ (root)`.
4. Dopo qualche minuto il sito è su `https://TUO-UTENTE.github.io/conta-presenze/`.

Con un account GitHub gratuito, Pages richiede un repository pubblico. Il codice è pubblico, i dati no: restano in Firebase.

## 2. Crea il progetto Firebase

1. Su https://console.firebase.google.com crea un progetto (piano gratuito *Spark*; Analytics non serve).
2. **Realtime Database → Crea database**: scegli una località europea e la modalità *bloccata*.
3. Nella scheda **Regole** del database incolla tutto il contenuto di `database.rules.json` e premi **Pubblica**.
4. **Authentication → Metodo di accesso**: abilita **Anonimo**.
5. **Authentication → Impostazioni → Domini autorizzati**: aggiungi `TUO-UTENTE.github.io`.
6. **Impostazioni progetto → Le tue app → Web (`</>`)**: registra l'app e copia `apiKey`, `authDomain`, `databaseURL`, `projectId`, `appId` in `js/config.js`. Se manca `databaseURL`, copialo dalla pagina del Realtime Database.
7. Fai commit e push di `js/config.js`.

`apiKey` non è una password: può stare in un repository pubblico. La protezione è data dalle regole del passo 3.

## 3. Imposta la password ADMIN

In **Realtime Database → Dati** crea il nodo `secret` con figlio `adminPassword`. Il valore deve essere un **testo**: scrivilo tra virgolette, `"2027"`.

Poi apri il sito e premi **ADMIN** in alto a destra. La password resta nel database, non nel codice pubblico, e si cambia da qui.

Quattro cifre si indovinano facilmente per tentativi: prima dell'uso reale scegline una più lunga.

## Uso

1. **+ Carica planimetria** (PNG, JPG, WEBP, SVG; se hai un PDF, esportalo prima come immagine).
2. **+ Disegna settore**: tocca gli angoli, poi **Chiudi settore**. Seleziona un settore per rinominarlo, dare una capienza o trascinarne i punti.
3. Condividi il link o il QR in fondo alla pagina. **Copia link del settore** apre direttamente quel settore.
4. Prima di un nuovo evento: scarica il **PDF riepilogo** se vuoi conservare i dati. Ogni nuovo conteggio parte da zero.

**Genera un nuovo link** invalida il precedente: chi ha il vecchio link non può più registrare numeri.

## Rotazione, colori e timer

- **Ruota ↻** (accanto a «Disegna settore»): gira la planimetria di 90° in senso orario a ogni tocco. I settori già disegnati restano al loro posto e chi conta vede la mappa girata allo stesso modo.
- **Colore**: selezionando un settore compaiono 8 colori pronti e un selettore libero. Un settore pieno (capienza raggiunta) è comunque segnato con un contorno rosso tratteggiato.

## Salvare e ricaricare le planimetrie

**Esporta configurazione** crea un file `.json` con il nome che scegli: planimetrie (immagini comprese), settori, colori, capienze e rotazione. **Importa configurazione** sostituisce planimetrie e settori attuali con quelli del file. Orari e numeri non sono nel file.

## Orari dei conteggi

**Richiedi conteggio immediato** avvia subito un conteggio della durata scelta. **PDF riepilogo** riporta, per ogni conteggio già iniziato, data e orario, totale e parziali per auditorium / piano.

In alto nella pagina admin, **+ Orario conteggio**: data e ora di inizio, durata in minuti, data e ora da cui mostrare il messaggio agli utenti. Si possono programmare più conteggi (non sovrapposti); ognuno ha i propri numeri.

Messaggio per gli utenti (uno solo, il conteggio più vicino):

| Momento | Messaggio |
|---|---|
| Dalla data di visualizzazione | Inizio prossimo conteggio ore 15:00 (con la data se non è oggi) |
| Ultimi 10 minuti | Inizio conteggio fra 09:59 |
| Durante | Conteggio in corso... [Fine conteggio: 14:59], con linea lampeggiante |
| Per 30 minuti dopo la fine | Conteggio chiuso (· Prossimo conteggio ore 17:00) |
| Poi | Prossimo conteggio ore 17:00, oppure Conteggio scaduto se non ce ne sono altri |

Chi conta può scrivere i numeri solo durante il conteggio. Senza orari programmati è tutto bloccato. Il blocco è controllato anche dalle regole del database.

**Aggiornando da una versione precedente** ripubblica `database.rules.json`. Timer e numeri salvati con la versione precedente non vengono ripresi: se servono, annotali prima di aggiornare.

## Cose da sapere

- Il piano gratuito consente 100 connessioni simultanee, 1 GB di dati e 10 GB di download al mese (https://firebase.google.com/pricing). Ogni scheda aperta è una connessione.
- Chiunque abbia il link può modificare qualsiasi settore: condividilo solo con chi conta.
- **+1 / −1** si sommano correttamente anche se due persone contano lo stesso settore. **Imposta** sostituisce il valore: vale l'ultimo inserimento.
- Se cade la connessione compare un avviso: non chiudere la pagina finché non sparisce.
- Per conservare una copia dei risultati scarica il PDF di riepilogo.

## File

| File | Contenuto |
|---|---|
| `js/config.js` | Configurazione Firebase (l'unico file da modificare) |
| `js/app.js` | Navigazione |
| `js/admin.js`, `js/user.js` | Le due modalità |
| `js/store.js` | Accesso ai dati (Firebase o demo) |
| `js/ui.js`, `style.css` | Mappa, totali, aspetto |
| `database.rules.json` | Regole di sicurezza |
| `vendor/qrcode.js` | qrcode-generator di Kazuhiko Arase (licenza MIT) |

## Versione offline per provare su telefono

`python build-offline.py` genera `conta-presenze-offline.html`, un file unico (circa 50 KB) che non richiede server, internet né Firebase. Funziona solo in modalità prova: il tasto **ADMIN** in alto a destra (password `2027`) apre l'amministrazione sullo stesso dispositivo, e i dati restano nel browser.
