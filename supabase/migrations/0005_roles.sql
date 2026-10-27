-- Ruoli degli account.
--
-- * `admin`: gestisce il servizio. Crea gli inviti, vede tutti gli account,
--   reimposta password, sospende. Oggi uno solo, chi ospita l'app.
-- * `organizer`: tutti gli altri. Gestisce solo il proprio evento.
--
-- Il ruolo lo controlla il server a ogni richiesta della pagina /admin/accounts:
-- nascondere il pulsante non basterebbe. Il primo admin si nomina dal
-- terminale: `npm run accounts -- make-admin --user <nome>`.
--
-- Aggiuntiva: gli account esistenti diventano `organizer`.

alter table public.users
  add column if not exists role text not null default 'organizer'
    check (role in ('admin', 'organizer'));
