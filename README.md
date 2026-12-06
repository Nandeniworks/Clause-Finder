# Clause Finder — Case Study 161

A contract review assistance tool that locates selected clause types, shows exact evidence and page references, compares wording with an organization playbook, and sends uncertain findings through a human review workflow.

## How the review works

1. Choose a PDF, DOCX, or TXT contract, or load the fictional sample. The source file is parsed in the browser and is never modified.
2. Choose **Check contract**. Local matching checks each enabled playbook clause.
3. Review the split view: clause findings on the left; exact quote, source page, plain-language comparison, and reviewer action on the right.
4. Missing, different, and uncertain findings are routed through the four reviewer roles. Only in-house counsel can record a final legal decision.
5. In a Supabase organization workspace, a paralegal or contract manager can explicitly save the findings for team handoff. The source contract stays in the browser unless the uploader checks the separate option to save it in private organization storage.

The role selector shown without Supabase configuration is a **local demonstration preview**, not login or access control.

## Roles & Permission Matrix

| Capability | Paralegal | Contract manager | Contracts counsel | In-house counsel |
| --- | :---: | :---: | :---: | :---: |
| View organization matters & audit trail | Yes | Yes | Yes | Yes |
| Upload contracts & run completeness check | Yes | Yes | No | No |
| Flag findings for lawyer review | Yes | No | No | No |
| Assign matters, deadlines & request missing docs | No | Yes | No | No |
| Assess legal risk & propose wording (for human review) | No | No | Yes | Yes |
| Escalate to in-house counsel / mark wording reviewed | No | No | Yes | No |
| Record final legal decision / approval | No | No | No | Yes |

Role membership is assigned in Supabase (`organization_memberships`), never selected or changed by the user. Database RLS policies and triggers (`001_multiorg_review.sql` and `002_role_workflows_audit.sql`) enforce organization isolation, role boundaries, and immutable audit logging (`review_audit_logs`).

### Verifying Each Role in the Deployed App (4 Test Accounts)
1. **Paralegal:** Sign in, upload a contract or load the sample, run **Check contract**, click **Save to organization**, save **Required-document & completeness check**, select a clause and click **Flag for review** with a factual note (confirm recommendation, assignment, and final decision controls are hidden).
2. **Contract manager:** Sign in, open **Review queue & shared decisions**, assign a finding's reviewer and due date, click **Assign reviewer** or **Route to contracts counsel**, and verify matter routing/deadlines save.
3. **Contracts counsel:** Sign in, open the routed finding from **Review queue**, set **Risk assessment**, **Counsel recommendation** (*Keep as written*, *Request changes*, or *Add language*), **Counsel explanation**, and **Suggested / additional wording**, then click **Send to in-house counsel**.
4. **In-house counsel:** Sign in, open the finding from **Review queue**, record **Approved as written**, **Changes required**, or **Needs more review** with a **Decision rationale** and optional **Approved / replacement wording** (and **Return to** + **Follow-up request** when requesting changes), then confirm all 4 accounts see the updated status, final decision, and append-only **Decision History** without signing out.

## Local setup

```sh
npm install
npm run dev
```

In another terminal, start the local API server so the Vite proxy can reach `/api/extract`:

```sh
npm run server
```

Open `http://127.0.0.1:5173`. Local clause matching works without an AI key. To use Groq during local development, set `GROQ_API_KEY` only in the server environment before starting the API process. In the app, enable Groq and consent for each selected contract; extracted text is then sent to Groq for suggestions, and every proposed quote is verified against the source text before display.

## Supabase setup

1. Create a Supabase project and apply [`supabase/migrations/001_multiorg_review.sql`](supabase/migrations/001_multiorg_review.sql), [`supabase/migrations/002_role_workflows_audit.sql`](supabase/migrations/002_role_workflows_audit.sql), and [`supabase/migrations/003_shared_clause_decisions.sql`](supabase/migrations/003_shared_clause_decisions.sql) in order in its SQL Editor (do not assume migrations have already been run in production). Optional: enable **Supabase Realtime** on `clause_findings`, `contract_reviews`, and `clause_decision_history` for instant cross-tab updates (the **Refresh** button also updates on demand).
2. In **Supabase → Authentication → URL Configuration**, set:
   - **Site URL** (local): `http://127.0.0.1:5173` (or your deployed Vercel URL `https://<your-app>.vercel.app` when live).
   - **Redirect URLs** (add all addresses you use):
     - `http://127.0.0.1:5173/**`
     - `http://localhost:5173/**`
     - `http://127.0.0.1:3001/**`
     - `https://<your-app>.vercel.app/**` (for Vercel)
3. Add authorized users in Supabase Auth (or let users sign up and verify their email). Creating an account does **not** grant contract access; assign their organization and role in `public.organization_memberships` via the SQL Editor or a trusted admin process:
   ```sql
   insert into public.organization_memberships (organization_id, user_id, role)
   values ('<ORG_UUID>', '<AUTH_USER_UUID>', 'paralegal');
   ```
   Valid `role` values: `'paralegal'`, `'contract_manager'`, `'contracts_counsel'`, `'in_house_counsel'`. Do not let users assign themselves roles.
4. Create a `.env.local` file based on `.env.example` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (and `SUPABASE_URL`, `SUPABASE_ANON_KEY` for local server API testing). The anon/publishable key is expected in a browser; never put a service-role key or `GROQ_API_KEY` in a `VITE_` variable.
5. For a Vercel deployment with sign-in and local clause matching, add these **Production** environment variables before building:
   - Required in the browser: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (the publishable/anon key), `VITE_ENABLE_CLOUD_AI=false`.
   - The Supabase URL and publishable/anon key are safe for browser use when the database is protected by the supplied RLS policies. Never use a Supabase service-role key here.
   - The production app blocks access if the Supabase browser settings are missing; it will not fall back to the local demo-role picker.
   - With cloud AI disabled, no Groq key or server-only Supabase variables are needed. If cloud AI is enabled later, set server-only `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `GROQ_API_KEY`, and `ENABLE_CLOUD_AI=true`; set `VITE_ENABLE_CLOUD_AI=true` for the client. Never prefix these server secrets with `VITE_`.

The migration uses a private Storage bucket. Saving findings stores source excerpts and review notes; that information can itself be confidential. Saving the original contract is a separate opt-in action. Use fictional data until your professor or organization approves how this prototype should handle real contracts.

## Groq setup

- Keep `GROQ_API_KEY` as a server-side environment variable only.
- Set `GROQ_MODEL` if you want to change the default structured-output model.
- For Vercel, enable the browser AI option only after setting `VITE_ENABLE_CLOUD_AI=true` and `ENABLE_CLOUD_AI=true`, configuring Supabase, and verifying the migration and role policies.
- The production endpoint verifies the Supabase access token and requires a paralegal or contract manager membership in the selected organization before forwarding extracted contract text.

## Vercel deployment

`vercel.json` builds the Vite app to `dist`; `api/extract.js` is the serverless Groq endpoint. Configure the Supabase environment variables above and Supabase **Site URL**/**Redirect URLs** for the final Vercel domain before testing invitation, verification, and password-reset emails. Keep hosted AI disabled until authentication, membership, row-level security, and private storage have been verified. Do not use the local role preview as a security mechanism.

## Deliverables and safeguards

- Contract intake and review workflow with a split findings/evidence view.
- Extraction prompt in `src/sampleData.js`, requiring exact source excerpts, page references, uncertainty reporting, and no legal conclusions or rewrites.
- Editable sample playbook and fictional multi-clause test contract.
- Role-based review actions and Supabase organization isolation migration.
- Legal review, access-control, and accuracy checklist in [`REVIEW-CHECKLIST.md`](REVIEW-CHECKLIST.md).

The tool can miss or misclassify wording. It does not make legal decisions or rewrite terms. Scanned PDFs may not extract; DOCX/TXT page locations are estimates. A qualified reviewer must confirm evidence and decide.
