-- Zag Science 006 (with app 1.3): group leaderboards use each member's PBs exactly as shown on
-- their Maxes page. The app saves the whole Maxes list (main gym) here whenever it changes.
-- Only the owner can read/write their row; group members see it only through zag_group_members.

create table if not exists public.current_pbs (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  pb_values jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.current_pbs enable row level security;
drop policy if exists "Users read own current PBs" on public.current_pbs;
drop policy if exists "Users add own current PBs" on public.current_pbs;
drop policy if exists "Users update own current PBs" on public.current_pbs;
drop policy if exists "Users delete own current PBs" on public.current_pbs;
create policy "Users read own current PBs" on public.current_pbs for select using (auth.uid() = user_id);
create policy "Users add own current PBs" on public.current_pbs for insert with check (auth.uid() = user_id);
create policy "Users update own current PBs" on public.current_pbs for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users delete own current PBs" on public.current_pbs for delete using (auth.uid() = user_id);

-- Members' PBs: the Maxes-page list when the member's app has saved one, otherwise (older app)
-- their latest saved PB row per exercise.
create or replace function public.zag_group_members(group_id_input uuid)
returns table(user_id uuid, username text, display_name text, bodyweight_kg numeric, streak integer, role text, pb_values jsonb, pr_count bigint)
language sql security definer set search_path to 'public' as $function$
 with allowed as (
   select 1 where exists(select 1 from public.group_members x where x.group_id=group_id_input and x.user_id=auth.uid())
   or exists(select 1 from public.groups g where g.id=group_id_input and g.owner_id=auth.uid())),
 members as (select gm.user_id, gm.role::text role from public.group_members gm, allowed where gm.group_id=group_id_input),
 latest as (
   select distinct on (pb.user_id, pb.exercise_name) pb.user_id, pb.exercise_name, pb.weight_kg
   from public.personal_bests pb
   where pb.user_id in (select user_id from members)
   order by pb.user_id, pb.exercise_name, pb.achieved_at desc nulls last, pb.created_at desc nulls last),
 pbs as (
   select l.user_id, jsonb_object_agg(l.exercise_name, l.weight_kg) pb_values
   from latest l group by l.user_id),
 chosen as (
   select m.user_id, coalesce(c.pb_values, pbs.pb_values, '{}'::jsonb) pb_values
   from members m left join public.current_pbs c on c.user_id=m.user_id left join pbs on pbs.user_id=m.user_id)
 select m.user_id, p.username, p.display_name, p.bodyweight_kg, coalesce(p.streak,0)::integer, m.role,
        ch.pb_values,
        (select count(*) from jsonb_each(ch.pb_values) e where jsonb_typeof(e.value)='number' and (e.value)::text::numeric>0)
 from members m
 left join public.profiles p on p.id=m.user_id
 left join chosen ch on ch.user_id=m.user_id;
$function$;
