-- Managed child profiles (privacy policy: children under 13 have no login).
--
-- * Children under 13 are added by an adult as a managed profile. The profile
--   is backed by an auth.users row with no email, no password and no
--   identities, so nobody can sign in as it, but every table that points at a
--   member (chores, ledger, health, ...) keeps working unchanged.
-- * Children 13 and older may still join with their own login, but only from
--   an adult's invite where the adult confirms the child is 13 or older.

alter table public.family_members
  add column if not exists managed boolean not null default false;

alter table public.family_invites
  add column if not exists age_confirmed_13_plus boolean not null default false;

-- Child invites made before this rule had no confirmation: retire the pending ones.
update public.family_invites
   set revoked_at = now()
 where role = 'child'
   and not age_confirmed_13_plus
   and accepted_at is null
   and revoked_at is null;

-- A child invite must carry the adult's 13+ confirmation.
alter table public.family_invites
  drop constraint if exists family_invites_child_age_confirmed;
alter table public.family_invites
  add constraint family_invites_child_age_confirmed
  check (role <> 'child' or age_confirmed_13_plus) not valid;

drop function if exists public.create_family_invite(uuid, text, text, text);

create or replace function public.create_family_invite(
  target_family_id uuid,
  invite_role text,
  invite_name text,
  invite_email text default null,
  child_is_13_plus boolean default false
)
returns public.family_invites
language plpgsql
security definer
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  new_code text;
  invite public.family_invites;
  bytes bytea;
begin
  if not private.is_family_adult(target_family_id) then
    raise exception 'Only an adult can invite people to the family.' using errcode = 'insufficient_privilege';
  end if;

  if invite_role = 'child' and not coalesce(child_is_13_plus, false) then
    raise exception 'Children under 13 cannot have their own login. Add them as a child profile instead.'
      using errcode = 'check_violation';
  end if;

  loop
    bytes := extensions.gen_random_bytes(10);
    new_code := '';
    for i in 0..9 loop
      new_code := new_code || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.family_invites where code = new_code);
  end loop;

  insert into public.family_invites (family_id, code, role, display_name, email, created_by, age_confirmed_13_plus)
  values (
    target_family_id,
    new_code,
    invite_role,
    trim(invite_name),
    nullif(lower(trim(coalesce(invite_email, ''))), ''),
    auth.uid(),
    invite_role = 'child'
  )
  returning * into invite;
  return invite;
end;
$$;

revoke all on function public.create_family_invite(uuid, text, text, text, boolean) from public, anon;
grant execute on function public.create_family_invite(uuid, text, text, text, boolean) to authenticated;

-- An adult adds a child under 13 as a managed profile with no login.
create or replace function public.add_child_profile(target_family_id uuid, child_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid := gen_random_uuid();
  clean_name text := trim(coalesce(child_name, ''));
begin
  if not private.is_family_adult(target_family_id) then
    raise exception 'Only an adult can add a child profile.' using errcode = 'insufficient_privilege';
  end if;
  if char_length(clean_name) not between 1 and 120 then
    raise exception 'Give the child a name (1 to 120 characters).' using errcode = 'check_violation';
  end if;

  -- No email, no password, no identities: this user cannot sign in.
  insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    new_id,
    'authenticated',
    'authenticated',
    jsonb_build_object('managed_child_profile', true),
    jsonb_build_object('display_name', clean_name, 'family_role', 'child'),
    now(),
    now()
  );

  insert into public.family_members (family_id, user_id, role, display_name, managed)
  values (target_family_id, new_id, 'child', clean_name, true);

  return new_id;
end;
$$;

revoke all on function public.add_child_profile(uuid, text) from public, anon;
grant execute on function public.add_child_profile(uuid, text) to authenticated;

