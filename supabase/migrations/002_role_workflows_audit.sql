-- Case Study 161: Role-based workflows, matter tracking, counsel review fields, and immutable audit trail.
-- Apply in Supabase SQL Editor AFTER 001_multiorg_review.sql.

-- 1. Extend contract_reviews with matter assignment, deadlines, completeness, and supporting docs
alter table public.contract_reviews
  add column if not exists owner_user_id uuid references auth.users(id),
  add column if not exists assigned_role text check (assigned_role is null or assigned_role in ('paralegal','contract_manager','contracts_counsel','in_house_counsel')),
  add column if not exists due_date date,
  add column if not exists completeness_status text not null default 'incomplete' check (completeness_status in ('incomplete','complete','missing_docs')),
  add column if not exists completeness_notes text not null default '',
  add column if not exists missing_docs_requested text not null default '',
  add column if not exists supporting_docs jsonb not null default '[]'::jsonb;

-- 2. Extend clause_findings with counsel risk assessment, proposed language, and decision rationale
alter table public.clause_findings
  add column if not exists risk_level text check (risk_level is null or risk_level in ('low','medium','high')),
  add column if not exists proposed_language text not null default '',
  add column if not exists final_decision_note text not null default '';

-- 3. Immutable audit trail table
create table if not exists public.review_audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  review_id uuid references public.contract_reviews(id) on delete cascade,
  finding_id uuid references public.clause_findings(id) on delete cascade,
  actor_user_id uuid not null references auth.users(id),
  actor_role text not null check (actor_role in ('paralegal','contract_manager','contracts_counsel','in_house_counsel')),
  action_type text not null,
  from_status text,
  to_status text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_logs_org_recent_idx on public.review_audit_logs(organization_id, created_at desc);
create index if not exists audit_logs_review_idx on public.review_audit_logs(review_id, created_at desc);

alter table public.review_audit_logs enable row level security;
revoke all on public.review_audit_logs from anon;
revoke all on public.review_audit_logs from authenticated;
grant select on public.review_audit_logs to authenticated;

drop policy if exists "org members can read audit logs" on public.review_audit_logs;
create policy "org members can read audit logs" on public.review_audit_logs
  for select to authenticated using (public.has_org_role(organization_id));

-- 4. Updated review trigger: enforce per-role matter permissions & record audit events
create or replace function public.enforce_review_role_actions()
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
    if actor_role not in ('paralegal','contract_manager') or new.created_by <> auth.uid() then
      raise exception 'Only an organization paralegal or contract manager may create a review';
    end if;
    if new.workflow_status <> 'intake' or new.source_path is not null then
      raise exception 'New reviews must start at intake without an attached source path';
    end if;
    new.assigned_role := coalesce(new.assigned_role, actor_role);
    new.owner_user_id := coalesce(new.owner_user_id, auth.uid());
  else
    if (new.id, new.organization_id, new.created_by, new.source_name, new.source_sha256, new.page_count)
       is distinct from
       (old.id, old.organization_id, old.created_by, old.source_name, old.source_sha256, old.page_count) then
      raise exception 'Review source details are read-only';
    end if;

    if new.source_path is distinct from old.source_path and actor_role not in ('paralegal','contract_manager') then
      raise exception 'Only paralegals or contract managers may attach an original contract';
    end if;

    if new.supporting_docs is distinct from old.supporting_docs and actor_role not in ('paralegal','contract_manager') then
      raise exception 'Only paralegals or contract managers may update supporting documents';
    end if;

    if (new.assigned_role is distinct from old.assigned_role
        or new.owner_user_id is distinct from old.owner_user_id
        or new.due_date is distinct from old.due_date)
       and actor_role <> 'contract_manager' then
      raise exception 'Only a contract manager may assign matters, owners, or deadlines';
    end if;

    if new.missing_docs_requested is distinct from old.missing_docs_requested
       and actor_role not in ('contract_manager','paralegal') then
      raise exception 'Only a contract manager or paralegal may update missing document requests';
    end if;

    if actor_role = 'paralegal' and new.workflow_status not in ('intake','paralegal_review') then
      raise exception 'Paralegals may prepare and flag reviews only';
    end if;
    if actor_role = 'contract_manager' and new.workflow_status not in ('intake','paralegal_review','business_review','legal_review') then
      raise exception 'Contract managers may manage business workflow and route matters only';
    end if;
    if actor_role = 'contracts_counsel' and new.workflow_status not in ('legal_review','final_decision') then
      raise exception 'Contracts counsel may manage legal review or escalate to in-house counsel only';
    end if;
    if actor_role = 'in_house_counsel' and new.workflow_status not in ('final_decision','closed') then
      raise exception 'In-house counsel may record a final decision or close a review';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.log_review_audit_event()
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

  if tg_op = 'INSERT' then
    insert into public.review_audit_logs (
      organization_id, review_id, actor_user_id, actor_role, action_type, from_status, to_status, details
    ) values (
      new.organization_id, new.id, auth.uid(), actor_role, 'review_created', null, new.workflow_status,
      jsonb_build_object('source_name', new.source_name, 'assigned_role', new.assigned_role)
    );
  else
    if new.assigned_role is distinct from old.assigned_role or new.due_date is distinct from old.due_date then
      insert into public.review_audit_logs (
        organization_id, review_id, actor_user_id, actor_role, action_type, from_status, to_status, details
      ) values (
        new.organization_id, new.id, auth.uid(), actor_role, 'matter_assigned', old.workflow_status, new.workflow_status,
        jsonb_build_object('assigned_role', new.assigned_role, 'due_date', new.due_date)
      );
    end if;

    if new.completeness_status is distinct from old.completeness_status
       or new.missing_docs_requested is distinct from old.missing_docs_requested then
      action_name := case
        when new.missing_docs_requested is distinct from old.missing_docs_requested and new.missing_docs_requested <> ''
          then 'missing_docs_requested'
        else 'completeness_updated'
      end;
      insert into public.review_audit_logs (
        organization_id, review_id, actor_user_id, actor_role, action_type, from_status, to_status, details
      ) values (
        new.organization_id, new.id, auth.uid(), actor_role, action_name, old.completeness_status, new.completeness_status,
        jsonb_build_object('missing_docs_requested', new.missing_docs_requested)
      );
    end if;

    if new.workflow_status is distinct from old.workflow_status then
      insert into public.review_audit_logs (
        organization_id, review_id, actor_user_id, actor_role, action_type, from_status, to_status, details
      ) values (
        new.organization_id, new.id, auth.uid(), actor_role, 'status_changed', old.workflow_status, new.workflow_status, '{}'::jsonb
      );
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists contract_reviews_audit_log on public.contract_reviews;
create trigger contract_reviews_audit_log
after insert or update on public.contract_reviews
for each row execute function public.log_review_audit_event();

-- 5. Updated finding trigger: enforce counsel-only fields, final decision lock, & audit logging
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
      raise exception 'Only intake roles may create findings';
    end if;
    if new.workflow_status <> 'pending' or new.final_legal_decision is not null then
      raise exception 'New findings must start pending and without a legal decision';
    end if;
    if new.assigned_role is not null and new.assigned_role <> actor_role then
      raise exception 'New findings must remain with the intake role until reviewed';
    end if;
  end if;

  if tg_op = 'UPDATE' then
    if (new.review_id, new.organization_id, new.clause_id, new.clause_name, new.finding_status, new.evidence, new.factual_note, new.playbook_expectation)
       is distinct from
       (old.review_id, old.organization_id, old.clause_id, old.clause_name, old.finding_status, old.evidence, old.factual_note, old.playbook_expectation) then
      raise exception 'Source findings are read-only after creation';
    end if;

    if (new.risk_level is distinct from old.risk_level or new.proposed_language is distinct from old.proposed_language)
       and actor_role not in ('contracts_counsel','in_house_counsel') then
      raise exception 'Only counsel roles may assess legal risk or propose wording';
    end if;

    if (new.final_legal_decision is distinct from old.final_legal_decision
        or new.final_decision_note is distinct from old.final_decision_note)
       and actor_role <> 'in_house_counsel' then
      raise exception 'Only in-house counsel may record the final legal decision';
    end if;

    if actor_role = 'paralegal' and new.workflow_status not in ('pending','flagged') then
      raise exception 'Paralegals may only flag findings for lawyer review';
    end if;
    if actor_role = 'contract_manager' and new.workflow_status not in ('pending','business_review','legal_review') then
      raise exception 'Contract managers may manage business review workflow only';
    end if;
    if actor_role = 'contracts_counsel' and new.workflow_status not in ('pending','legal_review','wording_reviewed','returned_for_changes') then
      raise exception 'Contracts counsel may review wording or escalate legal issues';
    end if;
    if actor_role = 'in_house_counsel' and new.final_legal_decision is null and new.workflow_status = 'approved' then
      raise exception 'Final approval requires an in-house counsel decision value';
    end if;
  end if;

  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end;
$$;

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

  if new.final_legal_decision is distinct from old.final_legal_decision then
    action_name := 'final_decision';
  elsif new.workflow_status = 'legal_review' and old.workflow_status <> 'legal_review' then
    action_name := 'escalated';
  elsif new.workflow_status = 'flagged' and old.workflow_status <> 'flagged' then
    action_name := 'finding_flagged';
  elsif new.risk_level is distinct from old.risk_level or new.proposed_language is distinct from old.proposed_language then
    action_name := 'counsel_reviewed';
  elsif new.workflow_status is distinct from old.workflow_status then
    action_name := 'status_changed';
  elsif new.assigned_role is distinct from old.assigned_role then
    action_name := 'matter_assigned';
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
      'risk_level', new.risk_level,
      'final_legal_decision', new.final_legal_decision
    )
  );
  return new;
end;
$$;

drop trigger if exists clause_findings_audit_log on public.clause_findings;
create trigger clause_findings_audit_log
after update on public.clause_findings
for each row execute function public.log_finding_audit_event();
