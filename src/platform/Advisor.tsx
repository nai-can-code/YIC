import { useEffect, useState } from "react";
import {
  useWorkspace,
  WorkspaceFrame,
  Notice,
  date,
  useDraftLeaveWarning,
} from "./shared";
import { rpc, errorMessage } from "./client";
import { type Workspace, type Assessment } from "./types";
export default function Advisor() {
  const state = useWorkspace("advisor");
  const [teamId, setTeam] = useState(""),
    [checkpoint, setCheckpoint] = useState(0),
    [confirmation, setConfirmation] = useState(""),
    [dirty, setDirty] = useState(false);
  const canLeave = () =>
    !dirty || confirm("Leave without saving this checkpoint?");
  return (
    <WorkspaceFrame role="advisor" state={state}>
      {(data) => {
        const number =
          checkpoint ||
          data.checkpoints.find((c) =>
            data.assignments.some(
              (a) =>
                a.checkpoint === c.number &&
                !data.assessments.some(
                  (s) => s.team_id === a.team_id && s.checkpoint === c.number,
                ),
            ),
          )?.number ||
          data.assignments[0]?.checkpoint ||
          1;
        const assignments = data.assignments.filter(
          (a) => a.checkpoint === number,
        );
        const chosen =
          assignments.find((a) => a.team_id === teamId) ||
          assignments.find(
            (a) =>
              !data.assessments.some(
                (s) => s.team_id === a.team_id && s.checkpoint === number,
              ),
          ) ||
          assignments[0];
        const savedCount = assignments.filter((a) =>
          data.assessments.some(
            (s) => s.team_id === a.team_id && s.checkpoint === number,
          ),
        ).length;
        return (
          <div className="focused-workspace advisor-composition">
            <header className="workspace-heading">
              <p className="eyebrow">
                Advisor · Checkpoint {String(number).padStart(2, "0")} /{" "}
                {String(data.checkpoints.length).padStart(2, "0")}
              </p>
              <h1>
                {chosen
                  ? data.teams.find((t) => t.id === chosen.team_id)?.name
                  : "Your assignments"}
                .
              </h1>
              <div className="workspace-context">
                <span>
                  {savedCount} of {assignments.length} teams scored
                </span>
                <details className="workspace-switcher">
                  <summary>Change team or checkpoint</summary>
                  <label>
                    Checkpoint
                    <select
                      value={number}
                      onChange={(e) => {
                        if (!canLeave()) return;
                        setDirty(false);
                        setConfirmation("");
                        setCheckpoint(Number(e.target.value));
                        setTeam("");
                      }}
                    >
                      {data.checkpoints.map((c) => (
                        <option key={c.number} value={c.number}>
                          {c.number}. {c.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  {assignments.length > 1 && (
                    <label>
                      Assigned team
                      <select
                        value={chosen?.team_id || ""}
                        onChange={(e) => {
                          if (!canLeave()) return;
                          setDirty(false);
                          setTeam(e.target.value);
                        }}
                      >
                        {assignments.map((a) => (
                          <option key={a.team_id} value={a.team_id}>
                            {data.teams.find((t) => t.id === a.team_id)?.name}
                            {data.assessments.some(
                              (s) =>
                                s.team_id === a.team_id &&
                                s.checkpoint === number,
                            )
                              ? " · Saved"
                              : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </details>
              </div>
            </header>
            <Notice message={confirmation} />
            {data.event.scoring_locked && (
              <p className="notice">
                Scoring is locked. Saved assessments remain available.
              </p>
            )}
            {chosen ? (
              <CheckpointEditor
                key={`${chosen.team_id}:${number}`}
                data={data}
                teamId={chosen.team_id}
                number={number}
                onDirtyChange={setDirty}
                onSaved={() => {
                  setDirty(false);
                  setConfirmation(
                    `${data.teams.find((t) => t.id === chosen.team_id)?.name}: checkpoint saved.`,
                  );
                  const index = assignments.findIndex(
                    (a) => a.team_id === chosen.team_id,
                  );
                  setTeam(assignments[index + 1]?.team_id || chosen.team_id);
                  state.reload();
                }}
              />
            ) : (
              <p className="empty-workspace">
                Your organizer hasn’t assigned a team for this checkpoint yet.
              </p>
            )}
          </div>
        );
      }}
    </WorkspaceFrame>
  );
}
export function CheckpointEditor({
  data,
  teamId,
  number,
  onSaved,
  organizer = false,
  onDirtyChange,
}: {
  data: Workspace;
  teamId: string;
  number: number;
  onSaved: () => void;
  organizer?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const old = data.assessments.find(
    (a) => a.team_id === teamId && a.checkpoint === number,
  );
  const cp = data.checkpoints.find((c) => c.number === number);
  const [score, setScore] = useState<number | null>(old?.score ?? null),
    [note, setNote] = useState(old?.observation || ""),
    [version, setVersion] = useState(old?.version || 0),
    [scorer, setScorer] = useState(
      old?.scorer_email ||
        data.assignments.find(
          (a) => a.team_id === teamId && a.checkpoint === number,
        )?.advisor_email ||
        "",
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const encoded = JSON.stringify({ score, note, scorer });
  const [savedCopy, setSavedCopy] = useState(encoded);
  const dirty = encoded !== savedCopy;
  useDraftLeaveWarning(dirty, "Leave without saving this checkpoint?");
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  const save = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const saved = await rpc<Assessment>("save_checkpoint", {
        p_event: data.event.id,
        p_team: teamId,
        p_checkpoint: number,
        p_score: score,
        p_observation: note,
        p_version: version,
        p_scorer: organizer ? scorer : null,
        p_source: organizer ? "paper" : "online",
      });
      setVersion(saved.version);
      setSavedCopy(encoded);
      setMessage("Checkpoint saved.");
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="editor checkpoint-editor">
      <p className="eyebrow">{data.teams.find((t) => t.id === teamId)?.name}</p>
      <h2>{cp?.title}</h2>

      <details className="reference checkpoint-reference">
        <summary>What to look for</summary>
        <ul>
          {cp?.requirements.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <p>
          Check the work, allow corrections, then score what the team ends with.
          Confirm private reflections are complete without reading them.
        </p>
      </details>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <fieldset disabled={busy || data.event.scoring_locked}>
          {organizer && (
            <label>
              Original advisor
              <select
                required
                value={scorer}
                onChange={(e) => setScorer(e.target.value)}
              >
                <option value="">Choose an advisor</option>
                {data.roster
                  .filter((r) => r.active && r.roles.includes("advisor"))
                  .map((r) => (
                    <option key={r.id} value={r.email}>
                      {r.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <fieldset className="score-options">
            <legend>Checkpoint result</legend>
            {[
              {
                n: 4,
                title: "Transfers and reflects",
                text: "Level 3, plus applies the idea outside YIC and connects it to a real person, community or issue.",
              },
              {
                n: 3,
                title: "Applies to the project",
                text: "All look-fors ready, stress test passed, and one real change to the project.",
              },
              {
                n: 2,
                title: "Applies to the workshop example",
                text: "Uses the idea correctly on the presenter’s case in the team’s own words.",
              },
              {
                n: 1,
                title: "Needs attention",
                text: "Cannot yet use the idea on the example, even after a coaching question.",
              },
            ].map((s) => (
              <label key={s.n} className={score === s.n ? "chosen" : ""}>
                <input
                  type="radio"
                  name="checkpoint-score"
                  value={s.n}
                  checked={score === s.n}
                  onChange={() => setScore(s.n)}
                  required
                />
                <span className="score-value">{s.n}</span>
                <strong>
                  <span className="sr-only"> · </span>
                  {s.title}
                </strong>
                <span className="sr-only">{s.text}</span>
              </label>
            ))}
          </fieldset>
          <p className="field-hint score-explanation">
            {score === 4
              ? "Applies the learning beyond YIC and connects it to a real person, community or issue."
              : score === 3
                ? "All look-fors ready, stress test passed, and one real project change."
                : score === 2
                  ? "Uses the idea correctly on the workshop example."
                  : score === 1
                    ? "Needs more coaching on the workshop example."
                    : "Assess the work after any corrections."}
          </p>
          <label>
            Private observation
            <textarea
              required
              placeholder="Who carried which part, brought others in, and how did the team handle disagreement?"
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <p className="field-hint">
            Only the assigned advisor and organizers can read this.
          </p>
          <button className="primary" disabled={score === null} type="submit">
            {busy ? "Saving…" : "Save checkpoint"} ↗
          </button>
        </fieldset>
      </form>
      <Notice error={error} message={message} />
      {old && (
        <p className="muted">
          Last saved {date(old.updated_at)} · {old.scorer_email}
        </p>
      )}
    </section>
  );
}
