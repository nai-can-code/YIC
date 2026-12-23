# YIC setup call — Supabase, Google sign-in and Vercel

Use this in order while the account owner shares her screen. She stays signed into her own accounts; no shared passkey is needed. This guide configures the **main YIC site**, not the sample-data archive.

## 0. Before the call

- [ ] Open the main repository: [nai-can-code/YIC](https://github.com/nai-can-code/YIC).
- [ ] Confirm the current live address: **https://yic-eta.vercel.app**. Use this until the custom domain is connected.
- [ ] First organizer: **YOUR_ORGANIZER_EMAIL**, display name **YOUR_ORGANIZER_NAME**. This must be the exact Google account used to sign in.
- [ ] She can open [Supabase](https://supabase.com/dashboard), [Google Cloud](https://console.cloud.google.com/) and the YIC project in [Vercel](https://vercel.com/dashboard).
- [ ] Prepare the installation file on your computer, from the main repository folder:

```sh
node scripts/prepare-supabase-setup.mjs --email YOUR_ORGANIZER_EMAIL --name "YOUR_ORGANIZER_NAME"
```

This creates `.setup/yic-first-run.sql`, which is ignored by Git. Have the whole file ready to copy during the call. It contains the existing migration and seed plus the organizer entry, without API keys or Google secrets.

Optional: ask her to open **Supabase organization → Team / Members → Invite member** and invite your own Supabase account as a Developer. Accept from your own account. This avoids future shared-login problems; it is not required for this browser-based call. [Membership instructions](https://supabase.com/docs/guides/platform/access-control).

## 1. Create or select the YIC Supabase project — she clicks

- [ ] In Supabase, select the correct organization and **New project**, unless a dedicated, empty YIC project already exists.
- [ ] Name it `YIC Production`; choose the intended region and save the generated database password in her password manager. Review the plan shown before creating it.
- [ ] Wait until the project is ready. Confirm this is YIC, not GAP or another application's database.
- [ ] Record the project reference from the dashboard URL: `https://supabase.com/dashboard/project/PROJECT_REF`.
- [ ] Open the project's **Connect** dialog and copy its **Project URL**. It looks like `https://PROJECT_REF.supabase.co` — not a PostgreSQL connection string.
- [ ] Open **Project Settings → API Keys → Publishable and secret API keys** and copy the **Publishable key** (`sb_publishable_...`). A legacy **anon** key also works with this code. [Key locations and types](https://supabase.com/docs/guides/getting-started/api-keys).

**She sends you:** Project URL, publishable key and project reference. Keep her database password in her password manager; the steps below do not require sending it to you.

## 2. Install the app database — you supply SQL, she clicks Run

- [ ] She opens **SQL Editor → New query** in that YIC project.
- [ ] You send/paste the entire generated `.setup/yic-first-run.sql` file into the query. Verify its organizer email before running it.
- [ ] She clicks **Run** once. The file uses a transaction and refuses a database that already has public tables. If it refuses, stop and inspect the selected project; do not reset or delete anything.
- [ ] The final results show **seven checks, all `true`**: event, five checkpoints, five rubric criteria, organizer roster, private PPTX bucket, workspace API and row security.
- [ ] Open **Table Editor → roster**. Confirm `YOUR_ORGANIZER_EMAIL`, role `organizer`, and `active = true`.
- [ ] Set the global file limit in Storage settings to 50 MB. Confirm **project-zips** is private. Rehearse a ZIP upload and download with a test team.
- [ ] Open **Storage → presentations**. Confirm **Private**, PPTX-only, 20 MiB limit. The installer already creates the bucket and its policies; do not create a public replacement.

This step creates the real schema and initial event. It does **not** import the archive's fake teams, drafts or scores. Your Google Auth user appears only after you sign in.

If you need to recheck later, run [verify-setup.sql](../supabase/verify-setup.sql). To add another organizer later, edit and run [bootstrap-organizer.sql](../supabase/bootstrap-organizer.sql), not the full first-install file.

## 3. Create the Google sign-in client — she uses Google Cloud

- [ ] Select/create a Google Cloud project named `YIC`.
- [ ] Open **Google Auth Platform → Overview → Get started**, if setup has not been completed.
- [ ] Enter app name `YIC`, a monitored support email available in the selector, and a developer contact email; save the setup.
- [ ] Under **Audience**, choose **External**, since participants may use different Google accounts. Do not choose Personal, which only permits the creator's account. [Audience options](https://support.google.com/cloud/answer/15544987).
- [ ] Under **Data Access → Add or remove scopes**, keep just `openid`, `https://www.googleapis.com/auth/userinfo.email` and `https://www.googleapis.com/auth/userinfo.profile`. Save. [Required Supabase scopes](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).
- [ ] Open **Clients → Create client → Web application**. Name it `YIC Web`.
- [ ] Add these **Authorized JavaScript origins**:

```text
https://yic-eta.vercel.app
http://localhost:5173
http://127.0.0.1:5173
```

- [ ] Add this **Authorized redirect URI**, replacing `PROJECT_REF` with the reference from step 1:

```text
https://PROJECT_REF.supabase.co/auth/v1/callback
```

- [ ] Click **Create**. Keep the **Client ID** and **Client secret** available for step 4; save the secret in her password manager while it is shown. [Google client creation](https://developers.google.com/identity/protocols/oauth2/web-server#creatingcred).

**The two callback addresses are different:** Google's client uses the **Supabase** `/auth/v1/callback` above. Supabase's redirect allow-list uses the **website** `/auth/callback` below.

For the first rehearsal, Testing is sufficient with these basic sign-in scopes; adding your rehearsal accounts under **Audience → Test users** is useful if that section is offered. Google documents an exception to test-user restrictions for basic sign-in scopes. Before the event, review **Audience → Publish app** and any required Verification Center steps. Brand/name/logo verification is separate from connecting sign-in; do not add unrelated Gmail or Drive permissions. [Google's testing and production rules](https://support.google.com/cloud/answer/15549945).

## 4. Enable Google inside Supabase — she clicks

- [ ] In **Authentication → Sign In / Providers → User Signups**, keep **Allow new users to sign up** enabled so first-time Google users can obtain an Auth identity. The YIC roster still controls workspace access. [Signup setting](https://supabase.com/docs/guides/auth/general-configuration).
- [ ] Return to the YIC Supabase project → **Authentication → Sign In / Providers → Google** (some layouts label this simply **Providers**).
- [ ] Enable Google and paste the **Client ID** and **Client secret** from step 3 into their matching fields. **Save**. Leave unrelated advanced switches at their defaults.
- [ ] Confirm Supabase shows `https://PROJECT_REF.supabase.co/auth/v1/callback`; it must exactly match Google's Authorized redirect URI. [Provider setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).
- [ ] Open **Authentication → URL Configuration**.
- [ ] Set **Site URL** to:

```text
https://yic-eta.vercel.app
```

- [ ] Add these exact **Redirect URLs**, then save:

```text
https://yic-eta.vercel.app/auth/callback
http://localhost:5173/auth/callback
http://127.0.0.1:5173/auth/callback
```

These are the site's return addresses. Use exact production URLs rather than a broad wildcard. [Supabase redirect settings](https://supabase.com/docs/guides/auth/redirect-urls).

The Google secret stays in Supabase. You do not need to put it into `.env`, Vercel or GitHub.

## 5. Add the frontend values — you locally, she in Vercel

| Setting | Value | Where it goes |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Project URL from step 1 | Local `.env.local` and main YIC Vercel project |
| `VITE_SUPABASE_ANON_KEY` | Publishable key from step 1 | Local `.env.local` and main YIC Vercel project |
| `VITE_ENABLE_DEMO` | `false` | Main live site; optional locally |
| Google Client ID | Value from step 3 | Supabase Google provider only |
| Google Client secret | Value from step 3 | Supabase Google provider only |
| Database password | Saved when the project was created | Her password manager; only needed for later direct/CLI database administration |

The env variable is still named `ANON_KEY`, even when its value is the newer `sb_publishable_...` key. **Never use the secret/service-role key in a `VITE_` variable.**

- [ ] You create `.env.local` in the main repo root:

```dotenv
VITE_SUPABASE_URL=https://PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=PASTE_PUBLISHABLE_KEY_HERE
VITE_ENABLE_DEMO=false
```

- [ ] Restart your local dev server after changing it.
- [ ] She opens **Vercel → the project serving yic-eta.vercel.app → Settings → Environment Variables**.
- [ ] Add the same values to **Production**. If Preview is connected, give it a separate test Supabase project before using it for data-changing rehearsals.
- [ ] Check **Settings → Git** points to `nai-can-code/YIC`, production branch `main`. Build is Vite, root `.`, command `npm run build`, output `dist`.
- [ ] Open **Deployments → latest main deployment → ⋯ → Redeploy**. Wait for **Ready**; refresh the live site. Environment changes need a new build. [Vercel steps](https://vercel.com/docs/environment-variables/managing-environment-variables).

Do not change the archive's demo flag: its `/preview/...` pages intentionally remain sample-data pages.

## 6. Rehearse real access before ending the call

- [ ] In a fresh browser window, open **https://yic-eta.vercel.app/organizer**.
- [ ] Choose **Continue with Google** and sign in as **YOUR_ORGANIZER_EMAIL**.
- [ ] Confirm you return to the website and see the real organizer overview, not a Preview toolbar.
- [ ] Confirm an unrostered Google account gets no event workspace.
- [ ] Create the teams. Students sign in through /team and appear under Teams & roster → Pending. Verify their email and choose Assign. Assign students to teams and advisors to checkpoints. These are separate from successful Google authentication.
- [ ] Keep submissions/judging closed while organizing. In a dedicated test project/event, rehearse team save → PPTX upload → submit → advisor checkpoint → judge review → organizer result. Check another browser/account cannot read another team's private material.
- [ ] Before event use, complete advisor assignments, optionally set a Pacific submission deadline and intentionally open submissions/judging. Scoring starts locked by design. See [event operations](platform-operations.md).

**Connected** means real sign-in works. **Ready for participants** means the actual roster, submissions, private files and scoring have passed this hosted rehearsal. Local and sample-data tests do not replace it.

## If something fails

| Symptom | Check first |
| --- | --- |
| Google button is disabled | Both frontend env values are set for the correct Vercel environment, followed by redeploy |
| `redirect_uri_mismatch` from Google | Google's redirect URI is the Supabase `/auth/v1/callback`, with the correct project reference |
| Sent to localhost/wrong domain after Google | Supabase Site URL and exact website `/auth/callback` allow-list entry |
| `org_internal` / `client_user_mismatch` | Google audience must support participants; External, not Internal/Personal |
| `signup_disabled` | Supabase Allow new users to sign up is off |
| Signed in but no access | `public.roster` email, active status, roles and selected event; Google Auth user alone does not grant access |
| Missing table/function | First-install SQL did not finish, or frontend values point to the wrong Supabase project |
| Changes say they are locked | Organizer event settings: deadline, submissions, judging and scoring locks |
| `/preview/...` still has fake teams | Expected; use `/team`, `/advisor`, `/judge`, `/organizer` for real data |

## When the custom domain is ready

- [ ] Connect it in **Vercel → Settings → Domains** and confirm HTTPS works.
- [ ] Add its origin to the same Google client's Authorized JavaScript origins.
- [ ] Change Supabase Site URL to the new origin and add `https://YOUR_DOMAIN/auth/callback` to Redirect URLs. Keep old entries only while the old address is intentionally supported.
- [ ] Test sign-in starting and finishing on the new domain. The Supabase URL/key and Google's Supabase callback do not change merely because the website domain changes.

## Developer follow-up after dashboard installation

The one-paste installer applies the checked-in schema through SQL Editor; it does not write Supabase CLI migration history. Before a later CLI deployment, authenticate with your own invited account, link the correct project and mark the already-installed version applied. Do this only after confirming the install checks passed:

```sh
supabase login
supabase link --project-ref PROJECT_REF
supabase migration repair 202611280001 --status applied --remote
supabase migration list --remote
```

Future changes should be new versioned migrations. Do not run a hosted `db reset`. [Migration tooling](https://supabase.com/docs/reference/cli/supabase-migration-repair).
