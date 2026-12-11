-- Ampere Team Assistant
-- Paste this whole file into the Supabase SQL editor and run it once.
-- Safe to run again: policies and triggers are replaced.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  name text not null default '',
  role text not null default 'employee' check (role in ('employee', 'manager', 'owner')),
  created_at timestamptz not null default now()
);

create table if not exists public.kb_articles (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 120),
  category text not null default '' check (char_length(category) <= 40),
  body text not null check (char_length(body) > 0),
  source text not null default '' check (char_length(source) <= 300),
  added_by_name text not null default '',
  added_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.gaps (
  id uuid primary key default gen_random_uuid(),
  question text not null check (char_length(question) between 1 and 500),
  asked_at timestamptz not null default now()
);

create table if not exists public.pricebook_meta (
  id integer primary key default 1 check (id = 1),
  source text not null default '',
  exported_at timestamptz,
  count integer not null default 0,
  parts integer not null default 0,
  discounts jsonb not null default '[]'::jsonb,
  updated_at timestamptz,
  updated_by text
);

create table if not exists public.pricebook_items (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null,
  category text not null default 'Uncategorized',
  price numeric(12, 2) not null,
  member_price numeric(12, 2),
  description text,
  warranty text,
  check_member boolean not null default false,
  sort_key integer not null default 0
);

create table if not exists public.pricebook_staging (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null,
  category text not null default 'Uncategorized',
  price numeric(12, 2) not null,
  member_price numeric(12, 2),
  description text,
  warranty text,
  check_member boolean not null default false,
  sort_key integer not null default 0
);

create index if not exists kb_articles_category_title on public.kb_articles (category, title);
create index if not exists gaps_asked_at on public.gaps (asked_at desc);
create index if not exists pricebook_items_sort on public.pricebook_items (sort_key);
create index if not exists pricebook_staging_sort on public.pricebook_staging (sort_key);

alter table public.profiles enable row level security;
alter table public.kb_articles enable row level security;
alter table public.gaps enable row level security;
alter table public.pricebook_meta enable row level security;
alter table public.pricebook_items enable row level security;
alter table public.pricebook_staging enable row level security;

create or replace function public.is_manager()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('manager', 'owner')
  );
$$;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'owner'
  );
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, name)
  values (
    new.id,
    new.email,
    coalesce(
      nullif(btrim(new.raw_user_meta_data->>'full_name'), ''),
      nullif(btrim(new.raw_user_meta_data->>'name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Ampere staff'
    )
  )
  on conflict (id) do update
    set email = excluded.email,
        name = case
          when public.profiles.name is null or btrim(public.profiles.name) = '' then excluded.name
          else public.profiles.name
        end;
  return new;
end;
$$;

create or replace function public.profiles_force_employee()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is not null then
    new.id := auth.uid();
    new.role := 'employee';
  end if;
  return new;
end;
$$;

create or replace function public.kb_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  author_name text;
begin
  if auth.uid() is not null then
    select name into author_name from public.profiles where id = auth.uid();
    new.added_by := auth.uid();
    new.added_by_name := coalesce(nullif(btrim(author_name), ''), nullif(btrim(new.added_by_name), ''), 'Ampere staff');
  end if;
  if new.updated_at is null then
    new.updated_at := now();
  end if;
  return new;
end;
$$;

create or replace function public.kb_before_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.added_by := old.added_by;
  new.added_by_name := old.added_by_name;
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.commit_pricebook(meta jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
begin
  if coalesce(auth.role(), '') is distinct from 'service_role' and not public.is_owner() then
    raise exception 'not allowed';
  end if;
  select count(*) into n from public.pricebook_staging;
  delete from public.pricebook_items;
  insert into public.pricebook_items (code, name, category, price, member_price, description, warranty, check_member, sort_key)
  select code, name, category, price, member_price, description, warranty, check_member, sort_key
  from public.pricebook_staging
  order by sort_key;
  delete from public.pricebook_staging;
  insert into public.pricebook_meta (id, source, exported_at, count, parts, discounts, updated_at, updated_by)
  values (
    1,
    coalesce(meta->>'source', ''),
    nullif(meta->>'exportedAt', '')::timestamptz,
    coalesce((meta->>'count')::int, n),
    coalesce((meta->>'parts')::int, 1),
    coalesce(meta->'discounts', '[]'::jsonb),
    now(),
    coalesce(meta->>'updatedBy', '')
  )
  on conflict (id) do update set
    source = excluded.source,
    exported_at = excluded.exported_at,
    count = excluded.count,
    parts = excluded.parts,
    discounts = excluded.discounts,
    updated_at = excluded.updated_at,
    updated_by = excluded.updated_by;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

drop trigger if exists profiles_force_employee on public.profiles;
create trigger profiles_force_employee
  before insert on public.profiles
  for each row execute function public.profiles_force_employee();

drop trigger if exists kb_before_insert on public.kb_articles;
create trigger kb_before_insert
  before insert on public.kb_articles
  for each row execute function public.kb_before_insert();

drop trigger if exists kb_before_update on public.kb_articles;
create trigger kb_before_update
  before update on public.kb_articles
  for each row execute function public.kb_before_update();

drop policy if exists profiles_select_self on public.profiles;
drop policy if exists profiles_insert_self on public.profiles;
drop policy if exists kb_select on public.kb_articles;
drop policy if exists kb_insert on public.kb_articles;
drop policy if exists kb_update on public.kb_articles;
drop policy if exists kb_delete on public.kb_articles;
drop policy if exists gaps_insert on public.gaps;
drop policy if exists gaps_select on public.gaps;
drop policy if exists gaps_delete on public.gaps;
drop policy if exists pb_items_select on public.pricebook_items;
drop policy if exists pb_meta_select on public.pricebook_meta;
drop policy if exists pb_meta_insert on public.pricebook_meta;
drop policy if exists pb_meta_update on public.pricebook_meta;
drop policy if exists staging_select on public.pricebook_staging;
drop policy if exists staging_insert on public.pricebook_staging;
drop policy if exists staging_delete on public.pricebook_staging;

create policy profiles_select_self on public.profiles
  for select to authenticated using (id = auth.uid());
create policy profiles_insert_self on public.profiles
  for insert to authenticated with check (id = auth.uid() and role = 'employee');

create policy kb_select on public.kb_articles
  for select to authenticated using (true);
create policy kb_insert on public.kb_articles
  for insert to authenticated with check (true);
create policy kb_update on public.kb_articles
  for update to authenticated using (true) with check (true);
create policy kb_delete on public.kb_articles
  for delete to authenticated using (public.is_manager());

create policy gaps_insert on public.gaps
  for insert to authenticated with check (true);
create policy gaps_select on public.gaps
  for select to authenticated using (public.is_manager());
create policy gaps_delete on public.gaps
  for delete to authenticated using (public.is_manager());

create policy pb_items_select on public.pricebook_items
  for select to authenticated using (true);
create policy pb_meta_select on public.pricebook_meta
  for select to authenticated using (true);
create policy pb_meta_insert on public.pricebook_meta
  for insert to authenticated with check (public.is_owner());
create policy pb_meta_update on public.pricebook_meta
  for update to authenticated using (public.is_owner()) with check (public.is_owner());

create policy staging_select on public.pricebook_staging
  for select to authenticated using (public.is_owner());
create policy staging_insert on public.pricebook_staging
  for insert to authenticated with check (public.is_owner());
create policy staging_delete on public.pricebook_staging
  for delete to authenticated using (public.is_owner());

revoke all on public.profiles from anon;
revoke all on public.kb_articles from anon;
revoke all on public.gaps from anon;
revoke all on public.pricebook_meta from anon;
revoke all on public.pricebook_items from anon;
revoke all on public.pricebook_staging from anon;

grant select, insert on public.profiles to authenticated;
grant select, insert, update, delete on public.kb_articles to authenticated;
grant select, insert, delete on public.gaps to authenticated;
grant select, insert, update on public.pricebook_meta to authenticated;
grant select on public.pricebook_items to authenticated;
grant select, insert, delete on public.pricebook_staging to authenticated;

revoke all on function public.is_manager() from public;
revoke all on function public.is_owner() from public;
revoke all on function public.commit_pricebook(jsonb) from public;
grant execute on function public.is_manager() to authenticated;
grant execute on function public.is_owner() to authenticated;
grant execute on function public.commit_pricebook(jsonb) to authenticated, service_role;

-- New Supabase projects do not grant service_role on public. Safe to run again.
grant usage on schema public to service_role, authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
grant usage on all sequences in schema public to authenticated;

do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['kb_articles', 'gaps', 'pricebook_items', 'pricebook_meta']
    loop
      begin
        execute format('alter publication supabase_realtime add table public.%I', t);
      exception
        when duplicate_object then null;
      end;
    end loop;
  end if;
end $$;
