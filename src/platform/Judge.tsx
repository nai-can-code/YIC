import { useEffect, useRef, useState } from "react";
import {
  Link,
  useParams,
  useNavigate,
  useBeforeUnload,
} from "react-router-dom";
import { useAccess } from "./Auth";
import {
  useWorkspace,
  WorkspaceFrame,
  MaterialLinks,
  Notice,
  date,
} from "./shared";
import { rpc, errorMessage, workspacePath } from "./client";
import type { Review, Workspace } from "./types";
export default function Judge() {
  const state = useWorkspace("judge"),
    { projectId } = useParams();
  return (
    <WorkspaceFrame role="judge" state={state}>
      {(data) => {
        const submission = data.submissions.find(
          (s) => s.team_id === projectId,
        );
        const reviewed = data.teams.filter((t) =>
          data.reviews.some(
            (r) => r.team_id === t.id && r.status === "complete",
          ),
        ).length;
        return (
          <div
            className={
              projectId
                ? "focused-workspace judge-composition judge-project"
                : "focused-workspace judge-composition"
            }
          >
            <header
              className={
                projectId
                  ? "workspace-heading review-project-heading"
                  : "workspace-heading"
              }
            >
              <p className="eyebrow">
                {projectId
                  ? data.teams.find((t) => t.id === projectId)?.name
                  : "YIC 2026 · Judging"}
              </p>
              <h1>{submission ? submission.content.title : "The projects."}</h1>
              {!projectId && (
                <p className="workspace-context">
                  {reviewed} / {data.teams.length} reviewed
                </p>
              )}
            </header>
            {!data.event.judging_open ? (
              <p className="notice">Judging has not opened yet.</p>
            ) : projectId && submission ? (
              <>
                <Link className="back-link" to={workspacePath("/judge")}>
                  ← All projects
                </Link>
                <div className="review-material-bar">
                  <MaterialLinks content={submission.content} />
                  <details className="review-project-details">
                    <summary>Project details</summary>
                    <p className="preserve-lines">
                      {submission.content.description}
                    </p>
                    <p className="field-hint">
                      Submitted version {submission.number} ·{" "}
                      {date(submission.submitted_at)}
                    </p>
                  </details>
                </div>
                <ReviewEditor
                  key={projectId}
                  data={data}
                  teamId={projectId}
                  onSaved={state.reload}
                />
              </>
            ) : (
              <>
                <div className="project-queue">
                  {data.teams
                    .filter((t) =>
                      data.submissions.some((s) => s.team_id === t.id),
                    )
                    .map((t, index) => {
                      const s = data.submissions.find(
                          (s) => s.team_id === t.id,
                        )!,
                        r = data.reviews.find((r) => r.team_id === t.id);
                      return (
                        <Link
                          to={workspacePath("/judge/projects/" + t.id)}
                          key={t.id}
                        >
                          <span className="queue-number" aria-hidden="true">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          <span className="queue-title">
                            <span className="eyebrow">{t.name}</span>
                            <strong>{s.content.title}</strong>
                          </span>
                          <span
                            className="status"
                            data-state={
                              r?.status === "complete"
                                ? "complete"
                                : r
                                  ? "draft"
                                  : "pending"
                            }
                          >
                            {r?.status === "complete"
                              ? "Complete"
                              : r
                                ? "Draft"
                                : "Not started"}{" "}
                            ↗
                          </span>
                        </Link>
                      );
                    })}
                </div>
                {!data.submissions.length && (
                  <p>No submitted projects are ready for judging yet.</p>
                )}
              </>
            )}
          </div>
        );
      }}
    </WorkspaceFrame>
  );
}
interface Draft {
  scores: Record<string, number>;
  evidence: Record<string, string>;
  notes: string;
  feedback: string;
}
export function ReviewEditor({
  data,
  teamId,
  onSaved,
  judgeEmail,
  organizer = false,
}: {
  data: Workspace;
  teamId: string;
  onSaved: () => void;
  judgeEmail?: string;
  organizer?: boolean;
}) {
  const { session } = useAccess();
  const navigate = useNavigate();
  const email = (judgeEmail || session?.user.email || "").toLowerCase();
  const old = data.reviews.find(
    (r) => r.team_id === teamId && r.judge_email === email,
  );
  const starting: Draft = {
    scores: old?.scores || {},
    evidence: old?.evidence || {},
    notes: old?.private_notes || "",
    feedback: data.feedback.find((f) => f.review_id === old?.id)?.body || "",
  };
  const [draft, setDraft] = useState<Draft>(starting),
    [error, setError] = useState(""),
    [status, setStatus] = useState(
      old?.status === "complete" ? "Review complete" : "No changes to save",
    ),
    [busy, setBusy] = useState(false),
    [complete, setComplete] = useState(old?.status === "complete"),
    [recovery, setRecovery] = useState<{
      draft: Draft;
      version: number;
    } | null>(null),
    [conflict, setConflict] = useState(false);
  const version = useRef(old?.version || 0),
    lastSaved = useRef(JSON.stringify(starting)),
    current = useRef(draft),
    inflight = useRef<Promise<boolean> | null>(null),
    live = useRef(true),
    halt = useRef(false);
  const [step, setStep] = useState(() => {
    const missing = data.criteria.findIndex((c) => !old?.scores[c.key]);
    return missing < 0 ? data.criteria.length : missing;
  });
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const goTo = (next: number) => {
    setStep(next);
    requestAnimationFrame(() => {
      stepHeading.current?.focus({ preventScroll: true });
      stepHeading.current?.scrollIntoView({
        block: "nearest",
        behavior: "instant",
      });
    });
  };
  const storageKey = `yic-review:${session?.user.id}:${data.event.id}:${teamId}:${email}`;
  current.current = draft;
  useEffect(() => {
    live.current = true;
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored) {
        const copy = JSON.parse(stored);
        if (
          copy.draft &&
          copy.version === version.current &&
          JSON.stringify(copy.draft) !== lastSaved.current
        )
          setRecovery(copy);
        else if (copy.version !== version.current) {
          setRecovery(copy);
        }
      }
    } catch {
      /* Recovery storage may be unavailable. */
    }
    return () => {
      live.current = false;
    };
  }, [storageKey]);
  const save = async (final = false): Promise<boolean> => {
    if (inflight.current) {
      await inflight.current;
      return save(final);
    }
    if (halt.current) return false;
    const payload = current.current;
    const encoded = JSON.stringify(payload);
    if (!final && encoded === lastSaved.current) return true;
    if (data.event.scoring_locked || !data.event.judging_open) return false;
    const request = (async () => {
      if (live.current) {
        setBusy(true);
        setError("");
        setStatus("Saving…");
      }
      try {
        const saved = await rpc<Review>("save_review", {
          p_event: data.event.id,
          p_team: teamId,
          p_version: version.current,
          p_scores: payload.scores,
          p_evidence: payload.evidence,
          p_notes: payload.notes,
          p_feedback: payload.feedback,
          p_complete: final,
          p_judge: organizer ? email : null,
          p_source: organizer ? "paper" : "online",
        });
        version.current = saved.version;
        lastSaved.current = encoded;
        try {
          if (JSON.stringify(current.current) === encoded)
            localStorage.removeItem(storageKey);
          else
            localStorage.setItem(
              storageKey,
              JSON.stringify({
                draft: current.current,
                version: saved.version,
              }),
            );
        } catch {}
        if (live.current) {
          setStatus(final ? "Review complete" : "Draft saved");
          setComplete(final);
          if (final) onSaved();
        }
        return true;
      } catch (e) {
        if (live.current) {
          setError(errorMessage(e));
          setStatus("Not saved");
        }
        if ((e as { code?: string }).code === "40001") {
          halt.current = true;
          if (live.current) setConflict(true);
        }
        return false;
      } finally {
        inflight.current = null;
        if (live.current) setBusy(false);
      }
    })();
    inflight.current = request;
    return request;
  };
  useEffect(() => {
    const encoded = JSON.stringify(draft);
    if (encoded === lastSaved.current || recovery || organizer) return;
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({ draft, version: version.current }),
      );
    } catch {}
    const timer = setTimeout(() => {
      void save(false);
    }, 800);
    return () => clearTimeout(timer);
  }, [draft, recovery]);
  useBeforeUnload((event) => {
    if (JSON.stringify(current.current) !== lastSaved.current) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
  useEffect(() => {
    const leave = (event: MouseEvent) => {
      const link = (event.target as Element).closest<HTMLAnchorElement>("a");
      if (
        !link ||
        link.target === "_blank" ||
        link.origin !== location.origin ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey ||
        event.button !== 0 ||
        JSON.stringify(current.current) === lastSaved.current
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      void save(false).then((saved) => {
        if (saved) navigate(link.pathname + link.search + link.hash);
      });
    };
    document.addEventListener("click", leave, true);
    return () => document.removeEventListener("click", leave, true);
  });
  const edit = (next: Draft) => {
    setDraft(next);
    setStatus("Unsaved changes");
    setComplete(false);
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({ draft: next, version: version.current }),
      );
    } catch {}
  };
  const submission = data.submissions.find((s) => s.team_id === teamId);
  const stale = !!old && old.submission_id !== submission?.id;
  return (
    <section className="editor review-editor">
      {!organizer && (
        <div className="review-step-navigation">
          <nav aria-label="Review criteria">
            {data.criteria.map((c, index) => (
              <button
                type="button"
                key={c.key}
                aria-label={`Criterion ${index + 1}: ${c.title}`}
                aria-current={step === index ? "step" : undefined}
                data-scored={!!draft.scores[c.key]}
                onClick={() => goTo(index)}
              >
                {String(index + 1).padStart(2, "0")}
              </button>
            ))}
            <button
              type="button"
              aria-label="Notes and completion"
              aria-current={step === data.criteria.length ? "step" : undefined}
              onClick={() => goTo(data.criteria.length)}
            >
              Finish
            </button>
          </nav>
          <span role="status" className="status">
            {status}
          </span>
        </div>
      )}
      {data.event.scoring_locked && (
        <p className="notice">
          Scoring is locked. Saved reviews remain readable.
        </p>
      )}
      {stale && (
        <p className="notice error">
          The organizer corrected this project after your saved review. Check
          the current materials and complete the review again.
        </p>
      )}
      {recovery && (
        <div className="notice">
          <p>
            {recovery.version === version.current
              ? "Unsaved work was found on this device."
              : "Unsaved work was found, but the server version has changed. Copy what you need before re-entering it."}
          </p>
          {recovery.version === version.current && (
            <button
              onClick={() => {
                edit(recovery.draft);
                setRecovery(null);
              }}
            >
              Restore unsaved review
            </button>
          )}
          <details>
            <summary>View recovery copy</summary>
            <pre>{JSON.stringify(recovery.draft, null, 2)}</pre>
          </details>
          <button
            onClick={() => {
              localStorage.removeItem(storageKey);
              setRecovery(null);
            }}
          >
            Discard recovery copy
          </button>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!organizer && step < data.criteria.length) {
            goTo(step + 1);
            return;
          }
          const missing = data.criteria.findIndex(
            (c) =>
              !draft.scores[c.key] ||
              ([1, 4].includes(draft.scores[c.key]) &&
                !draft.evidence[c.key]?.trim()),
          );
          if (missing >= 0) {
            setError("Choose a score and add any required evidence.");
            goTo(missing);
            return;
          }
          void save(true);
        }}
      >
        <fieldset
          disabled={data.event.scoring_locked || !!recovery || conflict}
        >
          {data.criteria.map((c, index) =>
            organizer || step === index ? (
              <section className="criterion" key={c.key}>
                <h2
                  ref={step === index ? stepHeading : undefined}
                  tabIndex={-1}
                >
                  {c.title}
                </h2>
                <details className="reference">
                  <summary>Rubric guidance</summary>
                  <ul>
                    {c.elements.map((el) => (
                      <li key={el}>{el}</li>
                    ))}
                  </ul>
                  {c.levels.map((level, i) => (
                    <p key={i}>
                      <strong>{i + 1}:</strong> {level}
                    </p>
                  ))}
                  {c.guidance && c.key !== "responsible_ai" && (
                    <p>{c.guidance}</p>
                  )}
                </details>
                <fieldset className="rating">
                  <legend className="sr-only">{c.title} score</legend>
                  {[1, 2, 3, 4].map((n) => (
                    <label
                      className={draft.scores[c.key] === n ? "chosen" : ""}
                      key={n}
                    >
                      <input
                        required
                        type="radio"
                        name={c.key}
                        checked={draft.scores[c.key] === n}
                        onChange={() =>
                          edit({
                            ...draft,
                            scores: { ...draft.scores, [c.key]: n },
                          })
                        }
                      />
                      <span>{n}</span>
                    </label>
                  ))}
                </fieldset>
                {draft.scores[c.key] && (
                  <p className="field-hint" aria-live="polite">
                    {c.levels[draft.scores[c.key] - 1]}
                  </p>
                )}
                <EvidenceNote
                  required={
                    draft.scores[c.key] === 1 || draft.scores[c.key] === 4
                  }
                  value={draft.evidence[c.key] || ""}
                  onChange={(value) =>
                    edit({
                      ...draft,
                      evidence: { ...draft.evidence, [c.key]: value },
                    })
                  }
                />
              </section>
            ) : null,
          )}
          {(organizer || step === data.criteria.length) && (
            <div className="review-finish">
              <h2
                ref={step === data.criteria.length ? stepHeading : undefined}
                tabIndex={-1}
              >
                Finish your review.
              </h2>
              <details className="review-score-summary">
                <summary>
                  {Object.keys(draft.scores).length} / {data.criteria.length}{" "}
                  scored · Review scores
                </summary>
                {data.criteria.map((c, index) => (
                  <button type="button" key={c.key} onClick={() => goTo(index)}>
                    <span>{c.title}</span>
                    <strong>{draft.scores[c.key] || "—"}</strong>
                  </button>
                ))}
              </details>
              <label>
                Private notes
                <textarea
                  rows={3}
                  value={draft.notes}
                  onChange={(e) => edit({ ...draft, notes: e.target.value })}
                />
                <span className="field-hint">
                  Only you and the organizers can read these.
                </span>
              </label>
              <label>
                Feedback for the team
                <textarea
                  rows={3}
                  value={draft.feedback}
                  onChange={(e) => edit({ ...draft, feedback: e.target.value })}
                />
                <span className="field-hint">
                  Students can read this only after organizers release feedback.
                </span>
              </label>
            </div>
          )}
          <div className="review-actions">
            <div className="quiet-actions">
              {!organizer && step > 0 && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => goTo(step - 1)}
                >
                  ← Back
                </button>
              )}
              <button
                type="button"
                className="text-button"
                onClick={() => void save(false)}
              >
                Save draft
              </button>
            </div>
            <button type="submit" className="primary" disabled={busy}>
              {!organizer && step < data.criteria.length
                ? "Next"
                : complete
                  ? "Update completed review"
                  : "Complete review"}{" "}
              <span aria-hidden="true">↗</span>
            </button>
          </div>
        </fieldset>
      </form>
      <Notice error={error} />
      {conflict && (
        <p>
          Copy your unsaved work before reloading this page to resolve the
          version conflict.
        </p>
      )}
      {old && <p className="muted">Last saved {date(old.updated_at)}</p>}
      {!organizer && complete && (
        <Link
          className="next-link"
          to={workspacePath(
            (() => {
              const index = data.teams.findIndex((t) => t.id === teamId);
              const next = data.teams
                .slice(index + 1)
                .find(
                  (t) =>
                    data.submissions.some((s) => s.team_id === t.id) &&
                    !data.reviews.some(
                      (r) => r.team_id === t.id && r.status === "complete",
                    ),
                );
              return next ? "/judge/projects/" + next.id : "/judge";
            })(),
          )}
        >
          Next unreviewed project →
        </Link>
      )}
    </section>
  );
}

function EvidenceNote({
  required,
  value,
  onChange,
}: {
  required: boolean;
  value: string;
  onChange: (value: string) => void;
}) {
  const field = (
    <label>
      Evidence{" "}
      {required ? (
        "· required for this score"
      ) : (
        <span className="optional">Optional</span>
      )}
      <textarea
        rows={2}
        required={required}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
  return required ? (
    field
  ) : (
    <details className="evidence-note" open={value ? true : undefined}>
      <summary>
        Add an evidence note <span className="optional">Optional</span>
      </summary>
      {field}
    </details>
  );
}
