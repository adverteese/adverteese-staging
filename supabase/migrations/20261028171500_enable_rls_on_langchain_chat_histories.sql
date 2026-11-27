-- Fixes the third "RLS Disabled in Public" critical finding from the Supabase
-- Security Advisor. Nothing in this codebase reads or writes this table, and
-- the n8n workflows connect straight to the database (Postgres credential)
-- rather than through the public API, so locking it from the public API
-- should not affect them. No policies on purpose: the public API (anon /
-- signed-in users) gets no access at all.
--
-- To undo: alter table public.langchain_chat_histories disable row level security;
begin;

do $$
begin
  if to_regclass('public.langchain_chat_histories') is not null then
    execute 'alter table public.langchain_chat_histories enable row level security';
  end if;
end;
$$;

commit;
