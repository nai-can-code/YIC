import { workshops } from "./workshops";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  useWorkspace,
  useDraftLeaveWarning,
  WorkspaceFrame,
  Notice,
  ProjectPreview,
  ZipDownload,
  date,
} from "./shared";
import PresentationStage from "./PresentationStage";
import "./team-project.css";
import { useAccess } from "./Auth";
import {
  rpc,
  errorMessage,
  latestProject,
  uploadZip,
  uploadPresentation,
} from "./client";
import {
  emptyContent,
  type Content,
  type Project,
  type Workspace,
  type Team,
} from "./types";
export default function TeamWorkspace() {
  const state = useWorkspace("student");
  return (
    <WorkspaceFrame role="student" state={state}>
      {(data) =>
        data.teams.length ? (
          <TeamEditor
            key={data.teams[0].id}
            data={data}
            team={data.teams[0]}
            reload={state.reload}
          />
        ) : (
          <>
            <h1>Your team is being assigned.</h1>
            <p>Your organizer will connect your account to a team.</p>
          </>
        )
      }
    </WorkspaceFrame>
  );
}
export function TeamEditor({
  data,
  team,
  reload,
  organizer = false,
}: {
  data: Workspace;
  team: Team;
  reload: () => void;
  organizer?: boolean;
}) {
  const { session } = useAccess();
  const initial = data.projects.find((p) => p.team_id === team.id);
  const [content, setContent] = useState<Content>(
      initial?.content || { ...emptyContent },
    ),
    [version, setVersion] = useState(initial?.version || 0),
    [metadata, setMetadata] = useState(initial),
    [saved, setSaved] = useState(
      JSON.stringify(initial?.content || emptyContent),
    ),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [zipProgress, setZipProgress] = useState<number | null>(null),
    [zipFile, setZipFile] = useState({ id: "", name: "" }),
    [uploading, setUploading] = useState(false),
    [preview, setPreview] = useState(false),
    [presentationMode, setPresentationMode] = useState<"link" | "pdf">(
      initial?.content.artifact_id ? "pdf" : "link",
    ),
    [attachmentName, setAttachmentName] = useState(""),
    [conflict, setConflict] = useState(false),
    [reason, setReason] = useState(""),
    [ack, setAck] = useState(false),
    [recovery, setRecovery] = useState<{
      content: Content;
      version: number;
    } | null>(null);
  const toolsMenu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (
        !toolsMenu.current?.contains(event.target as Node) &&
        toolsMenu.current
      )
        toolsMenu.current.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && toolsMenu.current?.open) {
        toolsMenu.current.open = false;
        toolsMenu.current.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  const titleInput = useRef<HTMLTextAreaElement>(null),
    descriptionInput = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    let live = true;
    const fit = () => {
      for (const input of [titleInput.current, descriptionInput.current]) {
        if (!input) continue;
        input.style.height = "auto";
        input.style.height = `${input === descriptionInput.current ? Math.min(320, input.scrollHeight + 1) : input.scrollHeight}px`;
      }
    };
    fit();
    addEventListener("resize", fit);
    void document.fonts.ready.then(() => {
      if (live) fit();
    });
    return () => {
      live = false;
      removeEventListener("resize", fit);
    };
  }, [content.title, content.description, preview]);
  const recoveryKey = `yic-project:${session?.user.id}:${data.event.id}:${team.id}`;
  useEffect(() => {
    try {
      const raw = localStorage.getItem(recoveryKey);
      if (raw) {
        const copy = JSON.parse(raw);
        if (copy.content && JSON.stringify(copy.content) !== saved)
          setRecovery(copy);
      }
    } catch {
      /* Recovery is best-effort when browser storage is unavailable. */
    }
  }, [recoveryKey]);
  useEffect(() => {
    if (recovery || JSON.stringify(content) === saved) return;
    try {
      localStorage.setItem(recoveryKey, JSON.stringify({ content, version }));
    } catch {}
  }, [content, version, saved, recovery, recoveryKey]);
  const dirty = JSON.stringify(content) !== saved;
  useDraftLeaveWarning(dirty, "Leave without saving your project changes?");
  const latest = data.submissions.find((s) => s.team_id === team.id);
  const locked =
    !organizer &&
    !!data.event.submission_deadline &&
    Date.now() >= Date.parse(data.event.submission_deadline);
  const change = (key: keyof Content, value: string | null) => {
    setContent((c) => ({ ...c, [key]: value }));
    setMessage("");
  };
  const save = async (submit: boolean) => {
    setError("");
    setMessage("");
    if (submit && !content.title.trim()) {
      setError("Give your project a name.");
      titleInput.current?.focus();
      return;
    }
    if (submit && !content.description.trim()) {
      setError("Add a short description.");
      descriptionInput.current?.focus();
      return;
    }
    if (submit && !content.artifact_id && !content.presentation_url.trim()) {
      setError("Add a presentation link or PDF.");
      return;
    }
    setBusy(true);
    try {
      const v = await rpc<{ project: Project }>("save_project", {
        p_event: data.event.id,
        p_team: team.id,
        p_version: version,
        p_content: content,
        p_submit: submit,
        p_reason: organizer ? reason : null,
        p_acknowledge: ack,
      });
      setVersion(v.project.version);
      setMetadata(v.project);
      setSaved(JSON.stringify(content));
      try {
        localStorage.removeItem(recoveryKey);
      } catch {}
      setMessage(submit ? "Submission received." : "Draft saved.");
      setConflict(false);
      if (submit) reload();
    } catch (e) {
      setError(errorMessage(e));
      setConflict((e as { code?: string }).code === "40001");
    } finally {
      setBusy(false);
    }
  };
  const reloadLatest = async () => {
    if (
      !confirm(
        "Replace the form with the latest saved version? Copy any unsaved text you want to keep first.",
      )
    )
      return;
    setError("");
    try {
      const p = await latestProject(team.id);
      setContent(p.content);
      setPresentationMode(p.content.artifact_id ? "pdf" : "link");
      setAttachmentName("");
      setVersion(p.version);
      setMetadata(p);
      setSaved(JSON.stringify(p.content));
      try {
        localStorage.removeItem(recoveryKey);
      } catch {}
      setConflict(false);
      setMessage("Latest draft loaded.");
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  const attachZip = async (file: File) => {
    setBusy(true);
    setError("");
    setMessage("");
    setZipProgress(0);
    try {
      const id = await uploadZip(data.event.id, team.id, file, setZipProgress);
      setZipFile({ id, name: file.name });
      change("zip_id", id);
      setMessage("ZIP uploaded. Save or submit to attach it.");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      setZipProgress(null);
    }
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setUploading(true);
    setError("");
    try {
      if (
        file.size > 20 * 1024 * 1024 ||
        !file.name.toLowerCase().endsWith(".pdf")
      )
        throw new Error("Choose a PDF of at most 20 MB.");
      const signature = await file.slice(0, 5).text();
      if (signature !== "%PDF-") throw new Error("This file is not a PDF.");
      const artifactId = await uploadPresentation(data.event.id, team.id, file);
      setAttachmentName(file.name);
      setPresentationMode("pdf");
      setContent((c) => ({
        ...c,
        artifact_id: artifactId,
        presentation_url: "",
      }));
      setMessage("PDF uploaded. Save or submit to attach it to your project.");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      setUploading(false);
    }
  };

  return (
    <div className="team-project-sheet">
      <header className="team-sheet-heading">
        <h1>{team.name}</h1>
        <span className="team-submission-state">
          {locked
            ? "Submissions closed"
            : latest &&
                (Object.keys(emptyContent) as (keyof Content)[]).every(
                  (key) => content[key] === latest.content[key],
                )
              ? "Submitted"
              : "Draft"}
        </span>
        <details className="project-tools" ref={toolsMenu}>
          <summary aria-label="Project options" title="Project options">
            <span aria-hidden="true">⋯</span>
          </summary>
          <div className="project-tools-menu">
            <button
              type="button"
              disabled={busy || locked || !!recovery}
              onClick={() => {
                if (toolsMenu.current) toolsMenu.current.open = false;
                void save(false);
              }}
            >
              {busy ? "Saving…" : "Save draft"}
            </button>
            <button
              type="button"
              disabled={busy || !!recovery}
              onClick={() => {
                if (toolsMenu.current) toolsMenu.current.open = false;
                setPreview(true);
              }}
            >
              Preview
            </button>
          </div>
        </details>
      </header>
      {recovery && (
        <div className="notice">
          <p>
            {recovery.version === version
              ? "Unsaved project changes were found on this device."
              : "Unsaved project changes were found, but the server version has changed. Copy what you need before re-entering it."}
          </p>
          {recovery.version === version && (
            <button
              onClick={() => {
                setContent(recovery.content);
                setPresentationMode(
                  recovery.content.artifact_id ? "pdf" : "link",
                );
                setRecovery(null);
              }}
            >
              Restore project changes
            </button>
          )}
          <details>
            <summary>View recovery copy</summary>
            <pre>{JSON.stringify(recovery.content, null, 2)}</pre>
          </details>
          <button
            onClick={() => {
              try {
                localStorage.removeItem(recoveryKey);
              } catch {}
              setRecovery(null);
            }}
          >
            Discard recovery copy
          </button>
        </div>
      )}

      {preview ? (
        <section className="submission-preview">
          <div className="project-object">
            <PresentationStage
              readOnly
              content={content}
              filename={
                attachmentName ||
                data.artifacts.find((a) => a.id === content.artifact_id)
                  ?.name ||
                "Presentation.pdf"
              }
              mode={presentationMode}
              onModeChange={setPresentationMode}
              onLinkChange={() => {}}
              onUpload={() => {}}
              onRemove={() => {}}
              disabled
              busy={false}
            />
            <div className="project-object-copy">
              <h2>{content.title || "Untitled project"}</h2>
              <p className="preserve-lines">
                {content.description || "Add a short description."}
              </p>
              {content.zip_id && <ZipDownload id={content.zip_id} />}
              {content.demo_url.startsWith("https://") && (
                <a
                  href={content.demo_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open prototype ↗
                </a>
              )}
            </div>
          </div>
          <button onClick={() => setPreview(false)}>← Back to editing</button>
        </section>
      ) : (
        <form
          className="editor submission-form project-object-form"
          onSubmit={(event) => {
            event.preventDefault();
            void save(false);
          }}
        >
          <fieldset
            className="project-sheet-fields"
            disabled={busy || locked || !!recovery}
          >
            <div className="project-object">
              <PresentationStage
                content={content}
                filename={
                  attachmentName ||
                  data.artifacts.find((a) => a.id === content.artifact_id)
                    ?.name ||
                  "Presentation.pdf"
                }
                mode={presentationMode}
                onModeChange={setPresentationMode}
                onLinkChange={(url) => {
                  setContent((c) => ({
                    ...c,
                    presentation_url: url,
                    artifact_id: null,
                  }));
                  setMessage("");
                }}
                onUpload={(file) => void upload(file)}
                onRemove={() =>
                  setContent((c) => ({
                    ...c,
                    artifact_id: null,
                    presentation_url: "",
                  }))
                }
                disabled={busy || locked || !!recovery}
                busy={uploading}
              />
              <div className="project-object-copy">
                <div className="project-title-field">
                  <label htmlFor={`project-name-${team.id}`}>
                    Project name
                  </label>
                  <textarea
                    ref={titleInput}
                    id={`project-name-${team.id}`}
                    className="project-name-input"
                    rows={1}
                    value={content.title}
                    maxLength={120}
                    onChange={(event) => change("title", event.target.value)}
                    placeholder="Name your project."
                  />
                </div>
                <label className="project-description-field">
                  Short description
                  <textarea
                    ref={descriptionInput}
                    rows={4}
                    maxLength={1500}
                    value={content.description}
                    onChange={(event) =>
                      change("description", event.target.value)
                    }
                    placeholder="What are you building, and who is it for?"
                  />
                  <span className="project-description-count">
                    {content.description.length}/1,500
                  </span>
                </label>
                <label className="project-demo-field">
                  Demo or prototype link
                  <input
                    type="url"
                    placeholder="https://"
                    value={content.demo_url}
                    onChange={(event) => change("demo_url", event.target.value)}
                  />
                </label>
                <div className="project-zip">
                  <label>
                    Project ZIP · optional · 50 MB max
                    <span className="zip-picker">
                      {content.zip_id ? "Replace ZIP" : "Choose ZIP"}
                      <input
                        type="file"
                        accept=".zip,application/zip"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = "";
                          if (file) void attachZip(file);
                        }}
                      />
                    </span>
                  </label>
                  {zipProgress !== null && (
                    <span role="status">Uploading ZIP… {zipProgress}%</span>
                  )}
                  {content.zip_id && (
                    <div>
                      <span>
                        {zipFile.id === content.zip_id
                          ? zipFile.name
                          : data.artifacts.find((a) => a.id === content.zip_id)
                              ?.name || "Project ZIP"}
                      </span>
                      <ZipDownload id={content.zip_id} />
                      <button
                        type="button"
                        onClick={() => change("zip_id", null)}
                      >
                        Remove ZIP
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
            {organizer && (
              <>
                <label>
                  Correction reason
                  <textarea
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    required
                  />
                </label>
                {data.event.judging_open && (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={ack}
                      onChange={(e) => setAck(e.target.checked)}
                    />
                    I understand judges may have reviewed an earlier version.
                  </label>
                )}
              </>
            )}

            <div className="submission-actions">
              <div className="project-deadline">
                {data.event.submission_deadline ? (
                  <>Due {date(data.event.submission_deadline)}</>
                ) : data.event.submissions_open ? (
                  "Submissions open"
                ) : (
                  "Submissions closed"
                )}
              </div>
              <button
                className="primary"
                type="button"
                disabled={!organizer && !data.event.submissions_open}
                onClick={() => void save(true)}
              >
                {latest ? "Update submission" : "Submit project"}{" "}
                <span aria-hidden="true">↗</span>
              </button>
            </div>
          </fieldset>
          {(locked || !data.event.submissions_open) && (
            <p className="field-hint submission-window-note">
              {locked
                ? "Submissions are closed."
                : "Submissions haven’t opened yet."}
            </p>
          )}
        </form>
      )}
      <Notice error={error} message={message} />
      {conflict && <button onClick={reloadLatest}>Reload latest draft</button>}
      <details className="submission-history workshop-guide">
        <summary>Workshop rubric · 20 points</summary>
        {workshops.map((w) => (
          <details className="reference" key={w.number}>
            <summary>
              {w.number}. {w.title}
            </summary>
            <ul>
              {w.requirements.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            {w.levels.map((level, i) => (
              <p key={i}>
                <strong>
                  {i + 1} {i ? "points" : "point"} ·{" "}
                </strong>
                {level}
              </p>
            ))}
          </details>
        ))}
        <p>Workshop 6 is the final oral sign-off. It carries no points.</p>
      </details>
      <details className="submission-history">
        <summary>Submission details</summary>
        {metadata && (
          <p className="field-hint">
            Last saved {date(metadata.updated_at)} by{" "}
            {metadata.updated_by === session?.user.email
              ? "you"
              : metadata.updated_by}
          </p>
        )}
        {latest ? (
          <details className="reference">
            <summary>
              View submitted version · {date(latest.submitted_at)}
            </summary>
            <ProjectPreview content={latest.content} />
          </details>
        ) : (
          <p className="field-hint">
            Your team has not submitted a project yet.
          </p>
        )}
      </details>
      {data.event.feedback_released &&
        data.feedback.some((f) => f.team_id === team.id && f.body.trim()) && (
          <section className="feedback">
            <h2>Feedback from your judges</h2>
            {data.feedback
              .filter((f) => f.team_id === team.id && f.body.trim())
              .map((f) => (
                <p className="preserve-lines" key={f.review_id}>
                  {f.body}
                </p>
              ))}
          </section>
        )}
    </div>
  );
}
