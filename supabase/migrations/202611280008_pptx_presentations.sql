-- After 007. Keep existing submissions readable and restrict new uploads to PPTX.
begin;
update storage.buckets set allowed_mime_types=array['application/vnd.openxmlformats-officedocument.presentationml.presentation']
 where id='presentations';
create or replace function private.validate_content(c jsonb,complete boolean) returns void language plpgsql set search_path='' as $$
begin
 if jsonb_typeof(c)<>'object' or length(coalesce(c->>'title',''))>120 or length(coalesce(c->>'description',''))>1500 then raise exception 'Title or description exceeds its limit'; end if;
 if complete and (length(trim(coalesce(c->>'title','')))=0 or length(trim(coalesce(c->>'description','')))=0 or (coalesce(c->>'presentation_url','')='' and nullif(c->>'artifact_id','') is null)) then raise exception 'Add a project name, description and presentation'; end if;
 if coalesce(c->>'presentation_url','')<>'' and nullif(c->>'artifact_id','') is not null then raise exception 'Choose a presentation link or a PowerPoint file, not both'; end if;
 if coalesce(c->>'demo_url','')<>'' and (c->>'demo_url' !~ '^https://[^[:space:]/]+[^[:space:]]*$') then raise exception 'Demo link must be an HTTPS URL'; end if;
 if coalesce(c->>'presentation_url','')<>'' and (c->>'presentation_url' !~ '^https://[^[:space:]/]+[^[:space:]]*$') then raise exception 'Presentation link must be an HTTPS URL'; end if;
end $$;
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
 if p_name !~* '\.pptx$' or p_size not between 1 and 20971520 then raise exception 'Choose a PPTX of at most 20 MB'; end if;
 insert into public.artifacts(event_id,team_id,path,name,size,created_by) values(p_event,p_team,p_event::text||'/'||p_team::text||'/'||gen_random_uuid()::text||'.pptx',p_name,p_size,auth.uid()) returning * into a;
 return to_jsonb(a);
end $$;
create or replace function public.register_artifact(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare a public.artifacts; e public.events;
begin
 select * into strict a from public.artifacts where id=p_id;
 select * into strict e from public.events where id=a.event_id for update;
 if not(private.member(a.event_id,a.team_id) or private.has_role(a.event_id,'organizer')) or a.created_by<>auth.uid() then raise exception 'Upload access denied' using errcode='42501'; end if;
 if not private.has_role(a.event_id,'organizer') and e.submission_deadline is not null and clock_timestamp()>=e.submission_deadline then raise exception 'Upload finished after the deadline'; end if;
 if not exists(select 1 from storage.objects where bucket_id=a.bucket and name=a.path and (metadata->>'size')::bigint=a.size and metadata->>'mimetype'=case when a.bucket='project-zips' then 'application/zip' else 'application/vnd.openxmlformats-officedocument.presentationml.presentation' end) then raise exception 'The file upload is incomplete'; end if;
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
 if a is not null and not exists(select 1 from public.artifacts where id=a and team_id=p_team and event_id=p_event and bucket='presentations' and registered) then raise exception 'Upload the PPTX successfully before saving'; end if;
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
commit;
