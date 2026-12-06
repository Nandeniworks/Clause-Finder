import React from 'react';

const PREVIEW_FINDINGS = [
  { name: 'Limitation of Liability', page: 'Page 2', status: 'Differs from playbook', tone: 'caution' },
  { name: 'Indemnification', page: 'Page 2', status: 'Matches playbook', tone: 'good' },
  { name: 'Confidentiality', page: 'Page 1', status: 'Matches playbook', tone: 'good' },
  { name: 'Data Protection', page: 'No excerpt', status: 'Not located', tone: 'missing' }
];

const TEAM_ROLES = [
  {
    title: 'Paralegal',
    desc: 'Uploads contracts and supporting files, checks document completeness, and flags clauses with factual notes.'
  },
  {
    title: 'Contract Manager',
    desc: 'Oversees the organization review queue, assigns reviewers, tracks due dates, and routes flagged items.'
  },
  {
    title: 'Contracts Counsel',
    desc: 'Assesses risk, explains issues, suggests revised wording, and sends reviewed findings to in-house counsel.'
  },
  {
    title: 'In-house Counsel',
    desc: 'Reviews prior notes and recommendations, then records the final legal decision with a full audit trail.'
  }
];

export default function LandingPage({ onReviewContract, onSignIn, isSignedIn }) {
  return (
    <div className="review-room">
      <header className="rr-header">
        <a className="brand" href="#top">
          <span className="brand-mark">C</span>
          <span>
            Clause Finder
            <small>The Review Room</small>
          </span>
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
          <svg
            className="rr-scales-watermark"
            viewBox="0 0 440 440"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            {/* Outer circular seal rings */}
            <circle cx="220" cy="220" r="204" stroke="currentColor" strokeWidth="1" strokeDasharray="3 5" />
            <circle cx="220" cy="220" r="188" stroke="currentColor" strokeWidth="1.2" />
            <circle cx="220" cy="220" r="154" stroke="currentColor" strokeWidth="0.75" />
            {/* Cardinal document ticks */}
            <line x1="220" y1="8" x2="220" y2="28" stroke="currentColor" strokeWidth="1" />
            <line x1="220" y1="412" x2="220" y2="432" stroke="currentColor" strokeWidth="1" />
            <line x1="8" y1="220" x2="28" y2="220" stroke="currentColor" strokeWidth="1" />
            <line x1="412" y1="220" x2="432" y2="220" stroke="currentColor" strokeWidth="1" />
            {/* Scales of justice line-art */}
            <line x1="220" y1="92" x2="220" y2="330" stroke="currentColor" strokeWidth="1.6" />
            <path d="M178 330 H262 M194 330 L204 314 H236 L246 330" stroke="currentColor" strokeWidth="1.4" />
            <circle cx="220" cy="92" r="6" stroke="currentColor" strokeWidth="1.4" />
            <path d="M124 142 Q172 126 220 134 Q268 126 316 142" stroke="currentColor" strokeWidth="1.5" />
            {/* Left pan */}
            <line x1="124" y1="142" x2="96" y2="228" stroke="currentColor" strokeWidth="1" />
            <line x1="124" y1="142" x2="152" y2="228" stroke="currentColor" strokeWidth="1" />
            <path d="M90 228 Q124 256 158 228 Z" stroke="currentColor" strokeWidth="1.4" />
            {/* Right pan */}
            <line x1="316" y1="142" x2="288" y2="228" stroke="currentColor" strokeWidth="1" />
            <line x1="316" y1="142" x2="344" y2="228" stroke="currentColor" strokeWidth="1" />
            <path d="M282 228 Q316 256 350 228 Z" stroke="currentColor" strokeWidth="1.4" />
          </svg>

          <section className="rr-hero">
          <div className="rr-hero-copy">
            <p className="rr-eyebrow">CONTRACT REVIEW WORKSPACE</p>
            <h1>Review contracts with clarity.</h1>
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
                <div className="rr-preview-label">Contract excerpt · Page 2</div>
                <p className="rr-doc-heading">6. Limitation of Liability</p>
                <p className="rr-doc-text">
                  Except for breaches of confidentiality or indemnification obligations, neither party shall be liable for indirect or consequential damages.{' '}
                  <mark>Provider&apos;s total aggregate liability shall not exceed the fees paid in the three (3) months preceding the claim.</mark>
                </p>
              </div>
              <div className="rr-preview-findings">
                <div className="rr-preview-label">Clause findings &amp; status</div>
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
                  <span className="rr-decision-label">In-house Counsel</span>
                  <span>Changes required · Rationale &amp; audit trail saved</span>
                </div>
              </div>
            </div>
          </div>
        </section>
        </div>

        <section id="how-it-works" className="rr-section">
          <div className="rr-section-head">
            <p className="rr-eyebrow">WORKFLOW</p>
            <h2>Upload → Review → Decide</h2>
          </div>
          <div className="rr-steps">
            <article className="rr-step-card">
              <span className="rr-step-num">01</span>
              <h3>Upload</h3>
              <p>Open a PDF, DOCX, or TXT contract in your browser. Your original file stays unmodified.</p>
            </article>
            <article className="rr-step-card">
              <span className="rr-step-num">02</span>
              <h3>Review</h3>
              <p>Inspect exact verbatim quotes, page references, and playbook comparisons, then route flagged clauses.</p>
            </article>
            <article className="rr-step-card">
              <span className="rr-step-num">03</span>
              <h3>Decide</h3>
              <p>Contracts counsel recommends wording; in-house counsel records the final decision with an audit trail.</p>
            </article>
          </div>
        </section>

        <section id="team-roles" className="rr-section">
          <div className="rr-section-head">
            <p className="rr-eyebrow">TEAM RESPONSIBILITIES</p>
            <h2>Clear boundaries for every reviewer</h2>
          </div>
          <div className="rr-roles-grid">
            {TEAM_ROLES.map((role) => (
              <article className="rr-role-card" key={role.title}>
                <h3>{role.title}</h3>
                <p>{role.desc}</p>
              </article>
            ))}
          </div>
        </section>
      </main>

      <footer className="rr-footer">
        <p>
          <strong>Review assistance only:</strong> AI and automated findings help locate text and flag differences; they are not legal advice. Qualified people make all legal decisions.
        </p>
        <button type="button" className="rr-primary-btn" onClick={onReviewContract}>
          Review a contract
        </button>
      </footer>
    </div>
  );
}
