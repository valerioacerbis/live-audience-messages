import Link from "next/link";

/**
 * Home: cos'e' il progetto, passo per passo, e le due porte d'ingresso
 * (accesso e registrazione su invito).
 *
 * Ogni passo ha un'anteprima disegnata come le schermate vere (telefono,
 * maxischermo, pannello), con un esempio: chi arriva qui deve capire cosa
 * succede senza averlo mai visto. Stessa idea dei riquadri delle
 * Impostazioni.
 *
 * Non e' la pagina di nessun evento: ognuno ha la sua sotto `/e/<slug>`, ed
 * e' quella che sta nel QR. Statica e senza JavaScript: il codice d'invito
 * parte con un form GET verso `/admin/signup`, la stessa pagina che si apre
 * dal link d'invito.
 */

const INPUT =
  "w-full rounded-2xl border border-line bg-surface-raised px-4 py-3.5 text-base text-ink outline-none transition placeholder:text-ink-faint focus:border-accent/60";

/** Il nome d'esempio usato in tutte le anteprime: lo stesso evento dall'inizio alla fine. */
const EXAMPLE_EVENT = "La tua serata";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-10 px-5 py-14">
      <header className="space-y-4 text-center">
        <p className="text-xs font-medium uppercase tracking-[0.25em] text-accent">
          Messaggi sul maxischermo
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-balance">
          Il pubblico scrive dal telefono. La sala lo legge sullo schermo.
        </h1>
        <p className="text-balance text-ink-dim">
          Per concerti, tributi, spettacoli teatrali: un QR in sala, i messaggi del pubblico in tempo
          reale sul maxischermo, la moderazione in mano tua. Ecco come funziona, passo per passo.
        </p>
      </header>

      <Step
        number={1}
        title="Crei il tuo evento"
        who="Tu, una volta sola, prima dello spettacolo"
        text="Dai un nome all'evento e scrivi i testi che leggerà il pubblico. Ottieni il QR da stampare o proiettare, e il link del display da aprire sul computer collegato al proiettore."
        preview={
          <div className="grid grid-cols-[1fr_auto] items-center gap-4">
            <div className="space-y-2 text-[0.7rem]">
              <p className="text-ink-faint">Nome dell&apos;evento</p>
              <div className="rounded-lg border border-line bg-surface px-2 py-1.5 text-ink">
                {EXAMPLE_EVENT}
              </div>
              <p className="text-ink-faint">Titolo per il pubblico</p>
              <div className="rounded-lg border border-line bg-surface px-2 py-1.5 text-ink">
                Lascia un messaggio sul maxischermo
              </div>
            </div>
            <div className="space-y-1 text-center">
              <FakeQr />
              <p className="text-[0.6rem] text-ink-faint">il tuo QR</p>
            </div>
          </div>
        }
      />

      <Step
        number={2}
        title="Il pubblico scrive"
        who="Chiunque in sala, dal proprio telefono"
        text="Inquadra il QR e si apre una pagina con i tuoi testi. Scrive un messaggio, il nome se vuole, e invia. Niente app da scaricare, niente registrazione."
        preview={
          <div className="flex items-center justify-center gap-3">
            <div className="space-y-1 text-center">
              <FakeQr small />
              <p className="text-[0.55rem] text-ink-faint">inquadra</p>
            </div>
            <span aria-hidden className="text-ink-faint">
              →
            </span>
            <Phone>
              <p className="text-[0.5rem] font-medium uppercase tracking-[0.2em] text-accent">
                {EXAMPLE_EVENT}
              </p>
              <p className="text-[0.75rem] font-semibold leading-tight text-ink">
                Lascia un messaggio sul maxischermo
              </p>
              <div className="rounded-md border border-accent/60 bg-surface-raised px-1.5 py-2 text-left text-[0.6rem] text-ink">
                Che serata, grazie!
              </div>
              <div className="rounded-md border border-line bg-surface-raised px-1.5 py-1 text-left text-[0.6rem] text-ink">
                Giulia
              </div>
              <div className="rounded-md bg-accent py-1 text-[0.6rem] font-semibold text-black">Invia</div>
            </Phone>
          </div>
        }
      />

      <Step
        number={3}
        title="Tu moderi"
        who="Tu o chi scegli, dal telefono, durante lo spettacolo"
        text="Ogni messaggio arriva prima a te: un tocco per mandarlo a schermo, uno per bloccarlo. Le parolacce le ferma già un filtro. Se non ci sei, i messaggi puliti passano da soli dopo un minuto."
        preview={
          <Phone>
            <p className="text-left text-[0.7rem] font-semibold text-ink">Moderazione</p>
            <div className="overflow-hidden rounded-md border border-line bg-surface-raised text-left">
              <div className="space-y-0.5 p-1.5">
                <p className="text-[0.6rem] text-ink">Che serata, grazie!</p>
                <p className="text-[0.5rem] text-ink-dim">— Giulia</p>
              </div>
              <div className="grid grid-cols-2 border-t border-line text-center text-[0.55rem] font-semibold">
                <span className="py-1 text-red-400">Blocca</span>
                <span className="border-l border-line py-1 text-emerald-400">Manda a schermo</span>
              </div>
            </div>
          </Phone>
        }
      />

      <Step
        number={4}
        title="Il maxischermo lo mostra"
        who="Il computer collegato al proiettore, a schermo intero"
        text="I messaggi approvati compaiono uno alla volta, grandi, lettera per lettera, ognuno per il tempo di leggerlo. Quando non ne arrivano di nuovi, girano quelli già passati. A fine serata, una frase finale tua."
        preview={
          <div className="grid aspect-video w-full place-items-center rounded-lg border-2 border-line bg-stage px-6 text-center">
            <div className="space-y-1">
              <p className="text-lg font-semibold leading-tight text-ink">Che serata, grazie!</p>
              <p className="text-[0.65rem] text-ink-dim">Giulia</p>
            </div>
          </div>
        }
      />

      <section className="space-y-4 border-t border-line pt-8">
        <h2 className="text-center text-lg font-semibold">Inizia</h2>
        <Link
          href="/admin/login"
          className="block w-full rounded-2xl bg-accent px-6 py-4 text-center text-lg font-semibold text-black transition active:scale-98"
        >
          Accedi
        </Link>

        <form method="GET" action="/admin/signup" className="space-y-2">
          <label htmlFor="invito" className="block px-1 text-sm text-ink-dim">
            Hai un codice di invito? Crea il tuo account.
          </label>
          <div className="flex gap-2">
            <input
              id="invito"
              name="invito"
              required
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="Codice di invito"
              className={INPUT}
            />
            <button
              type="submit"
              className="shrink-0 rounded-2xl border border-line px-5 text-sm font-semibold text-ink transition active:bg-line"
            >
              Continua
            </button>
          </div>
          <p className="px-1 text-xs text-ink-faint">
            L&apos;accesso è su invito. Se ti è arrivato un link, aprilo: il codice è già dentro.
          </p>
        </form>
      </section>
    </main>
  );
}

function Step({
  number,
  title,
  who,
  text,
  preview,
}: Readonly<{ number: number; title: string; who: string; text: string; preview: React.ReactNode }>) {
  return (
    <section className="space-y-4 rounded-2xl border border-line bg-surface-raised p-4">
      <header className="flex items-start gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent/15 font-mono text-sm font-semibold text-accent">
          {number}
        </span>
        <div className="space-y-0.5">
          <h2 className="text-lg font-semibold text-ink">{title}</h2>
          <p className="text-xs text-ink-faint">{who}</p>
        </div>
      </header>

      <div className="space-y-1">
        <p className="px-1 text-[0.6rem] font-medium uppercase tracking-wide text-ink-faint">Esempio</p>
        <div className="rounded-xl border border-line bg-stage p-4">{preview}</div>
      </div>

      <p className="text-sm leading-relaxed text-ink-dim">{text}</p>
    </section>
  );
}

/** Un telefono in miniatura, come le anteprime delle Impostazioni. */
function Phone({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="mx-auto w-40 rounded-[1.3rem] border-4 border-line bg-stage p-2.5">
      <div className="flex flex-col gap-1.5 text-center">{children}</div>
    </div>
  );
}

/**
 * Un QR disegnato, non generato: e' un'illustrazione, e cosi' la pagina
 * resta statica e senza JavaScript. Tre angoli e un motivo fisso bastano a
 * riconoscerlo.
 */
const QR_PATTERN = [
  "1110101",
  "1010010",
  "1110111",
  "0101000",
  "1011101",
  "0010101",
  "1101011",
];

function FakeQr({ small = false }: Readonly<{ small?: boolean }>) {
  return (
    <div
      aria-hidden
      className={`grid grid-cols-7 gap-px rounded-md bg-white p-1.5 ${small ? "size-12" : "size-20"}`}
    >
      {QR_PATTERN.flatMap((row, y) =>
        [...row].map((cell, x) => (
          <span key={`${x}-${y}`} className={cell === "1" ? "bg-black" : "bg-white"} />
        )),
      )}
    </div>
  );
}
