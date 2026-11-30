-- OmniDrive — account storage
-- Run once in the Supabase SQL editor. Safe to re-run.
-- The browser never reads this table directly; all access goes through the
-- Next.js server using the service_role key.

begin;

create table if not exists public.vd_accounts (
  id                      uuid primary key default gen_random_uuid(),
  email                   text not null unique,
  google_id               text not null unique,
  display_name            text not null default '',
  refresh_token_enc       text not null,
  access_token_enc        text,
  access_token_expires_at timestamptz,
  scope                   text not null default '',
  quota_limit             bigint,
  quota_usage             bigint,
  quota_checked_at        timestamptz,
  status                  text not null default 'active',
  created_at              timestamptz not null default now()
);

create index if not exists vd_accounts_status_idx on public.vd_accounts (status);

-- No policies on purpose: only the service_role key (server-side) can touch this.
alter table public.vd_accounts enable row level security;

-- New Supabase projects do not grant table privileges to service_role by
-- default, so grant it explicitly (RLS is bypassed for service_role).
grant usage on schema public to service_role;
grant select, insert, update, delete on public.vd_accounts to service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public
  grant usage, select on sequences to service_role;

commit;

select
  table_name,
  (select count(*) from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = t.table_name) as columns,
  (select c.relrowsecurity from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = t.table_name) as rls_enabled
from information_schema.tables t
where t.table_schema = 'public' and t.table_name = 'vd_accounts';
