-- Shows how the database is protected right now. Reads settings only: it
-- changes nothing and shows nobody's data. Paste it in Supabase → SQL Editor,
-- run it, and copy the whole result.
with t as (
  select c.oid, c.relname, c.relrowsecurity from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
)
select '1 table' as what, relname as name,
  case when relrowsecurity then 'protected' else 'NOT PROTECTED' end as detail from t
union all
select '2 rule', tablename || ': ' || policyname,
  cmd || ' for ' || array_to_string(roles, ',') || ' | ' || permissive
    || ' | using ' || coalesce(qual, '-') || ' | check ' || coalesce(with_check, '-')
from pg_policies where schemaname in ('public', 'storage')
union all
select '3 column', table_name || '.' || column_name, data_type
from information_schema.columns
where table_schema = 'public' and column_name in ('id', 'user_id', 'follower_id', 'followed_id', 'data', 'updated_at')
union all
select '4 key', conrelid::regclass::text || ': ' || conname, pg_get_constraintdef(oid)
from pg_constraint where connamespace = 'public'::regnamespace and contype in ('p', 'f', 'u')
union all
select '5 link to users', conrelid::regclass::text, pg_get_constraintdef(oid)
from pg_constraint where confrelid = 'auth.users'::regclass and connamespace <> 'auth'::regnamespace
union all
select '6 unique index', tablename, indexdef from pg_indexes
where schemaname = 'public' and indexdef like 'CREATE UNIQUE%'
union all
select '7 view', viewname, 'runs as ' || viewowner from pg_views where schemaname = 'public'
union all
select '8 function', p.proname,
  case when p.prosecdef then 'runs as owner' else 'runs as caller' end
    || case when has_function_privilege('anon', p.oid, 'execute') then ', anyone can call it' else '' end
from pg_proc p where p.pronamespace = 'public'::regnamespace
union all
select '9 trigger', tgrelid::regclass::text || ': ' || tgname, pg_get_triggerdef(oid)
from pg_trigger where not tgisinternal and tgrelid::regclass::text !~ '^(storage|realtime|vault|supabase_)'
order by 1, 2;
