-- Zag Science 005 (with app 1.3): "Reps" group challenges.
-- A group can list exercises at a set weight (rep_challenges: [{"exercise":"Bench Press Flat","kg":100}, ...]).
-- Each member's best reps at exactly that weight is kept in rep_bests (worked out from logged
-- workouts by the app, or typed in by the member). Group members can read each other's numbers
-- only through zag_group_rep_bests.

alter table public.groups add column if not exists reps boolean not null default false;
alter table public.groups add column if not exists rep_challenges jsonb not null default '[]'::jsonb;

create table if not exists public.rep_bests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  exercise_name text not null,
  weight_kg numeric(8,3) not null check (weight_kg > 0),
  reps numeric(6,1) not null check (reps >= 0),
  logged_reps numeric(6,1) not null default 0 check (logged_reps >= 0),
  manual_reps numeric(6,1) check (manual_reps is null or manual_reps >= 0),
  updated_at timestamptz not null default now(),
  unique (user_id, exercise_name, weight_kg)
);
alter table public.rep_bests enable row level security;
drop policy if exists "Users read own rep bests" on public.rep_bests;
drop policy if exists "Users add own rep bests" on public.rep_bests;
drop policy if exists "Users update own rep bests" on public.rep_bests;
drop policy if exists "Users delete own rep bests" on public.rep_bests;
create policy "Users read own rep bests" on public.rep_bests for select using (auth.uid() = user_id);
create policy "Users add own rep bests" on public.rep_bests for insert with check (auth.uid() = user_id);
create policy "Users update own rep bests" on public.rep_bests for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users delete own rep bests" on public.rep_bests for delete using (auth.uid() = user_id);

-- Members of a group (or its owner) can see the group's members' reps for that group's challenges only.
create or replace function public.zag_group_rep_bests(group_id_input uuid)
returns table(user_id uuid, exercise_name text, weight_kg numeric, reps numeric)
language sql security definer set search_path to 'public' as $function$
  with g as (
    select g.id, g.rep_challenges from public.groups g
    where g.id = group_id_input
      and (g.owner_id = auth.uid() or exists(select 1 from public.group_members x where x.group_id = g.id and x.user_id = auth.uid()))),
  ch as (
    select c->>'exercise' as exercise_name, (c->>'kg')::numeric as weight_kg
    from g, jsonb_array_elements(case when jsonb_typeof(g.rep_challenges)='array' then g.rep_challenges else '[]'::jsonb end) c
    where c ? 'exercise' and c ? 'kg')
  select rb.user_id, rb.exercise_name, rb.weight_kg, rb.reps
  from public.rep_bests rb
  join ch on ch.exercise_name = rb.exercise_name and abs(ch.weight_kg - rb.weight_kg) < 0.001
  where rb.user_id in (select gm.user_id from public.group_members gm, g where gm.group_id = g.id);
$function$;
revoke execute on function public.zag_group_rep_bests(uuid) from anon;
