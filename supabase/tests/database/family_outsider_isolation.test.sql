-- Outsider isolation (Family Hub Connect Milestone 1).
-- A signed-in account with no membership in a family must be unable to read
-- or write that family's members, family row, rewards, invites or chores.
-- The adult rows are read first as a positive control, so an empty result
-- for the outsider cannot pass just because the data was never visible.
-- Run with: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'parent@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'kid@test.local'),
  ('00000000-0000-0000-0000-00000000000d', 'stranger@test.local');

-- Fixture written as the owner (outside RLS).
insert into public.families (id, name, created_by) values
  ('30000000-0000-0000-0000-000000000001', 'Isolation Family', '00000000-0000-0000-0000-00000000000a');
insert into public.family_members (family_id, user_id, role, display_name) values
  ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'adult', 'Parent'),
  ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'child', 'Kid');
insert into public.chores (id, family_id, title, points) values
  ('31000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'Private chore', 5);
insert into public.rewards (id, family_id, title, points) values
  ('32000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'Private reward', 10);
insert into public.family_invites (id, family_id, code, role, display_name, age_confirmed_13_plus) values
  ('33000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'XQ7KMN4T9R', 'child', 'Pending', true);

create or replace function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

-- Positive control: the adult can see the rows the outsider must not see. ----
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');

select is((select count(*)::int from public.family_members where family_id = '30000000-0000-0000-0000-000000000001'),
  2, 'control: the adult sees both family members');
select is((select count(*)::int from public.family_invites where family_id = '30000000-0000-0000-0000-000000000001'),
  1, 'control: the adult sees the family invite');

-- Outsider: reads return nothing ---------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');

select is((select count(*)::int from public.families where id = '30000000-0000-0000-0000-000000000001'),
  0, 'an outsider cannot read the family row');
select is((select count(*)::int from public.family_members where family_id = '30000000-0000-0000-0000-000000000001'),
  0, 'an outsider cannot read family members');
select is((select count(*)::int from public.rewards where family_id = '30000000-0000-0000-0000-000000000001'),
  0, 'an outsider cannot read rewards');
select is((select count(*)::int from public.family_invites where family_id = '30000000-0000-0000-0000-000000000001'),
  0, 'an outsider cannot read family invites');
select is((select count(*)::int from public.chores where family_id = '30000000-0000-0000-0000-000000000001'),
  0, 'an outsider cannot read chores');

-- Outsider: writes are refused or affect nothing ------------------------------
select throws_ok(
  $$ insert into public.family_members (family_id, user_id, role, display_name)
     values ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d', 'adult', 'Stranger') $$,
  '42501', null,
  'an outsider cannot add themself to the family');

select is_empty(
  $$ update public.family_members set role = 'adult'
     where family_id = '30000000-0000-0000-0000-000000000001' returning 1 $$,
  'an outsider cannot change family member roles');

select is_empty(
  $$ delete from public.family_members
     where family_id = '30000000-0000-0000-0000-000000000001' returning 1 $$,
  'an outsider cannot remove family members');

select is_empty(
  $$ update public.families set name = 'Taken'
     where id = '30000000-0000-0000-0000-000000000001' returning 1 $$,
  'an outsider cannot rename the family');

select is_empty(
  $$ delete from public.families
     where id = '30000000-0000-0000-0000-000000000001' returning 1 $$,
  'an outsider cannot delete the family');

select throws_ok(
  $$ insert into public.rewards (family_id, title, points)
     values ('30000000-0000-0000-0000-000000000001', 'Stolen', 1) $$,
  '42501', null,
  'an outsider cannot add rewards');

select is_empty(
  $$ update public.rewards set points = 1
     where family_id = '30000000-0000-0000-0000-000000000001' returning 1 $$,
  'an outsider cannot change rewards');

select is_empty(
  $$ delete from public.rewards
     where family_id = '30000000-0000-0000-0000-000000000001' returning 1 $$,
  'an outsider cannot delete rewards');

select is_empty(
  $$ update public.family_invites set revoked_at = now()
     where family_id = '30000000-0000-0000-0000-000000000001' returning 1 $$,
  'an outsider cannot revoke a family invite');

select throws_ok(
  $$ select public.create_family_invite('30000000-0000-0000-0000-000000000001', 'child', 'Intruder', null, true) $$,
  '42501', null,
  'an outsider cannot create a family invite');

select throws_ok(
  $$ select public.set_chore_completed('31000000-0000-0000-0000-000000000001', true) $$,
  'P0002', null,
  'an outsider cannot complete a chore');

-- Owner check: nothing the outsider attempted changed the family. -----------
reset role;

select is((select count(*)::int from public.family_members where family_id = '30000000-0000-0000-0000-000000000001'),
  2, 'the family still has its two members');
select is((select name from public.families where id = '30000000-0000-0000-0000-000000000001'),
  'Isolation Family', 'the family is not renamed');
select is((select revoked_at is null from public.family_invites where id = '33000000-0000-0000-0000-000000000001'),
  true, 'the invite is not revoked');

select * from finish();
rollback;
