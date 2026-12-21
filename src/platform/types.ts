export type Role = "student" | "advisor" | "judge" | "organizer";
export const rolePaths: Record<Role, string> = {
  student: "/team",
  advisor: "/advisor",
  judge: "/judge",
  organizer: "/organizer",
};
export const roleNames: Record<Role, string> = {
  student: "Team workspace",
  advisor: "Checkpoint scoring",
  judge: "Judging",
  organizer: "Organizer workspace",
};
export interface Event {
  id: string;
  name: string;
  timezone: string;
  submission_deadline: string | null;
  submissions_open: boolean;
  judging_open: boolean;
  scoring_locked: boolean;
  rubric_confirmed: boolean;
  materials_verified: boolean;
  support_owner: string;
  current_checkpoint: number;
  feedback_released: boolean;
  rubric_version: string;
  rubric_started_at: string | null;
}
export interface Roster {
  checkpoint_grader?: boolean;
  id: string;
  event_id: string;
  email: string;
  name: string;
  roles: Role[];
  active: boolean;
}
export interface Team {
  id: string;
  event_id: string;
  name: string;
  presentation_order: number;
}
export interface Content {
  title: string;
  description: string;
  demo_url: string;
  presentation_url: string;
  zip_id?: string | null;
  artifact_id: string | null;
}
export const emptyContent: Content = {
  title: "",
  description: "",
  demo_url: "",
  presentation_url: "",
  artifact_id: null,
};
export interface Project {
  team_id: string;
  event_id: string;
  content: Content;
  version: number;
  updated_at: string;
  updated_by: string | null;
}
export interface Submission {
  id: string;
  team_id: string;
  event_id: string;
  number: number;
  content: Content;
  submitted_at: string;
  submitted_by: string;
  correction_reason: string | null;
}
export interface Checkpoint {
  number: number;
  title: string;
  requirements: string[];
}
export interface Assessment {
  team_id: string;
  checkpoint: number;
  score: number;
  observation: string;
  scorer_email: string;
  version: number;
  updated_at: string;
  entered_by: string;
  source: string;
}
export interface Criterion {
  key: string;
  title: string;
  elements: string[];
  levels: string[];
  guidance: string;
  position: number;
}
export interface Review {
  id: string;
  team_id: string;
  judge_email: string;
  submission_id: string;
  scores: Record<string, number>;
  evidence: Record<string, string>;
  private_notes: string;
  status: "draft" | "complete";
  version: number;
  updated_at: string;
  source: string;
  entered_by: string;
}
export interface Feedback {
  review_id: string;
  team_id: string;
  body: string;
}
export interface Result {
  team_id: string;
  name: string;
  progress: string | null;
  progress_sum?: number | null;
  workshops?: Record<string, {count: number; sum: number; average: string | null}> | null;
  pitch: number | null;
  total: string | null;
  checkpoint_count: number;
  review_count: number;
  expected_judges: number;
  complete: boolean;
  stale_reviews: number;
  overall_rank: number | null;
  progress_rank: number | null;
  criteria: Record<string, number> | null;
}
export interface Workspace {
  event: Event;
  teams: Team[];
  checkpoint_view?: {id: string; name: string; counts: Record<number, number>}[] | null;
  memberships: { email: string; team_id: string }[];
  projects: Project[];
  submissions: Submission[];
  checkpoints: Checkpoint[];
  criteria: Criterion[];
  assignments: { team_id: string; checkpoint: number; advisor_email: string }[];
  assessments: Assessment[];
  reviews: Review[];
  feedback: Feedback[];
  artifacts: { id: string; name: string; path: string }[];
  pending?: { email: string; name: string }[];
  roster: Roster[];
  results: Result[];
  awards: { award: string; team_id: string; rationale: string }[];
  audit: {
    id: number;
    actor: string;
    action: string;
    target: string;
    created_at: string;
    reason: string | null;
  }[];
}
export const date = (s: string | null) =>
  s
    ? new Intl.DateTimeFormat("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "America/Los_Angeles",
      }).format(new Date(s)) + " Pacific"
    : "Not set";
export const score = (n: string | number | null | undefined) =>
  n == null
    ? "—"
    : String(n);
export function safeDestination(path: string | null) {
  return path &&
    /^\/(team|advisor|judge|organizer|workspaces)(\/[^?#\\]*)?$/.test(path)
    ? path
    : "/workspaces";
}
