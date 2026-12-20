-- Run once after 202611280002_scoring_and_event_controls.sql.
begin;
do $$ begin
 if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='events' and column_name='rubric_version' and column_default like '%2026-v2%') then
  raise exception 'Install the 002 scoring migration first';
 end if;
end $$;

create table private.team_requests (
 event_id uuid references public.events, user_id uuid references auth.users on delete cascade,
 email text not null, primary key(event_id,user_id)
);
revoke all on private.team_requests from public,anon,authenticated;
create function public.request_team() returns void language plpgsql security definer set search_path='' as $$
declare e uuid:='20260000-0000-0000-0000-000000000001'; address text:=private.email();
begin
 if address is null then raise exception 'Sign in with Google first'; end if;
 if exists(select 1 from public.roster where event_id=e and email=address) then raise exception 'Contact an organizer to check your access.'; end if;
 insert into private.team_requests values(e,auth.uid(),address)
 on conflict(event_id,user_id) do update set email=excluded.email;
end $$;
create function private.pending_students(e uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('email',q.email,'name',
 left(coalesce(nullif(trim(u.raw_user_meta_data->>'full_name'),''),split_part(q.email,'@',1)),100)) order by q.email),'[]')
 from private.team_requests q join auth.users u on u.id=q.user_id and lower(u.email)=q.email
 where private.has_role(e,'organizer') and q.event_id=e and u.email_confirmed_at is not null
 and exists(select 1 from auth.identities i where i.user_id=u.id and i.provider='google')
 and not exists(select 1 from public.roster r where r.event_id=e and r.email=q.email)
$$;
revoke all on function public.request_team(),private.pending_students(uuid) from public,anon;
grant execute on function public.request_team(),private.pending_students(uuid) to authenticated;

create or replace function public.workspace(p_event uuid,p_role text) returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
 if not private.has_role(p_event,p_role) then raise exception 'Workspace access denied' using errcode='42501';end if;
 return jsonb_build_object(
 'event',(select to_jsonb(e) from public.events e where id=p_event),
 'teams',(select coalesce(jsonb_agg(to_jsonb(t) order by presentation_order,name),'[]') from public.teams t where event_id=p_event and (p_role='organizer' or (p_role='student' and private.member(p_event,t.id)) or (p_role='advisor' and private.assigned(p_event,t.id)) or (p_role='judge' and private.eligible(p_event,t.id)))),
 'memberships',(select coalesce(jsonb_agg(to_jsonb(m)),'[]') from public.memberships m where event_id=p_event),
 'projects',(select coalesce(jsonb_agg(to_jsonb(p)),'[]') from public.projects p where event_id=p_event and (p_role='organizer' or private.member(p_event,p.team_id))),
 'submissions',(select coalesce(jsonb_agg(to_jsonb(s) order by number desc),'[]') from public.submissions s where event_id=p_event and (p_role='organizer' or (p_role='student' and private.member(p_event,s.team_id)) or (p_role='advisor' and private.assigned(p_event,s.team_id)) or (p_role='judge' and private.eligible(p_event,s.team_id)))),
 'checkpoints',(select coalesce(jsonb_agg(to_jsonb(c) order by number),'[]') from public.checkpoints c where event_id=p_event),
 'criteria',(select coalesce(jsonb_agg(to_jsonb(c) order by position),'[]') from public.criteria c where event_id=p_event),
 'assignments',(select coalesce(jsonb_agg(to_jsonb(a)),'[]') from public.advisor_assignments a where event_id=p_event and (p_role='organizer' or private.assigned(p_event,a.team_id,a.checkpoint))),
 'assessments',(select coalesce(jsonb_agg(to_jsonb(a)),'[]') from public.checkpoint_assessments a where event_id=p_event and (p_role='organizer' or private.assigned(p_event,a.team_id,a.checkpoint))),
 'reviews',case when p_role in ('judge','organizer') then (select coalesce(jsonb_agg(to_jsonb(r)),'[]') from public.judge_reviews r where event_id=p_event and (p_role='organizer' or r.judge_email=private.email())) else '[]'::jsonb end,
 'feedback',(select coalesce(jsonb_agg(to_jsonb(f)),'[]') from public.review_feedback f where event_id=p_event and (p_role='organizer' or (p_role='student' and private.released_feedback(p_event,f.review_id)) or (p_role='judge' and exists(select 1 from public.judge_reviews r where r.id=f.review_id and r.judge_email=private.email())))),
 'artifacts',(select coalesce(jsonb_agg(to_jsonb(a)),'[]') from public.artifacts a where event_id=p_event and registered),
 'pending',case when p_role='organizer' then private.pending_students(p_event) else '[]'::jsonb end,
 'roster',case when p_role='organizer' then (select coalesce(jsonb_agg(to_jsonb(r) order by name),'[]') from public.roster r where event_id=p_event) else '[]'::jsonb end,
 'audit',case when p_role='organizer' then (select coalesce(jsonb_agg(to_jsonb(a)),'[]') from (select * from public.audit_log where event_id=p_event order by id desc limit 100) a) else '[]'::jsonb end,
 'awards',case when p_role='organizer' then (select coalesce(jsonb_agg(to_jsonb(a)),'[]') from public.award_decisions a where event_id=p_event) else '[]'::jsonb end,
 'results',case when p_role='organizer' then public.organizer_results(p_event) else '[]'::jsonb end);
end $$;


insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('project-zips','project-zips',false,52428800,array['application/zip']);
alter table public.artifacts add column bucket text not null default 'presentations';
alter table public.artifacts drop constraint artifacts_size_check;
alter table public.artifacts add constraint artifacts_size_check check(
 (bucket='presentations' and size between 1 and 20971520) or
 (bucket='project-zips' and size between 1 and 52428800));
create policy zip_read on public.artifacts for select to authenticated using(
 bucket='project-zips' and (private.eligible(event_id,team_id) or private.assigned(event_id,team_id))
 and exists(select 1 from public.submissions s where s.team_id=artifacts.team_id and s.content->>'zip_id'=artifacts.id::text));
create policy zip_upload on storage.objects for insert to authenticated with check(
 bucket_id='project-zips' and exists(select 1 from public.artifacts a join public.events e on e.id=a.event_id
 where a.bucket=bucket_id and a.path=objects.name and a.created_by=auth.uid() and not a.registered and
 (private.has_role(e.id,'organizer') or (private.member(e.id,a.team_id) and (e.submission_deadline is null or clock_timestamp()<e.submission_deadline)))));
create policy zip_download on storage.objects for select to authenticated using(
 bucket_id='project-zips' and exists(select 1 from public.artifacts a where a.bucket=bucket_id and a.path=objects.name and a.registered));

create or replace function public.prepare_artifact(p_event uuid,p_team uuid,p_name text,p_size integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.events; a public.artifacts;
begin
 select * into strict e from public.events where id=p_event for update;
 if not(private.member(p_event,p_team) or private.has_role(p_event,'organizer')) then raise exception 'Team access required' using errcode='42501'; end if;
 if not private.has_role(p_event,'organizer') and e.submission_deadline is not null and clock_timestamp()>=e.submission_deadline then raise exception 'Submissions are locked'; end if;
 if p_name ~* '\.zip$' then
  if p_size not between 1 and 52428800 then raise exception 'Choose a ZIP of at most 50 MB'; end if;
  insert into public.artifacts(event_id,team_id,path,name,size,created_by,bucket)
  values(p_event,p_team,p_event::text||'/'||p_team::text||'/'||gen_random_uuid()::text||'.zip',p_name,p_size,auth.uid(),'project-zips') returning * into a;
  return to_jsonb(a);
 end if;
 if p_name !~* '\.pdf$' or p_size not between 1 and 20971520 then raise exception 'Choose a PDF of at most 20 MB'; end if;
 insert into public.artifacts(event_id,team_id,path,name,size,created_by) values(p_event,p_team,p_event::text||'/'||p_team::text||'/'||gen_random_uuid()::text||'.pdf',p_name,p_size,auth.uid()) returning * into a;
 return to_jsonb(a);
end $$;
create or replace function public.register_artifact(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare a public.artifacts; e public.events;
begin
 select * into strict a from public.artifacts where id=p_id;
 select * into strict e from public.events where id=a.event_id for update;
 if not(private.member(a.event_id,a.team_id) or private.has_role(a.event_id,'organizer')) or a.created_by<>auth.uid() then raise exception 'Upload access denied' using errcode='42501'; end if;
 if not private.has_role(a.event_id,'organizer') and e.submission_deadline is not null and clock_timestamp()>=e.submission_deadline then raise exception 'Upload finished after the deadline'; end if;
 if not exists(select 1 from storage.objects where bucket_id=a.bucket and name=a.path and (metadata->>'size')::bigint=a.size and metadata->>'mimetype'=case when a.bucket='project-zips' then 'application/zip' else 'application/pdf' end) then raise exception 'The file upload is incomplete'; end if;
 update public.artifacts set registered=true where id=p_id;
end $$;

create or replace function public.save_project(p_event uuid,p_team uuid,p_version integer,p_content jsonb,p_submit boolean default false,p_reason text default null,p_acknowledge boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.events; old public.projects; saved public.projects; snapshot public.submissions; admin boolean; clean jsonb; a uuid;
begin
 select * into strict e from public.events where id=p_event for update;
 admin:=private.has_role(p_event,'organizer') and (not private.member(p_event,p_team) or p_reason is not null);
 if not(admin or private.member(p_event,p_team)) then raise exception 'Team access required' using errcode='42501'; end if;
 if not exists(select 1 from public.teams where id=p_team and event_id=p_event) then raise exception 'Unknown team'; end if;
 if admin and length(trim(coalesce(p_reason,'')))=0 then raise exception 'Explain this correction'; end if;
 if admin and e.judging_open and not coalesce(p_acknowledge,false) then raise exception 'Acknowledge that judges may have reviewed an earlier version'; end if;
 if not admin and e.submission_deadline is not null and clock_timestamp()>=e.submission_deadline then raise exception 'Submissions are locked'; end if;
 if p_submit and not admin and not e.submissions_open then raise exception 'Submissions have not opened'; end if;
 clean:=jsonb_build_object('title',coalesce(p_content->>'title',''),'description',coalesce(p_content->>'description',''),'demo_url',coalesce(p_content->>'demo_url',''),'presentation_url',coalesce(p_content->>'presentation_url',''),'zip_id',nullif(p_content->>'zip_id',''),'artifact_id',nullif(p_content->>'artifact_id',''));
 perform private.validate_content(clean,p_submit);
 a:=nullif(clean->>'artifact_id','')::uuid;
 if a is not null and not exists(select 1 from public.artifacts where id=a and team_id=p_team and event_id=p_event and bucket='presentations' and registered) then raise exception 'Upload the PDF successfully before saving'; end if;
 a:=nullif(clean->>'zip_id','')::uuid;
 if a is not null and not exists(select 1 from public.artifacts where id=a and team_id=p_team and event_id=p_event and bucket='project-zips' and registered) then raise exception 'Upload the ZIP successfully before saving'; end if;
 insert into public.projects(team_id,event_id) values(p_team,p_event) on conflict do nothing;
 select * into strict old from public.projects where team_id=p_team for update;
 if old.version is distinct from p_version then raise exception 'Another teammate saved changes. Reload the latest version before saving yours.' using errcode='40001'; end if;
 update public.projects set content=clean,version=version+1,updated_at=now(),updated_by=private.email() where team_id=p_team returning * into saved;
 if p_submit then
  insert into public.submissions(event_id,team_id,number,content,submitted_by,correction_reason)
  select p_event,p_team,coalesce(max(number),0)+1,clean,private.email(),p_reason from public.submissions where team_id=p_team returning * into snapshot;
 end if;
 perform private.audit(p_event,case when p_submit then 'submit_project' else 'save_project' end,p_team::text,to_jsonb(old),to_jsonb(saved),p_reason);
 return jsonb_build_object('project',to_jsonb(saved),'submission',to_jsonb(snapshot));
end $$;

create function public.approve_student(p_event uuid,p_email text,p_team uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare student jsonb;
begin
 perform 1 from public.events where id=p_event for update;
 select value into student from jsonb_array_elements(private.pending_students(p_event)) where value->>'email'=p_email;
 if student is null or p_team is null then raise exception 'Refresh the waiting list and choose a team.'; end if;
 delete from private.team_requests where event_id=p_event and email=p_email;
 return public.organizer_action(p_event,'roster',student||jsonb_build_object('roles',array['student'],'team_id',p_team,'active',true));
end $$;
revoke all on function public.approve_student(uuid,text,uuid) from public,anon;
grant execute on function public.approve_student(uuid,text,uuid) to authenticated;
commit;
