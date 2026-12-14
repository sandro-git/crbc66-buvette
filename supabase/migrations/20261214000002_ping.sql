-- =====================================================================
-- Fonction de ping appelée chaque semaine par GitHub Actions
-- (.github/workflows/ping-supabase.yml) pour éviter la mise en pause
-- du projet Supabase gratuit pendant les vacances.
-- Ne lit ni n'écrit aucune donnée.
-- =====================================================================
create or replace function public.ping()
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select now()
$$;

revoke all on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;
