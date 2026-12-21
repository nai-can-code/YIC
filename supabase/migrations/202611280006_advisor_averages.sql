-- Apply after 005. Restore pitch judging and keep one independent score per advisor.
begin;
drop function public.set_pitch_panel(uuid,text[],text[]);
drop trigger clear_pitch_judge on public.roster;
drop function private.clear_pitch_judge();
alter table public.checkpoint_assessments drop constraint checkpoint_assessments_pkey,
 add primary key(team_id,checkpoint,scorer_email);
alter policy grader_scores on public.checkpoint_assessments using
 (scorer_email=private.email() and private.is_grader(event_id));
alter policy assessment_read on public.checkpoint_assessments using
 (scorer_email=private.email() and private.assigned(event_id,team_id,checkpoint));

create or replace function private.results(p_event uuid) returns jsonb language sql stable security definer set search_path='' as $$
 with judges as(select count(*) n from public.roster where event_id=p_event and active and 'judge'=any(roles)),
 graders as (
   select email from public.roster where event_id=p_event and active and checkpoint_grader and 'advisor'=any(roles)
 ), workshops as (
   select a.team_id,a.checkpoint,count(*) n,sum(a.score) points
   from public.checkpoint_assessments a join graders g on g.email=a.scorer_email
   where a.event_id=p_event group by a.team_id,a.checkpoint
 ), progress as (
   select team_id,count(*) filter(where n=3) n,
     sum(points) filter(where n=3) points,
     jsonb_object_agg(checkpoint,jsonb_build_object('count',n,'sum',points,
       'average',case when n=3 then trim_scale(points::numeric/3)::text end)) details
   from workshops where (select count(*) from graders)=3 group by team_id
 ),
 reviews as(select r.team_id,count(*) n,sum((select sum(value::numeric) from jsonb_each_text(r.scores))) total,
 count(*) filter(where r.submission_id<>(select s.id from public.submissions s where s.team_id=r.team_id order by s.number desc limit 1)) stale
 from public.judge_reviews r join public.roster j on j.event_id=r.event_id and j.email=r.judge_email and j.active and 'judge'=any(j.roles)
 where r.event_id=p_event and r.status='complete' group by r.team_id),
 averages as(select r.team_id,c.key,avg((r.scores->>c.key)::numeric) value from public.judge_reviews r join public.roster j on j.event_id=r.event_id and j.email=r.judge_email and j.active and 'judge'=any(j.roles) cross join public.criteria c where r.event_id=p_event and c.event_id=p_event and r.status='complete' group by r.team_id,c.key),
 totals as(select t.id team_id,t.name,coalesce(p.n,0) checkpoint_count,coalesce(r.n,0) review_count,j.n expected_judges,
 p.points progress_sum,p.details workshops,
 case when p.n=5 then p.points/3 end progress,case when r.n>0 then r.total/r.n end pitch,case when r.n>0 and p.n=5 then r.total/r.n+p.points/3 end total,
 (coalesce(p.n,0)=5 and coalesce(r.n,0)=j.n and j.n>0 and coalesce(r.stale,0)=0) complete,coalesce(r.stale,0) stale_reviews,
 (select jsonb_object_agg(a.key,a.value) from averages a where a.team_id=t.id) criteria
 from public.teams t cross join judges j left join progress p on p.team_id=t.id left join reviews r on r.team_id=t.id where t.event_id=p_event),
 ranked as(select *,case when complete then (select 1+count(*) from totals b where b.complete and (b.total>totals.total or (b.total=totals.total and b.pitch>totals.pitch))) end overall_rank,
 case when checkpoint_count=5 then (select 1+count(*) from totals b where b.checkpoint_count=5 and b.progress>totals.progress) end progress_rank from totals)
 select coalesce(jsonb_agg(to_jsonb(ranked) || jsonb_build_object(
   'progress',trim_scale(progress)::text,'total',trim_scale(total)::text) order by name),'[]'::jsonb) from ranked
$$;
alter table public.roster drop column pitch_judge;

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
 select * into old from public.checkpoint_assessments where team_id=p_team and checkpoint=p_checkpoint and scorer_email=scorer;
 if coalesce(old.version,0) is distinct from p_version then raise exception 'This score changed. Reload before saving.' using errcode='40001'; end if;
 insert into public.checkpoint_assessments(event_id,team_id,checkpoint,score,observation,scorer_email,entered_by,source,rubric_version)
 values(p_event,p_team,p_checkpoint,p_score,p_observation,scorer,private.email(),case when admin then p_source else 'online' end,e.rubric_version)
 on conflict(team_id,checkpoint,scorer_email) do update set score=excluded.score,observation=excluded.observation,scorer_email=excluded.scorer_email,entered_by=excluded.entered_by,source=excluded.source,version=checkpoint_assessments.version+1,updated_at=now() returning * into saved;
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
  if (p_data->>'enabled')::boolean and (select count(*) from public.roster
    where event_id=p_event and checkpoint_grader and email<>v_email)>=3 then
    raise exception 'Deselect an advisor before adding another grader';
  end if;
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
 'assessments',(select coalesce(jsonb_agg(to_jsonb(a)),'[]') from public.checkpoint_assessments a where event_id=p_event and (p_role='organizer' or (p_role='advisor' and a.scorer_email=private.email() and (private.is_grader(p_event) or private.assigned(p_event,a.team_id,a.checkpoint))))),
 'reviews',case when p_role in ('judge','organizer') then (select coalesce(jsonb_agg(to_jsonb(r)),'[]') from public.judge_reviews r where event_id=p_event and (p_role='organizer' or r.judge_email=private.email())) else '[]'::jsonb end,
 'feedback',(select coalesce(jsonb_agg(to_jsonb(f)),'[]') from public.review_feedback f where event_id=p_event and (p_role='organizer' or (p_role='student' and private.released_feedback(p_event,f.review_id)) or (p_role='judge' and exists(select 1 from public.judge_reviews r where r.id=f.review_id and r.judge_email=private.email())))),
 'artifacts',(select coalesce(jsonb_agg(to_jsonb(a)),'[]') from public.artifacts a where event_id=p_event and registered),
 'pending',case when p_role='organizer' then private.pending_students(p_event) else '[]'::jsonb end,
 'roster',case when p_role='organizer' then (select coalesce(jsonb_agg(to_jsonb(r) order by name),'[]') from public.roster r where event_id=p_event) else '[]'::jsonb end,
 'audit',case when p_role='organizer' then (select coalesce(jsonb_agg(to_jsonb(a)),'[]') from (select * from public.audit_log where event_id=p_event order by id desc limit 100) a) else '[]'::jsonb end,
 'awards',case when p_role='organizer' then (select coalesce(jsonb_agg(to_jsonb(a)),'[]') from public.award_decisions a where event_id=p_event) else '[]'::jsonb end,
 'results',case when p_role='organizer' then public.organizer_results(p_event) else '[]'::jsonb end);
end $$;
create or replace function private.import_row(e uuid,kind text,r jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t uuid; who text; v integer; scores jsonb;
begin
 if kind='roster' then
  if coalesce(r->>'team','')<>'' then select id into t from public.teams where event_id=e and name=r->>'team';if t is null then raise exception 'Unknown team: %',r->>'team';end if;end if;
  return public.organizer_action(e,'roster',jsonb_build_object('email',r->>'email','name',r->>'name','roles',to_jsonb(string_to_array(r->>'roles','|')),'team_id',t,'active',coalesce((nullif(r->>'active',''))::boolean,true)));
 end if;
 select id into t from public.teams where event_id=e and name=r->>'team';if t is null then raise exception 'Unknown team: %',r->>'team';end if;
 who:=lower(trim(r->>'scorer_email'));
 if kind='checkpoint' then
  select version into v from public.checkpoint_assessments where team_id=t and checkpoint=(r->>'checkpoint')::integer and scorer_email=who;
  return public.save_checkpoint(e,t,(r->>'checkpoint')::integer,(r->>'score')::integer,r->>'observation',coalesce(v,0),who,'csv');
 elsif kind='judge' then
  select version into v from public.judge_reviews where team_id=t and judge_email=who;
  select jsonb_object_agg(key,(r->>key)::integer) into scores from public.criteria where event_id=e;
  return public.save_review(e,t,coalesce(v,0),scores,coalesce((nullif(r->>'evidence',''))::jsonb,'{}'),coalesce(r->>'private_notes',''),coalesce(r->>'feedback',''),true,who,'csv');
 else raise exception 'Unknown import format';end if;
end $$;

create or replace function public.import_scores(p_event uuid,p_kind text,p_rows jsonb,p_apply boolean default false,p_replace boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare row_data jsonb; report jsonb:='[]'; seen text[]:='{}'; row_key text; issue text; n integer:=0; replacement boolean; invalid boolean:=false; has_replacements boolean:=false;
begin
 perform 1 from public.events where id=p_event for update;
 if not private.has_role(p_event,'organizer') then raise exception 'Organizer access required' using errcode='42501';end if;
 if p_kind not in ('roster','checkpoint','judge') or jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows) not between 1 and 500 then raise exception 'Import 1 to 500 rows in a supported format';end if;
 -- Exercise exactly the real mutation functions inside a rolled-back subtransaction.
 for row_data in select value from jsonb_array_elements(p_rows) loop
  n:=n+1;issue:=null;replacement:=false;
  row_key:=case when p_kind='roster' then lower(trim(row_data->>'email')) else coalesce(row_data->>'team','')||':'||case when p_kind='checkpoint' then (row_data->>'checkpoint')||':'||lower(trim(row_data->>'scorer_email')) else lower(trim(row_data->>'scorer_email')) end end;
  if row_key is null or row_key=any(seen) then issue:='Duplicate or missing row identifier';else
   seen:=array_append(seen,row_key);
   replacement:=case when p_kind='roster' then exists(select 1 from public.roster where event_id=p_event and email=lower(trim(row_data->>'email')))
    when p_kind='checkpoint' then exists(select 1 from public.checkpoint_assessments a join public.teams t on t.id=a.team_id where a.event_id=p_event and t.name=row_data->>'team' and a.checkpoint::text=row_data->>'checkpoint' and a.scorer_email=lower(trim(row_data->>'scorer_email')))
    else exists(select 1 from public.judge_reviews a join public.teams t on t.id=a.team_id where a.event_id=p_event and t.name=row_data->>'team' and a.judge_email=lower(trim(row_data->>'scorer_email'))) end;
   begin
    perform private.import_row(p_event,p_kind,row_data);
    raise exception using errcode='Z0001',message='preview rollback';
   exception when sqlstate 'Z0001' then null;when others then issue:=sqlerrm;end;
  end if;
  invalid:=invalid or issue is not null;has_replacements:=has_replacements or replacement;
  report:=report||jsonb_build_array(jsonb_build_object('row',n,'key',row_key,'replacement',replacement,'error',issue));
 end loop;
 if p_apply then
  if invalid then raise exception 'Fix invalid rows before importing';end if;
  if has_replacements and not p_replace then raise exception 'Confirm score replacements before importing';end if;
  for row_data in select value from jsonb_array_elements(p_rows) loop perform private.import_row(p_event,p_kind,row_data);end loop;
  perform private.audit(p_event,'import_'||p_kind,p_event::text,null,jsonb_build_object('rows',n,'replacements',has_replacements));
 end if;
 return jsonb_build_object('rows',report,'valid',not invalid,'replacements',has_replacements,'applied',p_apply);
end $$;

commit;
