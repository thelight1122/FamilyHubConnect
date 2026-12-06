-- Creator position and access after removal (migration 20261109000100).
-- A removed creator must lose all access to the family, and the creator
-- position must move to an adult who remains in the family. The creator can
-- still read the family row during the bootstrap window (no members yet).
-- Run with: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'creator@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'adult@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'child@test.local');

-- Fixture written as the owner (outside RLS).
insert into public.families (id, name, created_by) values
  ('40000000-0000-0000-0000-000000000001', 'Transfer Family', '00000000-0000-0000-0000-00000000000a'),
  ('40000000-0000-0000-0000-000000000002', 'Demotion Family', '00000000-0000-0000-0000-00000000000a');
insert into public.family_members (family_id, user_id, role, display_name, created_at) values
  ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'adult', 'Creator', now() - interval '2 days'),
  ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'adult', 'Adult', now() - interval '1 day'),
  ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'child', 'Child', now()),
  ('40000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'adult', 'Creator', now() - interval '2 days'),
  ('40000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b', 'adult', 'Adult', now() - interval '1 day');
insert into public.chores (id, family_id, title, points) values
  ('41000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'Transfer chore', 5);
insert into public.rewards (id, family_id, title, points) values
  ('42000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'Transfer reward', 10);
insert into public.family_invites (id, family_id, code, role, display_name, age_confirmed_13_plus) values
  ('43000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'QWERTY2345', 'child', 'Pending', true);

create or replace function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

-- The adult removes the creator from the family. -----------------------------
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');

select lives_ok(
  $$ delete from public.family_members
     where family_id = '40000000-0000-0000-0000-000000000001'
       and user_id = '00000000-0000-0000-0000-00000000000a' $$,
  'an adult can remove the creator from the family');

select is((select count(*)::int from public.family_members where family_id = '40000000-0000-0000-0000-000000000001'),
  2, 'control: the adult still sees the two remaining members');

-- Owner check: the creator position moved to the remaining adult. -----------
reset role;

select is(
  (select created_by from public.families where id = '40000000-0000-0000-0000-000000000001'),
  '00000000-0000-0000-0000-00000000000b'::uuid,
  'the creator position moves to the remaining adult');

-- The removed creator has no access to anything in the family. ---------------
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');

select is((select count(*)::int from public.families where id = '40000000-0000-0000-0000-000000000001'),
  0, 'a removed creator cannot read the family row');
select is((select count(*)::int from public.family_members where family_id = '40000000-0000-0000-0000-000000000001'),
  0, 'a removed creator cannot read family members');
select is((select count(*)::int from public.chores where family_id = '40000000-0000-0000-0000-000000000001'),
  0, 'a removed creator cannot read chores');
select is((select count(*)::int from public.rewards where family_id = '40000000-0000-0000-0000-000000000001'),
  0, 'a removed creator cannot read rewards');
select is((select count(*)::int from public.family_invites where family_id = '40000000-0000-0000-0000-000000000001'),
  0, 'a removed creator cannot read family invites');

select is_empty(
  $$ update public.families set name = 'Taken'
     where id = '40000000-0000-0000-0000-000000000001' returning 1 $$,
  'a removed creator cannot rename the family');

select is_empty(
  $$ delete from public.families
     where id = '40000000-0000-0000-0000-000000000001' returning 1 $$,
  'a removed creator cannot delete the family');

select throws_ok(
  $$ insert into public.family_members (family_id, user_id, role, display_name)
     values ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'adult', 'Creator') $$,
  '42501', null,
  'a removed creator cannot rejoin the family');

select throws_ok(
  $$ select public.create_family_invite('40000000-0000-0000-0000-000000000001', 'child', 'Again', null, true) $$,
  '42501', null,
  'a removed creator cannot create invites');

select is_empty(
  $$ update public.family_invites set revoked_at = now()
     where family_id = '40000000-0000-0000-0000-000000000001' returning 1 $$,
  'a removed creator cannot revoke invites');

-- Bootstrap window: a new creator can read their family before anyone joins. --
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');

select lives_ok(
  $$ insert into public.families (id, name, created_by)
     values ('44000000-0000-0000-0000-000000000001', 'New Family', '00000000-0000-0000-0000-00000000000a') $$,
  'a signed-in user can create a new family');

select is((select count(*)::int from public.families where id = '44000000-0000-0000-0000-000000000001'),
  1, 'the creator can read a new family while it has no members');

select lives_ok(
  $$ insert into public.family_members (family_id, user_id, role, display_name)
     values ('44000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'adult', 'Creator') $$,
  'the creator joins the new family as its first adult');

-- Demotion: a creator demoted to child also loses the creator position. -----
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');

select lives_ok(
  $$ update public.family_members set role = 'child'
     where family_id = '40000000-0000-0000-0000-000000000002'
       and user_id = '00000000-0000-0000-0000-00000000000a' $$,
  'an adult can demote the creator to child');

reset role;

select is(
  (select created_by from public.families where id = '40000000-0000-0000-0000-000000000002'),
  '00000000-0000-0000-0000-00000000000b'::uuid,
  'the creator position moves off a demoted creator');

select * from finish();
rollback;
