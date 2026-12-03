-- The Lodge: shared database table. Paste into Supabase → SQL Editor → Run.
create table if not exists public.lodge_items (
  id text primary key,
  kind text not null,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.lodge_items enable row level security;

-- The page uses the public "anon" key, so it needs permission to read and write this one table.
drop policy if exists "lodge read write" on public.lodge_items;
create policy "lodge read write" on public.lodge_items
  for all to anon using (true) with check (true);
