-- Accounts for the Bible app. Run once in the Supabase SQL editor.
-- Sign-in itself is Supabase Auth (email code); this adds the one table the app syncs to
-- and a way for people to delete their own account.

create table if not exists public.user_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Keep one account's copy to a sensible size (10 MB), so the free database can't be filled by one person.
alter table public.user_data drop constraint if exists user_data_size;
alter table public.user_data add constraint user_data_size check (octet_length(data::text) <= 10000000);

alter table public.user_data enable row level security;

-- Each account can read and write only its own row.
drop policy if exists "Read own data" on public.user_data;
create policy "Read own data" on public.user_data
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Insert own data" on public.user_data;
create policy "Insert own data" on public.user_data
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Update own data" on public.user_data;
create policy "Update own data" on public.user_data
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Delete own data" on public.user_data;
create policy "Delete own data" on public.user_data
  for delete to authenticated using ((select auth.uid()) = user_id);

-- The server's clock decides which copy is newest.
create or replace function public.touch_user_data() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists touch_user_data on public.user_data;
create trigger touch_user_data before insert or update on public.user_data
  for each row execute function public.touch_user_data();

-- Lets a signed-in person delete their own account (their synced data goes with it).
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
