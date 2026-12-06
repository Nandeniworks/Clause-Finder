// Role-based permission matrix, cross-organization isolation helpers, and dashboard filters.

export const PERMISSION_MATRIX = {
  paralegal: {
    viewOrgMatters: true,
    uploadContract: true,
    runCompletenessCheck: true,
    flagFinding: true,
    assignMatter: false,
    requestMissingDocs: false,
    changeMatterStatus: false,
    editCounselFields: false,
    escalateToInHouse: false,
    recordFinalLegalDecision: false,
    viewAuditTrail: true
  },
  contract_manager: {
    viewOrgMatters: true,
    uploadContract: true,
    runCompletenessCheck: true,
    flagFinding: false,
    assignMatter: true,
    requestMissingDocs: true,
    changeMatterStatus: true,
    editCounselFields: false,
    escalateToInHouse: false,
    recordFinalLegalDecision: false,
    viewAuditTrail: true
  },
  contracts_counsel: {
    viewOrgMatters: true,
    uploadContract: false,
    runCompletenessCheck: false,
    flagFinding: false,
    assignMatter: false,
    requestMissingDocs: false,
    changeMatterStatus: false,
    editCounselFields: true,
    escalateToInHouse: true,
    recordFinalLegalDecision: false,
    viewAuditTrail: true
  },
  in_house_counsel: {
    viewOrgMatters: true,
    uploadContract: false,
    runCompletenessCheck: false,
    flagFinding: false,
    assignMatter: false,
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
        (r.clause_findings || []).some((f) => ['flagged', 'business_review', 'legal_review'].includes(f.workflow_status))
    );
  }
  if (roleCode === 'in_house_counsel') {
    return reviews.filter(
      (r) =>
        r.assigned_role === 'in_house_counsel' ||
        r.workflow_status === 'final_decision' ||
        r.workflow_status === 'legal_review' ||
        (r.clause_findings || []).some(
          (f) => f.workflow_status === 'legal_review' || f.risk_level === 'high' || f.final_legal_decision
        )
    );
  }
  return [];
}
