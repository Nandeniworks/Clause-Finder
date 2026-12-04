-- Case Study 161: organization-scoped review workflow.
-- Apply in Supabase SQL Editor after creating the project.
create extension if not exists pgcrypto;

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  created_at timestamptz not null default now()
);

create table if not exists public.organization_memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('paralegal','contract_manager','contracts_counsel','in_house_counsel')),
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

create table if not exists public.contract_reviews (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  created_by uuid not null references auth.users(id),
  source_name text not null,
  source_sha256 text not null,
  page_count integer not null default 0 check (page_count >= 0),
  source_path text,
  workflow_status text not null default 'intake' check (workflow_status in ('intake','paralegal_review','business_review','legal_review','final_decision','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.clause_findings (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.contract_reviews(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  clause_id text not null,
  clause_name text not null,
  finding_status text not null check (finding_status in ('Found','Deviation','Missing','Needs review')),
  evidence jsonb not null default '[]'::jsonb,
  factual_note text not null default '',
  playbook_expectation text not null default '',
  reviewer_note text not null default '',
  assigned_role text check (assigned_role is null or assigned_role in ('paralegal','contract_manager','contracts_counsel','in_house_counsel')),
  assigned_user uuid references auth.users(id),
  workflow_status text not null default 'pending' check (workflow_status in ('pending','flagged','business_review','legal_review','wording_reviewed','returned_for_changes','approved','closed')),
  final_legal_decision text check (final_legal_decision is null or final_legal_decision in ('approved','changes_required','rejected')),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  unique (review_id, clause_id)
);

create index if not exists memberships_user_idx on public.organization_memberships(user_id, organization_id);
create index if not exists reviews_org_recent_idx on public.contract_reviews(organization_id, created_at desc);
create index if not exists findings_review_idx on public.clause_findings(review_id, updated_at desc);

create or replace function public.has_org_role(target_org uuid, allowed_roles text[] default null)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.organization_memberships m
    where m.organization_id = target_org and m.user_id = auth.uid()
      and (allowed_roles is null or m.role = any(allowed_roles))
  );
$$;
revoke all on function public.has_org_role(uuid,text[]) from public;
grant execute on function public.has_org_role(uuid,text[]) to authenticated;

alter table public.organizations enable row level security;
alter table public.organization_memberships enable row level security;
alter table public.contract_reviews enable row level security;
alter table public.clause_findings enable row level security;

revoke all on public.organizations, public.organization_memberships, public.contract_reviews, public.clause_findings from anon;
grant select on public.organizations, public.organization_memberships, public.contract_reviews, public.clause_findings to authenticated;
grant insert on public.contract_reviews, public.clause_findings to authenticated;
grant update on public.contract_reviews, public.clause_findings to authenticated;

create policy "members can read their organizations" on public.organizations
  for select to authenticated using (public.has_org_role(id));
create policy "members can read their own memberships" on public.organization_memberships
  for select to authenticated using (user_id = auth.uid() or public.has_org_role(organization_id, array['in_house_counsel']));

create policy "org members can read reviews" on public.contract_reviews
  for select to authenticated using (public.has_org_role(organization_id));
create policy "paralegals and managers can create reviews" on public.contract_reviews
  for insert to authenticated with check (created_by = auth.uid() and public.has_org_role(organization_id, array['paralegal','contract_manager']));
create policy "members can update workflow" on public.contract_reviews
  for update to authenticated using (public.has_org_role(organization_id))
  with check (public.has_org_role(organization_id));

create policy "org members can read findings" on public.clause_findings
  for select to authenticated using (public.has_org_role(organization_id));
create policy "paralegals and managers can create findings" on public.clause_findings
  for insert to authenticated with check (public.has_org_role(organization_id, array['paralegal','contract_manager']));
create policy "reviewers can update findings without final legal approval" on public.clause_findings
  for update to authenticated using (
    public.has_org_role(organization_id)
    and (final_legal_decision is null or public.has_org_role(organization_id, array['in_house_counsel']))
  ) with check (
    public.has_org_role(organization_id)
    and (final_legal_decision is null or public.has_org_role(organization_id, array['in_house_counsel']))
  );

create or replace function public.enforce_finding_role_actions()
returns trigger language plpgsql security definer set search_path = public as $$
declare actor_role text;
begin
  select role into actor_role from public.organization_memberships
  where organization_id = new.organization_id and user_id = auth.uid();
  if actor_role is null then raise exception 'Organization membership required'; end if;
  if tg_op = 'INSERT' then
    if actor_role not in ('paralegal','contract_manager') then raise exception 'Only intake roles may create findings'; end if;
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
    if new.final_legal_decision is distinct from old.final_legal_decision and actor_role <> 'in_house_counsel' then
      raise exception 'Only in-house counsel may record the final legal decision';
    end if;
    if actor_role = 'paralegal' and new.workflow_status not in ('pending','flagged') then
      raise exception 'Paralegals may only flag findings for lawyer review';
    end if;
    if actor_role = 'contract_manager' and new.workflow_status not in ('pending','business_review') then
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

create trigger clause_findings_role_guard before insert or update on public.clause_findings
for each row execute function public.enforce_finding_role_actions();

create or replace function public.enforce_review_role_actions()
returns trigger language plpgsql security definer set search_path = public as $$
declare actor_role text;
begin
  select role into actor_role from public.organization_memberships
  where organization_id = new.organization_id and user_id = auth.uid();
  if actor_role is null then raise exception 'Organization membership required'; end if;
  if tg_op = 'INSERT' then
    if actor_role not in ('paralegal','contract_manager') or new.created_by <> auth.uid() then
      raise exception 'Only an organization intake role may create a review';
    end if;
    if new.workflow_status <> 'intake' or new.source_path is not null then
      raise exception 'New reviews must start at intake without an attached source path';
    end if;
  else
    if (new.id, new.organization_id, new.created_by, new.source_name, new.source_sha256, new.page_count)
       is distinct from
       (old.id, old.organization_id, old.created_by, old.source_name, old.source_sha256, old.page_count) then
      raise exception 'Review source details are read-only';
    end if;
    if new.source_path is distinct from old.source_path and actor_role not in ('paralegal','contract_manager') then
      raise exception 'Only intake roles may attach an original contract';
    end if;
  end if;
  if actor_role = 'paralegal' and new.workflow_status not in ('intake','paralegal_review') then
    raise exception 'Paralegals may prepare and flag reviews only';
  end if;
  if actor_role = 'contract_manager' and new.workflow_status not in ('intake','business_review') then
    raise exception 'Contract managers may manage business review workflow only';
  end if;
  if actor_role = 'contracts_counsel' and new.workflow_status not in ('legal_review') then
    raise exception 'Contracts counsel may manage legal review only';
  end if;
  if actor_role = 'in_house_counsel' and new.workflow_status not in ('final_decision','closed') then
    raise exception 'In-house counsel may record a decision or close a review';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger contract_reviews_role_guard before insert or update on public.contract_reviews
for each row execute function public.enforce_review_role_actions();

insert into storage.buckets (id, name, public)
values ('contract-originals', 'contract-originals', false)
on conflict (id) do nothing;

create policy "org members can read private contract originals" on storage.objects
  for select to authenticated using (
    bucket_id = 'contract-originals' and public.has_org_role(((storage.foldername(name))[1])::uuid)
  );
create policy "paralegals and managers can upload originals" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'contract-originals' and public.has_org_role(((storage.foldername(name))[1])::uuid, array['paralegal','contract_manager'])
  );

-- Source files are intentionally not stored. Quotes and notes are still contract data;
-- use synthetic or approved data and rely on organization RLS for access separation.
