import type { Workspace } from "./types";
import { date } from "./types";
export default function OrganizerOverview({
  data,
  onNavigate,
}: {
  data: Workspace;
  onNavigate: (section: string) => void;
}) {
  const {
    event,
    teams,
    roster,
    submissions,
    assessments,
    results,
    assignments,
    checkpoints,
  } = data;
  const students = roster.filter(
    (person) => person.active && person.roles.includes("student"),
  );
  const judges = roster.filter(
    (person) => person.pitch_judge,
  );
  const submitted = new Set(submissions.map((s) => s.team_id)).size;
  const completed = results.reduce((sum, r) => sum + r.review_count, 0);
  const expectedReviews = submitted * 3;
  const needsAdvisor = roster.some(
    (r) => r.active && r.roles.includes("advisor") && r.checkpoint_grader,
  )
    ? []
    : teams.filter((team) =>
        checkpoints.some(
          (cp) =>
            !assignments.some(
              (a) =>
                a.team_id === team.id &&
                a.checkpoint === cp.number &&
                a.advisor_email,
            ),
        ),
      );
  const unassignedStudents = students.filter(
    (person) => !data.memberships.some((m) => m.email === person.email),
  );
  const ready = [
    {
      label: "Checkpoint graders assigned",
      done: teams.length > 0 && !needsAdvisor.length,
    },
  ];
  const task = !teams.length
    ? { area: "Teams", title: "Create the teams.", action: "Teams & roster" }
    : unassignedStudents.length
      ? {
          area: "Roster",
          title: `${unassignedStudents.length} ${unassignedStudents.length === 1 ? "student needs" : "students need"} a team.`,
          action: "Teams & roster",
        }
      : teams.length > submitted
        ? {
            area: "Submissions",
            title: `${teams.length - submitted} ${teams.length - submitted === 1 ? "project still" : "projects still"} to come.`,
            action: "Submissions",
          }
        : needsAdvisor.length
          ? {
              area: "Graders",
              title: `${needsAdvisor.length} ${needsAdvisor.length === 1 ? "team needs" : "teams need"} advisors.`,
              action: "Graders",
            }
          : ready.some((check) => !check.done)
            ? {
                area: "Setup",
                title: "Finish event setup.",
                action: "Settings",
              }
            : assessments.length < teams.length * checkpoints.length
              ? {
                  area: "Checkpoints",
                  title: `${teams.length * checkpoints.length - assessments.length} results to record.`,
                  action: "Paper scores & imports",
                }
              : judges.length !== 3
                ? { area: "Judging", title: "Choose three pitch judges.", action: "Results" }
              : completed < expectedReviews
                ? {
                    area: "Judging",
                    title: `${expectedReviews - completed} reviews to complete.`,
                    action: "Results",
                  }
                : {
                    area: "Results",
                    title: "Ready for deliberation.",
                    action: "Results",
                  };
  return (
    <>
      <div className="admin-overview-composition">
        <section className="admin-submission-feature">
          <div className="admin-feature-caption">
            <span>Submissions</span>
            <span>{event.submissions_open ? "Open" : "Closed"}</span>
          </div>
          <div className="admin-feature-number">
            <strong>{submitted}</strong>
            <span>/ {teams.length}</span>
          </div>
          <h2>Projects received.</h2>
          <button onClick={() => onNavigate("Submissions")}>
            View submissions <span aria-hidden="true">↗</span>
          </button>
        </section>
        <section className="admin-next-task">
          <span className="admin-task-area">{task.area}</span>
          <h2>{task.title}</h2>
          <button onClick={() => onNavigate(task.action)}>
            {task.action} <span aria-hidden="true">↗</span>
          </button>
        </section>
      </div>
      <div className="admin-scoring-strip">
        <div>
          <strong>
            {assessments.length}
            <span> / {teams.length * checkpoints.length}</span>
          </strong>
          <span>Checkpoint scores</span>
        </div>
        <div>
          <strong>
            {completed}
            <span> / {expectedReviews}</span>
          </strong>
          <span>Judge reviews</span>
        </div>
        <div>
          <strong>
            {students.length}
            <span> / 44</span>
          </strong>
          <span>Students on roster</span>
        </div>
      </div>
      <section className="admin-team-progress">
        <div className="admin-section-toolbar">
          <h2>Team progress</h2>
          <span className="admin-context">
            {event.submission_deadline
              ? `Cutoff ${date(event.submission_deadline)}`
              : "Cutoff not set"}
          </span>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Team / project</th>
                <th>Checkpoints</th>
                <th>Reviews</th>
              </tr>
            </thead>
            <tbody>
              {teams.map((team) => (
                <tr key={team.id}>
                  <th scope="row">
                    <strong>{team.name}</strong>
                    <span className="admin-project-name">
                      {submissions.find((s) => s.team_id === team.id)?.content
                        .title || "Not submitted"}
                    </span>
                  </th>
                  <td>
                    {assessments.filter((a) => a.team_id === team.id).length} /{" "}
                    {checkpoints.length}
                  </td>
                  <td>
                    {
                      results.find(r => r.team_id === team.id)?.review_count ?? 0
                    }{" "}
                    /{" "}
                    {submissions.some((s) => s.team_id === team.id)
                      ? 3
                      : 0}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!teams.length && (
          <p className="admin-empty">
            Teams will appear here once they’re added.
          </p>
        )}
      </section>
      <details className="admin-disclosure admin-readiness">
        <summary>
          Event setup{" "}
          <span>
            {ready.filter((check) => check.done).length} / {ready.length}{" "}
            complete
          </span>
        </summary>
        <ul>
          {ready.map((check) => (
            <li key={check.label}>
              <span aria-hidden="true">{check.done ? "✓" : "○"}</span>
              {check.label}
            </li>
          ))}
        </ul>
        <button onClick={() => onNavigate("Settings")}>Event settings ↗</button>
      </details>
    </>
  );
}
