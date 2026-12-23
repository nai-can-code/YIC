import { useEffect, useRef, useState } from "react";
import { MaterialLinks } from "./shared";
import { emptyContent, type Content } from "./types";

function PresentationSheet({ kind }: { kind: "add" | "pptx" | "link" }) {
  return (
    <svg
      className="presentation-sheet-symbol"
      viewBox="0 0 180 220"
      aria-hidden="true"
    >
      <path d="M15 16h108l42 43v145H15Z" fill="currentColor" />
      <path d="m123 16 42 43h-42Z" fill="#fbfaf7" fillOpacity=".48" />
      {kind === "add" ? (
        <path d="M62 119h56M90 91v56" stroke="#16332b" strokeWidth="5" />
      ) : kind === "link" ? (
        <path
          d="m65 143 51-51M75 92h41v41"
          fill="none"
          stroke="#16332b"
          strokeWidth="5"
        />
      ) : (
        <text
          x="90"
          y="136"
          fill="#16332b"
          textAnchor="middle"
          fontFamily="Bricolage,sans-serif"
          fontSize="31"
          fontWeight="600"
          letterSpacing="-2"
        >
          PPTX
        </text>
      )}
    </svg>
  );
}
export default function PresentationStage({
  content,
  filename,
  mode,
  onModeChange,
  onLinkChange,
  onUpload,
  onRemove,
  disabled,
  busy,
  readOnly = false,
}: {
  content: Content;
  filename: string;
  mode: "link" | "pptx";
  onModeChange: (mode: "link" | "pptx") => void;
  onLinkChange: (url: string) => void;
  onUpload: (file: File | undefined) => void;
  onRemove: () => void;
  disabled: boolean;
  busy: boolean;
  readOnly?: boolean;
}) {
  const [editing, setEditing] = useState(
      !content.artifact_id && !content.presentation_url,
    ),
    [dragging, setDragging] = useState(false),
    [linkError, setLinkError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null),
    linkInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (content.artifact_id) setEditing(false);
  }, [content.artifact_id]);
  const kind = content.artifact_id ? "pptx" : "link";
  let host = "Presentation link",
    validLink = false;
  try {
    const url = new URL(content.presentation_url);
    host = url.hostname.replace(/^www\./, "");
    validLink = url.protocol === "https:";
  } catch {}
  const attached = !editing && !!(content.artifact_id || validLink);
  const choosePptx = () => {
    fileInput.current?.click();
  };
  const editLink = () => {
    onModeChange("link");
    setEditing(true);
    setLinkError("");
    requestAnimationFrame(() => linkInput.current?.focus());
  };
  const attachLink = () => {
    try {
      const parsed = new URL(content.presentation_url);
      if (parsed.protocol !== "https:") throw new Error();
      setLinkError("");
      setEditing(false);
    } catch {
      setLinkError("Use a complete HTTPS link.");
      linkInput.current?.focus();
    }
  };
  return (
    <section
      className="presentation-stage"
      aria-label="Project presentation"
      data-attached={attached}
      data-dragging={dragging}
      aria-busy={busy}
      onDragOver={(event) => {
        if (Array.from(event.dataTransfer.types).includes("Files")) {
          event.preventDefault();
          if (!disabled) setDragging(true);
        }
      }}
      onDragLeave={(event) => {
        if (
          !(event.relatedTarget instanceof Node) ||
          !event.currentTarget.contains(event.relatedTarget)
        )
          setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (!disabled && event.dataTransfer.files.length) {
          onUpload(event.dataTransfer.files[0]);
        }
      }}
    >
      <div className="presentation-stage-heading">
        <span>Presentation</span>
        {attached && (
          <span className="attachment-mark">
            Attached <span aria-hidden="true">✓</span>
          </span>
        )}
      </div>
      <input
        ref={fileInput}
        className="sr-only"
        tabIndex={-1}
        type="file"
        aria-label="Or upload a PPTX · up to 20 MB"
        accept="application/vnd.openxmlformats-officedocument.presentationml.presentation,.pptx"
        disabled={disabled}
        onChange={(event) => {
          onUpload(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      {busy ? (
        <div className="presentation-working">
          <PresentationSheet kind="add" />
          <h2>Uploading…</h2>
        </div>
      ) : attached ? (
        <div className="presentation-attached">
          <div className="presentation-symbol-wrap">
            <PresentationSheet kind={kind} />
          </div>
          <h2>{kind === "pptx" ? filename : host}</h2>
          <MaterialLinks
            content={{
              ...emptyContent,
              artifact_id: content.artifact_id,
              presentation_url: content.presentation_url,
            }}
          />
        </div>
      ) : readOnly ? (
        <div className="presentation-working">
          <PresentationSheet kind="add" />
          <h2>
            No presentation
            <br />
            attached.
          </h2>
        </div>
      ) : mode === "link" ? (
        <div className="presentation-link-editor">
          <PresentationSheet kind="link" />
          <h2>
            Link your
            <br />
            presentation.
          </h2>
          <label>
            <span className="sr-only">Presentation link</span>
            <input
              ref={linkInput}
              aria-describedby="presentation-sharing"
              type="url"
              placeholder="https://"
              value={content.presentation_url}
              disabled={disabled}
              onChange={(event) => {
                onLinkChange(event.target.value);
                setLinkError("");
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  attachLink();
                }
              }}
            />
          </label>
          <p id="presentation-sharing" className="sharing-note">
            Give judges view access. Test the link in a private window before submitting.
          </p>
          {linkError && (
            <p role="alert" className="presentation-link-error">
              {linkError}
            </p>
          )}
          <button
            type="button"
            className="presentation-attach-link"
            disabled={disabled}
            onClick={attachLink}
          >
            Attach link <span aria-hidden="true">↗</span>
          </button>
        </div>
      ) : (
        <button
          className="presentation-upload-target"
          type="button"
          disabled={disabled}
          onClick={choosePptx}
        >
          <PresentationSheet kind="add" />
          <h2>
            Add your
            <br />
            presentation.
          </h2>
          <span className="presentation-upload-caption">
            Choose a PPTX or drop it here <span aria-hidden="true">↗</span>
          </span>
        </button>
      )}
      {!readOnly && (
        <div className="presentation-stage-bottom">
          {attached ? (
            <details className="presentation-change">
              <summary>Change presentation</summary>
              <button type="button" disabled={disabled} onClick={choosePptx}>
                Replace with a PPTX
              </button>
              <button type="button" disabled={disabled} onClick={editLink}>
                Use a link
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  onRemove();
                  setEditing(true);
                  onModeChange("link");
                }}
              >
                Remove presentation
              </button>
            </details>
          ) : (
            <>
              <button
                type="button"
                className="presentation-mode-link"
                disabled={disabled}
                onClick={mode === "link" ? choosePptx : editLink}
              >
                {mode === "link"
                  ? "Upload a PPTX instead"
                  : "Use a link instead"}{" "}
                <span aria-hidden="true">↗</span>
              </button>
              {mode === "pptx" && <span>PPTX · 20 MB max</span>}
            </>
          )}
        </div>
      )}
    </section>
  );
}
