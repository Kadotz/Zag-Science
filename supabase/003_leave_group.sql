-- Zag Science: Leave Group.
-- A member removes their own membership. A host who leaves hands the group to the longest-standing
-- other member (same rule as account deletion); if nobody else is in it, the group is deleted.
-- Only ever acts on auth.uid().
create or replace function public.zag_leave_group(target_group_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  heir uuid;
  is_owner boolean := false;
begin
  if me is null then
    raise exception 'You must be signed in to leave a group.';
  end if;
  select coalesce(g.owner_id = me, false) into is_owner from public.groups g where g.id = target_group_id;
  is_owner := coalesce(is_owner, false);
  if not is_owner and not exists (select 1 from public.group_members where group_id = target_group_id and user_id = me) then
    raise exception 'You are not in this group.';
  end if;
  if is_owner then
    select gm.user_id into heir
      from public.group_members gm
     where gm.group_id = target_group_id and gm.user_id <> me
     order by gm.joined_at asc, gm.user_id
     limit 1;
    if heir is null then
      delete from public.groups where id = target_group_id;
      return 'deleted';
    end if;
    update public.groups set owner_id = heir where id = target_group_id;
    update public.group_members set role = 'owner' where group_id = target_group_id and user_id = heir;
  end if;
  delete from public.group_members where group_id = target_group_id and user_id = me;
  return case when is_owner then 'handed_over' else 'left' end;
end;
$$;

revoke all on function public.zag_leave_group(uuid) from public, anon;
grant execute on function public.zag_leave_group(uuid) to authenticated;
