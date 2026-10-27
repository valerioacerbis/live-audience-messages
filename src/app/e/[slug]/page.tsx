import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { MessageForm } from "@/components/audience/MessageForm";
import { EVENT_SLUG_PATTERN } from "@/lib/domain/account";
import type { EventCopy } from "@/lib/domain/eventCopy";
import { eventCopy, findEventBySlug } from "@/lib/service/messages";

/**
 * Pagina del pubblico: quella dentro il QR.
 *
 * Server Component che rende un solo componente client: il JavaScript spedito
 * al telefono e' il minimo indispensabile. Su una cella satura da cinquecento
 * persone, ogni kilobyte in meno e' un invio in piu' che va a buon fine.
 *
 * In cache (ISR): centinaia di telefoni che inquadrano il QR nello stesso
 * minuto non diventano centinaia di letture dal database, ma una ogni
 * `revalidate` secondi. Quando si salvano i testi in /admin/settings la
 * cache viene invalidata subito (`revalidatePath` in /api/admin/control).
 */
export const revalidate = 300;

/** Nessuna pagina a build time: ogni evento viene generato alla prima visita. */
export function generateStaticParams(): { slug: string }[] {
  return [];
}

function withoutFiller(copy: EventCopy): Omit<EventCopy, "fillerPhrases"> {
  const rest: Partial<EventCopy> = { ...copy };
  delete rest.fillerPhrases;
  return rest as Omit<EventCopy, "fillerPhrases">;
}

async function loadEvent(slug: string) {
  if (!EVENT_SLUG_PATTERN.test(slug)) return null;
  return findEventBySlug(slug);
}

export async function generateMetadata(props: PageProps<"/e/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  const event = await loadEvent(slug);
  if (!event) return {};

  const copy = eventCopy(event);
  const title = `${event.name} — ${copy.title}`;
  const description = copy.description || copy.title;
  return {
    title,
    description,
    applicationName: event.name,
    openGraph: { title, description, siteName: event.name, locale: "it_IT", type: "website" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function AudiencePage(props: PageProps<"/e/[slug]">) {
  const { slug } = await props.params;
  const event = await loadEvent(slug);
  if (!event) notFound();

  // Le frasi pronte restano sul server: al telefono non servono, e sono
  // qualche kilobyte in meno da scaricare su una rete satura.
  const copy = withoutFiller(eventCopy(event));

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-start gap-8 px-5 py-10 sm:justify-center">
      <MessageForm eventSlug={event.slug} copy={copy}>
        <header className="space-y-2 text-center">
          <p className="text-xs font-medium uppercase tracking-[0.25em] text-accent">
            {event.name}
          </p>
          <h1 className="text-3xl font-semibold tracking-tight text-balance">{copy.title}</h1>
          {copy.description && (
            <p className="whitespace-pre-line text-balance text-ink-dim">{copy.description}</p>
          )}
        </header>
      </MessageForm>
    </main>
  );
}
