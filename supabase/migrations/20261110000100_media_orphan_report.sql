-- Report-only sweep for unreferenced family-media objects (Milestone 2).
--
-- Reads storage.objects and the three tables that store family-media paths.
-- It deletes nothing and writes nothing. A report is a review input; any
-- deletion needs a separate decision and runs through the Storage API.
--
-- Rules (from Codex's answer, 2026-11-10):
--   * Only family-media objects are candidates.
--   * Only objects whose last change is older than min_age are reported.
--     min_age cannot be shorter than 24 hours.
--   * An object is reported only if no row references it, across
--     timeline_entries.photo_path, creator_posts.media_path and
--     team_messages.attachment_path. The scan runs as the function owner, so
--     private and legacy rows count.
--   * A failed lookup raises an error and produces no report. Nothing is
--     skipped silently.

create or replace function private.media_orphan_report(min_age interval default interval '24 hours')
returns table (
  candidate_bucket text,
  candidate_name text,
  candidate_last_changed timestamptz,
  candidate_age interval
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if min_age is null or min_age < interval '24 hours' then
    raise exception 'min_age must be at least 24 hours';
  end if;

  return query
  select o.bucket_id, o.name, greatest(o.created_at, o.updated_at), now() - greatest(o.created_at, o.updated_at)
  from storage.objects o
  where o.bucket_id = 'family-media'
    and greatest(o.created_at, o.updated_at) < now() - min_age
    and not exists (select 1 from public.timeline_entries t where t.photo_path = o.name)
    and not exists (select 1 from public.creator_posts p where p.media_path = o.name)
    and not exists (select 1 from public.team_messages m where m.attachment_path = o.name)
  order by greatest(o.created_at, o.updated_at), o.name;
end;
$$;

revoke all on function private.media_orphan_report(interval) from public, anon, authenticated;
-- service_role needs USAGE on the private schema to resolve the function name.
-- This grants the server role access only; the schema stays unexposed to the Data API.
grant usage on schema private to service_role;
grant execute on function private.media_orphan_report(interval) to service_role;
