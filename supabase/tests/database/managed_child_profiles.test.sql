-- Managed child profiles and the 13+ rule for child invites (migration 20261206000100).
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'parent@managed.local'),
  ('00000000-0000-0000-0000-0000000000a2', 'teen@managed.local'),
  ('00000000-0000-0000-0000-0000000000a3', 'outsider@managed.local');

insert into public.families (id, name, created_by)
values ('50000000-0000-0000-0000-000000000001', 'Managed Family', '00000000-0000-0000-0000-0000000000a1');
insert into public.family_members (family_id, user_id, role, display_name) values
  ('50000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'adult', 'Parent');

create or replace function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

create temp table ids (label text primary key, id uuid);
grant all on ids to authenticated;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');

select throws_like(
  $$ select public.create_family_invite('50000000-0000-0000-0000-000000000001', 'child', 'Little') $$,
  '%under 13 cannot have their own login%',
  'a child invite without the 13+ confirmation is refused');
select lives_ok(
  $$ select public.create_family_invite('50000000-0000-0000-0000-000000000001', 'child', 'Teen', null, true) $$,
  'a child invite with the 13+ confirmation is created');
select is(
  (select age_confirmed_13_plus from public.family_invites where display_name = 'Teen'), true,
  'the invite records the confirmation');
select lives_ok(
  $$ select public.create_family_invite('50000000-0000-0000-0000-000000000001', 'adult', 'Other parent') $$,
  'adult invites need no confirmation');

select lives_ok(
  $$ insert into ids select 'kid', public.add_child_profile('50000000-0000-0000-0000-000000000001', 'Little One') $$,
  'an adult adds a child profile');
select results_eq(
  $$ select role, managed, display_name from public.family_members where user_id = (select id from ids where label = 'kid') $$,
  $$ values ('child'::text, true, 'Little One'::text) $$,
  'the profile is a managed child member');
select throws_like(
  $$ select public.add_child_profile('50000000-0000-0000-0000-000000000001', '   ') $$,
  '%Give the child a name%',
  'a blank name is refused');

-- Chores can be assigned to the managed child like any member.
select lives_ok(
  $$ insert into public.chores (family_id, title, assigned_to, points)
     values ('50000000-0000-0000-0000-000000000001', 'Feed fish', (select id from ids where label = 'kid'), 5) $$,
  'chores can be assigned to a managed child');

reset role;
select results_eq(
  $$ select email is null, encrypted_password is null from auth.users where id = (select id from ids where label = 'kid') $$,
  $$ values (true, true) $$,
  'the managed child has no email or password, so it cannot sign in');
select is(
  (select count(*)::int from auth.identities where user_id = (select id from ids where label = 'kid')), 0,
  'the managed child has no sign-in identity');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select throws_like(
  $$ select public.add_child_profile('50000000-0000-0000-0000-000000000001', 'Sneaky') $$,
  '%Only an adult%',
  'someone outside the family cannot add a child profile');

select * from finish();
rollback;
