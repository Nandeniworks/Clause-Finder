import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PERMISSION_MATRIX,
  can,
  canAccessOrganizationResource,
  getRoleDashboardItems,
  isValidMatterTransition
} from './permissions.js';

test('paralegal can upload, run completeness check, and flag findings, but cannot assign or approve', () => {
  assert.equal(can('paralegal', 'uploadContract'), true);
  assert.equal(can('paralegal', 'runCompletenessCheck'), true);
  assert.equal(can('paralegal', 'flagFinding'), true);
  assert.equal(can('paralegal', 'assignMatter'), false);
  assert.equal(can('paralegal', 'editCounselFields'), false);
  assert.equal(can('paralegal', 'recordFinalLegalDecision'), false);
  assert.equal(isValidMatterTransition('paralegal', 'paralegal_review'), true);
  assert.equal(isValidMatterTransition('paralegal', 'closed'), false);
});

test('contract_manager can assign matters, request missing docs, and manage workflow, but cannot record legal approvals', () => {
  assert.equal(can('contract_manager', 'viewOrgMatters'), true);
  assert.equal(can('contract_manager', 'assignMatter'), true);
  assert.equal(can('contract_manager', 'requestMissingDocs'), true);
  assert.equal(can('contract_manager', 'changeMatterStatus'), true);
  assert.equal(can('contract_manager', 'editCounselFields'), false);
  assert.equal(can('contract_manager', 'recordFinalLegalDecision'), false);
  assert.equal(isValidMatterTransition('contract_manager', 'business_review'), true);
  assert.equal(isValidMatterTransition('contract_manager', 'final_decision'), false);
});

test('contracts_counsel can edit risk/proposed wording and escalate, but cannot record final in-house approval', () => {
  assert.equal(can('contracts_counsel', 'editCounselFields'), true);
  assert.equal(can('contracts_counsel', 'escalateToInHouse'), true);
  assert.equal(can('contracts_counsel', 'uploadContract'), false);
  assert.equal(can('contracts_counsel', 'assignMatter'), false);
  assert.equal(can('contracts_counsel', 'recordFinalLegalDecision'), false);
  assert.equal(isValidMatterTransition('contracts_counsel', 'final_decision'), true);
  assert.equal(isValidMatterTransition('contracts_counsel', 'closed'), false);
});

test('in_house_counsel can record final legal decisions and close reviews, and views escalated/high-risk matters', () => {
  assert.equal(can('in_house_counsel', 'recordFinalLegalDecision'), true);
  assert.equal(can('in_house_counsel', 'editCounselFields'), true);
  assert.equal(can('in_house_counsel', 'viewAuditTrail'), true);
  assert.equal(can('in_house_counsel', 'uploadContract'), false);
  assert.equal(isValidMatterTransition('in_house_counsel', 'closed'), true);
});

test('cross-organization access is strictly denied when user has no membership in target org', () => {
  const userMemberships = [{ organization_id: 'org-alpha', role: 'in_house_counsel' }];
  assert.equal(canAccessOrganizationResource(userMemberships, 'org-alpha'), true);
  assert.equal(canAccessOrganizationResource(userMemberships, 'org-beta'), false);
  assert.equal(canAccessOrganizationResource([], 'org-alpha'), false);
});

test('unknown role has zero permissions and dashboard filters escalated items for in_house_counsel', () => {
  assert.equal(PERMISSION_MATRIX.unknown, undefined);
  assert.equal(can('unknown', 'viewOrgMatters'), false);

  const reviews = [
    { id: 'r1', workflow_status: 'intake', assigned_role: 'paralegal', completeness_status: 'incomplete', clause_findings: [] },
    { id: 'r2', workflow_status: 'legal_review', assigned_role: 'contracts_counsel', completeness_status: 'complete', clause_findings: [{ workflow_status: 'legal_review', risk_level: 'high' }] }
  ];
  assert.deepEqual(getRoleDashboardItems('paralegal', reviews).map((r) => r.id), ['r1']);
  assert.deepEqual(getRoleDashboardItems('contract_manager', reviews).map((r) => r.id), ['r1', 'r2']);
  assert.deepEqual(getRoleDashboardItems('in_house_counsel', reviews).map((r) => r.id), ['r2']);
});
