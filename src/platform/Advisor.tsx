import { workshops } from "./workshops";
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
    [saving, setSaving] = useState(false),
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
        const view = data.checkpoint_view;
        const teams = view ?? data.teams;
        const assigned = data.assignments.filter(a => a.checkpoint === number);
        const assignments = view
          ? view.map(t => ({ team_id: t.id }))
          : data.teams.flatMap(t => assigned.filter(a => a.team_id === t.id));
        const scored = (id: string) =>
          data.assessments.some(
            (a) => a.checkpoint === number && a.team_id === id,
          );
        const chosen =
          assignments.find((a) => a.team_id === teamId) ||
          assigned.find(
            (a) =>
              !data.assessments.some(
                (s) => s.team_id === a.team_id && s.checkpoint === number,
              ),
          ) ||
          assignments[0];
        const viewer = view?.find(t => t.id === chosen?.team_id);
        const readOnly = viewer && !assigned.some(a => a.team_id === viewer.id);
        const savedCount = assigned.filter(a => scored(a.team_id)).length;
        return (
          <div className="focused-workspace advisor-composition">
            <header className="workspace-heading">
              <p className="eyebrow">
                Advisor · Checkpoint {String(number).padStart(2, "0")} /{" "}
                {String(data.checkpoints.length).padStart(2, "0")}
              </p>
              <h1>
                {chosen
                  ? teams.find((t) => t.id === chosen.team_id)?.name
                  : "Your assignments"}
                .
              </h1>
              <div className="grading-navigation">
                <label>
                  Workshop
                  <select
                    disabled={saving}
                    value={number}
                    onChange={(event) => {
                      if (!canLeave()) return;
                      setCheckpoint(Number(event.target.value));
                      setTeam(chosen?.team_id || "");
                      setDirty(false);
                      setConfirmation("");
                    }}
                  >
                    {data.checkpoints.map((c) => (
                      <option key={c.number} value={c.number}>
                        {c.number}. {c.title}
                      </option>
                    ))}
                  </select>
                </label>
                <span>
                  {readOnly
                    ? "View only · " + (viewer.counts[number] ?? 0) + " of 3 graders finished"
                    : savedCount + " of " + assigned.length + " teams scored"}
                </span>
              </div>
              <nav className="grading-teams" aria-label="Switch team">
                {assignments.map((a) => {
                  const name = teams.find((t) => t.id === a.team_id)!.name;
                  const current = chosen?.team_id === a.team_id;
                  return (
                    <button
                      key={a.team_id}
                      disabled={saving}
                      aria-pressed={current}
                      onClick={() => {
                        if (current || !canLeave()) return;
                        setCheckpoint(number);
                        setTeam(a.team_id);
                        setDirty(false);
                        setConfirmation("");
                      }}
                    >
                      {name}
                      {scored(a.team_id) && (
                        <>
                          <span aria-hidden="true"> ✓</span>
                          <span className="sr-only"> scored</span>
                        </>
                      )}
                    </button>
                  );
                })}
              </nav>
            </header>
            <Notice message={confirmation} />
            {!readOnly && data.event.scoring_locked && (
              <p className="notice">
                Scoring is locked. Saved assessments remain available.
              </p>
            )}
            {readOnly ? (
              <CheckpointGuide key={number} number={number} />
            ) : chosen ? (
              <CheckpointEditor
                key={`${chosen.team_id}:${number}`}
                data={data}
                teamId={chosen.team_id}
                number={number}
                onDirtyChange={setDirty}
                onSaving={setSaving}
                onSaved={() => {
                  setDirty(false);
                  setConfirmation(
                    `${teams.find((t) => t.id === chosen.team_id)?.name}: checkpoint saved.`,
                  );
                  const index = assignments.findIndex(
                    (a) => a.team_id === chosen.team_id,
                  );
                  const next = [
                    ...assignments.slice(index + 1),
                    ...assignments.slice(0, index),
                  ].find((a) => !scored(a.team_id));
                  setCheckpoint(number);
                  setTeam(next?.team_id || chosen.team_id);
                  if (next) window.scrollTo(0, 0);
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
const levelNames = ["Attention", "Floor", "Goal", "Stretch"];

function CheckpointGuide({ number }: { number: number }) {
  const cp = workshops.find(w => w.number === number);
  if (!cp) return null;
  return (
    <section className="editor checkpoint-editor">
      <h2>Workshop {number} · {cp.title}</h2>
      <p>{cp.deliverable}</p>
      {cp.levels.map((description, i) => (
        <details key={i} className="reference checkpoint-reference">
          <summary>{i + 1} · {levelNames[i]}</summary>
          <p>{description}</p>
        </details>
      ))}
    </section>
  );
}

export function CheckpointEditor({
  data,
  teamId,
  number,
  onSaved,
  organizer = false,
  onDirtyChange,
  onSaving,
}: {
  data: Workspace;
  teamId: string;
  number: number;
  onSaved: () => void;
  organizer?: boolean;
  onSaving?: (saving: boolean) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [scorer, setScorer] = useState("");
  const lookup = (email: string) => data.assessments.find(
    a => a.team_id === teamId && a.checkpoint === number && (!organizer || a.scorer_email === email)
  );
  const old = lookup(scorer);
  const cp = workshops.find((w) => w.number === number);
  const [score, setScore] = useState<number | null>(old?.score ?? null),
    [note, setNote] = useState(old?.observation || ""),
    [version, setVersion] = useState(old?.version || 0),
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
    onSaving?.(true);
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
      onSaving?.(false);
    }
  };
  return (
    <section className="editor checkpoint-editor">
      <p className="eyebrow">{data.teams.find((t) => t.id === teamId)?.name}</p>
      <h2>
        Workshop {number} · {cp?.title}
      </h2>

      <details className="reference checkpoint-reference">
        <summary>What to look for</summary>
        <p>{cp?.deliverable}</p>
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
                onChange={(e) => {
                  if (dirty && !confirm("Discard changes and switch advisors?")) return;
                  const email = e.target.value;
                  const row = lookup(email);
                  setScorer(email);
                  setScore(row?.score ?? null);
                  setNote(row?.observation ?? "");
                  setVersion(row?.version ?? 0);
                  setSavedCopy(JSON.stringify({score: row?.score ?? null, note: row?.observation ?? "", scorer: email}));
                  setError("");
                  setMessage("");
                }}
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
            {cp?.levels.map((description, index) => {
              const n = index + 1;
              return (
                <label key={n} className={score === n ? "chosen" : ""}>
                  <input
                    type="radio"
                    name="checkpoint-score"
                    value={n}
                    checked={score === n}
                    onChange={() => setScore(n)}
                    required
                  />
                  <strong>
                    {n} {n === 1 ? "Point" : "Points"} ·{" "}
                    {levelNames[index]}
                  </strong>
                  <span className="score-description">{description}</span>
                </label>
              );
            })}
          </fieldset>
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
