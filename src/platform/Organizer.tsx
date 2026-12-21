import { useState, type ReactNode } from "react";
import {
  useWorkspace,
  WorkspaceFrame,
  Notice,
  date,
  ProjectPreview,
} from "./shared";
import { rpc, errorMessage } from "./client";
import { type Workspace, type Role, score } from "./types";
import { parseCSV, downloadCSV, pacificInput, pacificISO } from "./csv";
import OrganizerOverview from "./OrganizerOverview";
import { useAccess } from "./Auth";
import "./organizer.css";
import { TeamEditor } from "./Team";
import { CheckpointEditor } from "./Advisor";
import { ReviewEditor } from "./Judge";
const tabs = [
  "Overview",
  "Teams & roster",
  "Graders",
  "Submissions",
  "Paper scores & imports",
  "Results",
  "Settings",
  "History",
];
const sectionTitles: Record<string, string> = {
  Overview: "Overview.",
  "Teams & roster": "Teams & roster.",
  Graders: "Checkpoint graders.",
  Submissions: "The projects.",
  "Paper scores & imports": "Paper scores & imports.",
  Results: "Results.",
  Settings: "Event settings.",
  History: "Change history.",
};
const navigation = [
  { label: "Event", items: ["Overview", "Submissions", "Results"] },
  {
    label: "Manage",
    items: [
      "Teams & roster",
      "Graders",
      "Paper scores & imports",
      "Settings",
      "History",
    ],
  },
];
export default function Organizer() {
  const state = useWorkspace("organizer"),
    [tab, setTab] = useState("Overview");
  return (
    <WorkspaceFrame role="organizer" state={state}>
      {(data) => (
        <div className="admin-workspace">
          <aside className="admin-navigation">
            <p className="admin-event-name">{data.event.name}</p>
            <nav className="portal-tabs" aria-label="Organizer sections">
              {navigation.map((group) => (
                <div key={group.label} className="admin-nav-group">
                  <p>{group.label}</p>
                  {group.items.map((name) => (
                    <button
                      key={name}
                      aria-current={tab === name ? "page" : undefined}
                      onClick={() => setTab(name)}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              ))}
            </nav>
            <label className="admin-mobile-navigation">
              <span className="sr-only">Organizer section</span>
              <select
                aria-label="Organizer section"
                value={tab}
                onChange={(event) => setTab(event.target.value)}
              >
                {tabs.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </aside>
          <div className="admin-content">
            <header className="admin-page-heading">
              <h1>{sectionTitles[tab]}</h1>
            </header>
            <OrganizerPanel
              key={tab}
              tab={tab}
              data={data}
              reload={state.reload}
              onNavigate={setTab}
            />
          </div>
        </div>
      )}
    </WorkspaceFrame>
  );
}
function ExportMenu({ children }: { children: ReactNode }) {
  return (
    <details className="admin-export-menu">
      <summary>
        Export <span aria-hidden="true">↗</span>
      </summary>
      <div
        onClick={(event) => {
          if ((event.target as Element).closest("button")) {
            const details = event.currentTarget.closest("details");
            if (details) details.open = false;
          }
        }}
      >
        {children}
      </div>
    </details>
  );
}
function OrganizerPanel({
  tab,
  data,
  reload,
  onNavigate,
}: {
  tab: string;
  data: Workspace;
  reload: () => void;
  onNavigate: (section: string) => void;
}) {
  if (tab === "Teams & roster")
    return <TeamsRoster data={data} reload={reload} />;
  if (tab === "Graders") return <Graders data={data} reload={reload} />;
  if (tab === "Submissions") return <Submissions data={data} reload={reload} />;
  if (tab === "Paper scores & imports")
    return <Imports data={data} reload={reload} />;
  if (tab === "Results") return <Results data={data} reload={reload} />;
  if (tab === "Settings") return <Settings data={data} reload={reload} />;
  if (tab === "History")
    return (
      <section>
        <div className="admin-section-toolbar">
          <span className="admin-context">Latest 100 changes</span>
          <ExportMenu>
            <button onClick={() => downloadCSV("yic-audit.csv", data.audit)}>
              Export history
            </button>
          </ExportMenu>
        </div>
        {!data.audit.length && (
          <p className="admin-empty">No changes recorded yet.</p>
        )}
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>When</th>
                <th>Who</th>
                <th>Action</th>
                <th>Record</th>
              </tr>
            </thead>
            <tbody>
              {data.audit.map((a) => (
                <tr key={a.id}>
                  <td>{date(a.created_at)}</td>
                  <td>{a.actor}</td>
                  <td>{a.action}</td>
                  <td>{a.target}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    );
  return <OrganizerOverview data={data} onNavigate={onNavigate} />;
}

function useAction(data: Workspace, reload: () => void) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const run = async (
    action: string,
    value: unknown,
    approval?: { email: string; team: string },
  ) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await rpc<{ ok: boolean; id: string | null }>(
        approval ? "approve_student" : "organizer_action",
        approval
          ? {
              p_event: data.event.id,
              p_email: approval.email,
              p_team: approval.team,
            }
          : {
              p_event: data.event.id,
              p_action: action,
              p_data: value,
            },
      );
      reload();
      setMessage("Saved.");
      return result;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { run, error, busy, message };
}
function TeamsRoster({
  data,
  reload,
}: {
  data: Workspace;
  reload: () => void;
}) {
  const access = useAccess();
  const ownEmail = access.session?.user.email?.toLowerCase();
  const ownPerson = data.roster.find((r) => r.email === ownEmail);
  const a = useAction(data, reload),
    [rosterTab, setRosterTab] = useState("Teams"),
    [selectedEmail, setSelectedEmail] = useState(""),
    [team, setTeam] = useState({ id: "", name: "", presentation_order: 1 }),
    [person, setPerson] = useState({
      name: "",
      email: "",
      roles: ["student"] as Role[],
      team_id: "",
      active: true,
    });
  const pending = data.pending ?? [];
  const editingSelf = !!ownEmail && person.email === ownEmail;
  const editPerson = (email: string) => {
    const existing = data.roster.find((r) => r.email === email);
    setSelectedEmail(existing?.email || "");
    setPerson(
      existing
        ? {
            ...existing,
            team_id:
              data.memberships.find((m) => m.email === email)?.team_id || "",
          }
        : {
            name: "",
            email: "",
            roles: ["student"],
            team_id: "",
            active: true,
          },
    );
  };
  return (
    <div>
      <div className="admin-roster-tabs" aria-label="Roster views">
        {["Teams", "People", "Pending"].map((name) => (
          <button
            key={name}
            aria-pressed={rosterTab === name}
            onClick={() => setRosterTab(name)}
          >
            {name}{" "}
            <span>
              (
              {name === "Teams"
                ? data.teams.length
                : name === "Pending"
                  ? pending.length
                  : data.roster.length}
              )
            </span>
          </button>
        ))}
        {ownPerson && (
          <button
            className="admin-self-roles"
            type="button"
            onClick={() => {
              setRosterTab("People");
              editPerson(ownPerson.email);
            }}
          >
            Edit my roles
          </button>
        )}
      </div>
      <section className="admin-roster-pane" hidden={rosterTab !== "Teams"}>
        <div className="team-queue">
          {data.teams.map((t) => (
            <button key={t.id} onClick={() => setTeam(t)}>
              {t.name}
              <span>Order {t.presentation_order}</span>
            </button>
          ))}
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const result = await a.run("team", team);
            if (result && result.id) setTeam({ ...team, id: result.id });
          }}
        >
          <label>
            Team name
            <input
              required
              value={team.name}
              onChange={(e) => setTeam({ ...team, name: e.target.value })}
            />
          </label>
          <label>
            Presentation order
            <input
              type="number"
              min="0"
              required
              value={team.presentation_order}
              onChange={(e) =>
                setTeam({ ...team, presentation_order: Number(e.target.value) })
              }
            />
          </label>
          <div className="actions">
            <button className="primary" disabled={a.busy}>
              Save team
            </button>
            <button
              type="button"
              onClick={() =>
                setTeam({
                  id: "",
                  name: "",
                  presentation_order: data.teams.length + 1,
                })
              }
            >
              New team
            </button>
          </div>
        </form>
      </section>
      {rosterTab === "Pending" && (
        <section>
          <div className="admin-section-toolbar">
            <span>
              {pending.length
                ? "Confirm each student’s email before assigning a team."
                : "No students waiting."}
            </span>
            <button type="button" onClick={reload}>
              Refresh list
            </button>
          </div>
          {pending.map((student) => (
            <form
              className="pending-student"
              key={student.email}
              onSubmit={(event) => {
                event.preventDefault();
                const team_id = new FormData(event.currentTarget).get("team");
                void a.run("approve_student", null, {
                  email: student.email,
                  team: String(team_id),
                });
              }}
            >
              <div>
                <strong>{student.name}</strong>
                <br />
                {student.email}
              </div>
              <select
                name="team"
                required
                defaultValue=""
                aria-label={"Team for " + student.email}
              >
                <option value="" disabled>
                  Choose team
                </option>
                {data.teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <button
                className="primary"
                disabled={a.busy || !data.teams.length}
              >
                Assign
              </button>
            </form>
          ))}
        </section>
      )}
      <section className="admin-roster-pane" hidden={rosterTab !== "People"}>
        <label>
          Edit an existing person
          <select
            value={selectedEmail}
            onChange={(e) => editPerson(e.target.value)}
          >
            <option value="">Add a person</option>
            {data.roster.map((r) => (
              <option key={r.id} value={r.email}>
                {r.name} · {r.email}
              </option>
            ))}
          </select>
        </label>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const saved = await a.run("roster", person);
            if (saved) {
              setSelectedEmail(person.email);
              if (editingSelf) access.reload();
            }
          }}
        >
          <label>
            Name
            <input
              required
              value={person.name}
              onChange={(e) => setPerson({ ...person, name: e.target.value })}
            />
          </label>
          <label>
            Google account email
            <input
              type="email"
              required
              readOnly={!!selectedEmail}
              value={person.email}
              onChange={(e) =>
                setPerson({ ...person, email: e.target.value.toLowerCase() })
              }
            />
          </label>
          <fieldset>
            <legend>Roles</legend>
            {(["student", "advisor", "judge", "organizer"] as Role[]).map(
              (r) => (
                <label key={r} className="check">
                  <input
                    type="checkbox"
                    checked={person.roles.includes(r)}
                    disabled={editingSelf && r === "organizer"}
                    onChange={(e) =>
                      setPerson({
                        ...person,
                        roles: e.target.checked
                          ? [...person.roles, r]
                          : person.roles.filter((v) => v !== r),
                        team_id:
                          r === "student" && !e.target.checked
                            ? ""
                            : person.team_id,
                      })
                    }
                  />
                  {r}
                </label>
              ),
            )}
          </fieldset>
          {editingSelf && (
            <p>You can add other roles while keeping organizer access.</p>
          )}
          {person.roles.includes("student") && (
            <label>
              Team
              <select
                value={person.team_id}
                onChange={(e) =>
                  setPerson({ ...person, team_id: e.target.value })
                }
              >
                <option value="">Not assigned yet</option>
                {data.teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="check">
            <input
              type="checkbox"
              checked={person.active}
              disabled={editingSelf}
              onChange={(e) =>
                setPerson({ ...person, active: e.target.checked })
              }
            />
            Access active
          </label>
          <button className="primary" disabled={a.busy}>
            Save roster access
          </button>
        </form>
      </section>
      <Notice error={a.error} message={a.message} />
    </div>
  );
}
function Graders({ data, reload }: { data: Workspace; reload: () => void }) {
  const a = useAction(data, reload);
  return (
    <section>
      <p>
        Selected advisors can score all {data.teams.length} teams across all
        five workshops. Each team has one shared score per workshop.
      </p>
      {data.roster.some((r) => r.checkpoint_grader !== undefined) ? (
        <fieldset className="grader-list" disabled={a.busy}>
          <legend>All-team access</legend>
          {data.roster
            .filter((r) => r.active && r.roles.includes("advisor"))
            .map((r) => (
              <label className="check" key={r.id}>
                <input
                  type="checkbox"
                  checked={!!r.checkpoint_grader}
                  onChange={(e) =>
                    void a.run("grader", {
                      email: r.email,
                      enabled: e.target.checked,
                    })
                  }
                />
                <span>
                  {r.name} · {r.email}
                </span>
              </label>
            ))}
          {!data.roster.some(
            (r) => r.active && r.roles.includes("advisor"),
          ) && <p>Add an advisor in Teams & roster → People first.</p>}
        </fieldset>
      ) : (
        <p className="notice">
          All-team grading needs the checkpoint graders database update.
        </p>
      )}
      <Notice error={a.error} message={a.message} />
      <details className="reference">
        <summary>Individual assignments</summary>
        <p>These remain active when all-team access is turned off.</p>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Team</th>
                {data.checkpoints.map((c) => (
                  <th key={c.number}>
                    <span className="admin-checkpoint-number">
                      {String(c.number).padStart(2, "0")}
                    </span>
                    <span className="admin-checkpoint-title">{c.title}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.teams.map((t) => (
                <tr key={t.id}>
                  <th>{t.name}</th>
                  {data.checkpoints.map((c) => (
                    <td key={c.number}>
                      <select
                        aria-label={`${t.name}, checkpoint ${c.number}`}
                        disabled={a.busy}
                        value={
                          data.assignments.find(
                            (v) =>
                              v.team_id === t.id && v.checkpoint === c.number,
                          )?.advisor_email || ""
                        }
                        onChange={(e) =>
                          void a.run("assignment", {
                            team_id: t.id,
                            checkpoint: c.number,
                            advisor_email: e.target.value,
                          })
                        }
                      >
                        <option value="">Unassigned</option>
                        {data.roster
                          .filter(
                            (r) => r.active && r.roles.includes("advisor"),
                          )
                          .map((r) => (
                            <option key={r.id} value={r.email}>
                              {r.name}
                            </option>
                          ))}
                      </select>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
function Submissions({
  data,
  reload,
}: {
  data: Workspace;
  reload: () => void;
}) {
  const [teamId, setTeam] = useState(""),
    [correct, setCorrect] = useState(false);
  const selected = data.teams.find((t) => t.id === teamId);
  return (
    <section>
      <div className="admin-section-toolbar">
        {selected ? (
          <button
            className="admin-back"
            onClick={() => {
              setTeam("");
              setCorrect(false);
            }}
          >
            ← All teams
          </button>
        ) : (
          <span className="admin-context">
            {data.submissions.length} of {data.teams.length} projects submitted
          </span>
        )}
        <ExportMenu>
          <button
            onClick={() =>
              downloadCSV(
                "yic-submissions.csv",
                data.submissions.map((s) => ({ ...s, ...s.content })),
              )
            }
          >
            Export submitted versions
          </button>
        </ExportMenu>
      </div>
      {!selected && (
        <div className="team-queue admin-submission-list">
          {data.teams.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setTeam(t.id);
                setCorrect(false);
              }}
            >
              {t.name}
              <span>
                {data.submissions.find((s) => s.team_id === t.id)?.content
                  .title || "Not submitted"}
              </span>
            </button>
          ))}
        </div>
      )}
      {selected && (
        <>
          <p className="admin-context">{selected.name}</p>
          {!data.submissions.some((s) => s.team_id === teamId) && (
            <p className="admin-empty">No submitted project yet.</p>
          )}
          {data.submissions.find((s) => s.team_id === teamId) && (
            <ProjectPreview
              content={
                data.submissions.find((s) => s.team_id === teamId)!.content
              }
            />
          )}
          <details className="admin-disclosure">
            <summary>Material verification</summary>
            <p>
              Check that the presentation and prototype open on the judging
              device. External links may change after submission.
            </p>
          </details>
          <button
            className="admin-correction"
            onClick={() => setCorrect((v) => !v)}
          >
            Make an exceptional correction
          </button>
          {correct && (
            <TeamEditor
              key={selected.id}
              data={data}
              team={selected}
              reload={reload}
              organizer
            />
          )}
        </>
      )}
    </section>
  );
}
interface ImportReport {
  valid: boolean;
  replacements: boolean;
  applied: boolean;
  rows: {
    row: number;
    key: string;
    replacement: boolean;
    error: string | null;
  }[];
}
const examples: Record<string, string> = {
  roster: "name,email,roles,team,active\n",
  checkpoint: "team,checkpoint,score,observation,scorer_email\n",
  judge:
    "team,scorer_email,understanding,impact,responsible_ai,feasibility,communication,evidence,private_notes,feedback\n",
};
function Imports({ data, reload }: { data: Workspace; reload: () => void }) {
  const [kind, setKind] = useState("checkpoint"),
    [text, setText] = useState(examples.checkpoint),
    [report, setReport] = useState<ImportReport | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [replace, setReplace] = useState(false),
    [mode, setMode] = useState("csv"),
    [team, setTeam] = useState(data.teams[0]?.id || ""),
    [checkpoint, setCheckpoint] = useState(data.checkpoints[0]?.number || 1),
    [judge, setJudge] = useState("");
  const run = async (apply: boolean) => {
    setBusy(true);
    setError("");
    try {
      const rows = parseCSV(text);
      const next = await rpc<ImportReport>("import_scores", {
        p_event: data.event.id,
        p_kind: kind,
        p_rows: rows,
        p_apply: apply,
        p_replace: replace,
      });
      setReport(next);
      if (apply) reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section>
      <div className="actions admin-mode-toggle">
        <button aria-pressed={mode === "csv"} onClick={() => setMode("csv")}>
          CSV import
        </button>
        <button
          aria-pressed={mode === "paper"}
          onClick={() => setMode("paper")}
        >
          Enter a paper score
        </button>
      </div>
      {mode === "paper" ? (
        <>
          <label>
            Team
            <select value={team} onChange={(e) => setTeam(e.target.value)}>
              {data.teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Score type
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="checkpoint">Checkpoint</option>
              <option value="judge">Pitch review</option>
            </select>
          </label>
          {kind === "checkpoint" ? (
            <>
              <label>
                Checkpoint
                <select
                  value={checkpoint}
                  onChange={(e) => setCheckpoint(Number(e.target.value))}
                >
                  {data.checkpoints.map((c) => (
                    <option key={c.number} value={c.number}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </label>
              {team && (
                <CheckpointEditor
                  key={`${team}:${checkpoint}`}
                  data={data}
                  teamId={team}
                  number={checkpoint}
                  organizer
                  onSaved={reload}
                />
              )}
            </>
          ) : (
            <>
              <label>
                Original judge
                <select
                  value={judge}
                  onChange={(e) => setJudge(e.target.value)}
                >
                  <option value="">Choose a judge</option>
                  {data.roster
                    .filter((r) => r.active && r.roles.includes("judge"))
                    .map((r) => (
                      <option key={r.id} value={r.email}>
                        {r.name}
                      </option>
                    ))}
                </select>
              </label>
              {judge && team && (
                <ReviewEditor
                  key={`${team}:${judge}`}
                  data={data}
                  teamId={team}
                  judgeEmail={judge}
                  organizer
                  onSaved={reload}
                />
              )}
            </>
          )}
        </>
      ) : (
        <>
          <label>
            Import type
            <select
              value={kind}
              onChange={(e) => {
                setKind(e.target.value);
                setText(examples[e.target.value]);
                setReport(null);
                setReplace(false);
              }}
            >
              <option value="checkpoint">Checkpoint scores</option>
              <option value="judge">Individual judge reviews</option>
              <option value="roster">Roster</option>
            </select>
          </label>
          <details className="admin-disclosure">
            <summary>CSV format</summary>
            <p>
              Keep the headers below. Use exact team names and Google-account
              emails. For roster roles, separate multiple roles with |. Judge
              evidence is a JSON object keyed by criterion, required for scores
              of 1 or 4. Imports accept raw scores, never judge averages.
            </p>
          </details>
          <label className="admin-import-upload">
            Choose a CSV
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => {
                void e.target.files?.[0]
                  ?.text()
                  .then((t) => {
                    setText(t);
                    setReport(null);
                  })
                  .catch((e) => setError(errorMessage(e)));
              }}
            />
          </label>
          <details className="admin-disclosure admin-paste-csv">
            <summary>Paste CSV instead</summary>{" "}
            <label>
              Or paste CSV
              <textarea
                className="csv-input"
                rows={9}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setReport(null);
                  setReplace(false);
                }}
              />
            </label>
          </details>
          <button disabled={busy} onClick={() => void run(false)}>
            Preview import
          </button>
          {report && (
            <>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Row</th>
                      <th>Record</th>
                      <th>Action</th>
                      <th>Issue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.rows.map((r) => (
                      <tr key={r.row}>
                        <td>{r.row}</td>
                        <td>{r.key}</td>
                        <td>{r.replacement ? "Replace existing" : "New"}</td>
                        <td>{r.error || "Ready"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {report.replacements && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={replace}
                    onChange={(e) => setReplace(e.target.checked)}
                  />
                  I confirm the replacements shown above.
                </label>
              )}
              <button
                className="primary"
                disabled={
                  busy ||
                  !report.valid ||
                  (report.replacements && !replace) ||
                  report.applied
                }
                onClick={() => void run(true)}
              >
                Apply validated import
              </button>
            </>
          )}
        </>
      )}
      <Notice error={error} />
    </section>
  );
}
function Settings({ data, reload }: { data: Workspace; reload: () => void }) {
  const a = useAction(data, reload),
    [settings, set] = useState({ ...data.event }),
    [deadline, setDeadline] = useState(
      pacificInput(data.event.submission_deadline),
    ),
    [error, setError] = useState("");
  return (
    <section className="editor">
      <form
        className="admin-settings-form"
        onSubmit={(e) => {
          e.preventDefault();
          try {
            void a.run("settings", {
              ...settings,
              submission_deadline: pacificISO(deadline),
            });
          } catch (e) {
            setError(errorMessage(e));
          }
        }}
      >
        <div className="admin-settings-grid">
          <fieldset>
            <legend>Submissions</legend>
            <label>
              Automatic closing · Pacific time (optional)
              <input
                type="datetime-local"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={settings.submissions_open}
                onChange={(e) =>
                  set({ ...settings, submissions_open: e.target.checked })
                }
              />
              Accept project submissions
            </label>
          </fieldset>
          <fieldset>
            <legend>Judging & scoring</legend>
            {(["judging_open", "scoring_locked"] as const).map((key) => (
              <label className="check" key={key}>
                <input
                  type="checkbox"
                  checked={settings[key]}
                  onChange={(e) =>
                    set({ ...settings, [key]: e.target.checked })
                  }
                />
                {key === "judging_open"
                  ? "Allow judges to review"
                  : "Lock all scoring"}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>Results</legend>
            <label className="check">
              <input
                type="checkbox"
                checked={settings.feedback_released}
                onChange={(e) =>
                  set({ ...settings, feedback_released: e.target.checked })
                }
              />
              Release feedback to teams
            </label>
          </fieldset>
        </div>
        <details className="admin-disclosure">
          <summary>Rubric version</summary>
          <p className="muted">
            Rubric {settings.rubric_version}
            {settings.rubric_started_at
              ? " · frozen since " + date(settings.rubric_started_at)
              : " · scoring has not started"}
            .
          </p>
        </details>
        <button className="primary" disabled={a.busy}>
          Save event settings
        </button>
      </form>
      <Notice error={error || a.error} message={a.message} />
    </section>
  );
}
function PitchPanel({ data, current, reload }: {
  data: Workspace;
  current: string[];
  reload: () => void;
}) {
  const judges = data.roster.filter(r => r.active && r.roles.includes("judge"));
  const [selected, setSelected] = useState(current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const changed = selected.some(email => !current.includes(email));
  async function save() {
    setBusy(true);
    setError("");
    try {
      await rpc("set_pitch_panel", {
        p_event: data.event.id,
        p_emails: selected,
        p_previous: current,
      });
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="admin-disclosure">
      <summary>Pitch judges · {current.length}/3</summary>
      <p>{judges.length < 3
        ? "Add at least three judges in Teams & roster."
        : "Only these three judges count toward every team’s average. Changing the panel recalculates results."}</p>
      {judges.map(({ email, name }) => (
        <label key={email} className="check">
          <input type="checkbox" checked={selected.includes(email)}
            disabled={busy || (selected.length >= 3 && !selected.includes(email))}
            onChange={e => setSelected(e.target.checked
              ? [...selected, email]
              : selected.filter(x => x !== email))} />
          {name || email}{name && name !== email && <small>{email}</small>}
        </label>
      ))}
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button className="primary" disabled={busy || selected.length !== 3 || !changed} onClick={save}>
          Save panel
        </button>
      </div>
    </details>
  );
}
function Results({ data, reload }: { data: Workspace; reload: () => void }) {
  const a = useAction(data, reload),
    [award, setAward] = useState("Best Overall"),
    [team, setTeam] = useState(""),
    [rationale, setRationale] = useState("");
  const panel = data.roster.filter(r => r.pitch_judge).map(r => r.email);
  const allComplete =
    data.results.length > 0 && data.results.every((r) => r.complete);
  return (
    <section>
      <p className="notice admin-result-state">
        {allComplete ? "All results complete." : "Results are provisional."}{" "}
        {data.event.scoring_locked ? "Scoring is locked." : "Scoring is open."}
      </p>
      <PitchPanel key={JSON.stringify(panel)} data={data} current={panel} reload={reload} />
      <ExportMenu>
        <button
          onClick={() =>
            downloadCSV(
              "yic-totals.csv",
              data.results.map((r) => ({ ...r })),
            )
          }
        >
          Export totals
        </button>
        <button
          onClick={() =>
            downloadCSV(
              "yic-checkpoints-private.csv",
              data.assessments.map((a) => ({ ...a })),
            )
          }
        >
          Export checkpoints · private observations
        </button>
        <button
          onClick={() =>
            downloadCSV(
              "yic-reviews.csv",
              data.reviews.map(({ private_notes, ...r }) => ({
                ...r,
                panel_judge: panel.includes(r.judge_email),
                feedback:
                  data.feedback.find((f) => f.review_id === r.id)?.body || "",
              })),
            )
          }
        >
          Export judge scores & feedback
        </button>
        <button
          onClick={() => {
            if (
              confirm(
                "This export contains private judge notes. Download for organizer use only?",
              )
            )
              downloadCSV(
                "yic-reviews-private-notes.csv",
                data.reviews.map((r) => ({ ...r })),
              );
          }}
        >
          Export private judge notes
        </button>
      </ExportMenu>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Team</th>
              <th>Pitch /20</th>
              <th>Progress /20</th>
              <th>Total /40</th>
              <th>Complete</th>
              <th>Overall rank</th>
              <th>Growth rank</th>
            </tr>
          </thead>
          <tbody>
            {data.results.map((r) => (
              <tr key={r.team_id}>
                <th>{r.name}</th>
                <td>
                  {score(r.pitch)}
                  <small>
                    {r.review_count}/{r.expected_judges} judges
                  </small>
                </td>
                <td>
                  {score(r.progress)}
                  <small>{r.checkpoint_count}/5 checkpoints</small>
                </td>
                <td>{score(r.total)}</td>
                <td>
                  {r.complete
                    ? "Yes"
                    : r.stale_reviews
                      ? "Review corrected submission"
                      : "Provisional"}
                </td>
                <td>{r.overall_rank || "—"}</td>
                <td>{r.progress_rank || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details className="admin-disclosure admin-awards">
        <summary>Awards & decisions</summary>
        <h3>Criterion award candidates</h3>
        {data.criteria.map((c) => {
          const eligible = data.results.filter(
            (r) => r.complete && r.criteria?.[c.key] != null,
          );
          const highest = Math.max(
            ...eligible.map((r) => Number(r.criteria![c.key])),
          );
          return (
            <p key={c.key}>
              <strong>{c.title}:</strong>{" "}
              {eligible
                .filter((r) => Number(r.criteria![c.key]) === highest)
                .map((r) => r.name)
                .join(", ") || "Awaiting completed results"}
            </p>
          );
        })}
        <p>
          Overall ties use higher pitch score; remaining ties require
          deliberation. Growth ties use revision logs and advisor observations.
          Record the decision below.
        </p>
        <form
          className="editor"
          onSubmit={(e) => {
            e.preventDefault();
            void a.run("award", { award, team_id: team, rationale });
          }}
        >
          <h3>Record an award decision</h3>
          <label>
            Award
            <input
              required
              value={award}
              onChange={(e) => setAward(e.target.value)}
            />
          </label>
          <label>
            Team
            <select
              required
              value={team}
              onChange={(e) => setTeam(e.target.value)}
            >
              <option value="">Choose a team</option>
              {data.teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Rationale
            <textarea
              required
              value={rationale}
              onChange={(e) => setRationale(e.target.value)}
            />
          </label>
          <button className="primary" disabled={a.busy}>
            Record decision
          </button>
        </form>
        {data.awards.map((a) => (
          <p key={a.award}>
            <strong>
              {a.award} · {data.teams.find((t) => t.id === a.team_id)?.name}
            </strong>{" "}
            — {a.rationale}
          </p>
        ))}
      </details>
      <Notice error={a.error} message={a.message} />
    </section>
  );
}
