-- Private per-user Browse state. Store only how much of the public catalog a
-- listener has expanded, never a duplicate copy of the catalog itself.
create table if not exists public.browse_catalog_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  loaded_count integer not null default 12 check (loaded_count between 12 and 60),
  updated_at timestamptz not null default now()
);

alter table public.browse_catalog_preferences enable row level security;

drop policy if exists "Users read their own Browse catalog preference" on public.browse_catalog_preferences;
create policy "Users read their own Browse catalog preference"
  on public.browse_catalog_preferences for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users create their own Browse catalog preference" on public.browse_catalog_preferences;
create policy "Users create their own Browse catalog preference"
  on public.browse_catalog_preferences for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users update their own Browse catalog preference" on public.browse_catalog_preferences;
create policy "Users update their own Browse catalog preference"
  on public.browse_catalog_preferences for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.browse_catalog_preferences from anon;
grant select, insert, update on public.browse_catalog_preferences to authenticated;
