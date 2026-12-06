import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PERMISSION_MATRIX,
  applyDecisionWithHistory,
  can,
  canAccessOrganizationResource,
  getFindingStage,
  getRoleDashboardItems,
  isValidMatterTransition
} from './permissions.js';

test('paralegal can upload, run completeness check, and flag findings, but cannot assign or make legal decisions', () => {
  assert.equal(can('paralegal', 'uploadContract'), true);
  assert.equal(can('paralegal', 'runCompletenessCheck'), true);
  assert.equal(can('paralegal', 'flagFinding'), true);
  assert.equal(can('paralegal', 'assignFinding'), false);
  assert.equal(can('paralegal', 'editCounselFields'), false);
  assert.equal(can('paralegal', 'recordFinalLegalDecision'), false);
  assert.equal(isValidMatterTransition('paralegal', 'paralegal_review'), true);
  assert.equal(isValidMatterTransition('paralegal', 'closed'), false);
});

test('contract_manager can assign findings/matters, request missing docs, and route to counsel, but cannot make legal approvals', () => {
  assert.equal(can('contract_manager', 'viewOrgMatters'), true);
  assert.equal(can('contract_manager', 'assignMatter'), true);
  assert.equal(can('contract_manager', 'assignFinding'), true);
  assert.equal(can('contract_manager', 'requestMissingDocs'), true);
  assert.equal(can('contract_manager', 'changeMatterStatus'), true);
  assert.equal(can('contract_manager', 'editCounselFields'), false);
  assert.equal(can('contract_manager', 'recordFinalLegalDecision'), false);
  assert.equal(isValidMatterTransition('contract_manager', 'business_review'), true);
  assert.equal(isValidMatterTransition('contract_manager', 'final_decision'), false);
});

test('contracts_counsel can add risk, recommendation, and proposed wording, and send to in-house, but cannot record final decision', () => {
  assert.equal(can('contracts_counsel', 'editCounselFields'), true);
  assert.equal(can('contracts_counsel', 'escalateToInHouse'), true);
  assert.equal(can('contracts_counsel', 'uploadContract'), false);
  assert.equal(can('contracts_counsel', 'assignFinding'), false);
  assert.equal(can('contracts_counsel', 'recordFinalLegalDecision'), false);
  assert.throws(
    () => applyDecisionWithHistory('contracts_counsel', { id: 'f1' }, [], { decision: 'approved' }),
    /Only in-house counsel/i
  );
});

test('in_house_counsel records final decisions with full visibility across all org roles', () => {
  assert.equal(can('in_house_counsel', 'recordFinalLegalDecision'), true);
  assert.equal(can('in_house_counsel', 'editCounselFields'), true);
  assert.equal(can('in_house_counsel', 'uploadContract'), false);

  for (const roleCode of ['paralegal', 'contract_manager', 'contracts_counsel', 'in_house_counsel']) {
    assert.equal(can(roleCode, 'viewSharedFindings'), true);
    assert.equal(can(roleCode, 'viewAuditTrail'), true);
  }
});

test('reopening a finding preserves prior decision history instead of overwriting it', () => {
  const initialFinding = { id: 'f1', workflow_status: 'wording_reviewed', assigned_role: 'in_house_counsel' };
  const first = applyDecisionWithHistory('in_house_counsel', initialFinding, [], {
    decision: 'changes_required',
    rationale: 'Liability cap must be 12 months.',
    returnToRole: 'contracts_counsel',
    followupRequest: 'Draft 12-month cap wording.'
  });
  assert.equal(first.finding.workflow_status, 'returned_for_changes');
  assert.equal(first.finding.assigned_role, 'contracts_counsel');
  assert.equal(first.history.length, 1);

  const second = applyDecisionWithHistory('in_house_counsel', first.finding, first.history, {
    decision: 'approved',
    rationale: 'Revised 12-month cap accepted.',
    approvedWording: 'Total aggregate liability shall not exceed 12 months fees.'
  });
  assert.equal(second.finding.workflow_status, 'approved');
  assert.equal(second.history.length, 2);
  assert.equal(second.history[0].decision, 'approved');
  assert.equal(second.history[1].decision, 'changes_required');
  assert.equal(second.history[1].rationale, 'Liability cap must be 12 months.');
});

test('getFindingStage maps workflow states to clear stages', () => {
  assert.equal(getFindingStage('flagged', null).label, 'Flagged');
  assert.equal(getFindingStage('legal_review', null).label, 'Counsel Review');
  assert.equal(getFindingStage('wording_reviewed', null).label, 'In-house Decision');
  assert.equal(getFindingStage('approved', 'approved').label, 'Approved as written');
  assert.equal(getFindingStage('returned_for_changes', 'needs_more_review').label, 'More review requested');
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
    { id: 'r2', workflow_status: 'legal_review', assigned_role: 'contracts_counsel', completeness_status: 'complete', clause_findings: [{ workflow_status: 'wording_reviewed', risk_level: 'high' }] }
  ];
  assert.deepEqual(getRoleDashboardItems('paralegal', reviews).map((r) => r.id), ['r1']);
  assert.deepEqual(getRoleDashboardItems('contract_manager', reviews).map((r) => r.id), ['r1', 'r2']);
  assert.deepEqual(getRoleDashboardItems('in_house_counsel', reviews).map((r) => r.id), ['r2']);
});
