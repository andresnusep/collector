-- Everyone reads and changes only their own data. Others see just what is
-- marked public. Also adds "Delete account". Changes no saved data, can be run
-- again, and if any line fails none of it is applied.
-- Replaces every rule on these tables, so run 1-check.sql first and look.
begin;

do $$
declare t text; p record;
begin
  foreach t in array array['records', 'saved_sets', 'crates', 'gigs', 'workspace', 'profiles', 'follows'] loop
    execute format('alter table public.%I enable row level security', t);
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    if t = 'follows' then continue; end if;

    execute format('create policy "own rows" on public.%I for all to authenticated
      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    -- Data goes when its account goes, and a device that is still signed in
    -- can't put it back. Not valid: rows that are already there aren't checked.
    if not exists (select 1 from pg_constraint where conrelid = format('public.%I', t)::regclass
        and confrelid = 'auth.users'::regclass) then
      execute format('alter table public.%I add constraint %I foreign key (user_id)
        references auth.users (id) on delete cascade not valid', t, t || '_user_fk');
    end if;
  end loop;
end $$;

-- Visitors who aren't signed in read only these three.
grant select on public.profiles, public.saved_sets, public.gigs to anon;
create policy "public profiles" on public.profiles for select to anon, authenticated
  using (data->>'is_discoverable' = 'true');
-- A public set or gig only shows while its owner's profile is public too.
create policy "public sets" on public.saved_sets for select to anon, authenticated
  using (data->>'is_public' = 'true' and exists (select 1 from public.profiles p
    where p.user_id = saved_sets.user_id and p.data->>'is_discoverable' = 'true'));
create policy "public gigs" on public.gigs for select to anon, authenticated
  using (data->>'is_public' = 'true' and exists (select 1 from public.profiles p
    where p.user_id = gigs.user_id and p.data->>'is_discoverable' = 'true'));

-- Follows: your own, and those of public profiles.
create policy "see follows" on public.follows for select to authenticated
  using ((select auth.uid()) in (follower_id, followed_id) or exists (select 1 from public.profiles p
    where p.user_id in (follower_id, followed_id) and p.data->>'is_discoverable' = 'true'));
create policy "follow" on public.follows for insert to authenticated
  with check (follower_id = (select auth.uid()) and followed_id <> follower_id);
create policy "unfollow" on public.follows for delete to authenticated
  using (follower_id = (select auth.uid()));

-- One owner per address (kollector.studio/name).
do $$ begin
  if not exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'profiles'
      and indexdef like 'CREATE UNIQUE%slug%') then
    create unique index profiles_slug_once on public.profiles (lower(data->>'slug'))
      where coalesce(data->>'slug', '') <> '';
  end if;
end $$;

-- "Delete account" in the app. It takes no id: it can only delete the caller.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in'; end if;
  delete from public.follows where me in (follower_id, followed_id);
  delete from public.saved_sets where user_id = me;
  delete from public.crates where user_id = me;
  delete from public.gigs where user_id = me;
  delete from public.records where user_id = me;
  delete from public.workspace where user_id = me;
  delete from public.profiles where user_id = me;
  delete from auth.users where id = me;
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

commit;
