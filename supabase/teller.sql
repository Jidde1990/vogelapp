-- Teller actieve gebruikers (Roekoe). Eenmalig uitvoeren in Supabase > SQL Editor.
-- Bewaart per melding alleen: dag, nieuw, eerste melding deze maand, cohortmaand, live/test. Geen id, geen IP, geen plek.
create table if not exists public.teller (
  id bigint generated always as identity primary key,
  dag date not null default (now() at time zone 'Europe/Amsterdam')::date,
  nieuw boolean not null,
  eerste_maand boolean not null,
  cohort text not null check (cohort ~ '^\d{4}-\d{2}$'),
  omgeving text not null check (omgeving in ('live', 'test'))
);
alter table public.teller enable row level security;
revoke all on public.teller from anon, authenticated;

-- De app mag alleen deze functie aanroepen (niet lezen, niet wijzigen).
create or replace function public.tel(p_nieuw boolean, p_eerste_maand boolean, p_cohort text, p_omgeving text)
returns void language sql security definer set search_path = public as $$
  insert into public.teller (nieuw, eerste_maand, cohort, omgeving) values (p_nieuw, p_eerste_maand, p_cohort, p_omgeving);
$$;
revoke all on function public.tel(boolean, boolean, text, text) from public;
grant execute on function public.tel(boolean, boolean, text, text) to anon, authenticated;

-- Overzicht per maand (alleen zichtbaar voor jou in Supabase, niet voor de app).
create or replace view public.teller_maand with (security_invoker = true) as
select to_char(dag, 'YYYY-MM') as maand, omgeving,
       count(*) filter (where eerste_maand) as actieve_gebruikers,
       count(*) filter (where nieuw) as nieuwe_gebruikers,
       count(*) as bezoekdagen
from public.teller group by 1, 2 order by 1, 2;

-- Terugkeer: van de nieuwe gebruikers uit maand X, hoeveel waren de maand erna actief?
create or replace view public.teller_terugkeer with (security_invoker = true) as
select c.cohort, c.omgeving, c.nieuw as nieuwe_gebruikers,
       coalesce(t.terug, 0) as maand_erna_actief,
       round(100.0 * coalesce(t.terug, 0) / nullif(c.nieuw, 0), 1) as procent
from (select cohort, omgeving, count(*) as nieuw from public.teller where nieuw group by 1, 2) c
left join (select cohort, omgeving, count(*) as terug from public.teller
           where eerste_maand and not nieuw and to_char(dag, 'YYYY-MM') = to_char(to_date(cohort, 'YYYY-MM') + interval '1 month', 'YYYY-MM')
           group by 1, 2) t using (cohort, omgeving)
order by 1, 2;
revoke all on public.teller_maand, public.teller_terugkeer from anon, authenticated;
