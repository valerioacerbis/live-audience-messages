-- Account: piu' persone, un evento ciascuno.
--
-- * L'accesso e' su invito: un codice monouso, salvato solo come hash.
-- * Le password sono hash scrypt calcolati dall'applicazione; il database
--   non vede mai una password in chiaro.
-- * Le sessioni sono token casuali nel cookie; qui ne resta solo l'hash, cosi'
--   una copia del database non basta per entrare al posto di qualcuno.
-- * Ogni evento ha una `display_key` segreta per /display e /qr, distinta
--   dallo slug che finisce stampato sul QR.
-- * `copy` contiene i testi pubblici scelti da chi gestisce l'evento. Lo
--   valida l'applicazione campo per campo (`resolveEventCopy`): qui e' solo
--   un contenitore.
--
-- Aggiuntiva e non distruttiva: l'evento esistente resta com'era, senza
-- proprietario, finche' non lo si assegna con `npm run accounts -- assign-event`.

/* ------------------------------------------------------------------ */
/* users, sessions, invites                                            */
/* ------------------------------------------------------------------ */

create table if not exists public.users (
  id             uuid primary key default gen_random_uuid(),
  username       text not null unique check (username ~ '^[a-z0-9._-]{3,32}$'),
  password_hash  text not null,
  created_at     timestamptz not null default now(),
  disabled_at    timestamptz
);

create table if not exists public.sessions (
  token_hash  text primary key,
  user_id     uuid not null references public.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);

create index if not exists sessions_user_idx on public.sessions (user_id);

create table if not exists public.invites (
  code_hash   text primary key,
  created_at  timestamptz not null default now(),
  used_at     timestamptz,
  used_by     uuid references public.users(id) on delete set null
);

-- Stessa regola delle altre tabelle: il browser non parla mai col database.
-- Senza RLS la anon key, che e' pubblica, leggerebbe gli hash delle password.
alter table public.users    enable row level security;
alter table public.sessions enable row level security;
alter table public.invites  enable row level security;

/* ------------------------------------------------------------------ */
/* events: proprietario, chiave del display, testi                     */
/* ------------------------------------------------------------------ */

alter table public.events
  add column if not exists owner_id uuid references public.users(id) on delete cascade;

-- Un account, un evento. Un vincolo e non un controllo nell'applicazione:
-- un doppio tap su "Crea" non deve poter produrre due eventi.
create unique index if not exists events_owner_uniq on public.events (owner_id);

-- `gen_random_uuid` e' nel core di Postgres: niente dipendenza da pgcrypto
-- per i default. 122 bit casuali bastano per un link da non indovinare.
alter table public.events
  add column if not exists display_key text not null
    default replace(gen_random_uuid()::text, '-', '');

create unique index if not exists events_display_key_uniq on public.events (display_key);

alter table public.events
  add column if not exists copy jsonb not null default '{}'::jsonb;

/* ------------------------------------------------------------------ */
/* redeem_invite                                                       */
/*                                                                     */
/* Consuma l'invito e crea l'account nella stessa transazione: due     */
/* registrazioni con lo stesso codice non possono passare entrambe, e  */
/* un nome utente gia' preso non brucia l'invito.                      */
/* ------------------------------------------------------------------ */

create or replace function public.redeem_invite(
  p_code_hash      text,
  p_username       text,
  p_password_hash  text
)
returns table (user_id uuid, error text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid;
begin
  perform 1 from public.invites
   where code_hash = p_code_hash and used_at is null
   for update;
  if not found then
    return query select null::uuid, 'invalid_invite'::text;
    return;
  end if;

  begin
    insert into public.users (username, password_hash)
    values (p_username, p_password_hash)
    returning id into v_user;
  exception when unique_violation then
    return query select null::uuid, 'username_taken'::text;
    return;
  end;

  update public.invites
     set used_at = now(), used_by = v_user
   where code_hash = p_code_hash;

  return query select v_user, null::text;
end;
$$;

/* ------------------------------------------------------------------ */
/* Permessi delle funzioni                                             */
/*                                                                     */
/* Postgres concede EXECUTE a tutti per default, e PostgREST espone le */
/* funzioni di `public` come RPC: con la anon key, che e' nel bundle   */
/* del browser, si potrebbe chiamare insert_message_idempotent         */
/* saltando filtro e rate limit, o creare account con redeem_invite.   */
/* Le chiama solo il server, con la service role.                      */
/* ------------------------------------------------------------------ */

-- 0002 ha aggiunto un parametro con `create or replace`, che con una firma
-- diversa crea un secondo overload invece di sostituire il primo: esistono
-- entrambe, e vanno chiuse entrambe.
revoke execute on function public.insert_message_idempotent(
  uuid, text, text, text, text, text, timestamptz, text, text, uuid, uuid
) from public, anon, authenticated;
revoke execute on function public.insert_message_idempotent(
  uuid, text, text, text, text, text, timestamptz, text, text, uuid, uuid, text
) from public, anon, authenticated;
grant execute on function public.insert_message_idempotent(
  uuid, text, text, text, text, text, timestamptz, text, text, uuid, uuid, text
) to service_role;

revoke execute on function public.release_abandoned(uuid, integer)
  from public, anon, authenticated;
grant execute on function public.release_abandoned(uuid, integer) to service_role;

revoke execute on function public.redeem_invite(text, text, text)
  from public, anon, authenticated;
grant execute on function public.redeem_invite(text, text, text) to service_role;

/* ------------------------------------------------------------------ */
/* L'evento esistente (Smooth Criminals) tiene i suoi testi            */
/*                                                                     */
/* Erano scritti nel codice; ora che il codice e' neutro passano       */
/* nell'evento, cosi' non si perdono se lo si riassegna a un account.  */
/* Solo se l'evento non ha gia' testi suoi.                            */
/* ------------------------------------------------------------------ */

update public.events
   set name = 'Smooth Criminals',
       closing_phrase = coalesce(closing_phrase, 'Make that change'),
       copy = '{
  "title": "Fai una promessa. Cambia il mondo.",
  "description": "Cosa sei disposto a fare, da oggi, per rendere il mondo un posto migliore? La tua promessa comparirà sul maxischermo e potrà ispirare chi la legge dopo di te.",
  "messagePlaceholder": "Es. Da stasera scelgo di essere presente per chi amo davvero.",
  "messageLabel": "La tua promessa",
  "namePlaceholder": "Il tuo nome (facoltativo)",
  "submitLabel": "Invia",
  "footnote": "✨ Potrà ispirare tutta la sala. Potrebbe essere letta da un moderatore prima di comparire.",
  "thanksEyebrow": "Promessa fatta",
  "thanksTitle": "Ogni grande cambiamento comincia così.",
  "thanksBody": "Presto la leggerà tutta la sala, sul maxischermo, durante Man in the Mirror. Ora mantienila: è da qui che il cambiamento comincia.",
  "writeAnotherLabel": "Fai un''altra promessa",
  "qrTitle": "Il cambiamento comincia da te",
  "qrSubtitle": "Inquadra il codice e lascia la tua promessa",
  "fillerPhrases": [
    {
      "body": "Da stasera ascolto di più e parlo di meno.",
      "name": "Marco"
    },
    {
      "body": "Ho deciso: perdono chi mi ha ferito, senza aspettare scuse.",
      "name": null
    },
    {
      "body": "Voglio guardarmi allo specchio senza girare lo sguardo.",
      "name": "Giulia"
    },
    {
      "body": "Basta rimandare le scuse che devo da troppo tempo.",
      "name": null
    },
    {
      "body": "Da oggi provo a essere più gentile, anche quando è difficile.",
      "name": "Sara"
    },
    {
      "body": "Non voglio più confrontarmi con chi non sono io.",
      "name": null
    },
    {
      "body": "È il momento di credere in me stesso, senza aspettare conferme da nessuno.",
      "name": null
    },
    {
      "body": "Chiamo più spesso le persone che amo, non solo quando serve.",
      "name": "Luca"
    },
    {
      "body": "Smetto di aspettare il momento giusto per essere felice.",
      "name": null
    },
    {
      "body": "Stasera scelgo la gentilezza, anche quando costa fatica.",
      "name": "Chiara"
    },
    {
      "body": "Non lascio più andare via chi amo senza un abbraccio.",
      "name": null
    },
    {
      "body": "Voglio imparare a chiedere scusa senza sentirmi sconfitto.",
      "name": null
    },
    {
      "body": "Dedico più tempo a chi mi ha sempre dedicato il suo.",
      "name": "Andrea"
    },
    {
      "body": "Oggi smetto di rimandare i sogni per paura.",
      "name": null
    },
    {
      "body": "Voglio essere onesto con me stesso prima che con gli altri.",
      "name": "Elena"
    },
    {
      "body": "Ricomincio a farmi le domande difficili, anche quelle scomode.",
      "name": null
    },
    {
      "body": "Non spengo più la voce che mi chiede di cambiare.",
      "name": null
    },
    {
      "body": "Da stasera sono meno duro con chi sbaglia, incluso io.",
      "name": "Davide"
    },
    {
      "body": "Torno a sorridere anche nei giorni storti.",
      "name": null
    },
    {
      "body": "Ringrazio chi ha creduto in me quando io non ci credevo.",
      "name": "Francesca"
    },
    {
      "body": "Scelgo di essere lo specchio in cui gli altri si riconoscono.",
      "name": null
    },
    {
      "body": "Il cambiamento parte da qui, da stasera.",
      "name": "Matteo"
    },
    {
      "body": "Perché aspettare ancora per dire quello che provo davvero?",
      "name": null
    },
    {
      "body": "Meno rancore, più leggerezza: è la promessa di stasera.",
      "name": "Martina"
    },
    {
      "body": "Ho smesso di fingere di stare bene quando non è vero.",
      "name": null
    },
    {
      "body": "Voglio essere presente per davvero, non solo con il corpo.",
      "name": "Simone"
    },
    {
      "body": "Basta paragonarmi agli altri: mi guardo e mi basto.",
      "name": null
    },
    {
      "body": "Da oggi dico più spesso «ti voglio bene», senza vergogna.",
      "name": "Valentina"
    },
    {
      "body": "Ho imparato che cambiare si può, si deve solo iniziare.",
      "name": null
    },
    {
      "body": "Meno giudizio, più ascolto: parto da me stasera.",
      "name": "Riccardo"
    },
    {
      "body": "Voglio lasciar andare i pesi che porto da troppo tempo.",
      "name": null
    },
    {
      "body": "Oggi scelgo di essere gentile con la persona che sono stato ieri.",
      "name": "Ilaria"
    },
    {
      "body": "Da stasera provo a non rimandare più i «ti amo».",
      "name": null
    },
    {
      "body": "Voglio essere per gli altri quello che non ho avuto io.",
      "name": "Federico"
    },
    {
      "body": "Basta scuse a metà: stasera dico quello che penso davvero.",
      "name": null
    },
    {
      "body": "Ho deciso di fidarmi di più, anche quando fa paura.",
      "name": "Alessia"
    },
    {
      "body": "Meno paura di sbagliare, più coraggio di provarci.",
      "name": null
    },
    {
      "body": "Da oggi smetto di aspettare che siano gli altri a cambiare.",
      "name": "Giorgio"
    },
    {
      "body": "Voglio tornare a fidarmi di me, come facevo da bambino.",
      "name": null
    },
    {
      "body": "Stasera scelgo di essere più leggero con me stesso.",
      "name": "Laura"
    }
  ]
}'::jsonb
 where slug = 'default'
   and copy = '{}'::jsonb;
