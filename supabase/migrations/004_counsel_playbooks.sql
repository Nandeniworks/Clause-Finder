-- Case Study 161: Organization-scoped counsel-approved playbook rules.
-- Apply in Supabase SQL Editor AFTER 001, 002, and 003.

create table if not exists public.organization_playbook_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  clause_id text not null,
  clause_name text not null,
  enabled boolean not null default true,
  expected_summary text not null default '',
  keywords text[] not null default '{}',
  deviation_terms text[] not null default '{}',
  deviation_reason text not null default '',
  source_document text not null check (length(trim(source_document)) > 0),
  jurisdiction text not null default '',
  effective_date date not null default current_date,
  approved_by_user_id uuid not null references auth.users(id),
  approved_by_name text not null check (length(trim(approved_by_name)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, clause_id)
);

create index if not exists org_playbook_rules_idx on public.organization_playbook_rules(organization_id, clause_id);

alter table public.organization_playbook_rules enable row level security;
revoke all on public.organization_playbook_rules from anon;
revoke all on public.organization_playbook_rules from authenticated;
grant select, insert, update on public.organization_playbook_rules to authenticated;

drop policy if exists "org members can read playbook rules" on public.organization_playbook_rules;
create policy "org members can read playbook rules" on public.organization_playbook_rules
  for select to authenticated using (public.has_org_role(organization_id));

-- Only counsel roles may create or update authoritative organization playbook rules.
drop policy if exists "counsel can create playbook rules" on public.organization_playbook_rules;
create policy "counsel can create playbook rules" on public.organization_playbook_rules
  for insert to authenticated with check (
    approved_by_user_id = auth.uid()
    and public.has_org_role(organization_id, array['contracts_counsel','in_house_counsel'])
  );

drop policy if exists "counsel can update playbook rules" on public.organization_playbook_rules;
create policy "counsel can update playbook rules" on public.organization_playbook_rules
  for update to authenticated using (
    public.has_org_role(organization_id, array['contracts_counsel','in_house_counsel'])
  ) with check (
    approved_by_user_id = auth.uid()
    and public.has_org_role(organization_id, array['contracts_counsel','in_house_counsel'])
  );
