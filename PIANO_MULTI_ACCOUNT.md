# Piano — più account, un evento ciascuno

Documento di ripresa, scritto il 2026-10-27. Leggibile da zero: riassume
l'analisi fatta in sessione e le decisioni prese col committente.

> **Stato (2026-10-27): fasi 1–6 implementate sul branch `feat/multi-account`.**
> Cosa è verificato, cosa no e come si va in produzione: vedi la sezione
> "Multi-account" in cima a [NEXT_STEPS.md](NEXT_STEPS.md). Differenze
> rispetto a questo piano, decise durante il lavoro:
>
> - gli script sono un solo comando, `npm run accounts -- <invite | reset-password | disable | enable | assign-event>`;
> - c'è un campo in più, `footnote` (la nota sotto il pulsante di invio);
> - il feed del display, la telemetria `seen` e il conteggio di "Entra in
>   scena" (`/api/display/ready`) usano la chiave segreta, non lo slug;
> - `/api/health` non parla più di un evento: fa solo una query di prova;
> - la `0004` toglie anche ad `anon` il permesso di chiamare le funzioni SQL
>   (`insert_message_idempotent` era chiamabile dal browser, saltando filtro
>   e rate limit: un buco che c'era già prima);
> - la demo offline non legge il database: prende le frasi da un file di
>   testo (`--phrases`), nello stesso formato del campo in /admin/settings.

## Obiettivo

Oggi l'app serve un solo evento (Smooth Criminals, tributo a Michael Jackson),
con una sola password admin e tutti i testi scritti nel codice. L'obiettivo è
che più persone possano usarla, ognuna col proprio account:

- l'account si crea **solo su invito**;
- ogni account ha **un solo evento** (un QR), con moderazione, display e
  impostazioni propri;
- **tutti i testi pubblici sono personalizzabili** dall'account;
- il logo sparisce: niente immagini, solo testo.

## Decisioni prese (non riaprire)

| Tema | Decisione |
| --- | --- |
| Registrazione | Su invito. Gli inviti li genera l'admin da /admin/accounts (o da terminale). |
| Credenziali | Username + password. Nessuna email: la password la sceglie chi si registra; se la dimentica, l'admin ne genera una temporanea. |
| Ruoli | `admin` (chi gestisce il servizio) e `organizer` (tutti gli altri). |
| Uso | Gratuito, tra conoscenti. La vendita e un'eventuale versione Pro si valutano dopo. |
| Eventi per account | Uno. Vincolo `unique` su `events.owner_id`, facile da togliere in futuro. |
| Testi | Tutti personalizzabili (elenco sotto). I messaggi di errore restano uguali per tutti. |
| Logo | Rimosso. Upload eventuale solo in una fase successiva. |
| Auth | Fatta in casa (`scrypt` di Node + tabella sessioni), **non** Supabase Auth: il browser non parla mai col database, ed è bene che resti così. |
| Branch | Lavoro su branch dedicato. `v0.4.2` è la versione Smooth Criminals e resta intatta. |

## Testi da rendere personalizzabili

Oggi stanno nei file indicati. Diventano campi dell'evento, salvati in una
colonna `copy jsonb` e validati con zod. **Un campo mancante o non valido
ricade sul default neutro, campo per campo**: un testo rotto non deve mai
rompere la pagina.

| Campo | Dove appare oggi | Valore attuale (Smooth Criminals) |
| --- | --- | --- |
| `eventName` | [page.tsx](src/app/page.tsx), [QrScreen](src/components/display/QrScreen.tsx), [StandbyScreen](src/components/display/StandbyScreen.tsx), metadata | Smooth Criminals |
| `title` | page.tsx, metadata, anteprima social | Fai una promessa. Cambia il mondo. |
| `description` | page.tsx, metadata | Cosa sei disposto a fare, da oggi, … |
| `messagePlaceholder` | [MessageForm](src/components/audience/MessageForm.tsx) | Es. Da stasera scelgo di essere presente … |
| `messageLabel` (accessibilità) | MessageForm | La tua promessa |
| `namePlaceholder` | MessageForm | Il tuo nome (facoltativo) |
| `submitLabel` | MessageForm | Invia |
| `thanksEyebrow` | [PromiseSent](src/components/audience/PromiseSent.tsx) | Promessa fatta |
| `thanksTitle` | PromiseSent | Ogni grande cambiamento comincia così. |
| `thanksBody` | PromiseSent | Presto la leggerà tutta la sala … Man in the Mirror … |
| `writeAnotherLabel` | PromiseSent | Fai un'altra promessa |
| `qrTitle` | QrScreen | Il cambiamento comincia da te |
| `qrSubtitle` | QrScreen | Inquadra il codice e lascia la tua promessa |
| `closingPhrase` | display (già in DB: `events.closing_phrase`) | Make that change |
| `fillerPhrases` (lista) | [syntheticPhrases.ts](src/lib/domain/syntheticPhrases.ts) | le frasi pre-scritte attuali |

La frase dell'attesa ("Puoi farne un'altra tra N s") resta comune a tutti.

I testi attuali vengono copiati nell'evento del tuo account durante la
migration: la versione Smooth Criminals non si perde. I default per i nuovi
account sono neutri (es. "Scrivi un messaggio, comparirà sul maxischermo").

## Fasi

Ogni fase si chiude con test verdi, typecheck e lint. Dalla fase 2 in poi,
prima di provare in locale si controlla `/api/health`: vedi la nota sul dev
server nelle memorie di progetto.

### Fase 1 — Dati

- Migration `0004_accounts.sql`:
  - `users` (id, username unique e minuscolo, password_hash, created_at, disabled_at);
  - `sessions` (token_hash, user_id, expires_at): il cookie contiene un token
    casuale, il database solo il suo hash;
  - `invites` (code_hash, created_at, used_at, used_by);
  - su `events`: `owner_id` (unique, nullable per la riga esistente fino
    all'assegnazione), `display_key` (segreta, casuale), `copy jsonb`.
- `src/lib/domain/eventCopy.ts`: schema zod dei testi, default neutri e la
  funzione che fonde campo per campo. Logica pura, testabile.
- `Repository`: metodi per utenti, sessioni, inviti, evento per owner e per
  display key, salvataggio dei testi. In **entrambi** i driver (`memory` e
  `supabase`).
- `ensureEvent` non viene più chiamato dalle route pubbliche: uno slug
  sconosciuto risponde 404, invece di creare un evento.

### Fase 2 — Autenticazione

- `scrypt` + `timingSafeEqual` per le password; sessione di 12 ore come oggi.
- `requireUser()` al posto di `requireAdmin()`: restituisce utente ed evento.
- **Tutte le API admin ricavano l'evento dalla sessione.** Il campo
  `eventSlug` sparisce dal corpo e dalla querystring delle richieste admin: è
  il punto che impedisce a un account di moderare l'evento di un altro.
- Pagine: `/admin/login` (esiste, va adattata a username + password) e
  `/admin/signup?invito=…`.
- Script: `npm run invite` (stampa un codice monouso), `npm run reset-password
  -- --user <nome>`, `npm run disable-user -- --user <nome>`.
- `ADMIN_PASSWORD` resta solo per `/api/health?k=…` (diagnostica).

### Fase 3 — L'evento dall'URL

- Pubblico: `/e/[slug]` (slug casuale e corto, generato alla creazione).
- Display e QR: `/display/[displayKey]` e `/qr/[displayKey]`: chi non ha il
  link non apre il display di un altro.
- Via ogni `publicConfig.event.slug` (circa 20 punti) e
  `NEXT_PUBLIC_EVENT_SLUG`. Chiude anche il punto D2 di NEXT_STEPS.
- Le vecchie `/`, `/display`, `/qr`: vedi "Punti aperti".

### Fase 4 — Testi dinamici

- Pagina pubblica, `PromiseSent`, `QrScreen`, `StandbyScreen` leggono i
  testi dell'evento. La pagina pubblica resta un Server Component: i testi
  arrivano nell'HTML, nessuna fetch in più dal telefono.
- `generateMetadata` e `opengraph-image` diventano per evento, sotto `/e/[slug]`.
- Logo tolto da `page.tsx`; `public/logo.webp` e le icone a tema vanno
  sostituiti con versioni neutre.
- Le frasi di riempimento (`add-synthetic`) vengono dall'evento, non più dal
  file.

### Fase 5 — Dashboard

- `/admin` senza evento → schermata "Crea il tuo QR" (nome evento, poi crea).
- `/admin/settings` si arricchisce con la sezione "Testi" (anteprima
  dei campi con contatore dei caratteri, come per la frase finale) e la
  sezione "Link": pagina pubblica, display, QR, download del QR in SVG/PNG.
- Moderazione e review restano come sono: cambia solo da dove prendono
  l'evento.

### Fase 6 — Verifica

- Test di isolamento: con due account, A non legge, non modera e non chiude
  l'evento di B, e non ne vede il display senza la chiave.
- Test della fusione dei testi (campo vuoto, troppo lungo, tipo sbagliato →
  default).
- `npm run sim` contro due eventi in parallelo.
- Verifica visiva su telefono vero: pagina pubblica e thank you page con
  testi lunghi.

### Dopo (non in questo giro)

Upload del logo, colori per evento, demo offline scaricabile dalla
dashboard, pannello admin per gli inviti, recupero password via email.

## Punti aperti

1. ~~**Vecchi URL.**~~ Deciso: il QR stampato non serve più, `/` rimanda al login.
2. **Capacità.** Il Blocco F (latenza sotto carico) è ancora aperto e
   Supabase torna a Free. Due serate in contemporanea non sono state misurate.
3. **Vercel Hobby** vieta l'uso commerciale: da rivedere quando si vende.
4. **Privacy.** Ospitando eventi di altri serve un'informativa e una regola di
   cancellazione dei messaggi.
