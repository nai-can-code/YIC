-- Run after installation. Every row should say true.
select 'event_seeded' as check_name, exists(
  select 1 from public.events where id='20260000-0000-0000-0000-000000000001'
) as passed
union all select 'five_checkpoints', count(*)=5 from public.checkpoints
  where event_id='20260000-0000-0000-0000-000000000001'
union all select 'five_rubric_criteria', count(*)=5 from public.criteria
  where event_id='20260000-0000-0000-0000-000000000001'
union all select 'organizer_roster_ready', exists(
  select 1 from public.roster where event_id='20260000-0000-0000-0000-000000000001'
    and active and 'organizer'=any(roles)
)
union all select 'private_pptx_bucket', exists(
  select 1 from storage.buckets where id='presentations' and not public
    and file_size_limit=20971520 and allowed_mime_types = array['application/vnd.openxmlformats-officedocument.presentationml.presentation']
)
union all select 'workspace_api_ready', to_regprocedure('public.workspace(uuid,text)') is not null
union all select 'row_security_enabled', count(*)=16 and bool_and(c.relrowsecurity)
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname=any(array[
    'events','teams','roster','memberships','checkpoints','criteria','advisor_assignments','artifacts',
    'projects','submissions','checkpoint_assessments','judge_reviews','review_feedback','audit_log','award_decisions','public_projects'
  ]);
