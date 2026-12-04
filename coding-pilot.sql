-- Run once in the Supabase SQL Editor for the pilot project.
begin;
create schema if not exists coding_pilot;
revoke all on schema coding_pilot from public, anon, authenticated;
create table if not exists coding_pilot.attempts (
  token uuid primary key, owner_id uuid not null, deadline bigint not null,
  ended bigint, best jsonb not null default '{}', pending jsonb, latest jsonb,
  mcq_score int not null, mcq_total int not null
);
create table if not exists coding_pilot.budget (day date primary key, used int not null);
create or replace function public.coding_pilot_action(
  actor uuid, attempt uuid, operation text, payload jsonb default '{}'
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a coding_pilot.attempts%rowtype;
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  today date := (now() at time zone 'UTC')::date;
  cost int;
  p text;
begin
  if operation='resume' then
    select * into a from coding_pilot.attempts
      where owner_id=actor and ended is null and deadline>stamp
      order by deadline desc limit 1;
    if not found then return '{"empty":true}'; end if;
    return to_jsonb(a);
  end if;
  if operation='open' then
    insert into coding_pilot.attempts (token,owner_id,deadline,mcq_score,mcq_total)
    values(attempt,actor,stamp+2700000,(payload->>'mcqScore')::int,(payload->>'mcqTotal')::int)
    on conflict do nothing;
  end if;
  select * into a from coding_pilot.attempts where token=attempt and owner_id=actor for update;
  if not found then return '{"error":"Attempt unavailable."}'; end if;

  -- Auto-expire any stale pending grading job (>120s) so users are never soft-locked.
  if a.pending is not null and (stamp - coalesce((a.pending->>'ts')::bigint, stamp)) >= 120000 then
    if a.pending ? 'cost' and a.pending ? 'budget_day' then
      update coding_pilot.budget
        set used=greatest(0, used - (a.pending->>'cost')::int)
        where day=(a.pending->>'budget_day')::date;
    end if;
    a.latest := (a.pending-'source'-'provider'-'ts'-'cost'-'budget_day') || jsonb_build_object('error','Grading timed out. Your previous marks are saved. Please retry.');
    a.pending := null;
  end if;

  if operation='reserve' then
    if a.pending is not null then
      if a.pending->>'key' <> payload->>'key' then return '{"error":"Another submission is grading."}'; end if;
    elsif a.latest->>'key'=payload->>'key' and not (a.latest ? 'error') then
      null; -- A repeated request returns its saved result.
    else
      if a.ended is not null or stamp>=a.deadline then return '{"error":"The round has ended."}'; end if;
      cost := case payload->>'action' when 'run' then 2 when 'submit' then 5 end;
      insert into coding_pilot.budget values(today,cost)
        on conflict(day) do update set used=coding_pilot.budget.used+excluded.used
        where coding_pilot.budget.used+excluded.used<=1000;
      if not found then return '{"error":"Daily grading allowance reached. Resets at 00:00 UTC."}'; end if;
      a.pending:=payload || jsonb_build_object('ts',stamp,'budget_day',today::text,'cost',cost);
      a.latest:=null;
    end if;
  elsif operation='dispatched' and a.pending->>'job'=payload->>'job' then
    a.pending:=(a.pending-'source') || jsonb_build_object('provider',payload->>'provider','ts',stamp);
  elsif operation='complete' and a.pending->>'job'=payload->>'job' then
    if a.pending->>'action'='submit' and not (payload ? 'error') then
      p:=a.pending->>'problem';
      a.best:=jsonb_set(a.best,array[p],to_jsonb(greatest(coalesce((a.best->>p)::int,0),(payload->>'passed')::int)));
    elsif coalesce((payload->>'refund')::boolean,false) and a.pending ? 'cost' and a.pending ? 'budget_day' then
      update coding_pilot.budget
        set used=greatest(0, used - (a.pending->>'cost')::int)
        where day=(a.pending->>'budget_day')::date;
    end if;
    a.latest:=(a.pending-'source'-'provider'-'ts'-'cost'-'budget_day') || (payload-'refund');
    a.pending:=null;
  elsif operation='finish' then
    if a.pending is not null then return '{"error":"Grading in progress. Please wait."}'; end if;
    a.ended:=coalesce(a.ended,least(stamp,a.deadline));
  end if;
  update coding_pilot.attempts set ended=a.ended,best=a.best,pending=a.pending,latest=a.latest where token=attempt;
  return to_jsonb(a);
end $$;
revoke all on function public.coding_pilot_action(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.coding_pilot_action(uuid,uuid,text,jsonb) to service_role;
commit;
