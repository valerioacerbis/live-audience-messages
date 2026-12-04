# Live Audience Messages

Il pubblico inquadra un QR code, scrive una dedica dal telefono, e il messaggio
compare sul maxischermo in tempo reale.

Più persone possono usarla, ognuna con il suo account (su invito) e **un
evento**: il suo QR, la sua moderazione, il suo maxischermo, i suoi testi.
Vedi [Account ed eventi](#account-ed-eventi).

```
PUBBLICO → QR → /e/<slug>    → POST /api/messages → DB
                                      ↓
                              campanella realtime
                                      ↓
     /display/<chiave> → GET /api/messages?key=…&since=… → maxischermo
                                      ↑
                              /admin (moderazione, con login)
```

Il maxischermo ha **due pagine**, e si passa dall'una all'altra quando decidi tu:

```
/qr/<chiave>        prima e tra un set e l'altro — solo il QR
   │
   │  (i messaggi intanto arrivano e si accumulano sul server)
   ▼
/display/<chiave>   dal momento in cui parte lo spettacolo — solo messaggi
                    il QR non ricompare mai
```

`<slug>` è pubblico (sta stampato nel QR); `<chiave>` è segreta e apre solo
le pagine di regia. I link esatti di ogni evento sono in `/admin/settings`.

---

## Avvio in trenta secondi

```bash
npm install
npm run dev
```

Non serve Supabase. Non serve Docker. Non serve configurare niente. Serve
solo un account, che si crea con un invito:

```bash
npm run accounts -- invite     # stampa un link /admin/signup?invito=…
```

Crea l'invito **prima** di avviare `npm run dev`: il driver `memory` legge il
suo file una volta sola, all'avvio. Apri il link, crea l'account, dai un
nome all'evento: da lì `/admin/settings` ha tutti i link.

| pagina | indirizzo |
| --- | --- |
| Pubblico | http://localhost:3000/e/&lt;slug&gt; |
| Maxischermo — invito | http://localhost:3000/qr/&lt;chiave&gt; |
| Maxischermo — messaggi | http://localhost:3000/display/&lt;chiave&gt; |
| Moderazione | http://localhost:3000/admin |
| Menu (link e QR, revisione, impostazioni) | http://localhost:3000/admin/menu |
| Gestione account (password `ADMIN_PASSWORD`) | http://localhost:3000/gestione |
| Impostazioni (testi, moderazione, emergenza) | http://localhost:3000/admin/settings |

Con i default l'app gira con un file JSON al posto del database e senza
WebSocket: la latenza è di ~2 secondi invece di ~150 ms, tutto il resto è
identico. Serve per sviluppare, e nella sezione [Piano C](#piano-c--se-al-locale-non-cè-rete)
si scoprirà che serve anche ad altro.

Per provarlo davvero: apri il display su un secondo schermo e lancia

```bash
npm run burst -- --count 50 --window 5 --event <slug>
```

Poi **guarda lo schermo**. Nessuna asserzione sostituisce il vedere se la coda
si smaltisce e se l'ordine tiene.

---

## Account ed eventi

- **Su invito.** Nessuna registrazione aperta: un invito vale per un solo
  account, e nel database ne resta solo l'hash.
- **Nessun account è admin.** Gli account li crea chi gestisce il servizio
  nell'area **`/gestione`**, protetta da una password sola
  (`ADMIN_PASSWORD`) e separata dal pannello degli eventi. Da lì: crea un
  account con nome e password, genera un link d'invito, vede tutti gli account
  e i loro eventi, reimposta password (temporanea, mostrata una volta),
  sospende e riattiva. Il cookie di `/gestione` è firmato con la password:
  cambiarla su Vercel chiude tutte le sessioni aperte. In produzione l'area
  resta chiusa se `ADMIN_PASSWORD` manca o ha meno di 12 caratteri. La colonna
  `role` del database (migration `0005`) resta ma non è più usata.
- **Username e password**, niente email. Una password dimenticata la
  reimposta chi gestisce il servizio (vedi sotto).
- **Un account, un evento.** Lo garantisce un vincolo nel database, non il
  codice: un doppio tap su "Crea" non produce due eventi.
- **L'evento viene sempre dalla sessione.** Nessuna route del pannello accetta
  uno slug o un id di evento dal browser: un account non può moderare, chiudere
  o svuotare l'evento di un altro, nemmeno conoscendone gli id. Ci sono test
  apposta (`tests/unit/service.test.ts`, "isolamento tra eventi").
- **Due identificativi per evento.** Lo slug (8 caratteri, pubblico, nel QR)
  apre solo il form. La chiave (32 caratteri esadecimali, segreta) apre
  `/display` e `/qr`: chi inquadra il QR non arriva alla regia.
- **Tutti i testi pubblici sono dell'evento**: nome, titolo, descrizione,
  segnaposto, pulsante, nota, pagina di conferma, schermata del QR, frase
  finale, frasi pronte. Si cambiano da `/admin/settings`. Un campo rotto o
  mancante ricade sul suo default senza rompere la pagina
  ([`src/lib/domain/eventCopy.ts`](src/lib/domain/eventCopy.ts)).

### Come si crea un account per una nuova serata

1. Apri **`/gestione`** (in produzione
   https://live-audience-messages.vercel.app/gestione) ed entra con
   `ADMIN_PASSWORD`.
2. **Nuovo account**: scegli nome utente e password (o premi "Genera") e
   premi "Crea account". Annota la password: non si può rivedere.
3. Comunica nome e password a chi modera. Al primo accesso su `/admin` dà un
   nome all'evento e trova QR, display e moderazione in "Link e QR".

In alternativa, "Genera link d'invito": chi lo riceve sceglie da sé nome e
password. Un account ha un solo evento: per ogni concerto, un account nuovo.

### Da terminale (riserva)

Gli stessi comandi, per quando `/gestione` non è raggiungibile. **Su quale
database lavorano:** senza `--prod`, quello di `.env.local` (in sviluppo, il
file locale del driver `memory`). Con `--prod`, la produzione, con le chiavi
Supabase di `.env.produzione` (fuori da git: `DB_DRIVER=supabase` più le tre
variabili Supabase). La prima riga stampata dice sempre dove si sta scrivendo.

```bash
npm run accounts -- list [--prod]                        # account esistenti
npm run accounts -- create --user <nome> --password <password> [--prod]
npm run accounts -- invite [--prod]                      # link di invito
npm run accounts -- reset-password --user <nome> --password <nuova> [--prod]
npm run accounts -- disable --user <nome>                # sospende e chiude le sessioni
npm run accounts -- enable --user <nome>
npm run accounts -- assign-event --slug default --user <nome>  # l'evento di prima degli account
```

La pagina del pubblico `/e/<slug>` è in cache (ISR, 5 minuti): centinaia di
telefoni che inquadrano il QR nello stesso minuto non diventano centinaia di
letture dal database. Salvare i testi invalida la cache subito.

---

## Come funziona

### Il modello: campanella e rilettura

L'evento realtime **non contiene il messaggio**. Dice soltanto "c'è qualcosa di
nuovo", e il display risponde facendo una `GET` che è l'unica fonte di verità.

Sembra un giro in più. In cambio risolve cinque problemi con un solo
meccanismo:

| Problema | Perché sparisce |
| --- | --- |
| La chiave anon di Supabase è nel browser: chiunque potrebbe pubblicare un finto messaggio sul canale | Un evento falso provoca solo una `GET` che non restituisce nulla |
| Buco di messaggi dopo una disconnessione | Alla riconnessione il cursore è vecchio: il buco si richiude da solo |
| Il polling di riserva è un secondo percorso da mantenere | Non lo è: è la stessa funzione, chiamata da un timer invece che da un evento |
| Burst di messaggi | Venti segnali in due secondi si raggruppano in **una** richiesta che ne restituisce venti |
| Ordine e duplicati | Il server ordina per `released_at`, il cursore garantisce il resto |

La quarta e la terza sono quelle che contano il giorno del concerto: il
percorso degradato viene esercitato a ogni singola richiesta, quindi non può
rompersi senza che ce ne accorgiamo prima.

Conseguenza: il provider realtime è **intercambiabile**. Il transport è
un'interfaccia di trenta righe in [`src/lib/realtime/transport.ts`](src/lib/realtime/transport.ts).

### La moderazione senza moderatore

Il problema non è filtrare le parolacce. È il suo opposto: se la moderazione
manuale è attiva e nessuno guarda la coda, **il maxischermo resta nero per
tutto il concerto**. Un sistema che funziona perfettamente e non mostra niente.

Da qui il *dead-man switch*: la presenza dell'operatore è un fatto osservato,
non una configurazione. Ogni pagina sotto `/admin` (la coda su `/admin`, le
impostazioni su `/admin/settings`) interroga la stessa coda di continuo, e
quel polling **è** il segnale di presenza. Tenere aperta una qualunque delle
due è l'unico gesto necessario per cambiare il comportamento del sistema.

Il filtro produce tre esiti, non due:

| Esito | Con operatore | Senza operatore |
| --- | --- | --- |
| `clean` | va in coda, un tap per approvarlo — ma se nessuno lo fa entro `AUTO_RELEASE_DELAY_MS` **si libera comunque da solo** | **rilasciato da solo** dopo `AUTO_RELEASE_DELAY_MS` |
| `suspect` (volgarità, link, numeri) | va in coda | **resta fermo per sempre**, non va mai a schermo |
| `blocked` (slur, minacce) | rifiutato, non entra in coda | rifiutato |

Il rilascio automatico dei `clean` non dipende dall'heartbeat di `/admin`:
guarda solo da quanto tempo il messaggio aspetta. Una scheda `/admin` lasciata
aperta ma non guardata da nessuno continuerebbe a mandare heartbeat, e con una
regola legata alla sola presenza dell'operatore il messaggio resterebbe in
coda per sempre — il buco che il dead-man switch doveva evitare. Il timeout
per messaggio lo elimina: "presente" nel senso del filtro conta solo
nell'istante in cui il messaggio arriva.

Tre modalità, commutabili a caldo dalla console:

- **manuale** — niente esce senza un umano. Se chiudi la console, lo schermo si ferma.
- **assistita** — *(default)* il comportamento descritto sopra.
- **automatica** — decide il filtro; i dubbi restano comunque in coda.

Chi invia riceve **sempre la stessa conferma**, qualunque sia l'esito reale. Se
sapesse di essere stato bloccato riproverebbe finché non aggira il filtro, e
chi ha scritto qualcosa di normale non merita di leggere "rifiutato".

Una nota sulle liste italiane in
[`wordlists.it.ts`](src/lib/domain/wordlists.it.ts): a un concerto rock
"che cazzo di serata!" è entusiasmo, non un problema. La volgarità leggera è
`suspect`, le slur sono `blocked`. Sono due cose diverse e vanno trattate
diversamente.

### Il display: due pagine, non due stati

`/qr` mostra l'invito, `/display` mostra i messaggi. Sono rotte separate di
proposito: la regola "una volta partiti i messaggi il QR non ricompare" non è
affidata a una variabile che qualcuno potrebbe rimettere a posto per sbaglio —
le due cose non condividono nemmeno una pagina.

Mentre `/qr` è proiettato i messaggi continuano ad arrivare e si accumulano
**sul server**. Quando apri `/display`, la prima richiesta restituisce
l'arretrato recente e parte tutto, il più vecchio per primo. L'accumulo e il
rilascio non sono stati costruiti: sono una conseguenza del cursore.

Per sapere quando è il momento di passare, guarda i contatori su `/admin`:
sono già lì, sul telefono di chi modera.

Il testo entra lettera per lettera con un blur morbido (libreria `motion`),
con un piccolo zoom continuo per tutta la permanenza a schermo; l'uscita è un
fadeout semplice, non lettera per lettera. `motion` vive solo qui: il form
del pubblico (`src/components/audience/MessageForm.tsx`) resta CSS puro,
perché gira su un telefono con rete cellulare satura dove ogni kilobyte in
più è un invio in meno che va a buon fine.

### Il motore

È un reducer puro — coda, rotazione, dedup, tempi, macchina a stati — senza
React e senza I/O ([`src/lib/display/engine.ts`](src/lib/display/engine.ts)).

**Lo schermo non torna mai vuoto.** I messaggi nuovi hanno sempre la
precedenza; quando non ne arrivano, quelli già passati continuano a girare a
rotazione, senza mai ripetere due volte di fila lo stesso. La scelta di chi
rientra non segue un giro fisso: pesca sempre tra i messaggi mostrati **meno
volte finora** (pareggio casuale) — con uno spettacolo lungo e pochi messaggi è
quello che evita che qualcuno se ne veda ripetuto uno molto più degli altri.
Con un solo messaggio in tutto, quello resta in scena invece di uscire e
rientrare da solo: sarebbe solo un lampeggio.

Il tempo di permanenza è solo il tempo di lettura: cresce con la lunghezza
del messaggio, tra un minimo e un massimo (`NEXT_PUBLIC_DISPLAY_HOLD_*`), e
non dipende né dalla coda né dalla durata del brano. Una frase accorciata
perché ne sono arrivate tante è una frase che nessuno riesce a leggere; se
ne arrivano più di quante ne passino, escono in ordine dopo. In moderazione
si vede ogni quanto torna a schermo la stessa frase, da confrontare con il
proprio spettacolo.

Una conseguenza della rotazione che è costata due righe e vale la pena
conoscere: quando l'operatore ritira un messaggio, questo viene tolto **anche**
dallo storico. Altrimenti tornerebbe a schermo qualche minuto dopo, ed è il
modo peggiore di scoprire che il ritiro non era definitivo. Stesso discorso per
il panic button, che svuota anche la rotazione.

### La chiusura della serata

Un pulsante fisso in `/admin` — non in `/admin/settings`, deve restare
raggiungibile senza uscire dalla coda di moderazione — "Vai alla schermata
finale" (doppio tap) interrompe la rotazione e mostra `ClosingAnimation`
([`src/components/display/ClosingAnimation.tsx`](src/components/display/ClosingAnimation.tsx)):
le tre parole della frase compaiono una alla volta con un ingresso a scatto,
poi resta scritta la frase intera con lo stesso ingresso lettera-per-lettera
dei messaggi del pubblico e uno zoom continuo lentissimo. Il nome non
promette "fine serata": lo stesso pulsante può servire anche a metà concerto,
su un pezzo che chiude solo un set.

La frase è in `EventRecord.closingPhrase` (colonna nullable, migration
[`0003_closing_phrase.sql`](supabase/migrations/0003_closing_phrase.sql)),
editabile a caldo dalla sezione "Schermata finale" di `/admin/settings` senza
redeploy. `NEXT_PUBLIC_CLOSING_PHRASE` resta solo il default applicativo,
usato quando l'admin non ne ha ancora impostata una (`null` in DB). Viaggia
nello stesso payload di `getFeed` di `ended` (`closingPhrase: string`, già
risolta al default lato server), quindi un cambio fatto in `/admin/settings`
raggiunge `/display` entro un ciclo di polling, sia a schermo di chiusura già
mostrato sia prima.

Limite di `NEXT_PUBLIC_CLOSING_PHRASE_MAX_LENGTH` grafemi (default 60): sta da
sola al centro dello schermo, non in coda a un messaggio, e deve restare
leggibile da lontano su una riga o due. Stessa sanitizzazione del corpo del
messaggio del pubblico (`sanitizeText`/`countGraphemes`), verificata sia
lato client (contatore che disabilita "Salva") sia lato server
(`setClosingPhrase` in `src/lib/service/admin.ts`).

Riusa esattamente il modello "campanella + rilettura": `status` dell'evento
(`live`/`ended`, già in `EventRecord`) è la fonte di verità, `event.ended` ed
`event.started` sono solo campanelle che invitano il display a rifare una GET,
e `getFeed` porta la verità (`ended: boolean`) nello stesso payload dei
messaggi — nessun nuovo canale, nessuno stato solo-realtime.

**Bidirezionale, non un lucchetto a senso unico**: se il moderatore riapre la
rotazione (stesso pulsante, ora "Rimetti i messaggi a schermo" — doppio tap, non
tocca i messaggi) il display torna alla rotazione da solo entro un ciclo di
polling, senza bisogno di un ricaricamento manuale. Serve sia per un tap dato
per sbaglio la sera vera, sia per provare l'animazione in anteprima senza
dover smontare l'evento di test.

---

## Passare a Supabase

Serve per la produzione: su Vercel ogni funzione ha il proprio processo, quindi
il driver `memory` non può funzionare (e infatti si rifiuta di partire lì).

1. Crea un progetto su [supabase.com](https://supabase.com) — piano gratuito,
   **regione EU**. Segnati quale scegli: la regione delle funzioni Vercel in
   `vercel.json` deve corrispondere, o ogni messaggio inviato dal pubblico
   paga un viaggio in piu' attraverso l'Europa su ognuno dei suoi round trip
   verso il database. Il progetto usa West EU (Ireland) e quindi `dub1`.
2. Apri *SQL Editor* e incolla, in ordine, ogni file di
   [`supabase/migrations/`](supabase/migrations/): `0001_init.sql`,
   `0002_message_source.sql`, `0003_closing_phrase.sql`, `0004_accounts.sql`,
   `0005_roles.sql`.
3. In *Project Settings → API* copia URL, `anon key` e `service_role key`.
4. Scrivi `.env.local`:

```bash
DB_DRIVER=supabase
NEXT_PUBLIC_REALTIME_DRIVER=supabase
NEXT_PUBLIC_SUPABASE_URL=https://xxxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=ey...
SUPABASE_SERVICE_ROLE_KEY=ey...

IP_HASH_SALT=$(openssl rand -hex 32)
ADMIN_PASSWORD=$(openssl rand -hex 32)   # solo diagnostica: /api/health?k=…
```

> La `service_role key` scavalca le policy RLS. Non deve **mai** avere il
> prefisso `NEXT_PUBLIC_`, altrimenti finisce nel bundle del browser.

RLS è attiva su tutte le tabelle senza alcuna policy: la chiave anon non può
leggere né scrivere niente. Tutto passa dalle API route. Dalla `0004` anche le
funzioni SQL sono eseguibili solo dalla service role: senza, la chiave anon
(che è nel bundle del browser) potrebbe chiamare `insert_message_idempotent`
saltando filtro e rate limit.

## Deploy su Vercel

```bash
npx vercel
```

Poi in *Settings → Environment Variables* metti le stesse variabili di
`.env.local`. `vercel.json` fissa già la regione a `dub1` (Dublino), che è la
**stessa regione del progetto Supabase** — West EU (Ireland).

Non è un dettaglio di ottimizzazione: l'invio di un messaggio fa tre round trip
in sequenza verso il database, quindi ogni millisecondo di distanza si moltiplica
per tre e lo paga chi sta col telefono in mano davanti al pulsante che gira. Se
un giorno sposti il progetto Supabase, sposta anche questa riga.

**Anti-pausa (fatto).** Il piano free di Supabase mette in pausa il progetto
dopo 7 giorni senza richieste API — pausa vera, richiede un "Restore" manuale
dalla dashboard. `vercel.json` contiene un cron che chiama `/api/health` una
volta al giorno (limite del piano Hobby): la funzione esegue query vere contro
Supabase, quindi conta come attività e il progetto non si addormenta mai fra
una sessione di lavoro e l'altra.

**Warm-up per la serata (opzionale ma consigliato, da fare a ridosso
dell'evento).** Una volta al giorno non basta a evitare il cold start sulla
prima persona che scrive quella sera: punta un pinger esterno gratuito
(es. UptimeRobot, cron-job.org) su `/api/health` ogni 5 minuti nelle ore
dell'evento — il cron di Vercel da solo, sul piano Hobby, non arriva a questa
cadenza.

Il QR per la serata si scarica da `/admin/settings` (SVG per la stampa, o
PNG). In alternativa, da terminale:

```bash
npm run qr -- --url https://tuo-dominio.vercel.app/e/<slug> --out qr.svg
```

---

## Sicurezza

| Difesa | Dove |
| --- | --- |
| Idempotenza (`clientMsgId` unico) | Impedisce il doppione a schermo quando la risposta si perde e l'utente ritocca INVIA |
| Rate limit sessione / IP / globale | Postgres, tre count su indice. **Controllato dopo l'idempotenza**: un rinvio non è un messaggio nuovo. Le soglie sono tarate su ~350 spettatori — vedi sotto |
| Honeypot + tempo minimo di compilazione | Scarto silenzioso: risposta identica a un successo |
| Payload ≤ 2 KB, solo `application/json` | Rifiutato prima del parsing |
| Rimozione bidi / zero-width / zalgo | Un carattere RLO fa leggere a schermo l'opposto di quello che l'operatore ha approvato |
| Conteggio in grafemi | Un'emoji vale 1: il contatore del telefono e il server dicono lo stesso numero |
| IP salvato solo come hash con salt | Serve a contare, non a identificare |
| CSP stretta, nessun dominio esterno | Font self-hosted, QR generato in locale |
| Nessun CORS | Un endpoint pubblico non deve essere aperto a chiunque |
| `react/no-danger` come errore di lint | L'escaping di React è l'ultima linea di difesa |

### Perché il limite per IP è alto, e non è un errore

Con una platea da centinaia di persone il limite per indirizzo IP smette di
essere quello che sembra. Dietro il NAT del locale, e dietro il CGNAT degli
operatori mobili, decine di spettatori diversi arrivano dallo **stesso** IP —
e Vercel non pubblica record IPv6, quindi anche i telefoni che navigano in
IPv6 escono dal NAT64 dell'operatore e restano raggruppati.

Un tetto basso quindi non ferma chi spamma: spegne gruppi interi di spettatori
che non hanno ancora scritto niente, e lo fa mostrando loro *"Hai già inviato
diversi messaggi"*. È il modo peggiore di fallire, perché sembra funzionare.

Le tre soglie fanno tre mestieri diversi, e solo la prima riguarda le persone:

| Ambito | Valore | A cosa serve davvero |
| --- | --- | --- |
| sessione | 1 / 30s | Equità tra spettatori. È l'unico limite pensato per le persone |
| IP | 500 / 10min | Tetto contro un flood da sorgente unica. Sta sopra qualunque grappolo reale (l'intera platea che scrive una volta sono 350) |
| globale | 1000 / 60s | Circuit breaker per il database. Il traffico legittimo massimo con 350 persone è ~700/min |

`0` disattiva un ambito — **non** lo porta a zero messaggi consentiti. È la
leva da tirare la sera stessa se comparissero 429 di ambito `ip`, e la
semantica è quella perché il valore che qualcuno scriverebbe in `.env` per
dire "questo limite non lo voglio" non deve poter spegnere la serata.

### Perché Turnstile è spento di default

È implementato e si accende con una variabile d'ambiente, ma parte disattivato,
e la scelta va contro l'istinto.

Turnstile aggiunge una dipendenza da un CDN esterno **nel percorso critico**: se
la rete del locale è satura o filtra qualcosa, il pubblico non riesce più a
inviare e dal palco non si può fare niente. Per una serata di due ore il rischio
di indisponibilità è peggiore del rischio bot.

Se il link finisce in giro, si accende in trenta secondi:

```bash
NEXT_PUBLIC_TURNSTILE_ENABLED=true
NEXT_PUBLIC_TURNSTILE_SITE_KEY=...
TURNSTILE_SECRET_KEY=...
TURNSTILE_FAIL_OPEN=true   # se Cloudflare non risponde, lascia passare
```

---

## RUNBOOK — la sera del concerto

Due volte su tre, quando un sistema come questo fallisce dal vivo non è il
software: è la rete del locale o il portatile che si addormenta.

### Il giorno prima

- [ ] `npm run build` senza errori, deploy fatto e provato
- [ ] `/api/health` risponde `ok: true` con i driver giusti
- [ ] QR scaricato da `/admin/settings`, stampato **e provato** con due telefoni diversi
- [ ] Testi dell'evento riletti sul telefono, pagina di conferma compresa
- [ ] `ADMIN_PASSWORD` e `IP_HASH_SALT` cambiati rispetto ai default
- [ ] Username e password dell'account comunicati (a voce o su carta) a chi modera
- [ ] Demo offline generata **dopo** l'ultima modifica a frasi o grafica:
      copia le "Frasi pronte" da `/admin/settings` in un file di testo, poi
      `npm run offline-demo -- --phrases frasi.txt --name "<nome evento>" --closing "<frase finale>"`.
      Il file `assets/offline/display-demo.html` va sul desktop del portatile
      del display (e su una chiavetta), aperto una volta **con il wifi spento**

### Al soundcheck

- [ ] Display su connessione **dedicata** (ethernet o hotspot 4G proprio), mai
      sul wifi del pubblico
- [ ] Sospensione e screensaver **disattivati a livello di sistema operativo** —
      la Wake Lock API copre lo schermo, non tutto
- [ ] `/qr/<chiave>` e `/display/<chiave>` aperti in **due schede**, entrambe a schermo intero:
      durante il concerto si passa dall'una all'altra, non si digitano URL al buio
- [ ] Su `/display`, click su "Entra in scena" e fullscreen verificato
- [ ] Tasto `X` provato sul display a schermo intero: `X` → demo (pallino
      viola `DEMO`), `X` → di nuovo il display vero
- [ ] **Finestra di riserva**: `/display/<chiave>?demo=1` aperta in una **seconda
      finestra** del browser (non una scheda della stessa), "Entra in scena",
      fullscreen, e lasciata lì. Una volta caricata non ha più bisogno di rete.
      Riconoscibile da vicino: pallino viola e scritta `DEMO` in basso a sinistra
- [ ] `npm run burst -- --count 30 --window 3` e schermo guardato per un minuto
- [ ] Prova di disconnessione: stacca la rete del display per trenta secondi.
      Deve continuare a mostrare la coda e riprendere da solo, senza che il
      pubblico se ne accorga
- [ ] Modalità di moderazione decisa e impostata su `/admin/settings`
- [ ] Pulsante rosso "Svuota lo schermo" (in `/admin/settings`) mostrato a chi modera
- [ ] Frase di chiusura impostata su `/admin/settings` (o default
      `NEXT_PUBLIC_CLOSING_PHRASE` confermato) e letta ad alta voce
- [ ] Animazione di chiusura provata almeno una volta: "Vai alla schermata
      finale" in `/admin` (doppio tap), verificata su `/display`, poi "Rimetti
      i messaggi a schermo" (doppio tap) per tornare alla rotazione prima del
      concerto vero

### Durante

- Si parte su `/qr`. Quando ci sono abbastanza messaggi in coda (li vedi su
  `/admin`), passa alla scheda `/display`: da lì in poi solo messaggi
- Il pallino in basso a sinistra del display: verde = realtime, azzurro =
  polling *(va bene lo stesso)*, rosso = rete assente, viola con `DEMO` =
  sei sulla finestra di riserva. Accanto, due numeri come `60 · 8`:
  messaggi ricevuti · quanti devono ancora essere mostrati
- Prima di premere **Entra in scena**, sotto il pulsante leggi quante frasi
  sono pronte a girare (si aggiorna ogni 5 s), più quelle ancora in
  moderazione se ce ne sono. Si entra anche premendo **Invio**, senza mouse
- A fine concerto, senza moderatore: **Spazio** sul display manda in onda la
  schermata di chiusura, un secondo Spazio torna alla rotazione. Vale solo
  per quello schermo (non chiude la serata in `/admin`) e funziona anche nel
  piano B e senza rete. Se poi il moderatore chiude o riapre la serata, lo
  schermo segue lui
- Se qualcosa di brutto arriva a schermo: **Svuota lo schermo adesso** in
  `/admin/settings` (chiede due tap)
- Se la coda si allunga troppo, passa a **automatica** dalla console
- A fine serata: **Chiudi la serata** in `/admin` (chiede due tap). Definitivo
  per il pubblico, ma non per te: **Riapri la serata** (stesso posto, stesso
  doppio tap) se serve tornare indietro

### Se qualcosa va storto

| Sintomo | Cosa fare |
| --- | --- |
| Il QR è ancora a schermo e i messaggi non partono | Sei sulla scheda `/qr`: passa a `/display` |
| Lo schermo non mostra niente e la coda è piena | Nessuno sta moderando in modalità *manuale*: passa ad *assistita* |
| Lo schermo è fermo, il pallino è rosso | Controlla la rete del display. La coda già scaricata continua comunque |
| Arrivano troppi messaggi | Alza `RL_SESSION_WINDOW_MS`. Quelli già arrivati escono in ordine, ognuno con il suo tempo di lettura |
| "Hai già inviato diversi messaggi" a chi non ha scritto niente | Sono più spettatori dietro lo stesso IP dell'operatore. Su Vercel metti `RL_IP_MAX=0` e redeploy: l'ambito si spegne, sessione e circuit breaker restano |
| Spam da fuori | Accendi Turnstile |
| Il display vero è bloccato e non riparte (sito giù, Supabase giù, rete giù) | Piano B qui sotto: passa alla finestra `/display/<chiave>?demo=1` già aperta |

### Piano B — modalità demo

Quando il display vero non si riprende da solo in un paio di minuti, non si
fa diagnosi in scena: si manda a schermo la demo, che fa girare solo le
frasi pronte dell'evento (quelle di `/admin/settings`, già dentro la pagina)
senza rete, senza database e senza moderazione. A schermo è identica al display vero.

1. **Tasto `X` sulla tastiera del portatile del display**: passa alla demo
   nella stessa pagina, senza ricaricare niente e senza uscire dal
   fullscreen — funziona anche con la rete già staccata. Un'altra `X` torna
   al display vero, che si risincronizza da solo. (Il tasto si cambia con
   `NEXT_PUBLIC_DISPLAY_DEMO_KEY`.) Serve che la finestra del display abbia
   il focus: se hai appena usato un'altra finestra, cliccaci sopra prima.
2. **Finestra pre-caricata** (preparata al soundcheck), se la pagina del
   display vero si è piantata del tutto o l'hai ricaricata mentre il sito era
   giù: `Cmd+Tab` / `Alt+Tab` sulla finestra `/display/<chiave>?demo=1`.
3. **Se quella finestra non c'è più** (browser riavviato, portatile
   ripartito) e il sito risponde: apri `/display/<chiave>?demo=1` e premi "Entra in
   scena".
4. **Se il sito non si carica per niente**: doppio click su
   `display-demo.html` sul desktop (o dalla chiavetta), "Entra in scena". È un
   file unico, si apre dal disco, non chiede niente a nessuno.

Da sapere prima: la demo salva lo schermo, non il pubblico. Chi scrive dal
telefono mentre il sito è giù vede un errore, e i messaggi veri non arrivano
alla demo. Quando il sito torna, si ritorna alla finestra `/display` vera: si
risincronizza da sola.

L'interruttore sta nell'URL e non in `/admin/settings` di proposito:
un'impostazione salvata nel database non si potrebbe accendere proprio quando
il database è il pezzo che non risponde. Per lo stesso motivo non serve un
secondo progetto Vercel: condividerebbe piattaforma e database con il primo,
cioè i due guasti più probabili.

---

## Piano C — se al locale non c'è rete

Non è implementato, ma non è precluso: repository e transport sono già
interfacce, e il driver `memory` esiste già ed è testato.

Girando l'app su un portatile con hotspot — pubblico collegato a quello —
servirebbe sostituire due implementazioni, non riscrivere l'applicazione.
Decisione da prendere solo dopo il sopralluogo, e lo sapremo settimane prima.

---

## Struttura

```
src/
├─ app/
│  ├─ page.tsx                 /                  home: cos'è, accedi, codice d'invito
│  ├─ e/[slug]/page.tsx        /e/<slug>          pubblico (ISR) + anteprima social
│  ├─ qr/[key]/page.tsx        /qr/<chiave>       maxischermo: invito
│  ├─ display/[key]/page.tsx   /display/<chiave>  maxischermo: messaggi (?demo=1: solo frasi pronte, senza rete)
│  ├─ admin/page.tsx           /admin             moderazione: solo la coda e un pulsante "Menu" (o "Crea il tuo QR")
│  ├─ admin/menu/page.tsx      /admin/menu        tutto il resto: link e QR, revisione, impostazioni, account, esci
│  ├─ admin/settings/page.tsx  /admin/settings    schede: Testi (con anteprime) · Moderazione · Emergenza
│  ├─ admin/login, signup      accesso e registrazione su invito
│  └─ api/
│     ├─ messages/             POST invio (slug) · GET feed (chiave) · seen (chiave)
│     ├─ display/ready         frasi pronte prima di "Entra in scena"
│     ├─ admin/                queue (+heartbeat) · moderate · control · session · signup · logout · event
│     └─ health/               diagnostica e warm-up
├─ components/
│  ├─ audience/                form del pubblico
│  ├─ display/
│  │  └─ renderers/            ← punto di innesto dello STEP 2
│  └─ admin/                   console di moderazione
└─ lib/
   ├─ config.ts / config.public.ts    tutti i parametri, un posto solo
   ├─ domain/                  logica pura: zero I/O, zero React, 100% testata
   ├─ auth/                    hash scrypt delle password, token di sessione
   ├─ db/                      memory.ts · supabase.ts dietro un'interfaccia
   ├─ display/                 engine (reducer puro) · stream · tempi
   ├─ realtime/                transport (browser) · publish (server)
   └─ service/                 orchestrazione, usata da route e script
```

La regola: **`lib/domain` non importa niente** — né React, né Next, né
Supabase. È logica pura che gira in millisecondi nei test. `lib/db` è l'unico
posto che sa cosa sia Supabase. I componenti non fanno mai I/O diretto.

---

## Comandi

```bash
npm run dev         # sviluppo
npm run build       # build di produzione
npm test            # 165 test
npm run typecheck   # TypeScript strict
npm run lint
npm run burst       # prova di carico da guardare a schermo (--event <slug>)
npm run qr          # genera il QR
npm run offline-demo  # display demo in un unico HTML offline (--phrases file.txt)
npm run accounts    # inviti, reset password, sospensioni
```

---

## STEP 2 — l'organismo digitale

L'architettura è già predisposta. Il motore espone `all` (tutti i messaggi
della serata, non solo quello in scena) proprio perché la "rete viva" non
mostra *un* messaggio: mostra l'insieme accumulato di tutti, dove ogni
messaggio è un nodo che resta.

Aggiungere un renderer WebGL significa scrivere un componente che implementa
[`RendererProps`](src/components/display/renderers/types.ts) e registrarlo:

```ts
export const RENDERERS = {
  basic: BasicRenderer,
  network: NetworkRenderer,   // ← STEP 2
};
```

Poi `/display?renderer=network`. Backend, API, realtime e motore del display
non vengono toccati — ed è possibile tornare a `basic` con un tasto se al
soundcheck il WebGL fa i capricci sul portatile del service.
