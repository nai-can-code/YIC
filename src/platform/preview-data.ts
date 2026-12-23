/** Sample fixtures, included only for local development or an explicit hosted demo. */
import type { Session } from "@supabase/supabase-js";
import type {
  Workspace,
  Role,
  Content,
  Project,
  Review,
  Assessment,
} from "./types";
import rubric from "./preview-rubric.json";
const KEY = "yic-local-preview-v1",
  eventId = "20260000-0000-0000-0000-000000000001";
const now = () => new Date().toISOString();
export const previewEmail = (role: Role) => `${role}@preview.yic.invalid`;
export function previewSession(role: Role): Session {
  return {
    access_token: "local-preview",
    refresh_token: "",
    expires_in: 3600,
    token_type: "bearer",
    user: {
      id: `preview-${role}`,
      email: previewEmail(role),
      aud: "authenticated",
      app_metadata: {},
      user_metadata: {},
      created_at: now(),
    },
  };
}
export const previewRoster = (role: Role) => [
  {
    id: `preview-${role}`,
    event_id: eventId,
    name: {
      student: "Alex · sample student",
      advisor: "Sam · sample advisor",
      judge: "Jordan · sample judge",
      organizer: "Organizer",
    }[role],
    email: previewEmail(role),
    roles: [role],
    active: true,
  },
];
function seed(): Workspace {
  const teams = ["Team Cedar", "Team Juniper", "Team Willow", "Team Maple"].map(
    (name, i) => ({
      id: `sample-team-${i + 1}`,
      event_id: eventId,
      name,
      presentation_order: i + 1,
    }),
  );
  const contents: Content[] = [
    {
      title: "Neighbourhood learning exchange",
      description:
        "A shared space where students can ask for help, share a skill and find someone nearby to learn with. Our prototype explores matching people by what they want to learn and what they can offer.",
      demo_url: "",
      presentation_url: "",
      artifact_id: null,
    },
    {
      title: "A clearer route to care",
      description:
        "An early concept for helping families find local health resources. The team explored what information needs to be checked by a person before it can be shared.",
      demo_url: "",
      presentation_url: "https://example.com/sample-presentation",
      artifact_id: null,
    },
    {
      title: "Water, when it matters",
      description:
        "A prototype exploring how a community could share useful water information and flag supply interruptions. The team tested how to keep information current and understandable.",
      demo_url: "",
      presentation_url: "https://example.com/sample-presentation",
      artifact_id: null,
    },
    {
      title: "Room to grow",
      description:
        "A concept connecting small growers with local knowledge and seasonal advice. The team considered how advice could work with limited connectivity.",
      demo_url: "",
      presentation_url: "https://example.com/sample-presentation",
      artifact_id: null,
    },
  ];
  return {
    event: {
      id: eventId,
      name: "YIC 2026",
      timezone: "America/Los_Angeles",
      submission_deadline: "2026-12-23T02:00:00Z",
      submissions_open: true,
      judging_open: true,
      scoring_locked: false,
      rubric_confirmed: true,
      materials_verified: true,
      support_owner: "Sample organizer",
      current_checkpoint: 1,
      feedback_released: false,
      rubric_version: "2026-v2",
      rubric_started_at: null,
    },
    teams,
    memberships: [
      { email: previewEmail("student"), team_id: teams[0].id },
      { email: "teammate@preview.yic.invalid", team_id: teams[0].id },
    ],
    projects: [
      {
        event_id: eventId,
        team_id: teams[0].id,
        content: contents[0],
        version: 1,
        updated_at: now(),
        updated_by: previewEmail("student"),
      },
    ],
    submissions: teams.map((team, i) => ({
      id: `sample-submission-${i + 1}`,
      event_id: eventId,
      team_id: team.id,
      number: 1,
      content: {
        ...contents[i],
        presentation_url: "https://example.com/sample-presentation",
      },
      submitted_at: now(),
      submitted_by: previewEmail("student"),
      correction_reason: null,
    })),
    checkpoints: rubric.checkpoints,
    criteria: rubric.criteria,
    assignments: rubric.checkpoints.flatMap((cp) =>
      teams.slice(0, 2).map((t) => ({
        team_id: t.id,
        checkpoint: cp.number,
        advisor_email: previewEmail("advisor"),
      })),
    ),
    assessments: [],
    reviews: [],
    feedback: [],
    artifacts: [],
    roster: [],
    results: [],
    awards: [],
    audit: [],
  };
}
function read(): Workspace {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return seed();
}
function write(data: Workspace) {
  localStorage.setItem(KEY, JSON.stringify(data));
}
export function resetPreview() {
  localStorage.removeItem(KEY);
  indexedDB.deleteDatabase("yic-preview-files");
  for (const key of Object.keys(localStorage))
    if (/^yic-(project|review):preview-/.test(key))
      localStorage.removeItem(key);
}
export function previewProject(teamId: string) {
  return read().projects.find((p) => p.team_id === teamId)!;
}
function conflict() {
  throw {
    code: "40001",
    message:
      "This draft changed in another tab. Your text is still here. Reload the latest version before saving.",
  };
}
export async function previewRpc(
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  await new Promise((resolve) => setTimeout(resolve, 180));
  const data = read(),
    teamId = String(args.p_team),
    at = now();
  if (name === "workspace") {
    const role = args.p_role as Role;
    if (role === "organizer") {
      const students = Array.from({ length: 44 }, (_, index) => ({
        id: `sample-student-${index + 1}`,
        event_id: eventId,
        name: `Sample student ${String(index + 1).padStart(2, "0")}`,
        email:
          index === 0
            ? previewEmail("student")
            : `student-${index + 1}@preview.yic.invalid`,
        roles: ["student"] as Role[],
        active: true,
      }));
      const staff = (["advisor", "judge", "organizer"] as Role[]).flatMap(
        previewRoster,
      );
      return {
        ...data,
        roster: [...students, ...staff],
        memberships: students.map((student, index) => ({
          email: student.email,
          team_id: data.teams[index % data.teams.length].id,
        })),
        results: data.teams.map((team) => ({
          team_id: team.id,
          name: team.name,
          progress: null,
          pitch: null,
          total: null,
          checkpoint_count: data.assessments.filter(
            (a) => a.team_id === team.id,
          ).length,
          review_count: data.reviews.filter(
            (r) => r.team_id === team.id && r.status === "complete",
          ).length,
          expected_judges: 1,
          complete: false,
          stale_reviews: 0,
          overall_rank: null,
          progress_rank: null,
          criteria: null,
        })),
      };
    }

    if (role === "student") {
      const mine = data.teams[0].id;
      return {
        ...data,
        assignments: [], assessments: [],
        teams: data.teams.filter((t) => t.id === mine),
        submissions: data.submissions.filter((s) => s.team_id === mine),
        reviews: [],
        feedback: data.event.feedback_released
          ? data.feedback.filter((f) => f.team_id === mine)
          : [],
        roster: [],
      };
    }
    return {
      ...data,
      projects: [],
      feedback: role === "judge" ? data.feedback : [],
      roster: [],
    };
  }
  if (location.pathname.startsWith("/preview/organizer"))
    throw new Error(
      "This organizer preview is for viewing. Connect Supabase to save changes.",
    );
  if (name === "save_project") {
    if (
      data.event.submission_deadline &&
      Date.now() >= Date.parse(data.event.submission_deadline)
    )
      throw new Error("The submission deadline has passed.");
    const old = data.projects.find((p) => p.team_id === teamId);
    if ((old?.version || 0) !== args.p_version) conflict();
    const content = structuredClone(args.p_content) as Content;
    if (content.title.length > 120 || content.description.length > 1500)
      throw new Error("Check the project name and description limits.");
    for (const url of [content.demo_url, content.presentation_url])
      if (url && !/^https:\/\//i.test(url))
        throw new Error("Use an HTTPS link.");
    if (args.p_submit) {
      if (!data.event.submissions_open || !data.event.submission_deadline)
        throw new Error("Submissions have not opened.");
      if (
        !content.title.trim() ||
        !content.description.trim() ||
        (!content.presentation_url && !content.artifact_id)
      )
        throw new Error(
          "Add a project name, description and presentation before submitting.",
        );
      const number =
        Math.max(
          0,
          ...data.submissions
            .filter((s) => s.team_id === teamId)
            .map((s) => s.number),
        ) + 1;
      data.submissions.unshift({
        id: crypto.randomUUID(),
        event_id: eventId,
        team_id: teamId,
        number,
        content: structuredClone(content),
        submitted_at: at,
        submitted_by: previewEmail("student"),
        correction_reason: null,
      });
    }
    const project: Project = {
      team_id: teamId,
      event_id: eventId,
      content,
      version: (old?.version || 0) + 1,
      updated_at: at,
      updated_by: previewEmail("student"),
    };
    data.projects = [
      project,
      ...data.projects.filter((p) => p.team_id !== teamId),
    ];
    write(data);
    return { project };
  }
  if (data.event.scoring_locked) throw new Error("Scoring is locked.");
  if (name === "save_checkpoint") {
    const checkpoint = Number(args.p_checkpoint),
      old = data.assessments.find(
        (a) => a.team_id === teamId && a.checkpoint === checkpoint,
      );
    if ((old?.version || 0) !== args.p_version) conflict();
    if (
      ![1, 2, 3, 4].includes(args.p_score as number) ||
      !String(args.p_observation || "").trim()
    )
      throw new Error("Choose a score and add a private observation.");
    const saved: Assessment = {
      team_id: teamId,
      checkpoint,
      score: Number(args.p_score),
      observation: String(args.p_observation),
      scorer_email: previewEmail("advisor"),
      entered_by: previewEmail("advisor"),
      source: "online",
      version: (old?.version || 0) + 1,
      updated_at: at,
    };
    data.assessments = [
      saved,
      ...data.assessments.filter(
        (a) => !(a.team_id === teamId && a.checkpoint === checkpoint),
      ),
    ];
    write(data);
    return saved;
  }
  if (name === "save_review") {
    if (!data.event.judging_open) throw new Error("Judging has not opened.");
    const old = data.reviews.find((r) => r.team_id === teamId),
      scores = args.p_scores as Record<string, number>,
      evidence = args.p_evidence as Record<string, string>;
    if ((old?.version || 0) !== args.p_version) conflict();
    if (args.p_complete)
      for (const c of data.criteria) {
        if (![1, 2, 3, 4].includes(scores[c.key]))
          throw new Error("Score every criterion before completing.");
        if ([1, 4].includes(scores[c.key]) && !evidence[c.key]?.trim())
          throw new Error("Add evidence for each score of 1 or 4.");
      }
    const saved: Review = {
      id: old?.id || crypto.randomUUID(),
      team_id: teamId,
      judge_email: previewEmail("judge"),
      submission_id: data.submissions.find((s) => s.team_id === teamId)!.id,
      scores,
      evidence,
      private_notes: String(args.p_notes || ""),
      status: args.p_complete ? "complete" : "draft",
      version: (old?.version || 0) + 1,
      updated_at: at,
      source: "online",
      entered_by: previewEmail("judge"),
    };
    data.reviews = [saved, ...data.reviews.filter((r) => r.team_id !== teamId)];
    data.feedback = [
      {
        review_id: saved.id,
        team_id: teamId,
        body: String(args.p_feedback || ""),
      },
      ...data.feedback.filter((f) => f.review_id !== saved.id),
    ];
    write(data);
    return saved;
  }
  throw new Error("This action is unavailable in local preview.");
}
// PPTX files remain on this device; no sample material is sent to Supabase.
async function files() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("yic-preview-files", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("pdfs");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function previewUpload(file: File) {
  if (location.pathname.startsWith("/preview/organizer"))
    throw new Error(
      "This organizer preview is for viewing. Connect Supabase to save changes.",
    );
  const id = crypto.randomUUID(),
    db = await files();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("pdfs", "readwrite");
      tx.objectStore("pdfs").put(file, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
  const data = read();
  data.artifacts.push({ id, name: file.name, path: id });
  write(data);
  return id;
}
export async function previewDownload(id: string) {
  const db = await files();
  try {
    return await new Promise<string>((resolve, reject) => {
      const request = db.transaction("pdfs").objectStore("pdfs").get(id);
      request.onsuccess = () =>
        request.result
          ? resolve(URL.createObjectURL(request.result))
          : reject(
              new Error("Local presentation not found. Reattach it from your device."),
            );
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}
