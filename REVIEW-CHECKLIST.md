# Case Study 161 — Review Checklist

## Legal review and accuracy

- [ ] Treat every result as review assistance, never as a legal conclusion.
- [ ] Compare each exact quote with the original contract and confirm its page.
- [ ] Treat “Not located” as “the checker did not find a match,” not proof that a clause is absent.
- [ ] Send missing, different, ambiguous, scanned, and estimated-page results to a qualified reviewer.
- [ ] Confirm only in-house counsel records the final legal decision.
- [ ] Do not use the tool to rewrite or silently alter contract terms.
- [ ] Test a found clause, a playbook difference, a missing clause, and an uncertain input against a manually checked answer key.

## Access and confidential data

- [ ] Confirm each user has an invitation and the intended role in the correct organization.
- [ ] Confirm a user's role cannot be changed from the app.
- [ ] Confirm users from one organization cannot read another organization's reviews, findings, or private originals.
- [ ] Use the local role preview only for a fictional demonstration; it is not authentication.
- [ ] Keep real confidential contracts out until the professor or organization approves the data-handling design.
- [ ] Before Groq analysis, confirm the user explicitly opted in for that document and the endpoint verifies the user's Supabase membership.
- [ ] Save extracted quotes/notes to the organization only when the team needs a shared review record.
- [ ] Upload an original contract to private storage only when the uploader explicitly selects that option.
- [ ] Never expose `GROQ_API_KEY` or a Supabase service-role key to browser code.
- [ ] Confirm the private Storage bucket remains private and signed links expire.

## Workflow roles

- [ ] Paralegal organizes the file and flags evidence for a lawyer; no final approval.
- [ ] Contract manager reviews business terms and manages routing.
- [ ] Contracts counsel reviews wording, resolves issues, or escalates.
- [ ] In-house counsel records the final legal decision.
- [ ] Confirm each handoff appears in the intended role's queue.

## Prototype limits

- [ ] PDF page numbers are used when extraction is reliable; TXT/DOCX page references are estimates.
- [ ] Scanned/image PDFs may require OCR and must be checked manually.
- [ ] Confirm the original upload remains unmodified.
