-- Zag Science: in-app account deletion (App Store Guideline 5.1.1(v)).
-- Deletes the signed-in person's sign-in account and, through the existing ON DELETE CASCADE
-- foreign keys, their profile, personal bests, cloud workout backups, push tokens and group
-- memberships. Groups they host are handed to the longest-standing other member first;
-- groups with no other members are deleted with the account.
-- Only ever acts on auth.uid(): a user can delete their own account and nobody else's.

create or replace function public.zag_delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  owned record;
  heir uuid;
begin
  if me is null then
    raise exception 'You must be signed in to delete your account.';
  end if;

  for owned in select g.id from public.groups g where g.owner_id = me loop
    heir := null;
    select gm.user_id into heir
      from public.group_members gm
     where gm.group_id = owned.id and gm.user_id <> me
     order by gm.joined_at asc, gm.user_id
     limit 1;
    if heir is not null then
      update public.groups set owner_id = heir where id = owned.id;
      update public.group_members set role = 'owner' where group_id = owned.id and user_id = heir;
    end if;
  end loop;

  delete from auth.users where id = me;
end;
$$;

revoke all on function public.zag_delete_my_account() from public, anon;
grant execute on function public.zag_delete_my_account() to authenticated;
