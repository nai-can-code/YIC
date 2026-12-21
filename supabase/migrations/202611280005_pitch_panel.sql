-- Run once after 004, then select three judges in Organizer > Results.
begin;
alter table public.roster add column pitch_judge boolean not null default false;

create function private.clear_pitch_judge() returns trigger language plpgsql set search_path='' as $$
begin
 if not new.active or not 'judge'=any(new.roles) then new.pitch_judge:=false; end if;
 return new;
end $$;
create trigger clear_pitch_judge before update on public.roster
 for each row execute function private.clear_pitch_judge();

create function public.set_pitch_panel(p_event uuid,p_emails text[],p_previous text[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare prior text[];
begin
 perform 1 from public.events where id=p_event for update;
 if not private.has_role(p_event,'organizer') then raise exception 'Organizer required' using errcode='42501'; end if;
 select coalesce(array_agg(email order by email),'{}') into prior
 from public.roster where event_id=p_event and pitch_judge;
 if (prior @> p_previous and prior <@ p_previous) is not true then
   raise exception 'Panel changed. Reload before saving.';
 end if;
 if cardinality(p_emails) is distinct from 3 or
   (select count(*) from public.roster where event_id=p_event and active
    and 'judge'=any(roles) and email=any(p_emails)) <> 3 then
   raise exception 'Choose three different active judges';
 end if;
 update public.roster set pitch_judge=email=any(p_emails)
 where event_id=p_event and pitch_judge is distinct from (email=any(p_emails));
 perform private.audit(p_event,'pitch_panel',p_event::text,to_jsonb(prior),to_jsonb(p_emails));
 return to_jsonb(p_emails);
end $$;
revoke all on function public.set_pitch_panel(uuid,text[],text[]) from public,anon;
grant execute on function public.set_pitch_panel(uuid,text[],text[]) to authenticated;

create or replace function private.results(p_event uuid) returns jsonb language sql stable security definer set search_path='' as $$
 with progress as (
   select team_id,sum(score) total,count(*) n from public.checkpoint_assessments
   where event_id=p_event group by team_id
 ), panel as (
   select r.team_id,r.scores,r.submission_id=(select s.id from public.submissions s
     where s.team_id=r.team_id order by s.number desc limit 1) as latest
   from public.judge_reviews r join public.roster j on j.event_id=r.event_id and j.email=r.judge_email
   where r.event_id=p_event and r.status='complete' and j.active and j.pitch_judge and 'judge'=any(j.roles)
 ), reviews as (
   select team_id,count(*) filter(where latest) n,count(*) filter(where not latest) stale,
     sum((select sum(value::numeric) from jsonb_each_text(scores))) filter(where latest) points
   from panel group by team_id
 ), averages as (
   select team_id,c.key,avg((scores->>c.key)::numeric) value from panel cross join public.criteria c
   where latest and c.event_id=p_event group by team_id,c.key
 ), totals as (
   select t.id team_id,t.name,coalesce(p.n,0) checkpoint_count,coalesce(r.n,0) review_count,3 expected_judges,
     p.total progress,case when r.n=3 then r.points end pitch_sum,
     case when r.n=3 then r.points/3 end pitch,
     case when r.n=3 and p.n=5 then r.points/3+p.total end total,
     (coalesce(p.n,0)=5 and coalesce(r.n,0)=3) complete,coalesce(r.stale,0) stale_reviews,
     case when r.n=3 then (select jsonb_object_agg(a.key,trim_scale(a.value)::text) from averages a where a.team_id=t.id) end criteria
   from public.teams t left join progress p on p.team_id=t.id left join reviews r on r.team_id=t.id where t.event_id=p_event
 ),
 ranked as(select *,case when complete then (select 1+count(*) from totals b where b.complete and (b.total>totals.total or (b.total=totals.total and b.pitch>totals.pitch))) end overall_rank,
 case when checkpoint_count=5 then (select 1+count(*) from totals b where b.checkpoint_count=5 and b.progress>totals.progress) end progress_rank from totals)
 -- Keep database precision through JSON and CSV, plus the exact numerator for thirds.
 select coalesce(jsonb_agg(to_jsonb(ranked) || jsonb_build_object(
   'pitch',trim_scale(pitch)::text,'total',trim_scale(total)::text) order by name),'[]'::jsonb) from ranked
$$;
commit;
