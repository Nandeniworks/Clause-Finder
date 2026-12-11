import React, { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import './styles.css';
import LandingPage from './LandingPage.jsx';
import { DEFAULT_PLAYBOOK, SAMPLE_CONTRACT_NAME, SAMPLE_CONTRACT_PAGES } from './sampleData.js';
import { parseContractFile } from './parser.js';
import { analyzeContractLocally } from './analyzer.js';
import {
  ROLE_CODES,
  ROLE_NAMES,
  canRolePerformAction,
  formatAuthError,
  getAppRedirectUrl,
  loadUserMemberships,
  parseAuthCallback
} from './authHelpers.js';
import {
  COUNSEL_RECOMMENDATIONS,
  FINAL_DECISIONS,
  applyDecisionWithHistory,
  can,
  getFindingStage,
  getRoleDashboardItems,
  isValidMatterTransition
} from './permissions.js';

const roles = ['Paralegal', 'Contract manager', 'Contracts counsel', 'In-house counsel'];
const roleInfo = {
  Paralegal: 'Organizes the file, checks extracted evidence, and flags items for a lawyer.',
  'Contract manager': 'Reviews business terms and coordinates the approval workflow.',
  'Contracts counsel': 'Reviews contract wording and resolves or escalates legal issues.',
  'In-house counsel': 'Makes the final legal decision after reviewing the findings.'
};
const labels = { Found: 'Matches playbook', Deviation: 'Differs from playbook', Missing: 'Not located', 'Needs review': 'Needs a closer look' };
const badge = { Found: 'good', Deviation: 'caution', Missing: 'missing', 'Needs review': 'review' };
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;
const roleCodes = ROLE_CODES;
const roleNames = ROLE_NAMES;

function AccessGate({ title, message, children }) {
  return (
    <main className="auth-page">
      <svg className="auth-seal-watermark" viewBox="0 0 420 420" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <circle cx="210" cy="210" r="196" stroke="currentColor" strokeWidth="1" strokeDasharray="3 5" />
        <circle cx="210" cy="210" r="176" stroke="currentColor" strokeWidth="1.2" />
        <circle cx="210" cy="210" r="144" stroke="currentColor" strokeWidth="0.8" />
      </svg>
      <img className="auth-justice-watermark" src="/justice-engraving.jpg" alt="" aria-hidden="true" />
      <section className="auth-card">
        <div className="auth-brand-row">
          <span className="brand-mark">C</span>
          <span className="auth-brand-name">Clause Finder</span>
        </div>
        <h1>{title}</h1>
        <p>{message}</p>
        {children}
        <div className="auth-footer-note">Private by default · Role access is administrator-assigned</div>
      </section>
    </main>
  );
}

function App() {
  const [doc, setDoc] = useState(null);
  const [results, setResults] = useState([]);
  const [selected, setSelected] = useState('');
  const [playbook, setPlaybook] = useState(structuredClone(DEFAULT_PLAYBOOK));
  const [view, setView] = useState('review');
  const [role, setRole] = useState(roles[0]);
  const [user, setUser] = useState(null);
  const [session, setSession] = useState(null);
  const [memberships, setMemberships] = useState([]);
  const [activeOrgId, setActiveOrgId] = useState('');
  const [teamReviews, setTeamReviews] = useState([]);
  const [authLoading, setAuthLoading] = useState(Boolean(supabase));
  const [membershipLoading, setMembershipLoading] = useState(Boolean(supabase));
  const [membershipCheckedUserId, setMembershipCheckedUserId] = useState('');
  const checkedUserIdRef = React.useRef('');
  const [membershipError, setMembershipError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [needsEmailVerification, setNeedsEmailVerification] = useState(false);
  const [authNotice, setAuthNotice] = useState('');
  const [authError, setAuthError] = useState(() => parseAuthCallback(window.location.search, window.location.hash).initialAuthError);
  const [authMode, setAuthMode] = useState(() => parseAuthCallback(window.location.search, window.location.hash).initialMode);
  const [showAuthGate, setShowAuthGate] = useState(() => {
    const cb = parseAuthCallback(window.location.search, window.location.hash);
    return Boolean(cb.hasCallbackToken || cb.initialAuthError || cb.isPasswordFlow);
  });
  const [showLanding, setShowLanding] = useState(() => {
    const cb = parseAuthCallback(window.location.search, window.location.hash);
    return !(cb.hasCallbackToken || cb.initialAuthError || cb.isPasswordFlow);
  });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [savedReviewId, setSavedReviewId] = useState('');
  const [storeOriginal, setStoreOriginal] = useState(false);
  const [savedSourcePath, setSavedSourcePath] = useState('');
  const [sourceLink, setSourceLink] = useState('');
  const [persistenceMessage, setPersistenceMessage] = useState('');
  const [persistenceError, setPersistenceError] = useState('');
  const [queue, setQueue] = useState({});
  const [decisionHistory, setDecisionHistory] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [queueFilter, setQueueFilter] = useState('all');
  const [lastSyncedAt, setLastSyncedAt] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [matterState, setMatterState] = useState({
    assignedRole: 'paralegal',
    dueDate: '',
    workflowStatus: 'intake',
    completenessStatus: 'incomplete',
    completenessNotes: '',
    missingDocsRequested: '',
    supportingDocsInput: ''
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('Upload a contract to begin. I’ll check it against the selected playbook and show the exact text I find.');
  const [error, setError] = useState('');
  const [playbookOpen, setPlaybookOpen] = useState(false);

  const counts = useMemo(() => results.reduce((out, item) => ({ ...out, [item.status]: (out[item.status] || 0) + 1 }), {}), [results]);
  const active = results.find(item => item.clauseId === selected) || results[0];
  const membership = memberships.find(item => item.organization_id === activeOrgId) || memberships[0];
  const organizationId = membership?.organization_id;
  const effectiveRole = supabase ? roleNames[membership?.role] || '' : role;
  const effectiveRoleCode = supabase ? (membership?.role || '') : roleCodes[role];

  function addLocalAudit(actionType, fromStatus, toStatus, details = {}) {
    setAuditLogs(prev => [
      {
        id: `${Date.now()}-${Math.random()}`,
        review_id: savedReviewId || 'local',
        actor_role: effectiveRoleCode,
        action_type: actionType,
        from_status: fromStatus,
        to_status: toStatus,
        details,
        created_at: new Date().toISOString()
      },
      ...prev
    ]);
  }

  function hydrateQueueFromFindings(findings = []) {
    const actionLabels = { flagged: 'Flagged for lawyer review', business_review: 'Sent for business review', legal_review: 'Escalated to in-house counsel', wording_reviewed: 'Wording reviewed', approved: 'Final legal decision recorded', returned_for_changes: 'Returned for changes' };
    setQueue(prev => ({
      ...prev,
      ...Object.fromEntries(findings.map(f => [f.clause_id, {
        ...(prev[f.clause_id] || {}),
        findingId: f.id,
        note: f.reviewer_note || '',
        assignedRole: f.assigned_role || '',
        dueDate: f.finding_due_date || '',
        workflowStatus: f.workflow_status || 'pending',
        riskLevel: f.risk_level || '',
        recommendation: f.counsel_recommendation || '',
        counselExplanation: f.counsel_explanation || '',
        counselReviewedAt: f.counsel_reviewed_at || '',
        proposedLanguage: f.proposed_language || '',
        decision: f.final_legal_decision || '',
        finalDecisionNote: f.final_decision_note || '',
        approvedWording: f.approved_wording || '',
        finalDecidedAt: f.final_decided_at || '',
        followupRequest: f.followup_request || '',
        returnToRole: f.assigned_role === 'contract_manager' ? 'contract_manager' : 'contracts_counsel',
        action: actionLabels[f.workflow_status] || ''
      }]))
    }));
  }

  async function refreshTeamReviews() {
    if (!supabase || !organizationId) return;
    setSyncing(true);
    let { data, error: err } = await supabase.from('contract_reviews')
      .select('id,source_name,source_path,workflow_status,assigned_role,due_date,completeness_status,completeness_notes,missing_docs_requested,supporting_docs,created_at,clause_findings(id,clause_id,clause_name,finding_status,evidence,factual_note,playbook_expectation,reviewer_note,assigned_role,finding_due_date,workflow_status,risk_level,counsel_recommendation,counsel_explanation,counsel_reviewed_at,proposed_language,final_legal_decision,final_decision_note,approved_wording,final_decided_at,followup_request)')
      .eq('organization_id', organizationId).order('created_at', { ascending: false });
    if (err) {
      const fallback = await supabase.from('contract_reviews')
        .select('id,source_name,source_path,workflow_status,created_at,clause_findings(id,clause_id,clause_name,finding_status,evidence,factual_note,playbook_expectation,reviewer_note,assigned_role,workflow_status,final_legal_decision)')
        .eq('organization_id', organizationId).order('created_at', { ascending: false });
      data = fallback.data;
      err = fallback.error;
    }
    if (err) {
      setPersistenceMessage('Could not load organization reviews. Check the Supabase tables and access policies.');
    } else {
      const rows = data || [];
      setTeamReviews(rows);
      if (savedReviewId) {
        const currentReview = rows.find(r => r.id === savedReviewId);
        if (currentReview?.clause_findings) hydrateQueueFromFindings(currentReview.clause_findings);
      }
      setLastSyncedAt(new Date().toLocaleTimeString());
    }

    const { data: logs } = await supabase.from('review_audit_logs')
      .select('id,review_id,finding_id,actor_role,action_type,from_status,to_status,details,created_at')
      .eq('organization_id', organizationId).order('created_at', { ascending: false }).limit(30);
    if (logs) setAuditLogs(logs);

    const { data: hist } = await supabase.from('clause_decision_history')
      .select('id,review_id,finding_id,actor_role,decision,rationale,approved_wording,returned_to_role,followup_request,created_at')
      .eq('organization_id', organizationId).order('created_at', { ascending: false }).limit(50);
    if (hist) setDecisionHistory(hist);

    const { data: orgRules } = await supabase.from('organization_playbook_rules')
      .select('clause_id,clause_name,enabled,expected_summary,keywords,deviation_terms,deviation_reason,source_document,jurisdiction,effective_date,approved_by_name')
      .eq('organization_id', organizationId);
    if (orgRules?.length) {
      const byId = Object.fromEntries(orgRules.map(r => [r.clause_id, r]));
      setPlaybook(DEFAULT_PLAYBOOK.map(item => {
        const stored = byId[item.id];
        if (!stored) return item;
        return {
          ...item,
          enabled: stored.enabled,
          ruleSourceType: 'counsel_approved',
          sourceDocument: stored.source_document || '',
          jurisdiction: stored.jurisdiction || '',
          effectiveDate: stored.effective_date || '',
          approvedByReviewer: stored.approved_by_name || '',
          expectedSummary: stored.expected_summary || item.expectedSummary,
          keywords: Array.isArray(stored.keywords) && stored.keywords.length ? stored.keywords : item.keywords,
          deviationTerms: Array.isArray(stored.deviation_terms) ? stored.deviation_terms : item.deviationTerms,
          deviationReason: stored.deviation_reason || item.deviationReason
        };
      }));
    }
    setSyncing(false);
  }

  React.useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data, error: err }) => {
      if (err) {
        const formatted = formatAuthError(err, 'session');
        setAuthError(formatted.message);
      }
      const initialUser = data?.session?.user || null;
      setSession(data?.session || null);
      setUser(initialUser);
      if (initialUser && initialUser.id !== checkedUserIdRef.current) {
        setMembershipLoading(true);
      } else {
        setMembershipLoading(false);
      }
      setAuthLoading(false);
    }).catch((err) => {
      setAuthError(formatAuthError(err, 'session').message);
      setAuthLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      const nextUser = nextSession?.user || null;
      setSession(nextSession);
      setUser(nextUser);
      if (event === 'PASSWORD_RECOVERY') {
        setAuthMode('set-password');
        setShowAuthGate(true);
        setAuthError('');
        setAuthNotice('');
      } else if (event === 'SIGNED_OUT') {
        checkedUserIdRef.current = '';
        setMemberships([]);
        setActiveOrgId('');
        setMembershipCheckedUserId('');
        setMembershipError('');
        setMembershipLoading(false);
        setTeamReviews([]);
        setSavedReviewId('');
        setSavedSourcePath('');
        setSourceLink('');
        setAuthMode('sign-in');
        setShowAuthGate(false);
        setShowLanding(true);
      } else if (nextUser && nextUser.id !== checkedUserIdRef.current) {
        setMembershipLoading(true);
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  async function loadMemberships(targetUser = user) {
    if (!supabase || !targetUser) {
      checkedUserIdRef.current = '';
      setMemberships([]);
      setMembershipCheckedUserId('');
      setMembershipError('');
      setMembershipLoading(false);
      return;
    }
    setMembershipLoading(true);
    setMembershipError('');
    const { memberships: loaded, error: errMsg } = await loadUserMemberships(supabase, targetUser.id);
    checkedUserIdRef.current = targetUser.id;
    setMemberships(loaded);
    setMembershipCheckedUserId(targetUser.id);
    if (errMsg) {
      setMembershipError(errMsg);
    } else if (loaded[0]) {
      setActiveOrgId(loaded[0].organization_id);
      setRole(roleNames[loaded[0].role] || roles[0]);
    }
    setMembershipLoading(false);
  }

  React.useEffect(() => {
    if (!supabase) return;
    if (!user) {
      setMemberships([]);
      setMembershipCheckedUserId('');
      setMembershipError('');
      setMembershipLoading(false);
      return;
    }
    loadMemberships(user);
  }, [user?.id]);

  React.useEffect(() => {
    refreshTeamReviews();
    if (!supabase || !organizationId) return;
    const channel = supabase.channel(`org-sync-${organizationId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clause_findings', filter: `organization_id=eq.${organizationId}` }, () => { refreshTeamReviews(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'contract_reviews', filter: `organization_id=eq.${organizationId}` }, () => { refreshTeamReviews(); })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'clause_decision_history', filter: `organization_id=eq.${organizationId}` }, () => { refreshTeamReviews(); })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [organizationId, savedReviewId]);

  async function signIn(event) {
    event.preventDefault(); setAuthBusy(true); setAuthError(''); setAuthNotice(''); setNeedsEmailVerification(false);
    try {
      const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (err) {
        const formatted = formatAuthError(err, 'sign-in');
        setAuthError(formatted.message);
        setNeedsEmailVerification(formatted.needsEmailVerification);
      }
    } catch (err) {
      setAuthError(formatAuthError(err, 'sign-in').message);
    } finally { setAuthBusy(false); }
  }

  async function resendVerification() {
    if (!email.trim()) { setAuthError('Enter your email first to resend the verification link.'); return; }
    setAuthBusy(true); setAuthError(''); setAuthNotice('');
    try {
      const { error: err } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: { emailRedirectTo: getAppRedirectUrl(window.location.origin, window.location.pathname) }
      });
      if (err) setAuthError(formatAuthError(err, 'sign-up').message);
      else {
        setNeedsEmailVerification(false);
        setAuthNotice('A new verification email was sent. Open the newest link in your inbox before signing in.');
      }
    } catch (err) {
      setAuthError(formatAuthError(err, 'sign-up').message);
    } finally { setAuthBusy(false); }
  }

  async function signUp(event) {
    event.preventDefault(); setAuthBusy(true); setAuthError(''); setAuthNotice(''); setNeedsEmailVerification(false);
    try {
      const { data, error: err } = await supabase.auth.signUp({
        email: email.trim(), password,
        options: { emailRedirectTo: getAppRedirectUrl(window.location.origin, window.location.pathname) }
      });
      if (err) {
        setAuthError(formatAuthError(err, 'sign-up').message);
      } else if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setAuthError('An account with this email already exists. Sign in or use “Forgot password?” to reset your password.');
      } else if (data?.session) {
        setAuthMode('sign-in');
      } else {
        setAuthMode('signup-sent');
      }
    } catch (err) {
      setAuthError(formatAuthError(err, 'sign-up').message);
    } finally { setAuthBusy(false); }
  }

  async function sendPasswordReset() {
    if (!email.trim()) { setAuthError('Enter your organization email first, then choose “Forgot password?”.'); return; }
    setAuthBusy(true); setAuthError(''); setAuthNotice(''); setNeedsEmailVerification(false);
    try {
      const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: getAppRedirectUrl(window.location.origin, window.location.pathname)
      });
      if (err) setAuthError(formatAuthError(err, 'reset').message);
      else { setAuthMode('reset-sent'); setAuthError(''); }
    } catch (err) {
      setAuthError(formatAuthError(err, 'reset').message);
    } finally { setAuthBusy(false); }
  }

  async function saveNewPassword(event) {
    event.preventDefault(); setAuthBusy(true); setAuthError(''); setAuthNotice('');
    try {
      const { error: err } = await supabase.auth.updateUser({ password });
      if (err) setAuthError(formatAuthError(err, 'set-password').message);
      else {
        window.history.replaceState({}, document.title, window.location.pathname);
        setAuthMode('sign-in');
        setPassword('');
        setAuthNotice('Password saved.');
        if (user) await loadMemberships(user);
      }
    } catch (err) {
      setAuthError(formatAuthError(err, 'set-password').message);
    } finally { setAuthBusy(false); }
  }

  async function loadContract(file) {
    if (!file) return;
    setBusy(true); setError(''); setMessage(`Reading ${file.name} in this browser…`); setResults([]); setDoc(null); setSavedReviewId('');
    try {
      const parsed = await parseContractFile(file);
      setDoc(parsed); setMessage(`I read ${file.name}. When you’re ready, choose “Check contract” to compare it with your playbook.`);
    } catch (e) {
      setError(e.message || 'I could not read this file. Try a text-based PDF, DOCX, or TXT file.');
      setMessage('The document could not be checked. No findings were created.');
    } finally { setBusy(false); }
  }

  async function loadSample() {
    const data = new TextEncoder().encode(SAMPLE_CONTRACT_PAGES.map(page => page.text).join('\n\n'));
    const hash = await crypto.subtle.digest('SHA-256', data);
    const parsed = { fileName: SAMPLE_CONTRACT_NAME, fileSize: data.byteLength, fileType: 'FICTIONAL SAMPLE', sha256: [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join(''), originalFile: null, pages: SAMPLE_CONTRACT_PAGES, extractionReliable: true, pageMappingReliable: true };
    setDoc(parsed); setError(''); setResults([]); setSelected(''); setSavedReviewId(''); setMessage('Fictional sample ready. Choose “Check contract” to see how the review works.')
  }

  async function analyze(parsed = doc) {
    if (!parsed) return;
    const found = analyzeContractLocally(parsed, playbook);
    setResults(found); setSelected(found[0]?.clauseId || '');
    setMessage(`Check complete: ${found.length} selected clause types reviewed. Items that differ, were not located, or need a closer look are marked for human review.`);
  }

  async function saveReview() {
    if (!supabase || !user || !organizationId || !doc || !['paralegal','contract_manager'].includes(membership.role)) {
      setPersistenceMessage('Only a paralegal or contract manager can create a team review.'); return;
    }
    setPersistenceMessage('Saving the review record and extracted clause evidence to your organization…');
    const { data: review, error: reviewError } = await supabase.from('contract_reviews').insert({ organization_id: organizationId, created_by: user.id, source_name: doc.fileName, source_sha256: doc.sha256, page_count: doc.pages.length }).select('id').single();
    if (reviewError) { setPersistenceMessage('Could not save this review. Check the organization permissions.'); return; }
    const rows = results.map(item => ({ review_id: review.id, organization_id: organizationId, clause_id: item.clauseId, clause_name: item.clauseName, finding_status: item.status, evidence: item.evidence, factual_note: item.factualNote, playbook_expectation: item.expectedSummary, assigned_role: item.routedToQueue ? membership.role : null }));
    const { error: findingsError } = await supabase.from('clause_findings').insert(rows);
    if (findingsError) { setPersistenceMessage('Review record was created, but its findings could not be saved. Check RLS policies.'); return; }
    let storedOriginal = false;
    if (storeOriginal && doc.originalFile) {
      const safeName = doc.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `${organizationId}/${review.id}/${safeName}`;
      const { error: uploadError } = await supabase.storage.from('contract-originals').upload(path, doc.originalFile, { contentType: doc.originalFile.type || 'application/octet-stream', upsert: false });
      if (!uploadError) {
        const { error: pathError } = await supabase.from('contract_reviews').update({ source_path: path }).eq('id', review.id);
        if (!pathError) { setSavedSourcePath(path); storedOriginal = true; }
      }
    }
    setSavedReviewId(review.id); setPersistenceMessage(storedOriginal ? 'Saved to your organization. The original is in private organization storage for authorized reviewers.' : 'Saved exact quotes and findings to your organization. The original contract remains only in this browser.');
    await refreshTeamReviews();
  }

  async function queueAction(action) {
    if (!active) return;
    setPersistenceMessage('');
    setPersistenceError('');
    if (supabase && !savedReviewId) {
      setPersistenceError(
        can(effectiveRoleCode, 'uploadContract')
          ? 'Click “Save to organization” above first so your team can see and work on this contract.'
          : 'This contract is not saved to your organization yet. Open a shared contract from Review queue.'
      );
      return;
    }
    const currentRole = effectiveRole;
    if (!canRolePerformAction(roleCodes[currentRole], action)) {
      setPersistenceError('Your organization role does not have permission for this step.');
      return;
    }
    const itemState = queue[active.clauseId] || {};
    const selectedDecision = itemState.pendingDecision || 'approved';
    const isReopenDecision = selectedDecision === 'changes_required' || selectedDecision === 'needs_more_review';
    const map = {
      'Flagged for lawyer review': ['flagged', 'contracts_counsel', null],
      'Assigned to reviewer': [itemState.assignedRole === 'contracts_counsel' ? 'legal_review' : 'business_review', itemState.assignedRole || 'contracts_counsel', null],
      'Assigned to contracts counsel': ['legal_review', 'contracts_counsel', null],
      'Escalated to in-house counsel': ['wording_reviewed', 'in_house_counsel', null],
      'Wording reviewed': ['wording_reviewed', 'in_house_counsel', null],
      'Decision recorded by in-house counsel': [isReopenDecision ? 'returned_for_changes' : 'approved', isReopenDecision ? (itemState.returnToRole || 'contracts_counsel') : 'in_house_counsel', selectedDecision],
      'Returned for changes': ['returned_for_changes', itemState.returnToRole || 'contracts_counsel', 'changes_required']
    };
    const [status, assignedRoleCode, finalDecision] = map[action] || ['pending', null, null];
    const savedNote = itemState.note || '';
    const riskLevel = itemState.riskLevel || null;
    const recommendation = itemState.recommendation || null;
    const counselExplanation = itemState.counselExplanation || '';
    const proposedLanguage = itemState.proposedLanguage || '';
    const finalDecisionNote = itemState.finalDecisionNote || '';
    const approvedWording = itemState.approvedWording || '';
    const followupRequest = itemState.followupRequest || '';
    const findingDueDate = itemState.dueDate || null;

    if (supabase) {
      const { data: finding, error: findingError } = await supabase.from('clause_findings').select('id').eq('review_id', savedReviewId).eq('clause_id', active.clauseId).single();
      if (findingError || !finding?.id) {
        setPersistenceError('Could not locate this saved finding in your organization. Try refreshing.');
        return;
      }
      const update = { workflow_status: status, reviewer_note: savedNote, updated_by: user.id, updated_at: new Date().toISOString() };
      if (assignedRoleCode) update.assigned_role = assignedRoleCode;
      if (can(effectiveRoleCode, 'assignFinding')) {
        update.finding_due_date = findingDueDate;
      }
      if (can(effectiveRoleCode, 'editCounselFields')) {
        if (riskLevel) update.risk_level = riskLevel;
        if (recommendation) update.counsel_recommendation = recommendation;
        update.counsel_explanation = counselExplanation;
        update.proposed_language = proposedLanguage;
      }
      if (finalDecision) {
        update.final_legal_decision = finalDecision;
        update.final_decision_note = finalDecisionNote;
        update.approved_wording = approvedWording;
        update.followup_request = followupRequest;
      }
      let { error: saveError } = await supabase.from('clause_findings').update(update).eq('id', finding.id);
      if (saveError && /schema cache|column/i.test(saveError.message || '')) {
        // Fallback for databases where migration 003 has not been applied yet (002-compatible columns)
        const noteExtras = [
          savedNote,
          recommendation ? `Recommendation: ${COUNSEL_RECOMMENDATIONS[recommendation] || recommendation}` : '',
          counselExplanation ? `Explanation: ${counselExplanation}` : '',
          approvedWording ? `Approved wording: ${approvedWording}` : '',
          followupRequest ? `Follow-up: ${followupRequest}` : ''
        ].filter(Boolean).join('\n');
        const fallbackUpdate = {
          workflow_status: status,
          reviewer_note: noteExtras,
          updated_by: user.id,
          updated_at: new Date().toISOString()
        };
        if (assignedRoleCode) fallbackUpdate.assigned_role = assignedRoleCode;
        if (can(effectiveRoleCode, 'editCounselFields')) {
          if (riskLevel) fallbackUpdate.risk_level = riskLevel;
          fallbackUpdate.proposed_language = proposedLanguage;
        }
        if (finalDecision) {
          fallbackUpdate.final_legal_decision = finalDecision === 'needs_more_review' ? 'changes_required' : finalDecision;
          fallbackUpdate.final_decision_note = finalDecisionNote;
        }
        const retry = await supabase.from('clause_findings').update(fallbackUpdate).eq('id', finding.id);
        saveError = retry.error;
      }
      if (saveError) { setPersistenceError(`The action was not saved (${saveError.message}).`); return; }
      await refreshTeamReviews();
    } else {
      if (finalDecision) {
        const applied = applyDecisionWithHistory(effectiveRoleCode, { id: active.clauseId, workflow_status: status, assigned_role: assignedRoleCode }, decisionHistory, {
          decision: finalDecision,
          rationale: finalDecisionNote,
          approvedWording,
          returnToRole: itemState.returnToRole || 'contracts_counsel',
          followupRequest
        });
        setDecisionHistory(applied.history);
      }
      addLocalAudit(finalDecision ? 'final_decision' : 'status_changed', itemState.workflowStatus || null, status, { clause_name: active.clauseName, assigned_role: assignedRoleCode, risk_level: riskLevel, counsel_recommendation: recommendation, final_legal_decision: finalDecision });
    }
    setQueue(prev => ({
      ...prev,
      [active.clauseId]: {
        ...(prev[active.clauseId] || {}),
        workflowStatus: status,
        assignedRole: assignedRoleCode || prev[active.clauseId]?.assignedRole || '',
        decision: finalDecision || prev[active.clauseId]?.decision || '',
        finalDecidedAt: finalDecision ? new Date().toISOString() : prev[active.clauseId]?.finalDecidedAt || '',
        action,
        role: currentRole
      }
    }));
    setPersistenceMessage(supabase ? 'Saved and shared with your organization.' : 'This role action is a local preview; sign-in is needed to save it for a team.');
  }

  async function saveCompletenessCheck() {
    if (!can(effectiveRoleCode, 'runCompletenessCheck')) {
      setPersistenceMessage('Your role cannot update document completeness.');
      return;
    }
    const docsList = matterState.supportingDocsInput
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    if (supabase && savedReviewId) {
      const { error: err } = await supabase.from('contract_reviews').update({
        completeness_status: matterState.completenessStatus,
        completeness_notes: matterState.completenessNotes,
        supporting_docs: docsList,
        workflow_status: effectiveRoleCode === 'paralegal' ? 'paralegal_review' : matterState.workflowStatus
      }).eq('id', savedReviewId);
      if (err) { setPersistenceMessage(`Could not save completeness check (${err.message}).`); return; }
      await refreshTeamReviews();
    } else {
      addLocalAudit('completeness_updated', null, matterState.completenessStatus, { supporting_docs: docsList });
    }
    setPersistenceMessage(supabase && savedReviewId ? 'Completeness check saved.' : 'Completeness check recorded in this browser preview.');
  }

  async function saveMatterWorkflow() {
    if (!can(effectiveRoleCode, 'assignMatter')) {
      setPersistenceMessage('Only a contract manager can assign matters or set deadlines.');
      return;
    }
    if (!isValidMatterTransition(effectiveRoleCode, matterState.workflowStatus)) {
      setPersistenceMessage('That workflow status is not permitted for your role.');
      return;
    }
    if (supabase && savedReviewId) {
      const { error: err } = await supabase.from('contract_reviews').update({
        assigned_role: matterState.assignedRole,
        due_date: matterState.dueDate || null,
        workflow_status: matterState.workflowStatus,
        missing_docs_requested: matterState.missingDocsRequested
      }).eq('id', savedReviewId);
      if (err) { setPersistenceMessage(`Could not save matter routing (${err.message}).`); return; }
      await refreshTeamReviews();
    } else {
      addLocalAudit('matter_assigned', null, matterState.workflowStatus, { assigned_role: matterState.assignedRole, due_date: matterState.dueDate });
    }
    setPersistenceMessage(supabase && savedReviewId ? 'Matter routing and deadline saved.' : 'Matter routing updated in this browser preview.');
  }

  function openTeamReview(review, clause) {
    const mapped = (review.clause_findings || []).map(f => ({ clauseId: f.clause_id, clauseName: f.clause_name, status: f.finding_status, evidence: f.evidence || [], factualNote: f.factual_note, expectedSummary: f.playbook_expectation, routedToQueue: !['approved','closed'].includes(f.workflow_status) }));
    setSavedReviewId(review.id); setSavedSourcePath(review.source_path || ''); setDoc({ fileName: review.source_name, pages: [], pageMappingReliable: true });
    setResults(mapped); setSelected(clause?.clause_id || mapped[0]?.clauseId || '');
    setMatterState({
      assignedRole: review.assigned_role || 'paralegal',
      dueDate: review.due_date || '',
      workflowStatus: review.workflow_status || 'intake',
      completenessStatus: review.completeness_status || 'incomplete',
      completenessNotes: review.completeness_notes || '',
      missingDocsRequested: review.missing_docs_requested || '',
      supportingDocsInput: Array.isArray(review.supporting_docs) ? review.supporting_docs.join(', ') : ''
    });
    hydrateQueueFromFindings(review.clause_findings || []);
    setPersistenceMessage('');
    setPersistenceError('');
    setView('review');
  }

  function onPlaybookField(id, field, value) {
    const textFields = new Set(['expectedSummary', 'sourceDocument', 'jurisdiction', 'effectiveDate', 'approvedByReviewer']);
    setPlaybook(prev => prev.map(item => {
      if (item.id !== id) return item;
      const nextVal = field === 'enabled' ? value : textFields.has(field) ? value : value.split(',').map(part => part.trim()).filter(Boolean);
      const updated = { ...item, [field]: nextVal };
      if (updated.sourceDocument?.trim() && updated.approvedByReviewer?.trim()) {
        updated.ruleSourceType = 'counsel_approved';
      } else {
        updated.ruleSourceType = 'illustrative_sample';
      }
      return updated;
    }));
  }

  async function savePlaybookRules() {
    if (!supabase || !organizationId || !can(effectiveRoleCode, 'editCounselFields')) {
      setPersistenceMessage('Only Contracts Counsel or In-house Counsel can save counsel-approved organization playbook rules.');
      return;
    }
    const counselRules = playbook.filter(item => item.sourceDocument?.trim() && item.approvedByReviewer?.trim());
    if (!counselRules.length) {
      setPersistenceMessage('Add a Source document and Approved by reviewer on at least one rule before saving.');
      return;
    }
    const payload = counselRules.map(item => ({
      organization_id: organizationId,
      clause_id: item.id,
      clause_name: item.name,
      enabled: item.enabled,
      expected_summary: item.expectedSummary,
      keywords: item.keywords,
      deviation_terms: item.deviationTerms || [],
      deviation_reason: item.deviationReason || '',
      source_document: item.sourceDocument.trim(),
      jurisdiction: item.jurisdiction?.trim() || '',
      effective_date: item.effectiveDate || new Date().toISOString().slice(0, 10),
      approved_by_user_id: user.id,
      approved_by_name: item.approvedByReviewer.trim(),
      updated_at: new Date().toISOString()
    }));
    const { error: err } = await supabase.from('organization_playbook_rules').upsert(payload, { onConflict: 'organization_id,clause_id' });
    if (err) setPersistenceMessage(`Could not save playbook rules (${err.message}).`);
    else {
      setPersistenceMessage('Saved counsel-approved playbook rules for your organization.');
      await refreshTeamReviews();
    }
  }

  if (import.meta.env.PROD && !supabase) return <AccessGate title="Workspace setup required" message="This deployment is missing its Supabase sign-in settings. Contract access is disabled until the workspace administrator configures them."/>;
  if (supabase && authLoading) return <AccessGate title="Loading your workspace" message="Checking your organization access…"/>;
  if (supabase && authMode === 'signup-sent') return <AccessGate title="Check your email" message="Open the verification link in the newest email to finish creating your account. After verification, an organization administrator must assign your role before you can access contracts."><p className="auth-email">{email.trim()}</p><button className="text-button" onClick={() => { setAuthMode('sign-in'); setPassword(''); setAuthError(''); }}>Back to sign in</button></AccessGate>;
  if (supabase && authMode === 'set-password' && !user) return <AccessGate title="This link has expired" message="Open the newest invitation or password reset email on this device. You can also request a fresh password reset below."><form className="auth-form" onSubmit={event => { event.preventDefault(); sendPasswordReset(); }}><label>Organization email<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)}/></label>{authError && <div className="alert error">{authError}</div>}<button className="primary" disabled={authBusy}>{authBusy ? 'Sending…' : 'Send a new password link'}</button><button type="button" className="text-button" onClick={() => { setAuthMode('sign-in'); setAuthError(''); setAuthNotice(''); }}>Back to sign in</button></form></AccessGate>;
  if (supabase && authMode === 'reset-sent') return <AccessGate title="Check your email" message={`If ${email.trim()} has an account, Supabase will send a password reset link. Open the latest email on this device to continue.`}><button className="text-button" onClick={() => { setAuthMode('sign-in'); setAuthError(''); }}>Back to sign in</button></AccessGate>;
  if (supabase && authMode === 'set-password') return <AccessGate title="Set your password" message="Choose a password for your organization account. The link must be recent and opened on this device."><form className="auth-form" onSubmit={saveNewPassword}><label>New password<input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)}/></label>{authError && <div className="alert error">{authError}</div>}<button className="primary" disabled={authBusy}>{authBusy ? 'Saving…' : 'Save password'}</button></form></AccessGate>;
  if (supabase && authMode === 'sign-up' && !user) return <AccessGate title="Create your account" message="Use your organization email. Creating an account does not grant contract access; an administrator assigns your role."><form className="auth-form" onSubmit={signUp}><label>Email<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)}/></label><label>Password<input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)}/></label>{authError && <div className="alert error">{authError}</div>}<button className="primary" disabled={authBusy}>{authBusy ? 'Creating account…' : 'Create account'}</button><button type="button" className="text-button" onClick={() => { setAuthMode('sign-in'); setAuthError(''); setAuthNotice(''); }}>Back to sign in</button></form></AccessGate>;
  if (supabase && !user && !showAuthGate && showLanding) {
    return <LandingPage onReviewContract={() => setShowAuthGate(true)} onSignIn={() => setShowAuthGate(true)} isSignedIn={false} />;
  }
  if (supabase && !user) return <AccessGate title="Sign in to your workspace" message="Sign in with your organization email. Your role and contract access are assigned by an administrator."><form className="auth-form" onSubmit={signIn}><label>Email<input type="email" required autoComplete="username" value={email} onChange={e => setEmail(e.target.value)}/></label><label>Password<input type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)}/></label>{authNotice && <div className="alert success">{authNotice}</div>}{authError && <div className="alert error">{authError}</div>}{needsEmailVerification && <button type="button" className="text-button" disabled={authBusy} onClick={resendVerification}>Resend verification email</button>}<button className="primary" disabled={authBusy}>{authBusy ? 'Signing in…' : 'Sign in'}</button><button type="button" className="text-button" disabled={authBusy} onClick={sendPasswordReset}>Forgot password?</button><button type="button" className="text-button" disabled={authBusy} onClick={() => { setAuthMode('sign-up'); setAuthError(''); setAuthNotice(''); setNeedsEmailVerification(false); }}>Create an account</button><button type="button" className="text-button" onClick={() => { setShowAuthGate(false); setShowLanding(true); }}>← Back to overview</button></form></AccessGate>;
  if (supabase && user && (membershipLoading || membershipCheckedUserId !== user.id)) return <AccessGate title="Checking organization access" message="Looking up your assigned role…"/>;
  if (supabase && user && !membership) return <AccessGate title={membershipError ? 'Could not verify organization access' : 'No organization access yet'} message={membershipError ? 'Your sign-in worked, but the app could not complete the organization membership lookup due to a database, permission, or connection error. Try again or contact your workspace administrator.' : 'Your sign-in worked, but an organization role has not been assigned to this account yet. Contract access is blocked until an organization administrator assigns your role.'}><p className="auth-email">{user.email}</p>{membershipError && <div className="alert error">{membershipError}</div>}<button className="primary" disabled={membershipLoading || authBusy} onClick={() => loadMemberships(user)}>{membershipLoading ? 'Checking access…' : 'Check access again'}</button><button className="text-button" disabled={authBusy} onClick={() => supabase.auth.signOut()}>Sign out</button></AccessGate>;
  if (!supabase && showLanding) {
    return <LandingPage onReviewContract={() => setShowLanding(false)} onSignIn={() => setShowLanding(false)} isSignedIn={false} />;
  }

  return <div className="shell">
    <header className="appbar">
      <a className="brand" href="#review" onClick={() => setView('review')}><span className="brand-mark">C</span><span>Clause Finder<small>Contract review assistant</small></span></a>
      <nav aria-label="Main navigation">
        <button className={view === 'review' ? 'nav-link active' : 'nav-link'} onClick={() => setView('review')}>Review</button>
        <button className={view === 'queue' ? 'nav-link active' : 'nav-link'} onClick={() => setView('queue')}>Review queue <span className="nav-count">{supabase ? teamReviews.reduce((total, review) => total + (review.clause_findings || []).filter(item => item.assigned_role === membership?.role && !['approved','closed'].includes(item.workflow_status)).length, 0) : results.filter(r => r.routedToQueue).length}</span></button>
        <button className={view === 'playbook' ? 'nav-link active' : 'nav-link'} onClick={() => setView('playbook')}>Playbook</button>
      </nav>
      <div className="profile"><span className="online-dot"></span>{supabase ? <><span className="org-label">{memberships.length > 1 ? <select className="org-select" value={organizationId} onChange={e => { setActiveOrgId(e.target.value); setSavedReviewId(''); setDoc(null); setResults([]); setSelected(''); setPersistenceMessage(''); }} aria-label="Organization">{memberships.map(m => <option key={m.organization_id} value={m.organization_id}>{m.organizations?.name || 'Organization'}</option>)}</select> : (membership.organizations?.name || 'Organization')} · {effectiveRole}</span><button className="signout" onClick={() => supabase.auth.signOut()}>Sign out</button></> : <><label htmlFor="role-select">Demo role preview</label><select id="role-select" value={role} onChange={e => setRole(e.target.value)}>{roles.map(r => <option key={r}>{r}</option>)}</select></>}<span className="avatar">{effectiveRole[0]}</span></div>
    </header>

    {view === 'review' && <main className="page">
      <section className="page-heading"><div><div className="eyebrow">CONTRACT REVIEW WORKSPACE</div><h1>Review a contract</h1><p>Find key clauses, compare them with your playbook, and send uncertain items to the right reviewer.</p></div><div className="secure-note"><span>▣</span><span><strong>Private by default</strong><small>Files stay in this browser unless you choose private storage for team review.</small></span></div></section>

      <section className="intake card">
        <div className="section-top"><div><span className="step">01</span><div><h2>Start with a contract</h2><p>Choose a document, then tell me what to check.</p></div></div><button className="text-button" onClick={() => setPlaybookOpen(v => !v)}>{playbookOpen ? 'Hide playbook details' : 'Review playbook'}</button></div>
        <div className="chat-row"><div className="assistant-avatar">CF</div><div className="chat-message"><div className="chat-name">Clause Finder <span>assistant</span></div><p>{message}</p></div></div>
        <div className="intake-controls">
          {can(effectiveRoleCode, 'uploadContract') ? <>
            <label className="dropzone" htmlFor="contract-file"><span className="upload-icon">↑</span><span><strong>{doc ? 'Choose a different contract' : 'Choose a contract'}</strong><small>PDF, DOCX, or TXT · PDF gives exact page references</small></span><span className="choose-button">Browse files</span><input id="contract-file" type="file" accept=".pdf,.docx,.txt,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={e => loadContract(e.target.files?.[0])}/></label>
            <div className="intake-divider"><span>or</span></div>
            <button className="sample-button" onClick={loadSample} disabled={busy}><span>▤</span><span><strong>Try the fictional sample</strong><small>Practice without using a real contract</small></span><b>→</b></button>
          </> : <div className="alert">Contract upload and intake are restricted to <strong>Paralegal</strong> and <strong>Contract manager</strong> roles. Open an existing matter from <strong>Review queue</strong> to review findings.</div>}
        </div>
        {doc && <div className="document-chip"><span className="doc-icon">{doc.fileType === 'PDF' ? 'PDF' : doc.fileType === 'DOCX' ? 'DOCX' : 'TXT'}</span><span><strong>{doc.fileName}</strong><small>{doc.pages.length} pages · Original kept unchanged in memory · {doc.pageMappingReliable ? 'page references available' : 'page references estimated'}</small></span><button aria-label="Remove contract" onClick={() => { setDoc(null); setResults([]); setMessage('Upload a contract to begin. I’ll check it against the selected playbook and show the exact text I find.'); }}>×</button></div>}
        {error && <div className="alert error">{error}</div>}
        {playbookOpen && <div className="playbook-preview"><strong>Selected playbook includes {playbook.filter(c => c.enabled).length} clause types</strong><p>Clause presence is a text-finding result; differences are comparisons against these expectations. A qualified reviewer makes every legal decision.</p><button onClick={() => setView('playbook')}>Edit playbook →</button></div>}
        <div className="intake-footer"><span>✦&nbsp; {doc?.fileType === 'FICTIONAL SAMPLE' ? 'Fictional sample' : 'Local text extraction'} · No legal advice or contract rewrites</span><button className="primary" disabled={!doc || !doc.pages.length || busy} onClick={() => analyze()}>{busy ? 'Checking…' : 'Check contract'} <span>→</span></button></div>
      </section>

      {results.length > 0 && <>
        <div className="results-heading"><div><div className="eyebrow">02 · REVIEW FINDINGS</div><h2>Here’s what I found</h2><p>Select a row to inspect its source evidence and next step.</p></div><div className="result-count">{results.length} clause types checked</div></div>
        {doc?.fileType === 'FICTIONAL SAMPLE' && <div className="alert" style={{ marginLeft: 0, marginBottom: 14, background: '#fdf4e3', color: '#6b4210', border: '1px solid #ead3aa' }}><strong>Sample — for demonstration only:</strong> This fictional Sample Services Agreement and its illustrative findings are for walkthroughs only, not real legal advice or a counsel-approved position.</div>}
        {supabase && !savedReviewId && can(effectiveRoleCode, 'uploadContract') && <div className="save-review-banner"><span><strong>Share this review with your organization</strong><small>Saves the contract name, exact clause excerpts, and findings. Original stays in this browser unless you select private storage.</small><label className="store-original"><input type="checkbox" checked={storeOriginal} onChange={e => setStoreOriginal(e.target.checked)} disabled={!doc?.originalFile}/><span>Also store the original in the organization’s private contract folder for authorized reviewers.</span></label></span><button className="primary" onClick={saveReview}>Save to organization</button></div>}
        {can(effectiveRoleCode, 'runCompletenessCheck') && <section className="role-panel" aria-label="Document completeness check">
          <h3>Required-document &amp; completeness check</h3>
          <div className="role-grid">
            <label>Completeness status
              <select value={matterState.completenessStatus} onChange={e => setMatterState(prev => ({ ...prev, completenessStatus: e.target.value }))}>
                <option value="incomplete">Incomplete</option>
                <option value="missing_docs">Missing supporting docs</option>
                <option value="complete">Complete</option>
              </select>
            </label>
            <label>Supporting documents (comma-separated)
              <input type="text" placeholder="e.g. Order Form, DPA, Security Exhibit" value={matterState.supportingDocsInput} onChange={e => setMatterState(prev => ({ ...prev, supportingDocsInput: e.target.value }))}/>
            </label>
          </div>
          <textarea rows={2} placeholder="Note missing schedules, unreadable pages, or intake questions…" value={matterState.completenessNotes} onChange={e => setMatterState(prev => ({ ...prev, completenessNotes: e.target.value }))}/>
          <div className="action-buttons" style={{ marginTop: 10 }}><button onClick={saveCompletenessCheck}>Save completeness check</button></div>
        </section>}
        {can(effectiveRoleCode, 'assignMatter') && <section className="role-panel" aria-label="Matter routing and deadlines">
          <h3>Matter routing, owner &amp; deadlines</h3>
          <div className="role-grid">
            <label>Assigned role
              <select value={matterState.assignedRole} onChange={e => setMatterState(prev => ({ ...prev, assignedRole: e.target.value }))}>
                {Object.entries(roleCodes).map(([label, code]) => <option key={code} value={code}>{label}</option>)}
              </select>
            </label>
            <label>Target deadline
              <input type="date" value={matterState.dueDate} onChange={e => setMatterState(prev => ({ ...prev, dueDate: e.target.value }))}/>
            </label>
            <label>Workflow status
              <select value={matterState.workflowStatus} onChange={e => setMatterState(prev => ({ ...prev, workflowStatus: e.target.value }))}>
                <option value="intake">Intake</option>
                <option value="paralegal_review">Paralegal review</option>
                <option value="business_review">Business review</option>
                <option value="legal_review">Legal review</option>
              </select>
            </label>
            <label>Request missing documents
              <input type="text" placeholder="e.g. Signed SOW or Insurance Certificate" value={matterState.missingDocsRequested} onChange={e => setMatterState(prev => ({ ...prev, missingDocsRequested: e.target.value }))}/>
            </label>
          </div>
          <div className="action-buttons" style={{ marginTop: 10 }}><button onClick={saveMatterWorkflow}>Save matter routing</button></div>
        </section>}
        <section className="split-view">
          <div className="findings card"><div className="findings-top"><div><h3>Clause findings</h3><span>{results.length} items from your playbook</span></div><button className="icon-button" aria-label="Refresh analysis" title="Check again" onClick={() => analyze()}>↻</button></div>
            <div className="summary-pills"><span className="pill good">{counts.Found || 0} matches</span><span className="pill caution">{counts.Deviation || 0} differ</span><span className="pill missing">{counts.Missing || 0} not located</span><span className="pill review">{counts['Needs review'] || 0} review</span></div>
            <div className="finding-list">{results.map(item => <button key={item.clauseId} className={`finding ${item.clauseId === (active?.clauseId) ? 'selected' : ''}`} onClick={() => { setSelected(item.clauseId); setPersistenceMessage(''); setPersistenceError(''); }}><span className="finding-status" data-tone={badge[item.status]}></span><span className="finding-copy"><strong>{item.clauseName}</strong><small>{item.evidence.length ? `Page ${item.evidence.map(e => e.page).join(', ')}` : 'No source excerpt located'}</small></span><span className={`badge ${badge[item.status]}`}>{labels[item.status]}</span><span className="chevron">›</span></button>)}</div>
          </div>
          <aside className="detail card" aria-live="polite">{active ? <>
            <div className="detail-title"><div><div className="eyebrow">SELECTED FINDING</div><h3>{active.clauseName}</h3></div><span className={`badge ${badge[active.status]}`}>{labels[active.status]}</span></div>
            {(() => {
              const q = queue[active.clauseId] || {};
              const stage = getFindingStage(q.workflowStatus, q.decision);
              const itemHistory = decisionHistory.filter(h => (q.findingId && h.finding_id === q.findingId) || h.finding_id === active.clauseId);
              return <>
                <div className="stage-bar" aria-label="Workflow status">
                  {['Flagged', 'Counsel Review', 'In-house Decision', stage.step === 4 ? stage.label : 'Final Outcome'].map((label, idx) => (
                    <span key={label} className={`stage-chip ${stage.step >= idx + 1 ? 'active' : ''}`}>{label}</span>
                  ))}
                  {q.assignedRole && <span className="stage-chip">Owner: {roleNames[q.assignedRole] || q.assignedRole}</span>}
                  {q.dueDate && <span className="stage-chip">Due: {q.dueDate}</span>}
                </div>
                {q.decision && <div className={`decision-callout ${q.decision === 'approved' ? '' : 'changes'}`}>
                  <h4>{supabase ? `In-house counsel final decision: ${FINAL_DECISIONS[q.decision] || q.decision}` : `Example decision (demo only — not a real legal conclusion): ${FINAL_DECISIONS[q.decision] || q.decision}`}</h4>
                  {q.finalDecidedAt && <div className="muted" style={{ marginBottom: 6 }}>Recorded {new Date(q.finalDecidedAt).toLocaleString()}</div>}
                  {q.finalDecisionNote && <p style={{ margin: '4px 0' }}><strong>Rationale:</strong> {q.finalDecisionNote}</p>}
                  {q.approvedWording && <p style={{ margin: '4px 0' }}><strong>Approved / replacement wording:</strong> {q.approvedWording}</p>}
                  {q.followupRequest && <p style={{ margin: '4px 0' }}><strong>Follow-up requested:</strong> {q.followupRequest}</p>}
                </div>}
              </>;
            })()}
            <p className="plain-status">{active.status === 'Found' ? 'AI / local extraction located related wording. Please confirm the full clause in context.' : active.status === 'Deviation' ? 'AI / local extraction flagged wording that differs from your playbook. This is review assistance, not a legal judgment.' : active.status === 'Missing' ? 'No matching text was located. It may use different wording, so have a reviewer verify.' : 'The text or page reference is uncertain. A reviewer should check the original document.'}</p>
            <div className="evidence-block"><div className="block-label">AI / EXTRACTION ASSISTANCE · SOURCE EVIDENCE <span>{active.evidence.length ? 'Exact text from the document' : 'No quote found'}</span></div>{active.evidence.length ? active.evidence.map((evidence, index) => <blockquote key={index}><span className="page-label">{evidence.estimatedPage ? `Approx. page ${evidence.page}` : `Page ${evidence.page}`}</span><p>{evidence.quote}</p></blockquote>) : <div className="empty-evidence">There is no excerpt to verify for this item. Please inspect the contract directly.</div>}</div>
            {savedSourcePath && (sourceLink ? <a className="source-link-button" href={sourceLink} target="_blank" rel="noreferrer">Open private source file ↗</a> : <button className="source-link-button" onClick={async () => { const { data } = await supabase.storage.from('contract-originals').createSignedUrl(savedSourcePath, 60); setSourceLink(data?.signedUrl || ''); }}>Create secure source link</button>)}
            <div className="comparison"><div className="block-label">PLAYBOOK POSITION · {active.positionSource || 'Illustrative sample position'}</div><p>{active.expectedSummary}</p><div className="block-label why-label">WHY IT WAS FLAGGED (ASSISTANCE ONLY)</div><p>{active.factualNote}</p></div>
            {effectiveRoleCode !== 'contracts_counsel' && (queue[active.clauseId]?.recommendation || queue[active.clauseId]?.riskLevel || queue[active.clauseId]?.proposedLanguage) && <div className="comparison" style={{ marginTop: 10 }}>
              <div className="block-label">CONTRACTS COUNSEL RECOMMENDATION</div>
              <p>{queue[active.clauseId]?.recommendation ? `${COUNSEL_RECOMMENDATIONS[queue[active.clauseId].recommendation] || queue[active.clauseId].recommendation}` : ''}{queue[active.clauseId]?.riskLevel ? ` · ${queue[active.clauseId].riskLevel} risk` : ''}</p>
              {queue[active.clauseId]?.counselExplanation && <p>{queue[active.clauseId].counselExplanation}</p>}
              {queue[active.clauseId]?.proposedLanguage && <p><strong>Proposed wording:</strong> {queue[active.clauseId].proposedLanguage}</p>}
            </div>}
            <div className="review-actions"><div className="review-role"><span className="avatar small">{effectiveRole[0]}</span><span><strong>{effectiveRole}</strong><small>{roleInfo[effectiveRole]}</small></span></div><label className="field-label" htmlFor="review-note">Factual / reviewer note</label><textarea id="review-note" placeholder="e.g. Section 6 caps liability at 3 months of fees paid instead of 12 months." value={queue[active.clauseId]?.note || ''} onChange={e => setQueue(prev => ({ ...prev, [active.clauseId]: { ...(prev[active.clauseId] || {}), note: e.target.value } }))}/>
              {can(effectiveRoleCode, 'assignFinding') && <div className="role-grid">
                <label>Assign finding to
                  <select value={queue[active.clauseId]?.assignedRole || 'contracts_counsel'} onChange={e => setQueue(prev => ({ ...prev, [active.clauseId]: { ...(prev[active.clauseId] || {}), assignedRole: e.target.value } }))}>
                    {Object.entries(roleCodes).map(([label, code]) => <option key={code} value={code}>{label}</option>)}
                  </select>
                </label>
                <label>Finding due date
                  <input type="date" value={queue[active.clauseId]?.dueDate || ''} onChange={e => setQueue(prev => ({ ...prev, [active.clauseId]: { ...(prev[active.clauseId] || {}), dueDate: e.target.value } }))}/>
                </label>
              </div>}
              {effectiveRoleCode === 'contracts_counsel' && <>
                <div className="role-grid">
                  <label>Risk assessment
                    <select id="risk-level" value={queue[active.clauseId]?.riskLevel || ''} onChange={e => setQueue(prev => ({ ...prev, [active.clauseId]: { ...(prev[active.clauseId] || {}), riskLevel: e.target.value } }))}>
                      <option value="">Not assessed</option><option value="low">Low risk</option><option value="medium">Medium risk</option><option value="high">High risk</option>
                    </select>
                  </label>
                  <label>Counsel recommendation
                    <select value={queue[active.clauseId]?.recommendation || ''} onChange={e => setQueue(prev => ({ ...prev, [active.clauseId]: { ...(prev[active.clauseId] || {}), recommendation: e.target.value } }))}>
                      <option value="">Select recommendation</option>
                      {Object.entries(COUNSEL_RECOMMENDATIONS).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
                    </select>
                  </label>
                </div>
                <label className="field-label" htmlFor="counsel-explanation">Counsel explanation</label>
                <textarea id="counsel-explanation" placeholder="Explain the legal risk and recommendation…" value={queue[active.clauseId]?.counselExplanation || ''} onChange={e => setQueue(prev => ({ ...prev, [active.clauseId]: { ...(prev[active.clauseId] || {}), counselExplanation: e.target.value } }))}/>
                <label className="field-label" htmlFor="proposed-lang">Suggested / additional wording (for human review — never auto-applied)</label>
                <textarea id="proposed-lang" placeholder="Draft revised or additional wording…" value={queue[active.clauseId]?.proposedLanguage || ''} onChange={e => setQueue(prev => ({ ...prev, [active.clauseId]: { ...(prev[active.clauseId] || {}), proposedLanguage: e.target.value } }))}/>
              </>}
              {can(effectiveRoleCode, 'recordFinalLegalDecision') && <>
                <div className="role-grid">
                  <label>In-house final decision
                    <select value={queue[active.clauseId]?.pendingDecision || queue[active.clauseId]?.decision || 'approved'} onChange={e => setQueue(prev => ({ ...prev, [active.clauseId]: { ...(prev[active.clauseId] || {}), pendingDecision: e.target.value } }))}>
                      <option value="approved">Approved as written</option>
                      <option value="changes_required">Changes required</option>
                      <option value="needs_more_review">Needs more review</option>
                    </select>
                  </label>
                  {['changes_required', 'needs_more_review'].includes(queue[active.clauseId]?.pendingDecision || 'approved') && <label>Return to
                    <select value={queue[active.clauseId]?.returnToRole || 'contracts_counsel'} onChange={e => setQueue(prev => ({ ...prev, [active.clauseId]: { ...(prev[active.clauseId] || {}), returnToRole: e.target.value } }))}>
                      <option value="contracts_counsel">Contracts counsel</option>
                      <option value="contract_manager">Contract manager</option>
                    </select>
                  </label>}
                </div>
                <label className="field-label" htmlFor="decision-note">Decision rationale</label>
                <textarea id="decision-note" placeholder="Record the rationale for this final legal decision…" value={queue[active.clauseId]?.finalDecisionNote || ''} onChange={e => setQueue(prev => ({ ...prev, [active.clauseId]: { ...(prev[active.clauseId] || {}), finalDecisionNote: e.target.value } }))}/>
                <label className="field-label" htmlFor="approved-wording">Approved / replacement wording (where applicable)</label>
                <textarea id="approved-wording" placeholder="Record approved or replacement contract wording…" value={queue[active.clauseId]?.approvedWording || ''} onChange={e => setQueue(prev => ({ ...prev, [active.clauseId]: { ...(prev[active.clauseId] || {}), approvedWording: e.target.value } }))}/>
                {['changes_required', 'needs_more_review'].includes(queue[active.clauseId]?.pendingDecision || 'approved') && <>
                  <label className="field-label" htmlFor="followup-request">Follow-up request for reviewer</label>
                  <textarea id="followup-request" placeholder="Describe the follow-up needed…" value={queue[active.clauseId]?.followupRequest || ''} onChange={e => setQueue(prev => ({ ...prev, [active.clauseId]: { ...(prev[active.clauseId] || {}), followupRequest: e.target.value } }))}/>
                </>}
              </>}
              <div className="action-buttons">
                {effectiveRoleCode === 'paralegal' ? <button disabled={Boolean(supabase && !savedReviewId)} onClick={() => queueAction('Flagged for lawyer review')}>Flag for review</button>
                  : effectiveRoleCode === 'contract_manager' ? <><button disabled={Boolean(supabase && !savedReviewId)} onClick={() => queueAction('Assigned to reviewer')}>Assign reviewer</button><button className="subtle-button" disabled={Boolean(supabase && !savedReviewId)} onClick={() => queueAction('Assigned to contracts counsel')}>Route to contracts counsel</button></>
                  : effectiveRoleCode === 'contracts_counsel' ? <><button className="primary" disabled={Boolean(supabase && !savedReviewId)} onClick={() => queueAction('Escalated to in-house counsel')}>Send to in-house counsel</button><button className="subtle-button" disabled={Boolean(supabase && !savedReviewId)} onClick={() => queueAction('Wording reviewed')}>Mark wording reviewed</button></>
                  : <><button className="primary" disabled={Boolean(supabase && !savedReviewId)} onClick={() => queueAction('Decision recorded by in-house counsel')}>Record final decision</button><button className="subtle-button" disabled={Boolean(supabase && !savedReviewId)} onClick={() => queueAction('Returned for changes')}>Return for changes</button></>}
              </div>
              {supabase && !savedReviewId && <div className="alert error" style={{ marginLeft: 0 }}>{can(effectiveRoleCode, 'uploadContract') ? 'Step required: click “Save to organization” above before flagging or routing findings.' : 'Open a saved contract from Review queue to record counsel actions.'}</div>}
              {queue[active.clauseId]?.action && <div className="alert success">{queue[active.clauseId].action} · {supabase ? 'shared with your organization' : 'saved in this browser session'}.</div>}
              {persistenceError && <div className="alert error" style={{ marginLeft: 0 }}>{persistenceError}</div>}
              {persistenceMessage && <div className="alert success">{persistenceMessage}</div>}
              {(() => {
                const q = queue[active.clauseId] || {};
                const itemHistory = decisionHistory.filter(h => (q.findingId && h.finding_id === q.findingId) || h.finding_id === active.clauseId);
                return itemHistory.length > 0 && <div className="evidence-block"><div className="block-label">DECISION HISTORY (APPEND-ONLY)</div><div className="audit-list">{itemHistory.map(h => <div className="audit-item" key={h.id}><strong>{FINAL_DECISIONS[h.decision] || h.decision} · {roleNames[h.actor_role] || h.actor_role}</strong><span>{h.rationale ? `${h.rationale} · ` : ''}{h.returned_to_role ? `Returned to ${roleNames[h.returned_to_role] || h.returned_to_role} · ` : ''}{new Date(h.created_at).toLocaleString()}</span></div>)}</div></div>;
              })()}
              <div className="evidence-block"><div className="block-label">AUDIT TRAIL</div>{auditLogs.length ? <div className="audit-list">{auditLogs.slice(0, 8).map(log => <div className="audit-item" key={log.id}><strong>{log.action_type.replace(/_/g, ' ')} · {roleNames[log.actor_role] || log.actor_role}</strong><span>{log.from_status ? `${log.from_status} → ` : ''}{log.to_status || ''} · {new Date(log.created_at).toLocaleString()}</span></div>)}</div> : <p className="muted">No audit events recorded yet.</p>}</div>
              <p className="human-review">AI/local extraction is review assistance only. Only in-house counsel may record final legal approval.</p>
            </div>
          </> : <div className="empty-detail"><span>✦</span><h3>Select a finding</h3><p>Source quotes, page references, and reviewer actions will appear here.</p></div>}</aside>
        </section>
        <div className="footer-disclaimer">Review assistance only · Text can be missed or misclassified · Original contracts remain untouched · Human review required {supabase ? '· Organization login active' : '· Role preview is not secure sign-in'}</div>
      </>}
    </main>}

    {view === 'queue' && <main className="page simple-page"><div className="eyebrow">SHARED WORKFLOW · {effectiveRole.toUpperCase()}</div><h1>Review queue &amp; shared decisions</h1><p className="intro">{roleInfo[effectiveRole]}</p>
      {supabase && <div className="queue-filters">
        <button className={queueFilter === 'all' ? 'primary' : 'subtle-button'} onClick={() => setQueueFilter('all')}>All organization findings</button>
        <button className={queueFilter === 'mine' ? 'primary' : 'subtle-button'} onClick={() => setQueueFilter('mine')}>Assigned to {effectiveRole}</button>
        <button className="subtle-button" disabled={syncing} onClick={() => refreshTeamReviews()}>{syncing ? 'Refreshing…' : 'Refresh'}{lastSyncedAt ? ` (${lastSyncedAt})` : ''}</button>
      </div>}
      {supabase && <section className="card" style={{ marginBottom: 18 }}><h3>{effectiveRole === 'In-house counsel' ? 'Escalated matters & organization risks' : effectiveRole === 'Contract manager' ? 'All organization matters' : 'Organization matters'}</h3>{getRoleDashboardItems(effectiveRoleCode, teamReviews).length ? getRoleDashboardItems(effectiveRoleCode, teamReviews).map(review => <button className="matter-card" key={review.id} onClick={() => openTeamReview(review, review.clause_findings?.[0])}><span><strong>{review.source_name}</strong><small>Status: {review.workflow_status}{review.due_date ? ` · Due ${review.due_date}` : ''}{review.missing_docs_requested ? ` · Missing: ${review.missing_docs_requested}` : ''}</small></span><span className="risk-pill">{roleNames[review.assigned_role] || review.completeness_status || 'Active'}</span></button>) : <p className="muted">No organization matters match this role view yet.</p>}</section>}
      <section className="card queue-view"><h3>{queueFilter === 'mine' ? `Assigned to ${effectiveRole}` : 'Shared organization clause findings'}</h3>{supabase ? teamReviews.flatMap(review => (review.clause_findings || []).filter(item => queueFilter === 'all' || (item.assigned_role === membership.role && !['approved','closed'].includes(item.workflow_status))).map(item => <button className="queue-item" key={item.id} onClick={() => openTeamReview(review,item)}><span className={`badge ${badge[item.finding_status]}`}>{labels[item.finding_status]}</span><strong>{item.clause_name}</strong><span>{review.source_name} · {getFindingStage(item.workflow_status, item.final_legal_decision).label}{item.assigned_role ? ` · ${roleNames[item.assigned_role] || item.assigned_role}` : ''}</span>{item.final_legal_decision && <span className="risk-pill low">{FINAL_DECISIONS[item.final_legal_decision] || item.final_legal_decision}</span>}{item.risk_level && <span className={`risk-pill ${item.risk_level}`}>{item.risk_level} risk</span>}<span>Page {(item.evidence || []).map(e => e.page).join(', ') || '—'} →</span></button>)) : results.filter(item => item.routedToQueue).map(item => <button className="queue-item" key={item.clauseId} onClick={() => { setSelected(item.clauseId); setView('review'); }}><span className={`badge ${badge[item.status]}`}>{labels[item.status]}</span><strong>{item.clauseName}</strong><span>{queue[item.clauseId]?.decision ? (FINAL_DECISIONS[queue[item.clauseId]?.decision] || queue[item.clauseId].decision) : (queue[item.clauseId]?.action || 'Awaiting reviewer')}</span><span>Page {item.evidence.map(e => e.page).join(', ') || '—'} →</span></button>)}{(supabase ? teamReviews.every(review => !(review.clause_findings || []).some(item => queueFilter === 'all' || (item.assigned_role === membership.role && !['approved','closed'].includes(item.workflow_status)))) : !results.some(item => item.routedToQueue)) && <div className="empty-detail"><h3>No findings in this view</h3><p>Items flagged or saved for your organization will appear here.</p>{can(effectiveRoleCode, 'uploadContract') && <button className="primary" onClick={() => setView('review')}>Go to contract review</button>}</div>}</section>
      <section className="card" style={{ marginTop: 18 }}><h3>Recent audit trail</h3>{auditLogs.length ? <div className="audit-list">{auditLogs.map(log => <div className="audit-item" key={log.id}><strong>{log.action_type.replace(/_/g, ' ')} · {roleNames[log.actor_role] || log.actor_role}</strong><span>{log.from_status ? `${log.from_status} → ` : ''}{log.to_status || ''} · {new Date(log.created_at).toLocaleString()}</span></div>)}</div> : <p className="muted">No audit events recorded yet.</p>}</section>
    </main>}

    {view === 'playbook' && <main className="page simple-page"><div className="eyebrow">ORGANIZATION STANDARD</div><h1>Playbook</h1><p className="intro">Choose clause types and describe your organization’s expected wording. Rules without counsel approval metadata are labeled <strong>Illustrative sample position</strong>. AI may compare clauses to stored rules, but cannot create authoritative playbook rules itself.</p>
      {persistenceMessage && <div className="alert success" style={{ marginBottom: 14 }}>{persistenceMessage}</div>}
      <div className="playbook-list">{playbook.map(item => <section className="card playbook-card" key={item.id}>
        <div className="detail-title" style={{ marginBottom: 8 }}>
          <label className="playbook-title" style={{ marginBottom: 0 }}><input type="checkbox" checked={item.enabled} onChange={e => onPlaybookField(item.id, 'enabled', e.target.checked)}/><strong>{item.name}</strong></label>
          <span className={`risk-pill ${item.ruleSourceType === 'counsel_approved' ? 'low' : ''}`}>{item.ruleSourceType === 'counsel_approved' ? 'Counsel-approved rule' : 'Illustrative sample position'}</span>
        </div>
        <label className="field-label">What should the reviewer look for?</label><textarea value={item.expectedSummary} onChange={e => onPlaybookField(item.id, 'expectedSummary', e.target.value)}/>
        <label className="field-label">Search phrases (separated by commas)</label><textarea value={item.keywords.join(', ')} onChange={e => onPlaybookField(item.id, 'keywords', e.target.value)}/>
        <div className="role-grid">
          <label>Source document<input type="text" placeholder="e.g. Commercial Playbook v2.1" disabled={supabase && !can(effectiveRoleCode, 'editCounselFields')} value={item.sourceDocument || ''} onChange={e => onPlaybookField(item.id, 'sourceDocument', e.target.value)}/></label>
          <label>Jurisdiction<input type="text" placeholder="e.g. Delaware / US" disabled={supabase && !can(effectiveRoleCode, 'editCounselFields')} value={item.jurisdiction || ''} onChange={e => onPlaybookField(item.id, 'jurisdiction', e.target.value)}/></label>
          <label>Effective date<input type="date" disabled={supabase && !can(effectiveRoleCode, 'editCounselFields')} value={item.effectiveDate || ''} onChange={e => onPlaybookField(item.id, 'effectiveDate', e.target.value)}/></label>
          <label>Approved by reviewer<input type="text" placeholder="Counsel name" disabled={supabase && !can(effectiveRoleCode, 'editCounselFields')} value={item.approvedByReviewer || ''} onChange={e => onPlaybookField(item.id, 'approvedByReviewer', e.target.value)}/></label>
        </div>
      </section>)}</div>
      <div className="playbook-bottom"><span>Only counsel roles may save authoritative organization playbook rules.</span><div className="action-buttons" style={{ marginTop: 0 }}>{supabase && can(effectiveRoleCode, 'editCounselFields') && <button className="subtle-button" onClick={savePlaybookRules}>Save counsel-approved rules</button>}<button className="primary" disabled={!doc?.pages?.length} onClick={() => { setView('review'); if (doc?.pages?.length) analyze(); }}>Save and check contract</button></div></div>
    </main>}
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
