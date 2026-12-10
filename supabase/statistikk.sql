-- =====================================================================
-- ReviewRedirect: trykk over tid + kunder med egen statistikkside
-- Kjøres i Supabase → SQL Editor ETTER sikkerhet.sql. Trygt å kjøre flere ganger.
-- Sletter ingen kort og endrer ingen lenker. Kortene virker hele tiden.
-- Alt kjøres i én transaksjon: feiler noe, blir ingenting endret.
-- =====================================================================

begin;

-- 1. Kunder. Hver kunde har en lang tilfeldig nøkkel som brukes i kundelenken.
create table if not exists public.kunder (
  id uuid primary key default gen_random_uuid(),
  navn text not null check (length(trim(navn)) > 0),
  token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now()
);
alter table public.kunder enable row level security;

drop policy if exists "Admin les kunder" on public.kunder;
drop policy if exists "Admin ny kunde" on public.kunder;
drop policy if exists "Admin endre kunde" on public.kunder;
drop policy if exists "Admin slett kunde" on public.kunder;
create policy "Admin les kunder" on public.kunder for select to authenticated using (public.is_admin());
create policy "Admin ny kunde" on public.kunder for insert to authenticated with check (public.is_admin());
create policy "Admin endre kunde" on public.kunder for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admin slett kunde" on public.kunder for delete to authenticated using (public.is_admin());

-- 2. Hvilken kunde et kort hører til (tomt = ingen kunde). Slettes kunden, beholdes kortet.
alter table public.redirects
  add column if not exists kunde_id uuid references public.kunder (id) on delete set null;

-- 3. Trykklogg: én rad per trykk. Følger kortet hvis kort-ID-en endres, slettes med kortet.
--    Ingen regler = ingen kan lese eller skrive direkte. Alt går via funksjonene under.
create table if not exists public.trykk (
  id bigint generated always as identity primary key,
  card_id text not null references public.redirects (id) on update cascade on delete cascade,
  tid timestamptz not null default now()
);
create index if not exists trykk_kort_tid on public.trykk (card_id, tid);
create index if not exists trykk_tid on public.trykk (tid);
alter table public.trykk enable row level security;

-- 4. Trykk-telling: +1 på kortet og én rad i loggen. Samme navn og parameter som før,
--    så r.html trenger ingen endring.
create or replace function public.increment_click(card_id text)
returns void
language sql
security definer
set search_path = public
as $$
  with oppdatert as (
    update public.redirects
    set clicks = coalesce(clicks, 0) + 1
    where lower(id) = lower(card_id)
    returning id
  )
  insert into public.trykk (card_id)
  select id from oppdatert;
$$;

revoke all on function public.increment_click(text) from public;
grant execute on function public.increment_click(text) to anon, authenticated;

-- 5. Admin: trykk per dag (norsk tid) for alle kort, siste p_dager dager.
create or replace function public.trykk_per_dag(p_dager int default 90)
returns table (card_id text, dag date, antall bigint)
language sql
stable
security definer
set search_path = public
as $$
  select t.card_id, (t.tid at time zone 'Europe/Oslo')::date as dag, count(*) as antall
  from public.trykk t
  where public.is_admin()
    and t.tid >= now() - make_interval(days => least(greatest(coalesce(p_dager, 90), 1), 800))
  group by 1, 2
  order by 2, 1;
$$;

revoke all on function public.trykk_per_dag(int) from public, anon;
grant execute on function public.trykk_per_dag(int) to authenticated;

-- 6. Admin: nullstill trykk for ett kort (totalen og loggen).
create or replace function public.nullstill_trykk(p_card_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Bare admin kan nullstille trykk';
  end if;
  update public.redirects set clicks = 0 where id = p_card_id;
  delete from public.trykk where card_id = p_card_id;
end;
$$;

revoke all on function public.nullstill_trykk(text) from public, anon;
grant execute on function public.nullstill_trykk(text) to authenticated;

-- 7. Kundesiden (kunde.html): gir statistikk for kortene til kunden med riktig nøkkel.
--    Uten riktig nøkkel kommer det ingenting tilbake. Viser ikke lenker eller andre kunder.
create or replace function public.kunde_statistikk(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'navn', k.navn,
    'logg_fra', (select min(tid) from public.trykk),
    'kort', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'totalt', coalesce(r.clicks, 0)) order by r.id)
      from public.redirects r
      where r.kunde_id = k.id
    ), '[]'::jsonb),
    'dager', coalesce((
      select jsonb_agg(jsonb_build_object('kort', d.card_id, 'dag', d.dag, 'antall', d.antall) order by d.dag, d.card_id)
      from (
        select t.card_id, (t.tid at time zone 'Europe/Oslo')::date as dag, count(*) as antall
        from public.trykk t
        join public.redirects r on r.id = t.card_id
        where r.kunde_id = k.id
          and t.tid >= now() - interval '400 days'
        group by 1, 2
      ) d
    ), '[]'::jsonb)
  )
  from public.kunder k
  where length(coalesce(p_token, '')) >= 32
    and k.token = p_token;
$$;

revoke all on function public.kunde_statistikk(text) from public;
grant execute on function public.kunde_statistikk(text) to anon, authenticated;

commit;

-- 8. Kontroll. Forventet:
--    - tabellene kunder og trykk finnes med RLS på (rowsecurity = true)
--    - redirects har kolonnen kunde_id
--    - antall kort er det samme som før
select tablename, rowsecurity from pg_tables where schemaname = 'public' and tablename in ('kunder', 'trykk', 'redirects');
select column_name from information_schema.columns where table_schema = 'public' and table_name = 'redirects' and column_name = 'kunde_id';
select count(*) as antall_kort, sum(clicks) as trykk_totalt from public.redirects;
