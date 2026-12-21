import { test, expect, type Page } from "@playwright/test";
const E = "20260000-0000-0000-0000-000000000001",
  T = "team-one",
  S = "submission-one",
  user = "user-one";
const content = {
  title: "Community prototype",
  description: "Our team is exploring an idea together.",
  demo_url: "https://example.com/demo",
  presentation_url: "https://example.com/presentation",
  artifact_id: null,
};
function workspace() {
  return {
    event: {
      id: E,
      name: "YIC 2026",
      timezone: "America/Los_Angeles",
      submission_deadline: "2099-12-23T06:00:00Z",
      submissions_open: true,
      judging_open: true,
      scoring_locked: false,
      rubric_confirmed: true,
      materials_verified: true,
      support_owner: "Organizer",
      current_checkpoint: 1,
      feedback_released: false,
      rubric_version: "2026-v1",
    },
    teams: [{ id: T, name: "Team One", presentation_order: 1, event_id: E }],
    memberships: [{ email: "student@example.com", team_id: T }],
    projects: [
      {
        team_id: T,
        event_id: E,
        content,
        version: 1,
        updated_at: new Date().toISOString(),
        updated_by: "student@example.com",
      },
    ],
    submissions: [
      {
        id: S,
        event_id: E,
        team_id: T,
        number: 1,
        content,
        submitted_at: new Date().toISOString(),
        submitted_by: "student@example.com",
      },
    ],
    checkpoints: [
      {
        number: 1,
        title: "Understanding the issue",
        requirements: ["Name the problem.", "Separate facts and assumptions."],
      },
    ],
    criteria: [
      {
        key: "impact",
        title: "Impact",
        elements: ["Who benefits?"],
        levels: [
          "Unclear",
          "General benefit",
          "Three elements",
          "All elements",
        ],
        guidance: "",
        position: 1,
      },
    ],
    assignments: [
      { team_id: T, checkpoint: 1, advisor_email: "advisor@example.com" },
    ],
    assessments: [],
    reviews: [],
    feedback: [],
    artifacts: [],
    roster: [
      {
        id: "r",
        event_id: E,
        email: "organizer@example.com",
        name: "Organizer",
        roles: ["organizer"],
        active: true,
      },
      {
        id: "a",
        event_id: E,
        email: "advisor@example.com",
        name: "Advisor",
        roles: ["advisor"],
        active: true,
      },
      {
        id: "j",
        event_id: E,
        email: "judge@example.com",
        name: "Judge",
        roles: ["judge"],
        active: true,
      },
    ],
    results: [
      {
        team_id: T,
        name: "Team One",
        progress: null,
        pitch: null,
        total: null,
        checkpoint_count: 0,
        review_count: 0,
        expected_judges: 1,
        complete: false,
        stale_reviews: 0,
        overall_rank: null,
        progress_rank: null,
      },
    ],
    audit: [],
    awards: [],
  };
}
async function connect(page: Page, role: string) {
  const data = workspace();
  const email = `${role}@example.com`;
  const calls: { name: string; body: any }[] = [];
  await page.addInitScript(
    ({ email, user }) => {
      localStorage.setItem(
        "sb-yic-test-auth-token",
        JSON.stringify({
          access_token: "header.payload.signature",
          refresh_token: "synthetic-test-only",
          expires_at: 4102444800,
          expires_in: 3600,
          token_type: "bearer",
          user: {
            id: user,
            email,
            aud: "authenticated",
            role: "authenticated",
            app_metadata: { provider: "google" },
            user_metadata: {},
            created_at: "2026-01-01T00:00:00Z",
          },
        }),
      );
    },
    { email, user },
  );
  await page.route("https://yic-test.supabase.co/**", async (route) => {
    const url = new URL(route.request().url());
    const name = url.pathname.split("/").pop()!;
    let result: any = [];
    const body =
      route.request().method() === "POST"
        ? route.request().postDataJSON()
        : null;
    calls.push({ name, body });
    if (name === "roster")
      result =
        role === "new"
          ? []
          : [
              {
                id: "self",
                event_id: E,
                email,
                name: role,
                roles: data.roster.find((r) => r.email === email)?.roles || [
                  role,
                ],
                active: true,
              },
            ];
    else if (name === "workspace") result = data;
    else if (name === "save_project") {
      if (body.p_version === 1 && body.p_content.title === "Conflict") {
        await route.fulfill({
          status: 409,
          json: {
            code: "40001",
            message:
              "Another teammate saved changes. Reload the latest version before saving yours.",
          },
        });
        return;
      }
      result = {
        project: { ...data.projects[0], content: body.p_content, version: 2 },
      };
    } else if (name === "save_checkpoint") result = { version: 1 };
    else if (name === "save_review") result = { version: body.p_version + 1 };
    else if (name === "organizer_action") {
      if (body.p_action === "roster") {
        const person = data.roster.find((r) => r.email === body.p_data.email);
        if (person) Object.assign(person, body.p_data);
      }
      if (body.p_action === "team") {
        const id = body.p_data.id || "new-team";
        const existing = data.teams.find((team) => team.id === id);
        const team = { ...body.p_data, id, event_id: E };
        if (existing) Object.assign(existing, team);
        else data.teams.push(team);
        result = { ok: true, id };
      } else result = { ok: true };
    } else if (name === "import_scores")
      result = {
        valid: true,
        replacements: false,
        applied: body.p_apply,
        rows: [{ row: 1, key: "Team One:1", replacement: false, error: null }],
      };
    else if (name === "user") result = { id: user, email };
    await route.fulfill({ status: 200, json: result });
  });
  return { data, calls };
}
test("new teams can be renamed immediately without duplicate creation", async ({
  page,
}) => {
  const { calls } = await connect(page, "organizer");
  await page.goto("/organizer");
  await page
    .getByRole("button", { name: "Teams & roster", exact: true })
    .click();
  await page.getByLabel("Team name").fill("New team");
  await page.getByRole("button", { name: "Save team" }).click();
  await expect(page.getByRole("status")).toHaveText("Saved.");
  await page.getByLabel("Team name").fill("Corrected team");
  await page.getByRole("button", { name: "Save team" }).click();
  await expect(
    page.getByRole("button", { name: /Corrected team/ }),
  ).toBeVisible();
  const saves = calls.filter((c) => c.name === "organizer_action");
  expect(saves.map((c) => c.body.p_data.id)).toEqual(["", "new-team"]);
});
test("organizers edit their own roles and immediately switch workspaces", async ({
  page,
}) => {
  const { calls } = await connect(page, "organizer");
  await page.goto("/organizer");
  await page
    .getByRole("button", { name: "Teams & roster", exact: true })
    .click();
  await page.getByRole("button", { name: "Edit my roles" }).click();
  await expect(page.getByLabel("Google account email")).toHaveValue(
    "organizer@example.com",
  );
  await expect(page.getByLabel("Google account email")).toHaveAttribute(
    "readonly",
    "",
  );
  await expect(
    page.getByRole("checkbox", { name: "organizer", exact: true }),
  ).toBeDisabled();
  await expect(page.getByLabel("Access active")).toBeDisabled();
  await page.getByRole("checkbox", { name: "judge", exact: true }).check();
  await page.getByRole("button", { name: "Save roster access" }).click();
  await expect(
    page.getByRole("link", { name: "Switch workspace" }),
  ).toBeVisible();
  const save = calls.find((c) => c.name === "organizer_action");
  expect(save?.body.p_data.roles).toEqual(["organizer", "judge"]);
  expect(save?.body.p_data.email).toBe("organizer@example.com");
  await page.getByRole("link", { name: "Switch workspace" }).click();
  await expect(page.getByRole("link", { name: "Judging" })).toBeVisible();
});
test("approved landing loads and access links are real routes", async ({
  page,
}) => {
  await page.goto("/?view=page");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "What happens when we bring our ideas together?",
  );
  const links = page.getByRole("link", { name: "My workspace" });
  await expect(links).toHaveCount(2);
  for (const link of await links.all()) await expect(link).toHaveAttribute("href", "/workspaces");
});
test("My workspace opens a single role directly", async ({page}) => {
  await connect(page, "advisor");
  await page.goto("/workspaces");
  await expect(page).toHaveURL(/\/advisor$/);
});
test("My workspace remembers a choice and still allows switching", async ({page}) => {
  const {data} = await connect(page, "organizer");
  data.roster.find(r => r.email === "organizer@example.com")!.roles.push("judge");
  await page.goto("/workspaces");
  await page.getByRole("link", {name:"Judging"}).click();
  await expect(page).toHaveURL(/\/judge$/);
  await page.goto("/workspaces");
  await expect(page).toHaveURL(/\/judge$/);
  await page.getByRole("link", {name:"Switch workspace"}).click();
  await expect(page.getByRole("link", {name:"Organizer workspace"})).toBeVisible();
});
test("My workspace lets an unassigned student request a team explicitly", async ({page}) => {
  const {calls} = await connect(page, "new");
  await page.goto("/workspaces");
  await page.getByRole("link", {name:"Request a team"}).click();
  await expect.poll(() => calls.some(c => c.name === "request_team")).toBe(true);
});
test("Google sign-in preserves a direct destination", async ({ page }) => {
  await page.goto("/judge/projects/example");
  await expect(page).toHaveURL(/login\?next=/);
  await expect(
    page.getByRole("button", { name: "Continue with Google" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Sign in to YIC.",
  );
});
test("team save conflicts preserve unsaved input", async ({ page }) => {
  const { calls } = await connect(page, "student");
  await page.goto("/team");
  await page.locator(".project-object").waitFor({ timeout: 45000 });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Team One");
  await page.getByLabel("Project name", { exact: true }).fill("Conflict");
  await page.locator(".project-tools>summary").click();
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Another teammate");
  await expect(page.getByLabel("Project name", { exact: true })).toHaveValue(
    "Conflict",
  );
  await expect(
    page.getByRole("button", { name: "Reload latest draft" }),
  ).toBeVisible();
  expect(calls.filter((c) => c.name === "save_project")).toHaveLength(1);
});
test("team draft and explicit submission use distinct actions", async ({
  page,
}) => {
  const { calls } = await connect(page, "student");
  await page.goto("/team");
  await page.locator(".project-object").waitFor({ timeout: 45000 });
  await page.getByLabel("Project name", { exact: true }).fill("Saved idea");
  await page.locator(".project-tools>summary").click();
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Draft saved");
  expect(calls.find((c) => c.name === "save_project")?.body.p_submit).toBe(
    false,
  );
  await page.getByRole("button", { name: "Update submission" }).click();
  await expect
    .poll(() => calls.filter((c) => c.name === "save_project").length)
    .toBe(2);
  expect(calls.filter((c) => c.name === "save_project")[1].body.p_submit).toBe(
    true,
  );
});
test("advisor reaches an assigned team and saves level one", async ({
  page,
}) => {
  const { calls } = await connect(page, "advisor");
  await page.goto("/advisor");
  await page.getByLabel("1 Point · Attention").check();
  await page
    .getByLabel("Private observation")
    .fill("Team has not cleared the checkpoint.");
  await page.getByRole("button", { name: "Save checkpoint" }).click();
  await expect
    .poll(() => calls.some((c) => c.name === "save_checkpoint"))
    .toBe(true);
  expect(calls.find((c) => c.name === "save_checkpoint")?.body.p_score).toBe(1);
});
test("judge autosaves without disabling inputs and requires evidence", async ({
  page,
}) => {
  const { calls } = await connect(page, "judge");
  await page.goto("/judge/projects/" + T);
  await page.getByRole("radio", { name: "4", exact: true }).check();
  await page.getByLabel("Evidence").fill("Observed specific benefit.");
  await expect
    .poll(() => calls.filter((c) => c.name === "save_review").length)
    .toBeGreaterThan(0);
  await expect(page.getByLabel("Evidence")).toBeEnabled();
  await expect(page.getByLabel("Evidence")).toHaveAttribute("required", "");
  await page.getByLabel("Evidence").fill("Specific observed benefit.");
  await page.getByRole("button", { name: "Next", exact: false }).click();
  await page.getByLabel("Private notes").fill("Private notes stay separate.");
  await page
    .getByLabel("Feedback for the team")
    .fill("Keep testing your assumptions.");
  await page.getByRole("button", { name: "Complete review" }).click();
  await expect
    .poll(() =>
      calls.some((c) => c.name === "save_review" && c.body.p_complete),
    )
    .toBe(true);
});
test("organizer import requires a preview and results stay provisional", async ({
  page,
}) => {
  await connect(page, "organizer");
  await page.goto("/organizer");
  await page
    .getByRole("navigation", { name: "Organizer sections" })
    .getByRole("button", { name: "Paper scores & imports", exact: true })
    .click();
  await page.getByText("Paste CSV instead", { exact: true }).click();
  await page
    .getByLabel("Or paste CSV")
    .fill(
      "team,checkpoint,score,observation,scorer_email\nTeam One,1,2,Observed growth,advisor@example.com",
    );
  await expect(
    page.getByRole("button", { name: "Apply validated import" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Preview import" }).click();
  await expect(
    page.getByRole("cell", { name: "Ready", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Apply validated import" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Results", exact: true }).click();
  await expect(
    page.getByText("Results are provisional.", { exact: false }),
  ).toBeVisible();
});
test("mobile workspaces fit and retain keyboard access", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await connect(page, "advisor");
  await page.goto("/advisor");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > innerWidth,
  );
  expect(overflow).toBe(false);
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to workspace" }),
  ).toBeFocused();
  await page.screenshot({
    path: "test-results/advisor-mobile.png",
    fullPage: true,
  });
});
test("judge recovery is reconciled before restoration and cleared on sign-out", async ({
  page,
}) => {
  await connect(page, "judge");
  const key = `yic-review:${user}:${E}:${T}:judge@example.com`;
  await page.addInitScript(
    ({ key }) =>
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 0,
          draft: {
            scores: { impact: 2 },
            evidence: {},
            notes: "Recovered thinking",
            feedback: "Recovered feedback",
          },
        }),
      ),
    { key },
  );
  await page.goto("/judge/projects/" + T);
  await expect(
    page.getByRole("button", { name: "Restore unsaved review" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Restore unsaved review" }).click();
  await page.getByRole("button", { name: "Notes and completion" }).click();
  await expect(page.getByLabel("Private notes")).toHaveValue(
    "Recovered thinking",
  );
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/login/);
  expect(
    await page.evaluate((key) => localStorage.getItem(key), key),
  ).toBeNull();
});
test("all workspaces are readable at desktop and mobile widths", async ({
  browser,
}) => {
  for (const role of ["student", "advisor", "judge", "organizer"]) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await connect(page, role);
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(role === "student" ? "/team" : "/" + role);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
      ).toBe(false);
      await page.screenshot({
        path: `test-results/${role}-${width}.png`,
        fullPage: true,
      });
    }
    await context.close();
  }
});
test("the approved automatic entrance and reduced-motion fallback remain", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".poster-study")).toHaveAttribute(
    "data-intro",
    "playing",
  );
  await expect(page.locator(".poster-study")).toHaveAttribute(
    "data-intro",
    "complete",
    { timeout: 6000 },
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(page.locator(".poster-study")).toHaveAttribute(
    "data-intro",
    "complete",
  );
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("failed judge saves keep the form and can be retried", async ({
  page,
}) => {
  await connect(page, "judge");
  let fail = true;
  await page.route("**/rest/v1/rpc/save_review", async (route) => {
    if (fail) {
      await route.fulfill({
        status: 503,
        json: { message: "Connection interrupted. Please retry." },
      });
    } else await route.fallback();
  });
  await page.goto("/judge/projects/" + T);
  await page.getByRole("button", { name: "Notes and completion" }).click();
  await page.getByLabel("Private notes").fill("Do not lose this note.");
  await expect(page.getByRole("alert")).toContainText("Connection interrupted");
  await expect(page.getByLabel("Private notes")).toHaveValue(
    "Do not lose this note.",
  );
  fail = false;
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Draft saved");
});

test("recovery from an older server version is never silently restored", async ({
  page,
}) => {
  await connect(page, "judge");
  await page.addInitScript(
    ({ key }) =>
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 99,
          draft: {
            scores: { impact: 2 },
            evidence: {},
            notes: "Older local note",
            feedback: "",
          },
        }),
      ),
    { key: `yic-review:${user}:${E}:${T}:judge@example.com` },
  );
  await page.goto("/judge/projects/" + T);
  await expect(
    page.getByText(
      "Unsaved work was found, but the server version has changed.",
      { exact: false },
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Restore unsaved review" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Notes and completion" }).click();
  await expect(page.getByLabel("Private notes")).toHaveValue("");
});

test("unconfigured app reports pending setup without fake sign-in", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:5178/login");
  await expect(
    page.getByText("Google sign-in is being connected.", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Continue with Google" }),
  ).toBeDisabled();
});

test("team draft recovery survives a reload without submitting", async ({
  page,
}) => {
  const { calls } = await connect(page, "student");
  await page.goto("/team");
  await page.locator(".project-object").waitFor({ timeout: 45000 });
  await page
    .getByLabel("Project name", { exact: true })
    .fill("Unsaved project revision");
  page.once("dialog", (dialog) => dialog.accept());
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Restore project changes" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Restore project changes" }).click();
  await expect(page.getByLabel("Project name", { exact: true })).toHaveValue(
    "Unsaved project revision",
  );
  expect(calls.filter((c) => c.name === "save_project")).toHaveLength(0);
});

test("participant sign-in requests a team without granting access", async ({
  page,
}) => {
  const { calls } = await connect(page, "new");
  await page.goto("/team");
  await expect(page.getByText("Waiting for your team.")).toBeVisible();
  expect(calls.some((c) => c.name === "request_team")).toBeTruthy();
  expect(calls.some((c) => c.name === "workspace")).toBeFalsy();
});
test("organizer assigns a waiting student", async ({ page }) => {
  const { data, calls } = await connect(page, "organizer");
  Object.assign(data, {
    pending: [{ email: "new@example.com", name: "New Student" }],
  });
  await page.goto("/organizer");
  await page
    .getByRole("button", { name: "Teams & roster", exact: true })
    .click();
  await page.getByRole("button", { name: /Pending/ }).click();
  await page.getByLabel("Team for new@example.com").selectOption(T);
  await page.getByRole("button", { name: "Assign", exact: true }).click();
  await expect
    .poll(() => calls.find((c) => c.name === "approve_student")?.body)
    .toEqual({ p_event: E, p_email: "new@example.com", p_team: T });
});

test("50 MB ZIP uploads in chunks and recovers from an interrupted chunk", async ({
  page,
}) => {
  const { calls } = await connect(page, "student");
  await page.route("**/rpc/prepare_artifact", (route) =>
    route.fulfill({ json: { id: "zip-test", path: "team/source.zip" } }),
  );
  let offset = 0,
    interrupted = false;
  const chunks: number[] = [];
  await page.route("https://yic-test.storage.supabase.co/**", async (route) => {
    const request = route.request();
    const headers: Record<string, string> = {
      "Tus-Resumable": "1.0.0",
      "Access-Control-Expose-Headers":
        "Location, Upload-Offset, Upload-Length, Tus-Resumable",
      "Upload-Length": String(50 * 1024 * 1024),
    };
    if (request.method() === "POST") {
      headers.Location = request.url() + "/1";
      await route.fulfill({ status: 201, headers });
      return;
    }
    if (request.method() === "PATCH") {
      if (offset && !interrupted) {
        interrupted = true;
        await route.fulfill({ status: 503, headers });
        return;
      }
      const bytes = request.postDataBuffer()!.length;
      chunks.push(bytes);
      offset += bytes;
    }
    headers["Upload-Offset"] = String(offset);
    await route.fulfill({
      status: request.method() === "HEAD" ? 200 : 204,
      headers,
    });
  });
  await page.goto("/team");
  await page.getByLabel(/Project ZIP/).evaluate((el) => {
    const transfer = new DataTransfer();
    transfer.items.add(
      new File(
        ["PK\x03\x04", new Uint8Array(50 * 1024 * 1024 - 4)],
        "project.zip",
      ),
    );
    (el as HTMLInputElement).files = transfer.files;
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(page.getByRole("status")).toContainText("ZIP uploaded", {
    timeout: 20000,
  });
  expect(interrupted).toBe(true);
  expect(chunks).toEqual([...Array(8).fill(6 * 1024 * 1024), 2 * 1024 * 1024]);
  expect(calls.find((c) => c.name === "register_artifact")?.body.p_id).toBe(
    "zip-test",
  );
});

test("organizer can select an all-team grader", async ({ page }) => {
  const { data, calls } = await connect(page, "organizer");
  data.roster.forEach((r) => Object.assign(r, { checkpoint_grader: false }));
  await page.goto("/organizer");
  await page.getByRole("button", { name: "Graders", exact: true }).click();
  await page.getByRole("checkbox", { name: /advisor@example.com/ }).click();
  await expect
    .poll(() => calls.find((c) => c.body?.p_action === "grader")?.body.p_data)
    .toEqual({ email: "advisor@example.com", enabled: true });
});

test("nine team shortcuts retain the team across workshops", async ({
  page,
}) => {
  const { data } = await connect(page, "advisor");
  data.teams = Array.from({ length: 9 }, (_, i) => ({
    id: "t" + i,
    name: "Team " + (i + 1),
    presentation_order: i + 1,
    event_id: E,
  }));
  data.checkpoints = Array.from({ length: 5 }, (_, i) => ({
    number: i + 1,
    title: "Workshop",
    requirements: [],
  }));
  data.assignments = data.teams.flatMap((t) =>
    data.checkpoints.map((c) => ({
      team_id: t.id,
      checkpoint: c.number,
      advisor_email: "advisor@example.com",
    })),
  );
  await page.goto("/advisor");
  const nav = page.getByRole("navigation", { name: "Switch team" });
  await expect(nav.getByRole("button")).toHaveCount(9);
  await nav.getByRole("button", { name: "Team 9" }).click();
  await page.getByRole("combobox", { name: "Workshop" }).selectOption("5");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Team 9.");
  await expect(page.getByRole("heading", { level: 2 })).toContainText(
    "Workshop 5",
  );
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
});

test("view-only advisors browse nine teams and five workshop rubrics without grading", async ({ page }) => {
  const { data, calls } = await connect(page, "advisor");
  data.teams = [];
  data.assignments = [];
  data.checkpoints = Array.from({ length: 5 }, (_, i) => ({
    number: i + 1, title: "Workshop", requirements: [],
  }));
  Object.assign(data, { checkpoint_view: Array.from({length: 9}, (_, i) => ({
    id: "t" + i, name: "Team " + (i + 1), counts: i === 8 ? {5: 2} : {},
  })) });
  await page.goto("/advisor");
  const nav = page.getByRole("navigation", { name: "Switch team" });
  await expect(nav.getByRole("button")).toHaveCount(9);
  await nav.getByRole("button", { name: "Team 9" }).click();
  await page.getByRole("combobox", { name: "Workshop" }).selectOption("5");
  await expect(page.getByRole("heading", {level: 1})).toHaveText("Team 9.");
  await expect(page.getByText("View only · 2 of 3 graders finished")).toBeVisible();
  await expect(page.getByText(/Deliverable:/)).toBeVisible();
  await page.getByText("4 · Stretch").click();
  await expect(page.locator("details[open] p")).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByText("Save checkpoint")).toHaveCount(0);
  expect(calls.some(c => c.name === "save_checkpoint")).toBe(false);
});
