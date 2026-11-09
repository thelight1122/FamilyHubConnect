-- Creator position and access after removal (Architect ruling, Milestone 1).
--
-- Before this migration families_member_select also let families.created_by
-- read the family row at any time, so a creator who had been removed kept
-- read access to the family. This migration:
--
--   * limits the creator's own read of the family row to the bootstrap window,
--     while the family has no members yet. The app inserts the family and then
--     reads it back (src/lib/onboarding.ts), so that window must stay open;
--   * moves the creator position to the earliest remaining adult whenever the
--     creator is removed from the family or demoted to child, so the removed
--     creator no longer matches created_by anywhere.
--
-- Open invite codes without an email binding stay enabled for the pilot; this
-- migration does not change accept_family_invite or create_family_invite.

drop policy if exists families_member_select on public.families;
create policy families_member_select
  on public.families for select to authenticated
  using (
    private.is_family_member(id)
    or (created_by = auth.uid() and not private.family_has_members(id))
  );

create or replace function private.transfer_family_creator()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_creator uuid;
begin
  if old.user_id is distinct from (
       select created_by from public.families where id = old.family_id
     )
  then
    return coalesce(new, old);
  end if;

  -- Only act when the creator is actually leaving the creator position's
  -- membership or losing adult status.
  if tg_op = 'UPDATE'
     and new.user_id = old.user_id
     and new.role = 'adult'
     and new.family_id = old.family_id
  then
    return new;
  end if;

  -- Earliest remaining adult takes the creator position. keep_one_adult
  -- guarantees one exists while the family still has members.
  select fm.user_id into next_creator
  from public.family_members fm
  where fm.family_id = old.family_id
    and fm.role = 'adult'
    and fm.user_id <> old.user_id
  order by fm.created_at, fm.user_id
  limit 1;

  if next_creator is not null then
    update public.families
       set created_by = next_creator
     where id = old.family_id;
  end if;

  return coalesce(new, old);
end;
$$;

revoke all on function private.transfer_family_creator() from public;

drop trigger if exists family_members_transfer_creator on public.family_members;
create trigger family_members_transfer_creator
  after update of role, user_id or delete on public.family_members
  for each row execute function private.transfer_family_creator();
