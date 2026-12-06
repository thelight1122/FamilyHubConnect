-- Remove a managed child's auth.users row when the child leaves its family.
--
-- A managed child profile (children under 13, see 20261206000100) is an
-- auth.users row with no email, password or identities. It belongs to one
-- family only, so once its family_members row is gone (an adult removed the
-- child, or the whole family was deleted) nothing can reach it again. Deleting
-- the user row also clears the child's data in every table that references
-- auth.users with on delete cascade / set null.

create or replace function private.delete_orphaned_managed_child()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.managed
     and not exists (select 1 from public.family_members where user_id = old.user_id)
     and not exists (select 1 from public.families where created_by = old.user_id)
  then
    delete from auth.users u
     where u.id = old.user_id
       and u.email is null
       and coalesce(u.encrypted_password, '') = ''
       and coalesce((u.raw_app_meta_data ->> 'managed_child_profile')::boolean, false)
       and not exists (select 1 from auth.identities i where i.user_id = u.id);
  end if;
  return old;
end;
$$;

revoke all on function private.delete_orphaned_managed_child() from public, anon, authenticated;

drop trigger if exists family_members_delete_orphaned_managed_child on public.family_members;
create trigger family_members_delete_orphaned_managed_child
  after delete on public.family_members
  for each row execute function private.delete_orphaned_managed_child();

-- Clean up managed child profiles already orphaned before this migration.
delete from auth.users u
 where coalesce((u.raw_app_meta_data ->> 'managed_child_profile')::boolean, false)
   and u.email is null
   and coalesce(u.encrypted_password, '') = ''
   and not exists (select 1 from auth.identities i where i.user_id = u.id)
   and not exists (select 1 from public.family_members m where m.user_id = u.id)
   and not exists (select 1 from public.families f where f.created_by = u.id);
