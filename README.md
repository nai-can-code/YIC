# YIC — Youth Innovation Challenge

**Connecting Supabase with the account owner? Start with the [setup-call checklist](docs/setup-call-checklist.md).**

An interactive website and event platform for the Youth Innovation Challenge, taking place **December 20–23, 2026, in San Jose, California**.

The landing page moves from the original lightbulb entrance through a possibilities wheel, four program days, the “Made at YIC” type sequence and a gallery of student projects. Team submissions, advisor checkpoints, judging and event administration live in separate workspaces.

Built with **React, TypeScript and Vite**, with **Supabase** for Google sign-in, database permissions and private presentation storage. Prepared for hosting on **Vercel**.

## Run locally

Use Node.js 24, matching the CI environment.

```sh
npm ci
npm run dev
```

Open the address printed by Vite, normally [localhost:5173](http://localhost:5173/).

- `/` plays the lightbulb entrance.
- `/?view=page` skips the entrance for reviewing the page.
- **Start again** in the closing replays the entrance.
- Reduced-motion preferences are respected.

The landing page runs without backend credentials. Until Supabase and Google OAuth are connected, sign-in shows a setup message and remains disabled.

## Workspaces

| Workspace | Route | Purpose |
| --- | --- | --- |
| Team | `/team` | Shared project drafts, presentation links or PPTX files, optional project ZIPs (50 MB), and versioned submissions. |
| Advisor | `/advisor` | Team shortcuts, workshop selection, scores and private observations. |
| Judge | `/judge` | Submitted projects, rubric reviews, private notes and student-facing feedback. |
| Organizer | `/organizer` | Rosters, teams, graders, event controls, score imports, results and exports. |

Access is controlled by an organizer-managed roster. Google sign-in does not provide public registration or let users assign themselves roles.

For local interface testing without OAuth, the development server provides sample workspaces:

```text
/preview/team
/preview/advisor
/preview/judge
/preview/organizer
```

Sample data stays in the current browser. These routes and their sample-data adapter are excluded from production builds.

## Connect Supabase and Google sign-in

Copy the environment template:

```sh
cp .env.example .env.local
```

Set the two frontend values:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
```

Use separate preview and production Supabase projects. Apply the migrations and seed, configure Google OAuth and callback URLs, then create the initial organizer roster entry. Keep service-role keys and the Google client secret out of frontend environment variables.

See [platform setup and event operations](docs/platform-operations.md) for the complete setup, roster imports, scoring rules, feedback release and recovery procedures. Hosted authentication and storage must be rehearsed before event use; local tests do not replace that integration check.

## Deploy to Vercel

Import this repository using `main` as the production branch.

| Setting | Value |
| --- | --- |
| Framework | Vite |
| Root directory | `.` |
| Build command | `npm run build` |
| Output directory | `dist` |

The landing page can deploy before backend setup. To enable the workspaces, configure the matching Supabase environment values in Vercel before building and complete the setup above.

[`vercel.json`](vercel.json) handles direct workspace URLs and the OAuth callback. Production builds serve `dist`. This repository contains the active application and required assets only.

## Checks

| Command | Checks |
| --- | --- |
| `npm run typecheck` | TypeScript. |
| `npm run build` | TypeScript and the production bundle. |
| `npm test` | Database policies, submissions, scoring, imports and motion calculations. |
| `npm run test:e2e` | Browser journeys, responsive layouts, access flows and scrolling. |
| `npm run preview` | Serves the built production app locally. |

Browser tests use installed Google Chrome on macOS. On Linux, install Chromium and its dependencies with `npx playwright install --with-deps chromium` first. The browser checks start their own test servers.

[GitHub Actions](.github/workflows/platform-ci.yml) runs installation, TypeScript, the production build, database tests and browser checks for pull requests and pushes to `main` or `codex/**`.

## Repository guide

| Location | Contents |
| --- | --- |
| [`src/landing/`](src/landing/) | Active landing page, bulb entrance and scroll-driven scenes. |
| [`src/platform/`](src/platform/) | Authentication, role workspaces and application services. |
| [`public/`](public/) | Fonts, project screenshots and partner artwork. |
| [`supabase/`](supabase/) | Database migrations, seed data and server-side functions. |
| [`tests/`](tests/) | Database, domain and browser checks. |

The landing entrypoint is [`src/landing/PosterStudy.tsx`](src/landing/PosterStudy.tsx).

## Development archive

Earlier creative prototypes, design studies, alternate assets and development history are kept in the separate [YIC-archive repository](https://github.com/Aydinm1/YIC-archive). The active source tree contains only the current application; existing shared commit history is preserved.
