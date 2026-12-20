-- Apply once after 003. No additional access is granted until an organizer selects a grader.
begin;
alter table public.roster add column checkpoint_grader boolean not null default false;
create function private.is_grader(e uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.roster where event_id=e and email=private.email() and active and 'advisor'=any(roles) and checkpoint_grader)
$$;
revoke all on function private.is_grader(uuid) from public,anon;
grant execute on function private.is_grader(uuid) to authenticated;
create policy grader_teams on public.teams for select to authenticated using(private.is_grader(event_id));
create policy grader_scores on public.checkpoint_assessments for select to authenticated using(private.is_grader(event_id));

-- Removing advisor access also clears the grant, including during a roster import.
create function private.clear_grader() returns trigger language plpgsql set search_path='' as $$
begin
 if not new.active or not 'advisor'=any(new.roles) then new.checkpoint_grader:=false; end if;
 return new;
end $$;
create trigger clear_grader before update on public.roster for each row execute function private.clear_grader();

create or replace function public.save_checkpoint(p_event uuid,p_team uuid,p_checkpoint integer,p_score integer,p_observation text,p_version integer default 0,p_scorer text default null,p_source text default 'online') returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.events; old public.checkpoint_assessments; saved public.checkpoint_assessments; scorer text; admin boolean;
begin
 select * into strict e from public.events where id=p_event for update;
 admin:=private.has_role(p_event,'organizer');
 if not(admin or private.is_grader(p_event) or private.assigned(p_event,p_team,p_checkpoint)) then raise exception 'This checkpoint is not assigned to you' using errcode='42501'; end if;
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

create or replace function public.organizer_action(p_event uuid,p_action text,p_data jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_column
declare e public.events; before_event jsonb; team uuid; v_email text; v_roles text[]; r public.roster; cp integer;
begin
 select * into strict e from public.events where id=p_event for update;
 if not private.has_role(p_event,'organizer') then raise exception 'Organizer access required' using errcode='42501'; end if;
 before_event:=to_jsonb(e);
 if p_action='grader' then
  v_email:=lower(trim(p_data->>'email'));
  select to_jsonb(x) into before_event from public.roster x where x.event_id=p_event and x.email=v_email;
  update public.roster set checkpoint_grader=(p_data->>'enabled')::boolean
    where event_id=p_event and email=v_email and active and 'advisor'=any(roles);
  if not found then raise exception 'Choose an active advisor'; end if;
 elsif p_action='settings' then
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

create or replace function public.workspace(p_event uuid,p_role text) returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
 if not private.has_role(p_event,p_role) then raise exception 'Workspace access denied' using errcode='42501';end if;
 return jsonb_build_object(
 'event',(select to_jsonb(e) from public.events e where id=p_event),
 'teams',(select coalesce(jsonb_agg(to_jsonb(t) order by presentation_order,name),'[]') from public.teams t where event_id=p_event and (p_role='organizer' or (p_role='student' and private.member(p_event,t.id)) or (p_role='advisor' and (private.is_grader(p_event) or private.assigned(p_event,t.id))) or (p_role='judge' and private.eligible(p_event,t.id)))),
 'memberships',(select coalesce(jsonb_agg(to_jsonb(m)),'[]') from public.memberships m where event_id=p_event),
 'projects',(select coalesce(jsonb_agg(to_jsonb(p)),'[]') from public.projects p where event_id=p_event and (p_role='organizer' or private.member(p_event,p.team_id))),
 'submissions',(select coalesce(jsonb_agg(to_jsonb(s) order by number desc),'[]') from public.submissions s where event_id=p_event and (p_role='organizer' or (p_role='student' and private.member(p_event,s.team_id)) or (p_role='advisor' and private.assigned(p_event,s.team_id)) or (p_role='judge' and private.eligible(p_event,s.team_id)))),
 'checkpoints',(select coalesce(jsonb_agg(to_jsonb(c) order by number),'[]') from public.checkpoints c where event_id=p_event),
 'criteria',(select coalesce(jsonb_agg(to_jsonb(c) order by position),'[]') from public.criteria c where event_id=p_event),
 'assignments',case when p_role='advisor' and private.is_grader(p_event) then
   (select coalesce(jsonb_agg(jsonb_build_object('team_id',t.id,'checkpoint',c.number,'advisor_email',private.email()) order by c.number,t.presentation_order,t.name),'[]')
    from public.teams t join public.checkpoints c on t.event_id=c.event_id where t.event_id=p_event)
  when p_role in ('advisor','organizer') then (select coalesce(jsonb_agg(to_jsonb(a)),'[]') from public.advisor_assignments a where event_id=p_event and (p_role='organizer' or private.assigned(p_event,a.team_id,a.checkpoint))) else '[]'::jsonb end,
 'assessments',(select coalesce(jsonb_agg(to_jsonb(a)),'[]') from public.checkpoint_assessments a where event_id=p_event and (p_role='organizer' or (p_role='advisor' and (private.is_grader(p_event) or private.assigned(p_event,a.team_id,a.checkpoint))))),
 'reviews',case when p_role in ('judge','organizer') then (select coalesce(jsonb_agg(to_jsonb(r)),'[]') from public.judge_reviews r where event_id=p_event and (p_role='organizer' or r.judge_email=private.email())) else '[]'::jsonb end,
 'feedback',(select coalesce(jsonb_agg(to_jsonb(f)),'[]') from public.review_feedback f where event_id=p_event and (p_role='organizer' or (p_role='student' and private.released_feedback(p_event,f.review_id)) or (p_role='judge' and exists(select 1 from public.judge_reviews r where r.id=f.review_id and r.judge_email=private.email())))),
 'artifacts',(select coalesce(jsonb_agg(to_jsonb(a)),'[]') from public.artifacts a where event_id=p_event and registered),
 'pending',case when p_role='organizer' then private.pending_students(p_event) else '[]'::jsonb end,
 'roster',case when p_role='organizer' then (select coalesce(jsonb_agg(to_jsonb(r) order by name),'[]') from public.roster r where event_id=p_event) else '[]'::jsonb end,
 'audit',case when p_role='organizer' then (select coalesce(jsonb_agg(to_jsonb(a)),'[]') from (select * from public.audit_log where event_id=p_event order by id desc limit 100) a) else '[]'::jsonb end,
 'awards',case when p_role='organizer' then (select coalesce(jsonb_agg(to_jsonb(a)),'[]') from public.award_decisions a where event_id=p_event) else '[]'::jsonb end,
 'results',case when p_role='organizer' then public.organizer_results(p_event) else '[]'::jsonb end);
end $$;
commit;
