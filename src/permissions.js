// Role-based permission matrix, cross-organization isolation helpers, and shared workflow transitions.

export const COUNSEL_RECOMMENDATIONS = {
  keep_as_written: 'Keep as written',
  request_changes: 'Request changes',
  add_language: 'Add language'
};

export const FINAL_DECISIONS = {
  approved: 'Approved as written',
  changes_required: 'Changes required',
  needs_more_review: 'Needs more review',
  rejected: 'Rejected'
};

export const PERMISSION_MATRIX = {
  paralegal: {
    viewOrgMatters: true,
    viewSharedFindings: true,
    uploadContract: true,
    runCompletenessCheck: true,
    flagFinding: true,
    assignMatter: false,
    assignFinding: false,
    requestMissingDocs: false,
    changeMatterStatus: false,
    editCounselFields: false,
    escalateToInHouse: false,
    recordFinalLegalDecision: false,
    viewAuditTrail: true
  },
  contract_manager: {
    viewOrgMatters: true,
    viewSharedFindings: true,
    uploadContract: true,
    runCompletenessCheck: true,
    flagFinding: false,
    assignMatter: true,
    assignFinding: true,
    requestMissingDocs: true,
    changeMatterStatus: true,
    editCounselFields: false,
    escalateToInHouse: false,
    recordFinalLegalDecision: false,
    viewAuditTrail: true
  },
  contracts_counsel: {
    viewOrgMatters: true,
    viewSharedFindings: true,
    uploadContract: false,
    runCompletenessCheck: false,
    flagFinding: false,
    assignMatter: false,
    assignFinding: false,
    requestMissingDocs: false,
    changeMatterStatus: false,
    editCounselFields: true,
    escalateToInHouse: true,
    recordFinalLegalDecision: false,
    viewAuditTrail: true
  },
  in_house_counsel: {
    viewOrgMatters: true,
    viewSharedFindings: true,
    uploadContract: false,
    runCompletenessCheck: false,
    flagFinding: false,
    assignMatter: false,
    assignFinding: false,
    requestMissingDocs: false,
    changeMatterStatus: true,
    editCounselFields: true,
    escalateToInHouse: false,
    recordFinalLegalDecision: true,
    viewAuditTrail: true
  }
};

export function can(roleCode, capability) {
  return Boolean(PERMISSION_MATRIX[roleCode]?.[capability]);
}

export function canAccessOrganizationResource(userMemberships, targetOrganizationId) {
  if (!Array.isArray(userMemberships) || !targetOrganizationId) return false;
  return userMemberships.some((m) => m.organization_id === targetOrganizationId);
}

export function isValidMatterTransition(roleCode, nextStatus) {
  const allowed = {
    paralegal: ['intake', 'paralegal_review'],
    contract_manager: ['intake', 'paralegal_review', 'business_review', 'legal_review'],
    contracts_counsel: ['legal_review', 'final_decision'],
    in_house_counsel: ['final_decision', 'closed']
  };
  return Boolean(allowed[roleCode]?.includes(nextStatus));
}

export function getFindingStage(workflowStatus, finalDecision) {
  if (workflowStatus === 'approved' || finalDecision === 'approved') {
    return { step: 4, label: 'Approved as written' };
  }
  if (workflowStatus === 'returned_for_changes') {
    return {
      step: 4,
      label: finalDecision === 'needs_more_review' ? 'More review requested' : 'Changes required'
    };
  }
  if (workflowStatus === 'wording_reviewed') {
    return { step: 3, label: 'In-house Decision' };
  }
  if (workflowStatus === 'legal_review' || workflowStatus === 'business_review') {
    return { step: 2, label: 'Counsel Review' };
  }
  if (workflowStatus === 'flagged') {
    return { step: 1, label: 'Flagged' };
  }
  return { step: 0, label: 'Pending intake' };
}

export function applyDecisionWithHistory(roleCode, finding, existingHistory = [], payload = {}) {
  if (!can(roleCode, 'recordFinalLegalDecision')) {
    throw new Error('Only in-house counsel may record the final legal decision.');
  }
  const decision = payload.decision;
  if (!FINAL_DECISIONS[decision]) {
    throw new Error('Invalid final legal decision value.');
  }
  const now = payload.timestamp || new Date().toISOString();
  const isReopened = decision === 'changes_required' || decision === 'needs_more_review';
  const returnToRole = isReopened ? (payload.returnToRole || 'contracts_counsel') : null;

  const updatedFinding = {
    ...finding,
    final_legal_decision: decision,
    final_decision_note: payload.rationale || '',
    approved_wording: payload.approvedWording || '',
    followup_request: payload.followupRequest || '',
    final_decided_at: now,
    workflow_status: isReopened ? 'returned_for_changes' : 'approved',
    assigned_role: returnToRole || finding.assigned_role || 'in_house_counsel'
  };

  const historyEntry = {
    id: `hist-${Date.now()}-${existingHistory.length + 1}`,
    finding_id: finding.id || finding.clauseId,
    actor_role: roleCode,
    decision,
    rationale: payload.rationale || '',
    approved_wording: payload.approvedWording || '',
    returned_to_role: returnToRole,
    followup_request: payload.followupRequest || '',
    created_at: now
  };

  return {
    finding: updatedFinding,
    history: [historyEntry, ...existingHistory]
  };
}

export function getRoleDashboardItems(roleCode, reviews = []) {
  if (!Array.isArray(reviews)) return [];
  if (roleCode === 'paralegal') {
    return reviews.filter(
      (r) =>
        r.assigned_role === 'paralegal' ||
        r.workflow_status === 'intake' ||
        r.workflow_status === 'paralegal_review' ||
        r.completeness_status !== 'complete'
    );
  }
  if (roleCode === 'contract_manager') {
    return reviews;
  }
  if (roleCode === 'contracts_counsel') {
    return reviews.filter(
      (r) =>
        r.assigned_role === 'contracts_counsel' ||
        r.workflow_status === 'legal_review' ||
        (r.clause_findings || []).some((f) => ['flagged', 'business_review', 'legal_review', 'returned_for_changes'].includes(f.workflow_status))
    );
  }
  if (roleCode === 'in_house_counsel') {
    return reviews.filter(
      (r) =>
        r.assigned_role === 'in_house_counsel' ||
        r.workflow_status === 'final_decision' ||
        r.workflow_status === 'legal_review' ||
        (r.clause_findings || []).some(
          (f) =>
            f.workflow_status === 'wording_reviewed' ||
            f.workflow_status === 'legal_review' ||
            f.risk_level === 'high' ||
            Boolean(f.final_legal_decision)
        )
    );
  }
  return [];
}
