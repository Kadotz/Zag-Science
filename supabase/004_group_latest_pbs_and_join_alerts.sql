-- Zag Science 004 (with app 1.3)
-- 1. Group leaderboards use each member's CURRENT PB (their latest saved row), not the highest
--    value ever saved. A PB that was lowered or corrected now shows correctly (e.g. 150, not an old 170).
-- 2. "New group member" push alerts: a trigger on group_members calls the zag-push-notifications
--    edge function, and devices can switch the alert off (push_tokens.group_joins_enabled).

alter table public.push_tokens add column if not exists group_joins_enabled boolean not null default true;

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
   select l.user_id, jsonb_object_agg(l.exercise_name, l.weight_kg) pb_values, count(*) filter (where l.weight_kg>0) pr_count
   from latest l group by l.user_id)
 select m.user_id, p.username, p.display_name, p.bodyweight_kg, coalesce(p.streak,0)::integer, m.role,
        coalesce(pbs.pb_values,'{}'::jsonb), coalesce(pbs.pr_count,0)
 from members m
 left join public.profiles p on p.id=m.user_id
 left join pbs on pbs.user_id=m.user_id;
$function$;

create or replace function public.zag_notify_group_join()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare webhook_secret text;
begin
  select decrypted_secret into webhook_secret from vault.decrypted_secrets where name='zag_push_webhook_secret' limit 1;
  if webhook_secret is null then raise warning 'Zag Science webhook secret not found'; return new; end if;
  perform net.http_post(
    url := 'https://ptzmevofxzptypyiwahm.supabase.co/functions/v1/zag-push-notifications',
    headers := jsonb_build_object('Content-Type','application/json','x-zag-push-secret',webhook_secret),
    body := jsonb_build_object('type','INSERT','table','group_members','schema','public',
              'record', jsonb_build_object('group_id',new.group_id,'user_id',new.user_id), 'old_record', null),
    timeout_milliseconds := 5000);
  return new;
end; $function$;

create or replace trigger zag_group_join_push_trigger after insert on public.group_members
  for each row execute function public.zag_notify_group_join();
