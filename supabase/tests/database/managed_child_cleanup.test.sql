-- Removing a managed child deletes its login-less auth.users row (migration 20261207000100).
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'parent@cleanup.local'),
  ('00000000-0000-0000-0000-0000000000c2', 'coparent@cleanup.local');

insert into public.families (id, name, created_by) values
  ('60000000-0000-0000-0000-000000000001', 'Cleanup Family', '00000000-0000-0000-0000-0000000000c1'),
  ('60000000-0000-0000-0000-000000000002', 'Doomed Family', '00000000-0000-0000-0000-0000000000c1');
insert into public.family_members (family_id, user_id, role, display_name) values
  ('60000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'adult', 'Parent'),
  ('60000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c2', 'adult', 'Co-parent'),
  ('60000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c1', 'adult', 'Parent');

create or replace function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

create temp table ids (label text primary key, id uuid);
grant all on ids to authenticated;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
insert into ids values
  ('kid', public.add_child_profile('60000000-0000-0000-0000-000000000001', 'Kid')),
  ('doomed_kid', public.add_child_profile('60000000-0000-0000-0000-000000000002', 'Doomed kid'));
insert into public.chores (id, family_id, title, points, assigned_to)
values ('61000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 'Tidy up', 3,
        (select id from ids where label = 'kid'));

-- An adult removes the managed child the way the app does.
delete from public.family_members
 where family_id = '60000000-0000-0000-0000-000000000001'
   and user_id = (select id from ids where label = 'kid');

reset role;
select is_empty(
  $$ select 1 from auth.users where id = (select id from ids where label = 'kid') $$,
  'removing a managed child deletes its auth.users row');
select is(
  (select assigned_to from public.chores where id = '61000000-0000-0000-0000-000000000001'), null,
  'chores assigned to the removed child are unassigned');
select isnt_empty(
  $$ select 1 from public.chores where id = '61000000-0000-0000-0000-000000000001' $$,
  'the family keeps its chores');

-- Removing an adult with a login leaves their account alone.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
delete from public.family_members
 where family_id = '60000000-0000-0000-0000-000000000001'
   and user_id = '00000000-0000-0000-0000-0000000000c2';
reset role;
select isnt_empty(
  $$ select 1 from auth.users where id = '00000000-0000-0000-0000-0000000000c2' $$,
  'removing a member with a login keeps their auth.users row');

-- Deleting a whole family removes its managed children too.
delete from public.families where id = '60000000-0000-0000-0000-000000000002';
select is_empty(
  $$ select 1 from auth.users where id = (select id from ids where label = 'doomed_kid') $$,
  'deleting a family deletes its managed children');
select isnt_empty(
  $$ select 1 from auth.users where id = '00000000-0000-0000-0000-0000000000c1' $$,
  'deleting a family keeps the adult account');

-- A user who is not a managed profile is never deleted by the trigger,
-- even if the managed flag is set on their membership.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c3', 'teen@cleanup.local');
insert into public.family_members (family_id, user_id, role, display_name, managed)
values ('60000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c3', 'child', 'Teen', true);
delete from public.family_members where user_id = '00000000-0000-0000-0000-0000000000c3';
select isnt_empty(
  $$ select 1 from auth.users where id = '00000000-0000-0000-0000-0000000000c3' $$,
  'a user with an email is never deleted, even when marked managed');

select is_empty(
  $$ select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'private' and p.proname = 'delete_orphaned_managed_child'
        and has_function_privilege('authenticated', p.oid, 'execute') $$,
  'authenticated users cannot call the cleanup function directly');

select * from finish();
rollback;
