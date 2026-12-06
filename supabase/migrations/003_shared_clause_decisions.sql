-- Case Study 161: Shared role-based clause review workflow, counsel recommendations,
-- in-house final decisions, reopening without losing history, and Realtime support.
-- Apply in Supabase SQL Editor AFTER 001_multiorg_review.sql and 002_role_workflows_audit.sql.

-- 1. Extend clause_findings with per-finding due date, counsel recommendation, and final decision fields
alter table public.clause_findings
  add column if not exists finding_due_date date,
  add column if not exists counsel_recommendation text check (counsel_recommendation is null or counsel_recommendation in ('keep_as_written','request_changes','add_language')),
  add column if not exists counsel_explanation text not null default '',
  add column if not exists counsel_reviewed_by uuid references auth.users(id),
  add column if not exists counsel_reviewed_at timestamptz,
  add column if not exists approved_wording text not null default '',
  add column if not exists final_decided_by uuid references auth.users(id),
  add column if not exists final_decided_at timestamptz,
  add column if not exists followup_request text not null default '';

alter table public.clause_findings
  drop constraint if exists clause_findings_final_legal_decision_check;

alter table public.clause_findings
  add constraint clause_findings_final_legal_decision_check
  check (final_legal_decision is null or final_legal_decision in ('approved','changes_required','needs_more_review','rejected'));

-- 2. Append-only decision history table (prior decisions are never overwritten or deleted on reopen)
create table if not exists public.clause_decision_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  review_id uuid not null references public.contract_reviews(id) on delete cascade,
  finding_id uuid not null references public.clause_findings(id) on delete cascade,
  actor_user_id uuid not null references auth.users(id),
  actor_role text not null check (actor_role in ('paralegal','contract_manager','contracts_counsel','in_house_counsel')),
  decision text not null check (decision in ('approved','changes_required','needs_more_review','rejected')),
  rationale text not null default '',
  approved_wording text not null default '',
  returned_to_role text check (returned_to_role is null or returned_to_role in ('contract_manager','contracts_counsel')),
  followup_request text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists decision_history_finding_idx on public.clause_decision_history(finding_id, created_at desc);
create index if not exists decision_history_org_idx on public.clause_decision_history(organization_id, created_at desc);

alter table public.clause_decision_history enable row level security;
revoke all on public.clause_decision_history from anon;
revoke all on public.clause_decision_history from authenticated;
grant select on public.clause_decision_history to authenticated;

drop policy if exists "org members can read decision history" on public.clause_decision_history;
create policy "org members can read decision history" on public.clause_decision_history
  for select to authenticated using (public.has_org_role(organization_id));

-- 3. Update RLS policy on clause_findings so reopened findings can be worked by assigned reviewers,
--    while final approved findings remain locked to in-house counsel.
drop policy if exists "reviewers can update findings without final legal approval" on public.clause_findings;
create policy "reviewers can update findings without final legal approval" on public.clause_findings
  for update to authenticated using (
    public.has_org_role(organization_id)
    and (
      final_legal_decision is null
      or workflow_status = 'returned_for_changes'
      or public.has_org_role(organization_id, array['in_house_counsel'])
    )
  ) with check (
    public.has_org_role(organization_id)
    and (
      final_legal_decision is null
      or workflow_status = 'returned_for_changes'
      or public.has_org_role(organization_id, array['in_house_counsel'])
    )
  );

-- 4. Enforce all 4 role boundaries on clause_findings
create or replace function public.enforce_finding_role_actions()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  actor_role text;
begin
  select role into actor_role from public.organization_memberships
  where organization_id = new.organization_id and user_id = auth.uid();
  if actor_role is null then
    raise exception 'Organization membership required';
  end if;

  if tg_op = 'INSERT' then
    if actor_role not in ('paralegal','contract_manager') then
      raise exception 'Only paralegals or contract managers may create findings';
    end if;
    if new.workflow_status <> 'pending' or new.final_legal_decision is not null then
      raise exception 'New findings must start pending and without a legal decision';
    end if;
    if new.assigned_role is not null and new.assigned_role <> actor_role then
      raise exception 'New findings must remain with the intake role until assigned';
    end if;
  end if;

  if tg_op = 'UPDATE' then
    if (new.review_id, new.organization_id, new.clause_id, new.clause_name, new.finding_status, new.evidence, new.factual_note, new.playbook_expectation)
       is distinct from
       (old.review_id, old.organization_id, old.clause_id, old.clause_name, old.finding_status, old.evidence, old.factual_note, old.playbook_expectation) then
      raise exception 'Source findings are read-only after creation';
    end if;

    if (new.finding_due_date is distinct from old.finding_due_date)
       and actor_role <> 'contract_manager' then
      raise exception 'Only a contract manager may set or update finding due dates';
    end if;

    if (new.assigned_role is distinct from old.assigned_role or new.assigned_user is distinct from old.assigned_user)
       and actor_role not in ('paralegal','contract_manager','contracts_counsel','in_house_counsel') then
      raise exception 'Unauthorized assignment change';
    end if;
    if new.assigned_role is distinct from old.assigned_role then
      if actor_role = 'paralegal' and new.assigned_role not in ('contract_manager','contracts_counsel') then
        raise exception 'Paralegals may only flag findings for contract manager or contracts counsel review';
      end if;
      if actor_role = 'contracts_counsel' and new.assigned_role <> 'in_house_counsel' then
        raise exception 'Contracts counsel may only route reviewed findings to in-house counsel';
      end if;
      if actor_role = 'in_house_counsel' and new.assigned_role not in ('contracts_counsel','contract_manager','in_house_counsel') then
        raise exception 'In-house counsel may return findings only to contracts counsel or contract manager';
      end if;
    end if;

    if (new.risk_level is distinct from old.risk_level
        or new.counsel_recommendation is distinct from old.counsel_recommendation
        or new.counsel_explanation is distinct from old.counsel_explanation
        or new.proposed_language is distinct from old.proposed_language)
       and actor_role not in ('contracts_counsel','in_house_counsel') then
      raise exception 'Only counsel roles may record risk assessments, recommendations, or proposed wording';
    end if;

    if (new.final_legal_decision is distinct from old.final_legal_decision
        or new.final_decision_note is distinct from old.final_decision_note
        or new.approved_wording is distinct from old.approved_wording
        or new.followup_request is distinct from old.followup_request)
       and actor_role <> 'in_house_counsel' then
      raise exception 'Only in-house counsel may record or update the final legal decision';
    end if;

    if actor_role = 'paralegal' and new.workflow_status not in ('pending','flagged') then
      raise exception 'Paralegals may only flag findings for review';
    end if;
    if actor_role = 'contract_manager' and new.workflow_status not in ('pending','flagged','business_review','legal_review') then
      raise exception 'Contract managers may assign and route findings to legal review only';
    end if;
    if actor_role = 'contracts_counsel' and new.workflow_status not in ('pending','legal_review','wording_reviewed','returned_for_changes') then
      raise exception 'Contracts counsel may review wording and send to in-house counsel only';
    end if;
    if actor_role = 'in_house_counsel' and new.final_legal_decision is null and new.workflow_status = 'approved' then
      raise exception 'Final approval requires an in-house counsel decision value';
    end if;

    if actor_role = 'contracts_counsel' and (
      new.counsel_recommendation is distinct from old.counsel_recommendation
      or new.counsel_explanation is distinct from old.counsel_explanation
      or new.proposed_language is distinct from old.proposed_language
      or new.risk_level is distinct from old.risk_level
    ) then
      new.counsel_reviewed_by := auth.uid();
      new.counsel_reviewed_at := now();
    end if;

    if actor_role = 'in_house_counsel' and (
      new.final_legal_decision is distinct from old.final_legal_decision
      or new.final_decision_note is distinct from old.final_decision_note
      or new.approved_wording is distinct from old.approved_wording
    ) then
      new.final_decided_by := auth.uid();
      new.final_decided_at := now();
    end if;
  end if;

  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end;
$$;

-- 5. Append-only decision history & audit trigger on clause_findings
create or replace function public.log_finding_audit_event()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  actor_role text;
  action_name text;
begin
  select role into actor_role from public.organization_memberships
  where organization_id = new.organization_id and user_id = auth.uid();
  if actor_role is null then
    return new;
  end if;

  if actor_role = 'in_house_counsel' and (
    new.final_legal_decision is distinct from old.final_legal_decision
    or new.final_decision_note is distinct from old.final_decision_note
    or new.approved_wording is distinct from old.approved_wording
  ) and new.final_legal_decision is not null then
    insert into public.clause_decision_history (
      organization_id, review_id, finding_id, actor_user_id, actor_role,
      decision, rationale, approved_wording, returned_to_role, followup_request
    ) values (
      new.organization_id, new.review_id, new.id, auth.uid(), actor_role,
      new.final_legal_decision, new.final_decision_note, new.approved_wording,
      case when new.assigned_role in ('contract_manager','contracts_counsel') then new.assigned_role else null end,
      new.followup_request
    );
    action_name := 'final_decision';
  elsif new.assigned_role is distinct from old.assigned_role or new.finding_due_date is distinct from old.finding_due_date then
    action_name := 'matter_assigned';
  elsif new.counsel_recommendation is distinct from old.counsel_recommendation
     or new.risk_level is distinct from old.risk_level
     or new.proposed_language is distinct from old.proposed_language then
    action_name := 'counsel_reviewed';
  elsif new.workflow_status = 'legal_review' and old.workflow_status <> 'legal_review' then
    action_name := 'escalated';
  elsif new.workflow_status = 'flagged' and old.workflow_status <> 'flagged' then
    action_name := 'finding_flagged';
  elsif new.workflow_status is distinct from old.workflow_status then
    action_name := 'status_changed';
  else
    return new;
  end if;

  insert into public.review_audit_logs (
    organization_id, review_id, finding_id, actor_user_id, actor_role, action_type, from_status, to_status, details
  ) values (
    new.organization_id, new.review_id, new.id, auth.uid(), actor_role, action_name, old.workflow_status, new.workflow_status,
    jsonb_build_object(
      'clause_name', new.clause_name,
      'assigned_role', new.assigned_role,
      'finding_due_date', new.finding_due_date,
      'risk_level', new.risk_level,
      'counsel_recommendation', new.counsel_recommendation,
      'final_legal_decision', new.final_legal_decision
    )
  );
  return new;
end;
$$;
