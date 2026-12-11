import React from 'react';

const PREVIEW_FINDINGS = [
  { name: 'Limitation of Liability', page: 'Page 2', status: 'Differs from playbook', tone: 'caution' },
  { name: 'Indemnification', page: 'Page 2', status: 'Matches playbook', tone: 'good' },
  { name: 'Confidentiality', page: 'Page 1', status: 'Matches playbook', tone: 'good' },
  { name: 'Data Protection', page: 'No excerpt', status: 'Needs review', tone: 'missing' }
];

const TEAM_ROLES = [
  {
    title: 'Paralegal',
    desc: 'Uploads contracts and flags clauses with factual notes.',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <circle cx="9" cy="8" r="3.5" />
        <path d="M3 19c0-3 2.7-5 6-5s6 2 6 5" />
        <path d="M16 11h5M16 15h4" />
      </svg>
    )
  },
  {
    title: 'Contract Manager',
    desc: 'Assigns reviewers, tracks due dates, and routes matters.',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <path d="M12 3L3 8l9 5 9-5-9-5z" />
        <path d="M3 12.5l9 5 9-5" />
        <path d="M3 17l9 5 9-5" />
      </svg>
    )
  },
  {
    title: 'Contracts Counsel',
    desc: 'Assesses risk, suggests wording, and escalates issues.',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <line x1="12" y1="4" x2="12" y2="20" />
        <path d="M8 20h8" />
        <path d="M5 8h14" />
        <path d="M5 8l-2.5 6h5L5 8zM19 8l-2.5 6h5L19 8z" />
      </svg>
    )
  },
  {
    title: 'In-house Counsel',
    desc: 'Records the final legal decision with an audit trail.',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <rect x="3" y="7" width="18" height="13" rx="2" />
        <path d="M8 7V5a2 2 0 012-2h4a2 2 0 012 2v2" />
        <path d="M3 12h18" />
      </svg>
    )
  }
];

export default function LandingPage({ onReviewContract, onSignIn, isSignedIn }) {
  return (
    <div className="review-room">
      <div className="rr-top-backdrop">
        <header className="rr-header">
          <a className="rr-brand" href="#top">
            <span className="brand-mark">C</span>
            <span className="rr-brand-name">Clause Finder</span>
          </a>
          <nav className="rr-nav" aria-label="Landing navigation">
            <a href="#how-it-works">How it works</a>
            <a href="#team-roles">Team roles</a>
            <button type="button" className="rr-signin-btn" onClick={isSignedIn ? onReviewContract : onSignIn}>
              {isSignedIn ? 'Open workspace' : 'Sign in'}
            </button>
          </nav>
        </header>

        <div className="rr-hero-wrap">
          {/* Faint concentric seal behind preview card + Lady Justice engraving on far right */}
          <svg
            className="rr-seal-watermark"
            viewBox="0 0 420 420"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <circle cx="210" cy="210" r="196" stroke="currentColor" strokeWidth="1" strokeDasharray="3 5" />
            <circle cx="210" cy="210" r="176" stroke="currentColor" strokeWidth="1.2" />
            <circle cx="210" cy="210" r="144" stroke="currentColor" strokeWidth="0.8" />
            <circle cx="210" cy="210" r="112" stroke="currentColor" strokeWidth="0.6" strokeDasharray="2 4" />
          </svg>
          <img
            className="rr-justice-watermark"
            src="/justice-engraving.jpg"
            alt=""
            aria-hidden="true"
          />

          <section className="rr-hero">
            <div className="rr-hero-copy">
              <p className="rr-eyebrow">CONTRACT REVIEW WORKSPACE</p>
              <h1>
                Review contracts
                <br />
                with clarity.
              </h1>
              <p className="rr-lead">
                Find key clauses, understand potential risks, and move reviews forward with your team.
              </p>
              <div className="rr-cta-row">
                <button type="button" className="rr-primary-btn" onClick={onReviewContract}>
                  Review a contract
                </button>
                <a className="rr-secondary-link" href="#how-it-works">
                  See how it works
                </a>
              </div>
              <p className="rr-assist-note">
                Automated findings are review assistance only; qualified people make every legal decision.
              </p>
            </div>

            <div className="rr-preview" aria-label="Clause Finder workspace preview">
              <div className="rr-preview-bar">
                <span>Master Services Agreement (Sample)</span>
                <span className="rr-preview-tag">Local review · Original untouched</span>
              </div>
              <div className="rr-preview-grid">
                <div className="rr-preview-doc">
                  <div className="rr-preview-label">CONTRACT EXCERPT · PAGE 2</div>
                  <p className="rr-doc-heading">6. Limitation of Liability</p>
                  <p className="rr-doc-text">
                    Except for breaches of confidentiality or indemnification obligations, neither party shall be liable for indirect or consequential damages.{' '}
                    <mark>
                      Provider&apos;s total aggregate liability shall not exceed the fees paid in the three (3) months preceding the claim.
                    </mark>
                  </p>
                </div>
                <div className="rr-preview-findings">
                  <div className="rr-preview-label">CLAUSE FINDINGS &amp; STATUS</div>
                  <ul>
                    {PREVIEW_FINDINGS.map((item) => (
                      <li key={item.name}>
                        <div>
                          <strong>{item.name}</strong>
                          <small>{item.page}</small>
                        </div>
                        <span className={`badge ${item.tone}`}>{item.status}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="rr-preview-decision" aria-label="Example in-house counsel decision for demonstration only">
                    <span className="rr-decision-label">IN-HOUSE COUNSEL</span>
                    <div className="rr-decision-row">
                      <span>Decision</span>
                      <span className="rr-decision-pill">
                        Changes required
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                          <path d="M6 9l6 6 6-6" />
                        </svg>
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>

      <main id="top" className="rr-main">

        {/* Decorative divider with centered scales emblem */}
        <div className="rr-divider" aria-hidden="true">
          <span className="rr-divider-line" />
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <line x1="12" y1="3" x2="12" y2="20" />
            <path d="M7 20h10" />
            <path d="M4 7h16" />
            <path d="M4 7l-2 6h4L4 7zM20 7l-2 6h4l-2-6z" />
          </svg>
          <span className="rr-divider-line" />
        </div>

        <section id="how-it-works" className="rr-section">
          <div className="rr-section-head">
            <p className="rr-eyebrow">WORKFLOW</p>
            <h2>Upload → Review → Decide</h2>
          </div>
          <div className="rr-steps">
            <article className="rr-step-card">
              <div className="rr-step-icon" aria-hidden="true">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
                  <path d="M14 2v6h6M12 18v-6M9.5 14.5L12 12l2.5 2.5" />
                </svg>
              </div>
              <div>
                <h3>Upload</h3>
                <p>Open a PDF, DOCX, or TXT contract locally in your browser. Originals stay untouched.</p>
              </div>
            </article>
            <article className="rr-step-card">
              <div className="rr-step-icon" aria-hidden="true">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <circle cx="11" cy="11" r="7" />
                  <path d="M20 20l-3.5-3.5" />
                </svg>
              </div>
              <div>
                <h3>Review</h3>
                <p>See key clauses, findings, and risks with clear guidance.</p>
              </div>
            </article>
            <article className="rr-step-card">
              <div className="rr-step-icon" aria-hidden="true">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M8.5 12.5l2.5 2.5 4.5-5" />
                </svg>
              </div>
              <div>
                <h3>Decide</h3>
                <p>Take action, assign reviews, and keep the deal moving.</p>
              </div>
            </article>
          </div>
        </section>

        <section id="team-roles" className="rr-collab-wrap">
          <div className="rr-collab-strip">
            <span className="rr-collab-title">BUILT FOR COLLABORATION</span>
            <div className="rr-collab-roles">
              {TEAM_ROLES.map((role) => (
                <div className="rr-collab-item" key={role.title} title={role.desc}>
                  <span className="rr-collab-icon">{role.icon}</span>
                  <strong>{role.title}</strong>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
