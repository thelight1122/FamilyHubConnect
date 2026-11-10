-- Media orphan report (migration 20261110000100). Report-only: the function
-- must return the old unreferenced key and nothing else, when called the way
-- the server does (service_role). Assertions are scoped to this household's
-- keys so other media in the database cannot change the counts.
-- Fixtures are synthetic and rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'parent@test.local');

insert into public.families (id, name, created_by) values
  ('10000000-0000-0000-0000-000000000001', 'Orphan Family', '00000000-0000-0000-0000-00000000000a');
insert into public.family_members (family_id, user_id, role, display_name) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'adult', 'Parent');
insert into public.teams (id, family_id, name) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Test Team');

-- Storage objects (fixture written as the owner).
insert into storage.objects (bucket_id, name, created_at, updated_at) values
  ('family-media', '10000000-0000-0000-0000-000000000001/orphan-old.png',       now() - interval '3 days', now() - interval '3 days'),
  ('family-media', '10000000-0000-0000-0000-000000000001/orphan-new.png',       now(),                     now()),
  ('family-media', '10000000-0000-0000-0000-000000000001/timeline-private.png', now() - interval '3 days', now() - interval '3 days'),
  ('family-media', '10000000-0000-0000-0000-000000000001/post-ref.png',         now() - interval '3 days', now() - interval '3 days'),
  ('family-media', '10000000-0000-0000-0000-000000000001/message-ref.png',      now() - interval '3 days', now() - interval '3 days');

-- References: a private timeline row, a creator post, and a team message.
insert into public.timeline_entries (family_id, author_id, kind, title, visibility, photo_path) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'memory', 'Private', 'private',
   '10000000-0000-0000-0000-000000000001/timeline-private.png');
insert into public.creator_posts (family_id, author_id, kind, caption, media_path) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'photo', 'Post',
   '10000000-0000-0000-0000-000000000001/post-ref.png');
insert into public.team_messages (team_id, family_id, author_id, body, attachment_path) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Photo',
   '10000000-0000-0000-0000-000000000001/message-ref.png');

-- Positive control: all five fixture objects exist before any negative check.
select is((select count(*)::int from storage.objects
           where bucket_id = 'family-media' and name like '10000000-0000-0000-0000-000000000001/%'), 5,
  'control: all five fixture objects exist');

-- Permissions: the server role can reach the function; anon cannot reach the schema.
select is(has_schema_privilege('service_role', 'private', 'USAGE'), true,
  'service_role can use the private schema to call the report');
select is(has_schema_privilege('anon', 'private', 'USAGE'), false,
  'anon cannot use the private schema');

select is(has_function_privilege('authenticated', 'private.media_orphan_report(interval)', 'execute'), false,
  'authenticated users cannot run the report');

-- Call the report as the server role.
set local role service_role;

select is((select count(*)::int from private.media_orphan_report()
           where candidate_name like '10000000-0000-0000-0000-000000000001/%'), 1,
  'the report returns exactly one fixture candidate under the default 24-hour threshold');

select is((select candidate_name from private.media_orphan_report()
           where candidate_name like '10000000-0000-0000-0000-000000000001/%'),
  '10000000-0000-0000-0000-000000000001/orphan-old.png',
  'the reported candidate is the old unreferenced key');

select is((select count(*)::int from private.media_orphan_report() where candidate_name like '%orphan-new%'), 0,
  'a recent unreferenced upload is not reported');

select is((select count(*)::int from private.media_orphan_report() where candidate_name like '%timeline-private%'), 0,
  'an object referenced by a private timeline row is not reported');

select is((select count(*)::int from private.media_orphan_report() where candidate_name like '%post-ref%'), 0,
  'an object referenced by a creator post is not reported');

select is((select count(*)::int from private.media_orphan_report() where candidate_name like '%message-ref%'), 0,
  'an object referenced by a team message is not reported');

select throws_ok(
  $$ select * from private.media_orphan_report(interval '1 hour') $$,
  'P0001', 'min_age must be at least 24 hours',
  'a threshold shorter than 24 hours is refused');

reset role;

select * from finish();
rollback;
