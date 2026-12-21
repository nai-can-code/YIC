-- After 006. Read-only workshop coverage for active advisors.
begin;
create function private.checkpoint_view(p_event uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 with coverage as (
   select a.team_id,a.checkpoint,count(*) n
   from public.checkpoint_assessments a
   join public.roster r on r.event_id=a.event_id and r.email=a.scorer_email
   where a.event_id=p_event and r.active and r.checkpoint_grader and 'advisor'=any(r.roles)
   group by a.team_id,a.checkpoint
 )
 select coalesce(jsonb_agg(jsonb_build_object(
   'id', t.id, 'name', t.name, 'counts', coalesce(
     (select jsonb_object_agg(c.checkpoint,c.n) from coverage c where c.team_id=t.id),
     '{}'::jsonb)
 ) order by t.presentation_order,t.name),'[]'::jsonb)
 from public.teams t where t.event_id=p_event and private.has_role(p_event,'advisor')
$$;
revoke all on function private.checkpoint_view(uuid) from public,anon;
grant execute on function private.checkpoint_view(uuid) to authenticated;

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
 'checkpoint_view',case when p_role='advisor' and not private.is_grader(p_event)
   then private.checkpoint_view(p_event) end,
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
commit;
