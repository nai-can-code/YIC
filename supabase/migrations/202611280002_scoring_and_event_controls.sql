-- Apply before deploying the matching frontend. Existing checkpoint scores require explicit review.
begin;
do $$ begin
 if exists(select 1 from public.checkpoint_assessments) then
  raise exception 'Existing checkpoint scores use the old scale. Review and rescore them before upgrading.';
 end if;
end $$;
alter table public.checkpoint_assessments drop constraint checkpoint_assessments_score_check;
alter table public.checkpoint_assessments add constraint checkpoint_assessments_score_check check(score between 1 and 4);
alter table public.events drop constraint events_check;
alter table public.events alter column rubric_version set default '2026-v2';
update public.events set rubric_version='2026-v2';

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
 clean:=jsonb_build_object('title',coalesce(p_content->>'title',''),'description',coalesce(p_content->>'description',''),'demo_url',coalesce(p_content->>'demo_url',''),'presentation_url',coalesce(p_content->>'presentation_url',''),'artifact_id',nullif(p_content->>'artifact_id',''));
 perform private.validate_content(clean,p_submit);
 a:=nullif(clean->>'artifact_id','')::uuid;
 if a is not null and not exists(select 1 from public.artifacts where id=a and team_id=p_team and event_id=p_event and registered) then raise exception 'Upload the PDF successfully before saving'; end if;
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

create or replace function public.save_checkpoint(p_event uuid,p_team uuid,p_checkpoint integer,p_score integer,p_observation text,p_version integer default 0,p_scorer text default null,p_source text default 'online') returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.events; old public.checkpoint_assessments; saved public.checkpoint_assessments; scorer text; admin boolean;
begin
 select * into strict e from public.events where id=p_event for update;
 admin:=private.has_role(p_event,'organizer');
 if not(admin or private.assigned(p_event,p_team,p_checkpoint)) then raise exception 'This checkpoint is not assigned to you' using errcode='42501'; end if;
 if e.scoring_locked then raise exception 'Scoring is closed'; end if;
 if p_score is null or p_score not between 1 and 4 or length(trim(coalesce(p_observation,'')))=0 then raise exception 'Choose a level from 1 to 4 and add an observation'; end if;
 scorer:=case when admin then coalesce(p_scorer,private.email()) else private.email() end;
 if not exists(select 1 from public.roster where event_id=p_event and email=scorer and active and 'advisor'=any(roles)) then raise exception 'Choose an active advisor as the original scorer'; end if;
 select * into old from public.checkpoint_assessments where team_id=p_team and checkpoint=p_checkpoint;
 if coalesce(old.version,0) is distinct from p_version then raise exception 'This score changed. Reload before saving.' using errcode='40001'; end if;
 insert into public.checkpoint_assessments(event_id,team_id,checkpoint,score,observation,scorer_email,entered_by,source,rubric_version)
 values(p_event,p_team,p_checkpoint,p_score,p_observation,scorer,private.email(),case when admin then p_source else 'online' end,e.rubric_version)
 on conflict(team_id,checkpoint) do update set score=excluded.score,observation=excluded.observation,scorer_email=excluded.scorer_email,entered_by=excluded.entered_by,source=excluded.source,version=checkpoint_assessments.version+1,updated_at=now() returning * into saved;
 update public.events set rubric_started_at=coalesce(rubric_started_at,now()) where id=p_event;
 perform private.audit(p_event,'save_checkpoint',p_team::text||':'||p_checkpoint,to_jsonb(old),to_jsonb(saved)); return to_jsonb(saved);
end $$;

create or replace function public.save_review(p_event uuid,p_team uuid,p_version integer,p_scores jsonb,p_evidence jsonb,p_notes text,p_feedback text,p_complete boolean default false,p_judge text default null,p_source text default 'online') returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.events; old public.judge_reviews; saved public.judge_reviews; judge text; sid uuid; k text; v jsonb; admin boolean;
begin
 select * into strict e from public.events where id=p_event for update;
 admin:=private.has_role(p_event,'organizer');judge:=case when admin then coalesce(p_judge,private.email()) else private.email() end;
 if not(admin or private.has_role(p_event,'judge')) then raise exception 'Judge access required' using errcode='42501'; end if;
 if not exists(select 1 from public.roster where event_id=p_event and email=judge and active and 'judge'=any(roles)) then raise exception 'Choose an active judge'; end if;
 if not e.judging_open or e.scoring_locked then raise exception 'Judging is closed'; end if;
 select id into sid from public.submissions where team_id=p_team and event_id=p_event order by number desc limit 1;
 if sid is null then raise exception 'This team has not submitted a project'; end if;
 if jsonb_typeof(p_scores)<>'object' or jsonb_typeof(p_evidence)<>'object' then raise exception 'Invalid review'; end if;
 for k,v in select * from jsonb_each(p_scores) loop
  if not exists(select 1 from public.criteria where event_id=p_event and key=k) or jsonb_typeof(v)<>'number' or v::text !~ '^[1-4]$' then raise exception 'Each score must be a whole number from 1 to 4'; end if;
 end loop;
 if p_complete then
  for k in select key from public.criteria where event_id=p_event loop
   if not p_scores ? k then raise exception 'Score every criterion before completing'; end if;
   if (p_scores->>k)::integer in (1,4) and length(trim(coalesce(p_evidence->>k,'')))=0 then raise exception 'Add evidence for each score of 1 or 4'; end if;
  end loop;
 end if;
 select * into old from public.judge_reviews where team_id=p_team and judge_email=judge;
 if coalesce(old.version,0) is distinct from p_version then raise exception 'This review changed. Reload before saving.' using errcode='40001'; end if;
 insert into public.judge_reviews(event_id,team_id,judge_email,submission_id,scores,evidence,private_notes,status,rubric_version,entered_by,source)
 values(p_event,p_team,judge,sid,p_scores,p_evidence,coalesce(p_notes,''),case when p_complete then 'complete' else 'draft' end,e.rubric_version,private.email(),case when admin then p_source else 'online' end)
 on conflict(team_id,judge_email) do update set scores=excluded.scores,evidence=excluded.evidence,private_notes=excluded.private_notes,status=excluded.status,submission_id=excluded.submission_id,entered_by=excluded.entered_by,source=excluded.source,version=judge_reviews.version+1,updated_at=now() returning * into saved;
 insert into public.review_feedback(review_id,event_id,team_id,body) values(saved.id,p_event,p_team,coalesce(p_feedback,'')) on conflict(review_id) do update set body=excluded.body;
 update public.events set rubric_started_at=coalesce(rubric_started_at,now()) where id=p_event;
 perform private.audit(p_event,'save_review',saved.id::text,to_jsonb(old),to_jsonb(saved));return to_jsonb(saved);
end $$;

create or replace function public.organizer_action(p_event uuid,p_action text,p_data jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_column
declare e public.events; before_event jsonb; team uuid; v_email text; v_roles text[]; r public.roster; cp integer;
begin
 select * into strict e from public.events where id=p_event for update;
 if not private.has_role(p_event,'organizer') then raise exception 'Organizer access required' using errcode='42501'; end if;
 before_event:=to_jsonb(e);
 if p_action='settings' then
  update public.events set submissions_open=coalesce((p_data->>'submissions_open')::boolean,submissions_open),submission_deadline=case when p_data?'submission_deadline' then nullif(p_data->>'submission_deadline','')::timestamptz else submission_deadline end,
   judging_open=coalesce((p_data->>'judging_open')::boolean,judging_open),scoring_locked=coalesce((p_data->>'scoring_locked')::boolean,scoring_locked),
   rubric_confirmed=coalesce((p_data->>'rubric_confirmed')::boolean,rubric_confirmed),materials_verified=coalesce((p_data->>'materials_verified')::boolean,materials_verified),support_owner=coalesce(p_data->>'support_owner',support_owner),current_checkpoint=coalesce((p_data->>'current_checkpoint')::integer,current_checkpoint),feedback_released=coalesce((p_data->>'feedback_released')::boolean,feedback_released) where id=p_event;
 elsif p_action='team' then
  select to_jsonb(t) into before_event from public.teams t where t.id=nullif(p_data->>'id','')::uuid and t.event_id=p_event;
  if nullif(p_data->>'id','') is null then insert into public.teams(event_id,name,presentation_order) values(p_event,p_data->>'name',coalesce((p_data->>'presentation_order')::integer,0)) returning id into team;
  else update public.teams set name=p_data->>'name',presentation_order=(p_data->>'presentation_order')::integer where id=(p_data->>'id')::uuid and event_id=p_event returning id into team;end if;
 elsif p_action='roster' then
  v_email:=lower(trim(p_data->>'email'));
  select jsonb_build_object('person',to_jsonb(r),'membership',(select to_jsonb(m) from public.memberships m where m.event_id=p_event and m.email=v_email)) into before_event from public.roster r where r.event_id=p_event and r.email=v_email;
  select array_agg(value) into v_roles from jsonb_array_elements_text(p_data->'roles');
  if v_roles is null then raise exception 'Choose at least one role';end if;
  if v_email=private.email() and (not 'organizer'=any(v_roles) or not coalesce((p_data->>'active')::boolean,true)) then raise exception 'You cannot remove your own organizer access'; end if;
  insert into public.roster(event_id,email,name,roles,active) values(p_event,v_email,p_data->>'name',v_roles,coalesce((p_data->>'active')::boolean,true)) on conflict(event_id,email) do update set name=excluded.name,roles=excluded.roles,active=excluded.active returning * into r;
  delete from public.memberships where event_id=p_event and memberships.email=r.email;
  if nullif(p_data->>'team_id','') is not null then
   if not 'student'=any(v_roles) then raise exception 'Only students have a team membership';end if;
   insert into public.memberships(event_id,email,team_id) values(p_event,v_email,(p_data->>'team_id')::uuid);
  end if;
 elsif p_action='assignment' then
  team:=(p_data->>'team_id')::uuid;cp:=(p_data->>'checkpoint')::integer;v_email:=lower(trim(p_data->>'advisor_email'));
  select to_jsonb(a) into before_event from public.advisor_assignments a where a.event_id=p_event and a.team_id=team and a.checkpoint=cp;
  if v_email='' then delete from public.advisor_assignments where team_id=team and checkpoint=cp and event_id=p_event;
  else
   if not exists(select 1 from public.roster where event_id=p_event and roster.email=v_email and active and 'advisor'=any(roster.roles)) then raise exception 'Choose an active advisor';end if;
   insert into public.advisor_assignments(event_id,team_id,checkpoint,advisor_email) values(p_event,team,cp,v_email) on conflict(team_id,checkpoint) do update set advisor_email=excluded.advisor_email;
  end if;
 elsif p_action='award' then
  select to_jsonb(a) into before_event from public.award_decisions a where a.event_id=p_event and a.award=p_data->>'award';
  if length(trim(coalesce(p_data->>'rationale','')))=0 then raise exception 'Record the award rationale';end if;
  insert into public.award_decisions(event_id,award,team_id,rationale,decided_by) values(p_event,p_data->>'award',(p_data->>'team_id')::uuid,p_data->>'rationale',private.email()) on conflict(event_id,award) do update set team_id=excluded.team_id,rationale=excluded.rationale,decided_by=excluded.decided_by,decided_at=now();
 else raise exception 'Unknown organizer action';end if;
 perform private.audit(p_event,p_action,coalesce(team::text,p_event::text),before_event,p_data,p_data->>'reason');return jsonb_build_object('ok',true,'id',team);
end $$;
commit;
