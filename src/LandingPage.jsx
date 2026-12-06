import React from 'react';

const PREVIEW_FINDINGS = [
  { name: 'Limitation of Liability', page: 'Page 2 · §6', status: 'Differs from sample', tone: 'caution' },
  { name: 'Indemnification', page: 'Page 2 · §5', status: 'Matches sample', tone: 'good' },
  { name: 'Confidentiality', page: 'Page 1 · §3', status: 'Matches sample', tone: 'good' },
  { name: 'Data Protection', page: 'Page 3 · §8', status: 'Differs from sample', tone: 'caution' },
  { name: 'Termination', page: 'Page 3 · §7', status: 'Matches sample', tone: 'good' }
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

      <main id="top" className="rr-main">
        <div className="rr-hero-wrap">
          {/* Faint oversized Lady Justice & circular seal engraving watermark */}
          <svg
            className="rr-justice-watermark"
            viewBox="0 0 560 520"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            {/* Concentric seal rings */}
            <circle cx="235" cy="210" r="196" stroke="currentColor" strokeWidth="0.9" strokeDasharray="3 5" />
            <circle cx="235" cy="210" r="176" stroke="currentColor" strokeWidth="1.1" />
            <circle cx="235" cy="210" r="144" stroke="currentColor" strokeWidth="0.7" />
            {/* Lady Justice classical line-art on right */}
            <g transform="translate(275, 42)" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
              {/* Crown / head & blindfold */}
              <circle cx="118" cy="44" r="17" strokeWidth="1.4" />
              <path d="M101 42 Q118 47 135 42" strokeWidth="1.6" />
              <path d="M104 33 Q118 23 132 33" strokeWidth="1.2" />
              {/* Draped robes & torso */}
              <path d="M98 70 Q118 62 138 70 L150 185 Q118 195 86 185 Z" strokeWidth="1.3" />
              <path d="M100 105 Q122 115 144 102" strokeWidth="1" />
              <path d="M92 145 Q120 156 148 142" strokeWidth="1" />
              <path d="M86 185 L74 375 Q118 386 164 375 L150 185" strokeWidth="1.3" />
              <path d="M108 188 L100 375 M128 188 L136 375" strokeWidth="0.9" />
              {/* Left arm raised holding scales */}
              <path d="M138 76 L194 42" strokeWidth="1.4" />
              <line x1="158" y1="64" x2="246" y2="64" strokeWidth="1.4" />
              <circle cx="194" cy="42" r="4" strokeWidth="1.2" />
              {/* Left scale pan */}
              <line x1="158" y1="64" x2="140" y2="122" strokeWidth="1" />
              <line x1="158" y1="64" x2="176" y2="122" strokeWidth="1" />
              <path d="M134 122 Q158 142 182 122 Z" strokeWidth="1.3" />
              {/* Right scale pan */}
              <line x1="246" y1="64" x2="228" y2="122" strokeWidth="1" />
              <line x1="246" y1="64" x2="264" y2="122" strokeWidth="1" />
              <path d="M222 122 Q246 142 270 122 Z" strokeWidth="1.3" />
              {/* Right arm resting with sword */}
              <path d="M98 76 L62 152 L74 196" strokeWidth="1.3" />
              <line x1="74" y1="168" x2="74" y2="352" strokeWidth="1.4" />
              <line x1="58" y1="196" x2="90" y2="196" strokeWidth="1.4" />
            </g>
          </svg>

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
                <span>Sample Services Agreement (Demo Only)</span>
                <span className="rr-preview-tag">Sample — for demonstration only</span>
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
                  <div className="rr-preview-decision">
                    <span className="rr-decision-label">EXAMPLE DECISION (DEMO ONLY)</span>
                    <div className="rr-decision-row">
                      <span>Sample status</span>
                      <span className="rr-decision-pill">Changes required</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>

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
                <p>See key clauses, exact page quotes, and playbook differences with clear guidance.</p>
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
                <p>Assign reviewers, record counsel recommendations, and log the final in-house decision.</p>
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
                  <span>
                    <strong>{role.title}</strong>
                    <small>{role.desc}</small>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="rr-footer">
        <p>
          <strong>Review assistance only:</strong> Automated findings assist review; qualified people make all legal decisions.
        </p>
        <button type="button" className="rr-primary-btn" onClick={onReviewContract}>
          Review a contract
        </button>
      </footer>
    </div>
  );
}
