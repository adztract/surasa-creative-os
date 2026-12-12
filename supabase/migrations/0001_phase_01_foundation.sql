-- SURASA CREATIVE OS — Phase 01 foundation
-- Run this migration in the Supabase SQL Editor.
create extension if not exists pgcrypto;

create type public.work_source as enum ('management', 'self_initiated');
create type public.work_status as enum (
  'inbox', 'brief_required', 'planned', 'ready', 'in_progress',
  'internal_review', 'pending_approval', 'revision', 'approved',
  'delivered', 'completed', 'archived'
);
create type public.work_priority as enum ('high', 'medium', 'low');
create type public.work_type as enum (
  'graphic_design', 'campaign', 'social_media', 'paid_ads', 'video',
  'event', 'packaging', 'print', 'corporate'
);

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Head Designer',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 180),
  source public.work_source not null,
  category public.work_type not null,
  description text not null default '',
  status public.work_status not null default 'planned',
  priority public.work_priority not null default 'medium',
  start_date date,
  due_date date,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.work_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  title text not null check (char_length(title) between 1 and 180),
  source public.work_source not null,
  work_type public.work_type not null,
  description text not null default '',
  status public.work_status not null default 'inbox',
  priority public.work_priority not null default 'medium',
  due_date date,
  requestor text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  work_item_id uuid references public.work_items(id) on delete set null,
  title text not null check (char_length(title) between 1 and 180),
  description text not null default '',
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done', 'blocked')),
  priority public.work_priority not null default 'medium',
  due_date date,
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.deliverables (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  work_item_id uuid references public.work_items(id) on delete cascade,
  title text not null,
  format text,
  dimensions text,
  status public.work_status not null default 'planned',
  due_date date,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.calendar_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete cascade,
  title text not null,
  item_type text not null default 'task' check (item_type in ('task', 'publish', 'campaign', 'event', 'print_deadline', 'approval')),
  starts_at timestamptz not null,
  ends_at timestamptz,
  notes text not null default '',
  created_at timestamptz not null default timezone('utc', now())
);

create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  entity_type text not null,
  entity_id uuid not null,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index projects_user_due_idx on public.projects(user_id, due_date);
create index work_items_user_status_idx on public.work_items(user_id, status, created_at desc);
create index tasks_user_due_idx on public.tasks(user_id, due_date);
create index calendar_items_user_start_idx on public.calendar_items(user_id, starts_at);
create index activity_logs_user_created_idx on public.activity_logs(user_id, created_at desc);

create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();
create trigger projects_updated_at before update on public.projects for each row execute function public.set_updated_at();
create trigger work_items_updated_at before update on public.work_items for each row execute function public.set_updated_at();
create trigger tasks_updated_at before update on public.tasks for each row execute function public.set_updated_at();
create trigger deliverables_updated_at before update on public.deliverables for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.work_items enable row level security;
alter table public.tasks enable row level security;
alter table public.deliverables enable row level security;
alter table public.calendar_items enable row level security;
alter table public.activity_logs enable row level security;

create policy "profile owner can read" on public.profiles for select to authenticated using (id = auth.uid());
create policy "profile owner can update" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "owner manages projects" on public.projects for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "owner manages work items" on public.work_items for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "owner manages tasks" on public.tasks for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "owner manages deliverables" on public.deliverables for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "owner manages calendar" on public.calendar_items for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "owner reads activity" on public.activity_logs for select to authenticated using (user_id = auth.uid());
create policy "owner inserts activity" on public.activity_logs for insert to authenticated with check (user_id = auth.uid());

-- Automatically create a profile for each new authenticated user.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', 'Head Designer'));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
