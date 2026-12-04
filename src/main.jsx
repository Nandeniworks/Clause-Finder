import React, { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import './styles.css';
import { DEFAULT_PLAYBOOK, SAMPLE_CONTRACT_NAME, SAMPLE_CONTRACT_PAGES } from './sampleData.js';
import { parseContractFile } from './parser.js';
import { analyzeContractLocally, mergeVerifiedCloudEvidence, validateCloudEvidence } from './analyzer.js';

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
const cloudEnabled = import.meta.env.DEV || (import.meta.env.VITE_ENABLE_CLOUD_AI === 'true' && Boolean(supabase));
const roleCodes = { Paralegal: 'paralegal', 'Contract manager': 'contract_manager', 'Contracts counsel': 'contracts_counsel', 'In-house counsel': 'in_house_counsel' };
const roleNames = Object.fromEntries(Object.entries(roleCodes).map(([name, code]) => [code, name]));

function AccessGate({ title, message, children }) {
  return <main className="auth-page"><section className="auth-card"><span className="brand-mark">C</span><h1>{title}</h1><p>{message}</p>{children}</section></main>;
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
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [savedReviewId, setSavedReviewId] = useState('');
  const [storeOriginal, setStoreOriginal] = useState(false);
  const [savedSourcePath, setSavedSourcePath] = useState('');
  const [sourceLink, setSourceLink] = useState('');
  const [persistenceMessage, setPersistenceMessage] = useState('');
  const [queue, setQueue] = useState({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('Upload a contract to begin. I’ll check it against the selected playbook and show the exact text I find.');
  const [error, setError] = useState('');
  const [cloudConsent, setCloudConsent] = useState(false);
  const [useAI, setUseAI] = useState(false);
  const [playbookOpen, setPlaybookOpen] = useState(false);

  const counts = useMemo(() => results.reduce((out, item) => ({ ...out, [item.status]: (out[item.status] || 0) + 1 }), {}), [results]);
  const active = results.find(item => item.clauseId === selected) || results[0];
  const membership = memberships.find(item => item.organization_id === activeOrgId) || memberships[0];
  const organizationId = membership?.organization_id;
  const effectiveRole = supabase ? roleNames[membership?.role] || '' : role;

  async function refreshTeamReviews() {
    if (!supabase || !organizationId) return;
    const { data, error: err } = await supabase.from('contract_reviews')
      .select('id,source_name,source_path,workflow_status,created_at,clause_findings(id,clause_id,clause_name,finding_status,evidence,factual_note,playbook_expectation,reviewer_note,assigned_role,workflow_status,final_legal_decision)')
      .eq('organization_id', organizationId).order('created_at', { ascending: false });
    if (err) setPersistenceMessage('Could not load organization reviews. Check the Supabase tables and access policies.');
    else setTeamReviews(data || []);
  }

  React.useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setUser(data.session?.user || null); setAuthLoading(false); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => { setSession(nextSession); setUser(nextSession?.user || null); });
    return () => subscription.unsubscribe();
  }, []);

  React.useEffect(() => {
    if (!supabase || !user) { setMemberships([]); return; }
    supabase.from('organization_memberships').select('organization_id,role,organizations(name)').eq('user_id', user.id)
      .then(({ data, error: err }) => { if (err) setAuthError('Could not load your organization access. Check the Supabase setup.'); else { setMemberships(data || []); if (data?.[0]) { setActiveOrgId(data[0].organization_id); if (data[0].role) setRole(roleNames[data[0].role] || roles[0]); } } });
  }, [user]);

  React.useEffect(() => { refreshTeamReviews(); }, [organizationId]);

  async function signIn(event) {
    event.preventDefault(); setAuthBusy(true); setAuthError('');
    const { error: err } = await supabase.auth.signInWithPassword({ email, password });
    if (err) setAuthError('Sign-in failed. Check your email and password or ask your organization admin for an invite.');
    setAuthBusy(false);
  }

  async function loadContract(file) {
    if (!file) return;
    setBusy(true); setError(''); setCloudConsent(false); setMessage(`Reading ${file.name} in this browser…`); setResults([]); setDoc(null); setSavedReviewId('');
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
    setDoc(parsed); setError(''); setCloudConsent(false); setResults([]); setSelected(''); setSavedReviewId(''); setMessage('Fictional sample ready. Choose “Check contract” to see how the review works.')
  }

  async function analyze(parsed = doc) {
    if (!parsed) return;
    let found = analyzeContractLocally(parsed, playbook);
    let analysisNotice = '';
    if (useAI && cloudConsent && cloudEnabled) {
      try {
        setMessage('Checking locally and asking Groq for possible clause locations…');
        const headers = { 'Content-Type': 'application/json' };
        if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;
        const response = await fetch('/api/extract', { method: 'POST', headers, body: JSON.stringify({ pages: parsed.pages, playbook: playbook.filter(item => item.enabled), organizationId }) });
        const data = await response.json();
        const verified = validateCloudEvidence(data.results, parsed, playbook);
        if (data.mode === 'cloud' && verified) found = mergeVerifiedCloudEvidence(found, verified);
        else if (data.message) analysisNotice = `${data.message} Showing local findings.`;
      } catch { analysisNotice = 'Groq could not be reached. Showing local findings; no AI suggestion was used.'; }
    }
    setResults(found); setSelected(found[0]?.clauseId || '');
    setMessage(`Check complete: ${found.length} selected clause types reviewed. Items that differ, were not located, or need a closer look are marked for human review.${analysisNotice ? ` ${analysisNotice}` : ''}`);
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
    if (supabase && !savedReviewId) { setPersistenceMessage('Save the review to your organization before handing it off.'); return; }
    const currentRole = effectiveRole;
    const map = {
      'Flagged for lawyer review': ['flagged','Contracts counsel',null],
      'Assigned to contracts counsel': ['business_review','Contracts counsel',null],
      'Escalated to in-house counsel': ['legal_review','In-house counsel',null],
      'Wording reviewed': ['wording_reviewed','In-house counsel',null],
      'Decision recorded by in-house counsel': ['approved',null,'approved'],
      'Returned for changes': ['returned_for_changes','Contracts counsel','changes_required']
    };
    const [status, assignedRole, finalDecision] = map[action] || ['pending',null,null];
    let savedNote = queue[active.clauseId]?.note || '';
    if (supabase) {
      const { data: finding } = await supabase.from('clause_findings').select('id').eq('review_id', savedReviewId).eq('clause_id', active.clauseId).single();
      const update = { workflow_status: status, reviewer_note: savedNote, updated_by: user.id, updated_at: new Date().toISOString() };
      if (assignedRole) update.assigned_role = roleCodes[assignedRole];
      if (finalDecision) update.final_legal_decision = finalDecision;
      const { error: saveError } = await supabase.from('clause_findings').update(update).eq('id', finding?.id);
      if (saveError) { setPersistenceMessage('The action was not saved. Your role may not have permission for this step.'); return; }
      await refreshTeamReviews();
    }
    setQueue(prev => ({ ...prev, [active.clauseId]: { ...(prev[active.clauseId] || {}), action, role: currentRole } }));
    setPersistenceMessage(supabase ? 'Handoff saved for your organization.' : 'This role action is a local preview; sign-in is needed to save it for a team.');
  }

  function openTeamReview(review, clause) {
    const mapped = (review.clause_findings || []).map(f => ({ clauseId: f.clause_id, clauseName: f.clause_name, status: f.finding_status, evidence: f.evidence || [], factualNote: f.factual_note, expectedSummary: f.playbook_expectation, routedToQueue: !['approved','closed'].includes(f.workflow_status) }));
    setSavedReviewId(review.id); setSavedSourcePath(review.source_path || ''); setDoc({ fileName: review.source_name, pages: [], pageMappingReliable: true });
    setResults(mapped); setSelected(clause.clause_id);
    const actionLabels = { flagged: 'Flagged for lawyer review', business_review: 'Sent for business review', legal_review: 'Escalated to in-house counsel', wording_reviewed: 'Wording reviewed', approved: 'Final legal decision recorded', returned_for_changes: 'Returned for changes' };
    setQueue(prev => ({ ...prev, ...Object.fromEntries((review.clause_findings || []).map(f => [f.clause_id, { note: f.reviewer_note || '', action: actionLabels[f.workflow_status] || '', decision: f.final_legal_decision }])) }));
    setView('review');
  }

  function onPlaybookField(id, field, value) {
    setPlaybook(prev => prev.map(item => item.id === id ? { ...item, [field]: field === 'enabled' ? value : field === 'expectedSummary' ? value : value.split(',').map(part => part.trim()).filter(Boolean) } : item));
  }

  if (supabase && authLoading) return <AccessGate title="Loading your workspace" message="Checking your organization access…"/>;
  if (supabase && !user) return <AccessGate title="Sign in to your workspace" message="Use your organization account. Access is provided by invitation; new accounts cannot choose their own role."><form className="auth-form" onSubmit={signIn}><label>Email<input type="email" required autoComplete="username" value={email} onChange={e => setEmail(e.target.value)}/></label><label>Password<input type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)}/></label>{authError && <div className="alert error">{authError}</div>}<button className="primary" disabled={authBusy}>{authBusy ? 'Signing in…' : 'Sign in'}</button></form></AccessGate>;
  if (supabase && user && !membership) return <AccessGate title="No organization access yet" message="Your account is signed in, but no organization role has been assigned. Ask your organization administrator to add you."><p className="auth-email">{user.email}</p><button className="text-button" onClick={() => supabase.auth.signOut()}>Sign out</button>{authError && <div className="alert error">{authError}</div>}</AccessGate>;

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
          <label className="dropzone" htmlFor="contract-file"><span className="upload-icon">↑</span><span><strong>{doc ? 'Choose a different contract' : 'Choose a contract'}</strong><small>PDF, DOCX, or TXT · PDF gives exact page references</small></span><span className="choose-button">Browse files</span><input id="contract-file" type="file" accept=".pdf,.docx,.txt,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={e => loadContract(e.target.files?.[0])}/></label>
          <div className="intake-divider"><span>or</span></div>
          <button className="sample-button" onClick={loadSample} disabled={busy}><span>▤</span><span><strong>Try the fictional sample</strong><small>Practice without using a real contract</small></span><b>→</b></button>
        </div>
        {doc && <div className="document-chip"><span className="doc-icon">{doc.fileType === 'PDF' ? 'PDF' : doc.fileType === 'DOCX' ? 'DOCX' : 'TXT'}</span><span><strong>{doc.fileName}</strong><small>{doc.pages.length} pages · Original kept unchanged in memory · {doc.pageMappingReliable ? 'page references available' : 'page references estimated'}</small></span><button aria-label="Remove contract" onClick={() => { setDoc(null); setResults([]); setMessage('Upload a contract to begin. I’ll check it against the selected playbook and show the exact text I find.'); }}>×</button></div>}
        {error && <div className="alert error">{error}</div>}
        {playbookOpen && <div className="playbook-preview"><strong>Selected playbook includes {playbook.filter(c => c.enabled).length} clause types</strong><p>Clause presence is a text-finding result; differences are comparisons against these expectations. A qualified reviewer makes every legal decision.</p><button onClick={() => setView('playbook')}>Edit playbook →</button></div>}
        <div className="analysis-options"><label className="ai-toggle"><input type="checkbox" checked={useAI} disabled={!cloudEnabled} onChange={e => setUseAI(e.target.checked)}/><span><strong>Use Groq AI to suggest additional clause locations</strong><small>{cloudEnabled ? 'Suggestions are checked against exact source text before display.' : 'Cloud AI is disabled in this deployment until secure sign-in and organization access are configured.'}</small></span></label><label className="consent"><input type="checkbox" checked={cloudConsent} onChange={e => setCloudConsent(e.target.checked)} disabled={!useAI || !cloudEnabled}/><span>I understand and consent to send this document’s extracted text to Groq for this analysis.</span></label></div>
        <div className="intake-footer"><span>✦&nbsp; {doc?.fileType === 'FICTIONAL SAMPLE' ? 'Fictional sample' : 'Local text extraction'} · No legal advice or contract rewrites</span><button className="primary" disabled={!doc || !doc.pages.length || busy || (useAI && !cloudConsent)} onClick={() => analyze()}>{busy ? 'Checking…' : 'Check contract'} <span>→</span></button></div>
      </section>

      {results.length > 0 && <>
        <div className="results-heading"><div><div className="eyebrow">02 · REVIEW FINDINGS</div><h2>Here’s what I found</h2><p>Select a row to inspect its source evidence and next step.</p></div><div className="result-count">{results.length} clause types checked</div></div>
        {supabase && !savedReviewId && ['paralegal','contract_manager'].includes(membership.role) && <div className="save-review-banner"><span><strong>Share this review with your organization</strong><small>Saves the contract name, exact clause excerpts, and findings. Original stays in this browser unless you select private storage.</small><label className="store-original"><input type="checkbox" checked={storeOriginal} onChange={e => setStoreOriginal(e.target.checked)} disabled={!doc?.originalFile}/><span>Also store the original in the organization’s private contract folder for authorized reviewers.</span></label></span><button className="primary" onClick={saveReview}>Save to organization</button></div>}
        <section className="split-view">
          <div className="findings card"><div className="findings-top"><div><h3>Clause findings</h3><span>{results.length} items from your playbook</span></div><button className="icon-button" aria-label="Refresh analysis" title="Check again" onClick={() => analyze()}>↻</button></div>
            <div className="summary-pills"><span className="pill good">{counts.Found || 0} matches</span><span className="pill caution">{counts.Deviation || 0} differ</span><span className="pill missing">{counts.Missing || 0} not located</span><span className="pill review">{counts['Needs review'] || 0} review</span></div>
            <div className="finding-list">{results.map(item => <button key={item.clauseId} className={`finding ${item.clauseId === (active?.clauseId) ? 'selected' : ''}`} onClick={() => setSelected(item.clauseId)}><span className="finding-status" data-tone={badge[item.status]}></span><span className="finding-copy"><strong>{item.clauseName}</strong><small>{item.evidence.length ? `Page ${item.evidence.map(e => e.page).join(', ')}` : 'No source excerpt located'}</small></span><span className={`badge ${badge[item.status]}`}>{labels[item.status]}</span><span className="chevron">›</span></button>)}</div>
          </div>
          <aside className="detail card" aria-live="polite">{active ? <>
            <div className="detail-title"><div><div className="eyebrow">SELECTED FINDING</div><h3>{active.clauseName}</h3></div><span className={`badge ${badge[active.status]}`}>{labels[active.status]}</span></div>
            <p className="plain-status">{active.status === 'Found' ? 'Related wording was located. Please confirm the full clause in context.' : active.status === 'Deviation' ? 'Some wording matches a playbook difference to check. This is not a legal judgment.' : active.status === 'Missing' ? 'No matching text was located. It may use different wording, so have a reviewer verify.' : 'The text or page reference is uncertain. A reviewer should check the original document.'}</p>
            <div className="evidence-block"><div className="block-label">SOURCE EVIDENCE <span>{active.evidence.length ? 'Exact text from the document' : 'No quote found'}</span></div>{active.evidence.length ? active.evidence.map((evidence, index) => <blockquote key={index}><span className="page-label">{evidence.estimatedPage ? `Approx. page ${evidence.page}` : `Page ${evidence.page}`}</span><p>{evidence.quote}</p></blockquote>) : <div className="empty-evidence">There is no excerpt to verify for this item. Please inspect the contract directly.</div>}</div>
            {savedSourcePath && (sourceLink ? <a className="source-link-button" href={sourceLink} target="_blank" rel="noreferrer">Open private source file ↗</a> : <button className="source-link-button" onClick={async () => { const { data } = await supabase.storage.from('contract-originals').createSignedUrl(savedSourcePath, 60); setSourceLink(data?.signedUrl || ''); }}>Create secure source link</button>)}
            <div className="comparison"><div className="block-label">PLAYBOOK EXPECTATION</div><p>{active.expectedSummary}</p><div className="block-label why-label">WHY IT WAS FLAGGED</div><p>{active.factualNote}</p></div>
            <div className="review-actions"><div className="review-role"><span className="avatar small">{effectiveRole[0]}</span><span><strong>{effectiveRole}</strong><small>{roleInfo[effectiveRole]}</small></span></div><label className="field-label" htmlFor="review-note">Reviewer note</label><textarea id="review-note" placeholder="Add a note or question for the next reviewer…" value={queue[active.clauseId]?.note || ''} onChange={e => setQueue(prev => ({ ...prev, [active.clauseId]: { ...(prev[active.clauseId] || {}), note: e.target.value } }))}/><div className="action-buttons">{effectiveRole === 'Paralegal' ? <button onClick={() => queueAction('Flagged for lawyer review')}>Flag for lawyer</button> : effectiveRole === 'Contract manager' ? <button onClick={() => queueAction('Assigned to contracts counsel')}>Send to contracts counsel</button> : effectiveRole === 'Contracts counsel' ? <><button onClick={() => queueAction('Escalated to in-house counsel')}>Escalate to in-house counsel</button><button className="subtle-button" onClick={() => queueAction('Wording reviewed')}>Mark wording reviewed</button></> : <><button className="primary" onClick={() => queueAction('Decision recorded by in-house counsel')}>Record legal decision</button><button className="subtle-button" onClick={() => queueAction('Returned for changes')}>Return for changes</button></>}</div>{queue[active.clauseId]?.action && <div className="alert success">{queue[active.clauseId].action} · {supabase ? 'saved to your organization' : 'saved in this browser session'}.</div>}{persistenceMessage && <div className="alert success">{persistenceMessage}</div>}<p className="human-review">This prototype does not make a legal decision. Only authorized counsel should record final legal approval.</p></div>
          </> : <div className="empty-detail"><span>✦</span><h3>Select a finding</h3><p>Source quotes, page references, and reviewer actions will appear here.</p></div>}</aside>
        </section>
        <div className="footer-disclaimer">Review assistance only · Text can be missed or misclassified · Original contracts remain untouched · Human review required {supabase ? '· Organization login active' : '· Role preview is not secure sign-in'}</div>
      </>}
    </main>}

    {view === 'queue' && <main className="page simple-page"><div className="eyebrow">REVIEW WORKFLOW</div><h1>Review queue</h1><p className="intro">Items needing confirmation or a handoff, organized for your selected role.</p><section className="card queue-view">{supabase ? teamReviews.flatMap(review => (review.clause_findings || []).filter(item => item.assigned_role === membership.role && !['approved','closed'].includes(item.workflow_status)).map(item => <button className="queue-item" key={item.id} onClick={() => openTeamReview(review,item)}><span className={`badge ${badge[item.finding_status]}`}>{labels[item.finding_status]}</span><strong>{item.clause_name}</strong><span>{review.source_name}</span><span>Page {(item.evidence || []).map(e => e.page).join(', ') || '—'} →</span></button>)) : results.filter(item => item.routedToQueue).map(item => <button className="queue-item" key={item.clauseId} onClick={() => { setSelected(item.clauseId); setView('review'); }}><span className={`badge ${badge[item.status]}`}>{labels[item.status]}</span><strong>{item.clauseName}</strong><span>{queue[item.clauseId]?.action || 'Awaiting reviewer'}</span><span>Page {item.evidence.map(e => e.page).join(', ') || '—'} →</span></button>)}{(supabase ? teamReviews.every(review => !(review.clause_findings || []).some(item => item.assigned_role === membership.role && !['approved','closed'].includes(item.workflow_status))) : !results.some(item => item.routedToQueue)) && <div className="empty-detail"><h3>Nothing assigned to {effectiveRole}</h3><p>New items routed to your role will appear here.</p><button className="primary" onClick={() => setView('review')}>Go to contract review</button></div>}</section></main>}

    {view === 'playbook' && <main className="page simple-page"><div className="eyebrow">ORGANIZATION STANDARD</div><h1>Playbook</h1><p className="intro">Choose clause types and describe the wording your organization expects. These are review prompts, not legal rules.</p><div className="playbook-list">{playbook.map(item => <section className="card playbook-card" key={item.id}><label className="playbook-title"><input type="checkbox" checked={item.enabled} onChange={e => onPlaybookField(item.id, 'enabled', e.target.checked)}/><strong>{item.name}</strong></label><label className="field-label">What should the reviewer look for?</label><textarea value={item.expectedSummary} onChange={e => onPlaybookField(item.id, 'expectedSummary', e.target.value)}/><label className="field-label">Search phrases (separated by commas)</label><textarea value={item.keywords.join(', ')} onChange={e => onPlaybookField(item.id, 'keywords', e.target.value)}/></section>)}</div><div className="playbook-bottom"><span>Keep the playbook aligned with your organization’s approved review standards.</span><button className="primary" disabled={!doc?.pages?.length} onClick={() => { setView('review'); if (doc?.pages?.length) analyze(); }}>Save and check contract</button></div></main>}
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
