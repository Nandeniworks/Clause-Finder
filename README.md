# Clause Finder — Case Study 161

A contract review assistance tool that locates selected clause types, shows exact evidence and page references, compares wording with an organization playbook, and sends uncertain findings through a human review workflow.

## How the review works

1. Choose a PDF, DOCX, or TXT contract, or load the fictional sample. The source file is parsed in the browser and is never modified.
2. Choose **Check contract**. Local matching checks each enabled playbook clause.
3. Review the split view: clause findings on the left; exact quote, source page, plain-language comparison, and reviewer action on the right.
4. Missing, different, and uncertain findings are routed through the four reviewer roles. Only in-house counsel can record a final legal decision.
5. In a Supabase organization workspace, a paralegal or contract manager can explicitly save the findings for team handoff. The source contract stays in the browser unless the uploader checks the separate option to save it in private organization storage.

The role selector shown without Supabase configuration is a **local demonstration preview**, not login or access control.

## Roles

- **Paralegal:** check document organization and evidence; flag items for a lawyer.
- **Contract manager:** review business terms and coordinate the approval path.
- **Contracts counsel:** review contract wording and resolve or escalate legal issues.
- **In-house counsel:** record the final legal decision.

Role membership is assigned in Supabase, not selected by the user. Database policies restrict organization data, and a database trigger protects final legal decisions.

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

1. Create a Supabase project and apply [`supabase/migrations/001_multiorg_review.sql`](supabase/migrations/001_multiorg_review.sql) in its SQL Editor.
2. Add authorized users in Supabase Auth. Create the organization and membership rows using the SQL Editor or a trusted admin process. Do not let users assign themselves roles.
3. Create a `.env.local` file based on `.env.example` with the Supabase project URL and public anon/publishable key. The public key is expected in a browser; never put a service-role key there.
4. For Vercel, add the matching server variables `SUPABASE_URL` and `SUPABASE_ANON_KEY`. Keep hosted Groq disabled until login and organization access are configured.

The migration uses a private Storage bucket. Saving findings stores source excerpts and review notes; that information can itself be confidential. Saving the original contract is a separate opt-in action. Use fictional data until your professor or organization approves how this prototype should handle real contracts.

## Groq setup

- Keep `GROQ_API_KEY` as a server-side environment variable only.
- Set `GROQ_MODEL` if you want to change the default structured-output model.
- For Vercel, enable the browser AI option only after setting `VITE_ENABLE_CLOUD_AI=true` and `ENABLE_CLOUD_AI=true`, configuring Supabase, and verifying the migration and role policies.
- The production endpoint verifies the Supabase access token and requires a paralegal or contract manager membership in the selected organization before forwarding extracted contract text.

## Vercel deployment

`vercel.json` builds the Vite app to `dist`; `api/extract.js` is the serverless Groq endpoint. Deploy only after configuring Supabase and validating authentication, membership, row-level security, private storage, and the server-only Groq secret. Do not use the local role preview as a security mechanism.

## Deliverables and safeguards

- Contract intake and review workflow with a split findings/evidence view.
- Extraction prompt in `src/sampleData.js`, requiring exact source excerpts, page references, uncertainty reporting, and no legal conclusions or rewrites.
- Editable sample playbook and fictional multi-clause test contract.
- Role-based review actions and Supabase organization isolation migration.
- Legal review, access-control, and accuracy checklist in [`REVIEW-CHECKLIST.md`](REVIEW-CHECKLIST.md).

The tool can miss or misclassify wording. It does not make legal decisions or rewrite terms. Scanned PDFs may not extract; DOCX/TXT page locations are estimates. A qualified reviewer must confirm evidence and decide.
