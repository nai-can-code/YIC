# YIC platform setup and event operations

The production entrypoint is now the approved landing page. Team, advisor, judge and organizer portals use Google sign-in and Supabase. No production services or accounts have been created by this change. Creative studies and earlier versions are kept in the separate YIC-archive repository.

## Local build

```sh
npm ci
npm run dev -- --host 127.0.0.1
npm run build
npm run typecheck
npm test
```

For the exact owner-assisted setup, use the [setup-call checklist](setup-call-checklist.md). It separates the Google provider secret from the two frontend environment values and includes a fresh-project SQL installer and checks.

Without backend configuration `/login` reports that Google sign-in is not connected. Local development includes `/preview/team`, `/preview/advisor`, `/preview/judge` and the view-only `/preview/organizer`. Production builds include these sample routes only when explicitly built with `VITE_ENABLE_DEMO=true`; leave this false on the main live site. Samples use browser-local fixtures, including local PDF files, and never grant access to real workspaces. The archive enables this flag for demos; normal production builds omit the sample modules.

Database tests run the actual migration, policies and RPC functions in PostgreSQL through PGlite. Auth and storage schemas are small test fixtures, not a replacement Supabase deployment. Actual Google redirects and hosted file delivery need the integration rehearsal below.

## Supabase projects and Google sign-in

1. Create **separate** preview and production Supabase projects. Use the Supabase CLI to link each project and apply the checked-in migration. Run the checked-in seed SQL once in each project to create the event and rubric. Do not reset a live event database.
2. Create a Google OAuth web application. Add the exact callback URL shown by Supabase (`https://PROJECT_REF.supabase.co/auth/v1/callback`) to Google's authorized redirect URIs. Enable Google in Supabase Authentication with its client ID and secret; keep the secret in Supabase, not Vite.
3. Set the Supabase Site URL to the appropriate frontend and allow only exact `/auth/callback` URLs for production, the chosen preview deployment and local development. Do not use a broad production redirect wildcard.
4. Copy `.env.example` to `.env.local` and provide the project's URL and publishable/anon key. These are the only two browser configuration values. Never put a service-role key or Google secret in a `VITE_` variable.
5. In the project's SQL editor, bootstrap the first organizer using their actual Google email:

```sql
insert into public.roster(event_id,email,name,roles)
values ('20260000-0000-0000-0000-000000000001',
        'REPLACE_WITH_REAL_EMAIL', 'REPLACE_WITH_REAL_NAME', array['organizer']);
```

Use a lowercase email. No organizer is seeded automatically. Google sign-in creates an Auth identity, but the verified email must match an active roster entry to access any event data. An unknown person gets no team, scores, notes or files.

6. Sign in as that organizer at `/organizer`. Create teams, add staff and select graders. Students can sign in through /team and wait for assignment. Roles use `student`, `advisor`, `judge`, `organizer`; multiple roles in roster CSV are separated with `|`. The app supports multiple event grants without guessing which event the user means.

For local Supabase, install its CLI, start Docker, then run `supabase start`. Enable Google and set the local OAuth environment values only if testing real Google locally. Local email/password accounts do not bypass the production Google-identity check.

## Vercel

Create preview and production frontend projects with Vite, root directory `.`, build command `npm run build`, output `dist`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` separately for each target **before building**. `vercel.json` handles direct SPA links. `.vercelignore` excludes source archives and internal docs from uploads; the build never bundles internal program documents. Production promotion should follow successful migrations and rehearsal, never happen before the backend is ready.

## Event readiness

- Confirm the supplied rubric with organizers. The proposed AI-privacy penalty remains disabled. Criteria and weights are not editable through the app; after the first score the rubric version is fixed. Any substantive change requires a reviewed migration and assessment reconciliation.
- Create teams and set presentation order. Have students sign in through /team. Open Teams & roster → Pending and refresh the list. Confirm each email with the student, choose their team and click Assign. Students click Check team access. Use People for later changes.
- In Graders, select active advisors who can score all teams and all five workshops. Each team and workshop has one shared score. Individual assignments remain active independently. Remove both kinds of access to revoke grading.
- Open submissions when ready and optionally set an automatic closing time in **Pacific time**. Draft work is allowed before opening but all student changes stop at the cutoff.
- Optional project ZIPs upload directly to the private project-zips bucket. Set the global Storage limit to 50 MB. Replacements and detached uploads consume storage. Check usage before the event. Treat files as untrusted and never run student code on a judging device.
- Verify presentation and demo links on the actual judging device. PDFs are private, immutable files; signed links expire after two minutes and can be refreshed. External links can change independently of the saved submission snapshot.
- Confirm the judge roster and material links before opening judging. Scoring starts locked; explicitly unlock after the rubric and graders are ready.
- Every judge assesses every submitted team. Save a draft during a pitch; complete the review after checking all five scores and evidence for any 1 or 4.
- Keep scoring unlocked while scorers are correcting their work, then lock it before deliberation and final exports.

## Paper fallback and imports

Use organizer **Paper scores & imports** for direct entry or CSV preview. Checkpoint imports: `team,checkpoint,score,observation,scorer_email`. Judge imports use one row per judge and team with the five criterion keys plus evidence JSON, private notes and student feedback. Do not import already-averaged judge scores. Roster imports: `name,email,roles,team,active`.

Preview uses the actual mutation validators in rolled-back transactions. It does not save any scores. Invalid rows block the full apply; duplicate keys are flagged; replacements require explicit confirmation. Repeated imports update the same unique assessment rather than add points. Scoring locks apply to paper entry and imports too: explicitly unlock to correct, then relock.

Private observations and judge notes stay restricted. Student-facing feedback is released with its own switch and can be withdrawn; this sends no emails and does not publish scores or projects.

## Deliberation, corrections and recovery

- Export submitted versions, checkpoint scores and judge scores before deliberation and after final corrections. Private-note exports are explicitly labelled; store them for organizer use only.
- Checkpoint scores range from 1 to 4, with 20 possible progress points and 20 pitch points. Missing scores remain unscored. Results are provisional until all five checkpoints and all three panel judges complete reviews for the latest submission. In Results → Pitch judges, choose three active judges. Changing the panel recalculates every team without changing individual reviews. Other judges can review but their scores do not count. Correct individual reviews while judging is open and scoring is unlocked. Pitch is the sum of the three totals divided by three. The totals CSV retains pitch_sum for exact calculations before rounding. Reviews referencing an older corrected submission are flagged as stale and must be completed again before the team is final-ranked.
- Best Overall uses exact total then pitch score. Remaining ties require deliberation. Most Growth uses completed checkpoint totals, then revision-log review and advisor observations. Criterion award candidates are shown; record the final decision and rationale in Results.
- Exceptional project corrections require a reason and, after judging opens, acknowledgment that judges may have reviewed another version. Previous submissions and referenced PDFs are never overwritten.
- Draft save conflicts preserve form contents. Ask the teammate to copy their unsaved text, then reload the latest saved version. Judge and team draft recovery copies are scoped to the signed-in user and event; they are cleared on explicit sign-out. Team drafts are saved locally for recovery, not automatically submitted to the server. A version mismatch offers the copy for manual reconciliation rather than silently restoring it.
- A successful online save is authoritative; an unsaved indicator is not. Failed operations retain input and allow retry. No fully offline operation is promised.
- Use the Supabase project's managed backup/export procedures in addition to the application CSVs; CSVs do not contain uploaded PDFs. Audit history in the app is the latest 100 changes; the full `audit_log` remains in the database for database export. Never delete artifacts referenced by submissions.

## Required hosted rehearsal

Real Google OAuth, redirects, Supabase Storage upload/download and hosted RLS need a preview-project test before event use. Use synthetic accounts for cross-team access tests, then have organizers confirm their actual roster. Verify each role on phones and the event laptop, a 44-student save exercise, advisor rotation handover, a paper-score import, locked deadlines, feedback release/withdrawal, export access and replay/navigation back to the landing. There is no automatic gallery publication in v1.
