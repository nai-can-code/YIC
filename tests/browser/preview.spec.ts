import { zipSync } from "fflate";
const deck = zipSync({"[Content_Types].xml": new Uint8Array(), "ppt/presentation.xml": new Uint8Array()});
import { test, expect } from "@playwright/test";

test.beforeEach(async ({page}) => {
  // Keep the preview inside its sample submission window.
  await page.clock.setFixedTime(new Date("2026-12-21T20:00:00Z"));
});

test("local team preview saves drafts separately, attaches a PPTX and submits a snapshot", async ({
  page,
}) => {
  const external: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes(".supabase.co")) external.push(r.url());
  });
  await page.goto("http://127.0.0.1:5178/preview/team");
  await page.locator(".project-object").waitFor({ timeout: 45000 });
  await expect(page.getByText(/Give judges view access/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Team Cedar" })).toBeVisible();
  await expect(
    page.getByLabel("Presentation link", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByLabel("Demo or prototype link", { exact: true }),
  ).toBeVisible();
  await expect(
    page
      .locator(".submission-actions")
      .getByRole("button", { name: "Save draft", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText("Save draft keeps changes for your team.", { exact: false }),
  ).toHaveCount(0);
  await page
    .getByLabel("Project name", { exact: true })
    .fill("Our saved sample");
  await page.locator(".project-tools>summary").click();
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Draft saved.");
  await page.getByText("Submission details", { exact: true }).click();
  await page.getByText("View submitted version", { exact: false }).click();
  await expect(page.locator("details .project-preview h2")).toHaveText(
    "Neighbourhood learning exchange",
  );
  await page.getByLabel("Or upload a PPTX", { exact: false }).setInputFiles({
    name: "sample-deck.pptx",
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    buffer: Buffer.from(deck),
  });
  await expect(page.getByRole("status")).toContainText("PPTX uploaded");
  const input = page.getByLabel(/Project ZIP/);
  await input.setInputFiles({
    name: "fake.zip",
    mimeType: "application/zip",
    buffer: Buffer.alloc(100),
  });
  await expect(page.getByRole("alert")).toContainText("nonempty ZIP");
  await input.setInputFiles({
    name: "source.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(
      "UEsDBBQAAAAAAJm1k12CidH3BQAAAAUAAAAKAAAAaW5kZXguaHRtbEhlbGxvUEsBAhQDFAAAAAAAmbWTXYKJ0fcFAAAABQAAAAoAAAAAAAAAAAAAAIABAAAAAGluZGV4Lmh0bWxQSwUGAAAAAAEAAQA4AAAALQAAAAAA",
      "base64",
    ),
  });
  await expect(page.getByRole("status")).toContainText("ZIP uploaded");
  await page.getByRole("button", { name: "Update submission" }).click();
  await expect(page.getByRole("status")).toHaveText("Submission received.");
  await page.reload();
  await expect(page.getByLabel("Project name", { exact: true })).toHaveValue(
    "Our saved sample",
  );
  await page.getByText("Submission details", { exact: true }).click();
  await page.getByText("View submitted version", { exact: false }).click();
  await expect(page.locator("details .project-preview h2")).toHaveText(
    "Our saved sample",
  );
  await expect(
    page.getByRole("link", { name: "Download presentation" }).first(),
  ).toHaveAttribute("href", /^blob:/);
  await expect(
    page.locator("details .project-preview").getByText(/Download ZIP/),
  ).toBeVisible();
  expect(external).toEqual([]);
});

test("advisor preview opens an assignment, saves level one and advances", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:5178/preview/advisor");
  await expect(
    page.getByRole("heading", {
      name: "Workshop 1 · Problem Statement Design",
    }),
  ).toBeVisible();
  await page.getByText("What to look for", { exact: true }).click();
  await expect(page.locator(".checkpoint-reference p")).toContainText(
    "Deliverable: A clear Problem Statement and Research Pack",
  );
  const paragraphs = page.locator(".score-options .score-description");
  await expect(paragraphs).toHaveCount(4);
  for (const paragraph of await paragraphs.all())
    await expect(paragraph).toBeVisible();
  await expect(paragraphs.first()).toContainText("concrete consequence");
  await page.getByLabel("1 Point · Attention").check();
  await page
    .getByLabel("Private observation")
    .fill("The team still needs to separate assumptions from evidence.");
  await page.getByRole("button", { name: "Save checkpoint" }).click();
  await expect(
    page.getByText("Team Cedar: checkpoint saved.", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("1 of 2 teams scored")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Team Juniper.",
  );
  await page.reload();
  await page.getByRole("button", { name: /Team Cedar/ }).click();
  await expect(page.getByLabel("1 Point · Attention")).toBeChecked();
});

test("judge preview scores all criteria, autosaves and safely leaves a fresh edit", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:5178/preview/judge");
  await page.locator(".project-queue a").first().click();
  await expect(page).toHaveURL(/preview\/judge\/projects\/sample-team-1/);
  await expect(page.locator(".criterion")).toHaveCount(1);
  for (let i = 0; i < 5; i++) {
    await expect(page.locator(".rating label > span:first-of-type")).toHaveText(["4","3","2","1"]);
    await expect(page.locator(".rating .score-description")).toHaveCount(4);
    if (i === 0) await expect(page.locator(".rating .score-description").first()).toContainText("Identifies the affected people");
    await page.locator(".rating .score-description").nth(1).click();
    await expect(page.getByRole("radio", { name: "3", exact: true })).toBeChecked();
    await page.getByRole("button", { name: "Next", exact: false }).click();
  }
  await page
    .getByLabel("Feedback for the team")
    .fill(
      "A clear starting point. Keep testing with the people you want to support.",
    );
  await expect(page.getByRole("status")).toHaveText("Draft saved");
  await page
    .getByRole("button", { name: "Complete review", exact: false })
    .click();
  await expect(page.getByRole("status")).toHaveText("Review complete");
  await page
    .getByLabel("Private notes")
    .fill("A last observation, saved before leaving.");
  await page.getByRole("link", { name: "All projects" }).click();
  await expect(page).toHaveURL(/preview\/judge$/);
  await expect(page.locator(".project-queue a").first()).toContainText("Draft");
  await page.locator(".project-queue a").first().click();
  await expect(page.getByLabel("Private notes")).toHaveValue(
    "A last observation, saved before leaving.",
  );
});

test("preview workspaces and a full five-criterion review fit desktop and phones", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const width of [1440, 820, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of [
      "team",
      "advisor",
      "judge",
      "judge/projects/sample-team-1",
    ]) {
      await page.goto("http://127.0.0.1:5178/preview/" + path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
      ).toBe(false);
      await page.screenshot({
        path: `test-results/preview-${path.replaceAll("/", "-")}-${width}.png`,
        fullPage: true,
      });
    }
  }
  expect(errors).toEqual([]);
});

test("a judge cannot complete with missing scores or skip required evidence", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:5178/preview/judge/projects/sample-team-1");
  await page.getByRole("button", { name: "Notes and completion" }).click();
  await page
    .getByRole("button", { name: "Complete review", exact: false })
    .click();
  await expect(page.locator(".criterion h2")).toHaveText(
    "Understanding of the problem",
  );
  await page.getByRole("radio", { name: "4", exact: true }).check();
  await page.getByRole("button", { name: "Next", exact: false }).click();
  await expect(page.locator(".criterion h2")).toHaveText(
    "Understanding of the problem",
  );
  await expect(page.getByLabel("Evidence", { exact: false })).toBeFocused();
  await page
    .getByLabel("Evidence", { exact: false })
    .fill("Named sources and a clearly explained root cause.");
  await page.getByRole("button", { name: "Next", exact: false }).click();
  await expect(page.locator(".criterion h2")).toHaveText("Impact");
  await page
    .getByRole("button", { name: "Criterion 1:", exact: false })
    .click();
  await expect(
    page.getByRole("radio", { name: "4", exact: true }),
  ).toBeChecked();
  await expect(page.getByLabel("Evidence", { exact: false })).toHaveValue(
    "Named sources and a clearly explained root cause.",
  );
});

test("advisors retain unsaved observations when cancelling an assignment change", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:5178/preview/advisor");
  await page.getByLabel("Private observation").fill("Keep this observation.");
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("button", { name: /Team Juniper/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Team Cedar.",
  );
  await expect(page.getByLabel("Private observation")).toHaveValue(
    "Keep this observation.",
  );
});

test("presentation surface attaches a link, replaces it with a dropped PPTX and preserves project copy", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto("http://127.0.0.1:5178/preview/team");
  await page.locator(".project-object").waitFor({ timeout: 45000 });
  await page
    .getByLabel("Presentation link", { exact: true })
    .fill("https://docs.google.com/presentation/d/sample");
  await page.getByRole("button", { name: "Attach link", exact: false }).click();
  await expect(page.locator(".presentation-stage")).toHaveAttribute(
    "data-attached",
    "true",
  );
  await expect(page.locator(".presentation-stage h2")).toHaveText(
    "docs.google.com",
  );
  await page.locator(".project-tools>summary").click();
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Draft saved.");
  await page.reload();
  await expect(page.locator(".presentation-stage")).toHaveAttribute(
    "data-attached",
    "true",
  );
  const title = await page
    .getByLabel("Project name", { exact: true })
    .inputValue();
  const transfer = await page.evaluateHandle((bytes) => {
    const data = new DataTransfer();
    data.items.add(
      new File([new Uint8Array(bytes)], "our-team-deck.pptx", {
        type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      }),
    );
    return data;
  }, Array.from(deck));
  await page
    .locator(".presentation-stage")
    .dispatchEvent("drop", { dataTransfer: transfer });
  await expect(page.getByRole("status")).toContainText("PPTX uploaded");
  await expect(page.locator(".presentation-stage h2")).toHaveText(
    "our-team-deck.pptx",
  );
  await expect(page.getByLabel("Project name", { exact: true })).toHaveValue(
    title,
  );
  await page.locator(".project-tools>summary").click();
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Draft saved.");
  await page.reload();
  await expect(page.locator(".presentation-stage h2")).toHaveText(
    "our-team-deck.pptx",
  );
  await transfer.dispose();
});

test("invalid presentation replacements keep the attached material and entered text", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto("http://127.0.0.1:5178/preview/team");
  await page.locator(".project-object").waitFor({ timeout: 45000 });
  await page
    .getByLabel("Presentation link", { exact: true })
    .fill("http://example.com/presentation");
  await page.getByRole("button", { name: "Attach link", exact: false }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Use a complete HTTPS link.",
  );
  await page
    .getByLabel("Presentation link", { exact: true })
    .fill("https://example.com/presentation");
  await page.getByRole("button", { name: "Attach link", exact: false }).click();
  await page
    .getByLabel("Project name", { exact: true })
    .fill("Keep my project title");
  await page.getByLabel("Or upload a PPTX", { exact: false }).setInputFiles({
    name: "slides.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4"),
  });
  await expect(page.getByRole("alert")).toHaveText("Choose a PPTX of at most 20 MB.");
  await page.getByLabel("Or upload a PPTX", { exact: false }).setInputFiles({
    name: "not-a-real.pptx",
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    buffer: Buffer.from("not a PPTX"),
  });
  await expect(page.getByRole("alert")).toHaveText("This file is not a PPTX.");
  await expect(page.locator(".presentation-stage h2")).toHaveText(
    "example.com",
  );
  await expect(page.getByLabel("Project name", { exact: true })).toHaveValue(
    "Keep my project title",
  );
});

test("project preview keeps the presentation sheet and returns to the same unsaved draft", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto("http://127.0.0.1:5178/preview/team");
  await page.locator(".project-object").waitFor({ timeout: 45000 });
  await page
    .getByLabel("Project name", { exact: true })
    .fill("Our project, still a draft");
  await page
    .getByLabel("Presentation link", { exact: true })
    .fill("https://example.com/our-deck");
  await page.getByRole("button", { name: "Attach link", exact: false }).click();
  await page.locator(".project-tools>summary").click();
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(
    page.locator(".submission-preview .project-object"),
  ).toBeVisible();
  await expect(
    page.locator(".submission-preview .project-object-copy h2"),
  ).toHaveText("Our project, still a draft");
  await expect(
    page.locator(".submission-preview .presentation-stage a").first(),
  ).toHaveAttribute("href", "https://example.com/our-deck");
  await expect(
    page.getByText("Change presentation", { exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Back to editing", exact: false })
    .click();
  await expect(page.getByLabel("Project name", { exact: true })).toHaveValue(
    "Our project, still a draft",
  );
});

test("participant workspace hides grading information", async ({ page }) => {
  await page.goto("http://127.0.0.1:5178/preview/team");
  await expect(page.getByLabel("Project name", { exact: true })).toBeVisible();
  await expect(
    page.getByText(/Workshop rubric|Checkpoint result|Private observation/),
  ).toHaveCount(0);
});

test("hover previews a checkpoint choice without changing the score", async ({page}) => {
  await page.goto("http://127.0.0.1:5178/preview/advisor");
  const cards = page.locator(".score-options label");
  await expect(cards).toHaveCount(4);
  for (const card of await cards.all()) {
    await card.hover();
    await expect(card).toHaveCSS("background-color", "rgb(252, 242, 223)");
    await expect(card.locator("input")).not.toBeChecked();
  }
  await cards.last().click();
  await expect(cards.last()).toHaveCSS("background-color", "rgb(231, 167, 53)");
});
