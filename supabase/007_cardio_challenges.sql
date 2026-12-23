-- Zag Science 007 (with app 1.5): "Cardio" group challenges.
-- A group can list cardio challenges (cardio_challenges: [{"type":"run","kind":"time","dist":5},
-- {"type":"swim","kind":"distance","dist":0}]). Each member's best comes from their logged Cardio
-- sessions and is kept in cardio_bests (time challenges: seconds, lower is better; distance
-- challenges: km, or metres for swim/rower). Members see each other's only via zag_group_cardio_bests.

alter table public.groups add column if not exists cardio boolean not null default false;
alter table public.groups add column if not exists cardio_challenges jsonb not null default '[]'::jsonb;

create table if not exists public.cardio_bests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  kind text not null check (kind in ('time','distance')),
  dist numeric(10,3) not null default 0,
  value numeric(12,3) not null check (value > 0),
  updated_at timestamptz not null default now(),
  unique (user_id, type, kind, dist)
);
alter table public.cardio_bests enable row level security;
drop policy if exists "Users read own cardio bests" on public.cardio_bests;
drop policy if exists "Users add own cardio bests" on public.cardio_bests;
drop policy if exists "Users update own cardio bests" on public.cardio_bests;
drop policy if exists "Users delete own cardio bests" on public.cardio_bests;
create policy "Users read own cardio bests" on public.cardio_bests for select using (auth.uid() = user_id);
create policy "Users add own cardio bests" on public.cardio_bests for insert with check (auth.uid() = user_id);
create policy "Users update own cardio bests" on public.cardio_bests for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users delete own cardio bests" on public.cardio_bests for delete using (auth.uid() = user_id);

create or replace function public.zag_group_cardio_bests(group_id_input uuid)
returns table(user_id uuid, type text, kind text, dist numeric, value numeric)
language sql security definer set search_path to 'public' as $function$
  with g as (
    select g.id, g.cardio_challenges from public.groups g
    where g.id = group_id_input
      and (g.owner_id = auth.uid() or exists(select 1 from public.group_members x where x.group_id = g.id and x.user_id = auth.uid()))),
  ch as (
    select c->>'type' as type, coalesce(c->>'kind','time') as kind, coalesce((c->>'dist')::numeric,0) as dist
    from g, jsonb_array_elements(case when jsonb_typeof(g.cardio_challenges)='array' then g.cardio_challenges else '[]'::jsonb end) c
    where c ? 'type')
  select cb.user_id, cb.type, cb.kind, cb.dist, cb.value
  from public.cardio_bests cb
  join ch on ch.type = cb.type and ch.kind = cb.kind and abs(ch.dist - cb.dist) < 0.001
  where cb.user_id in (select gm.user_id from public.group_members gm, g where gm.group_id = g.id);
$function$;
revoke execute on function public.zag_group_cardio_bests(uuid) from anon;
