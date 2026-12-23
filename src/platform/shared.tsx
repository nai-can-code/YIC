import { workshops } from "./workshops";
import { useEffect, useState, type ReactNode } from "react";
import { useLocation, useBeforeUnload } from "react-router-dom";
import { useAccess, PortalShell } from "./Auth";
import { rpc, errorMessage, presentationDownload } from "./client";
import { date, type Role, type Workspace, type Content } from "./types";
/** Keep explicit-save forms intact when the user leaves before saving. */
export function useDraftLeaveWarning(dirty: boolean, message: string) {
  useBeforeUnload((event) => {
    if (dirty) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
  useEffect(() => {
    if (!dirty) return;
    const leave = (event: MouseEvent) => {
      const link = (event.target as Element).closest("a");
      if (
        link &&
        link.target !== "_blank" &&
        link.origin === location.origin &&
        !confirm(message)
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener("click", leave, true);
    return () => document.removeEventListener("click", leave, true);
  }, [dirty, message]);
}
export function useWorkspace(role: Role) {
  const location = useLocation();
  const { roster, session } = useAccess();
  const grants = roster.filter((r) => r.roles.includes(role));
  const [selected, select] = useState("");
  const eventId = grants.some((r) => r.event_id === selected)
    ? selected
    : grants[0]?.event_id;
  const [data, setData] = useState<Workspace | null>(null),
    [error, setError] = useState(""),
    [revision, revise] = useState(0);
  useEffect(() => {
    let live = true;
    setError("");
    setData((previous) => (previous?.event.id === eventId ? previous : null));
    if (!eventId) return;
    rpc<Workspace>("workspace", { p_event: eventId, p_role: role })
      .then((v) => {
        if (live)
          setData({
            ...v,
            checkpoints: v.checkpoints.map(
              (cp) => workshops.find((w) => w.number === cp.number) ?? cp,
            ),
          });
      })
      .catch((e) => {
        if (live) setError(errorMessage(e));
      });
    return () => {
      live = false;
    };
  }, [eventId, role, revision, location.pathname]);
  return {
    data,
    error,
    eventId,
    grants,
    select,
    session,
    reload: () => revise((v) => v + 1),
  };
}
export function WorkspaceFrame({
  role,
  state,
  children,
}: {
  role: Role;
  state: ReturnType<typeof useWorkspace>;
  children: (data: Workspace) => ReactNode;
}) {
  return (
    <PortalShell role={role}>
      {state.grants.length > 1 && (
        <label>
          Event
          <select
            value={state.eventId}
            onChange={(e) => state.select(e.target.value)}
          >
            {state.grants.map((g) => (
              <option key={g.event_id} value={g.event_id}>
                {g.event_id}
              </option>
            ))}
          </select>
        </label>
      )}
      {state.error ? (
        <div className="notice error" role="alert">
          <p>{state.error}</p>
          <button onClick={state.reload}>Retry</button>
        </div>
      ) : !state.data ? (
        <p role="status">Loading your workspace…</p>
      ) : (
        children(state.data)
      )}
    </PortalShell>
  );
}
export function Notice({
  error,
  message,
}: {
  error?: string;
  message?: string;
}) {
  return error ? (
    <p className="notice error" role="alert">
      {error}
    </p>
  ) : message ? (
    <p className="notice" role="status">
      {message}
    </p>
  ) : null;
}
export function ZipDownload({ id }: { id: string }) {
  const [error, setError] = useState("");
  return (
    <>
      <button
        type="button"
        onClick={async () => {
          setError("");
          try {
            const link = document.createElement("a");
            link.href = await presentationDownload(id, true);
            link.download = "project.zip";
            link.click();
            if (link.href.startsWith("blob:"))
              setTimeout(() => URL.revokeObjectURL(link.href), 30000);
          } catch (e) {
            setError(errorMessage(e));
          }
        }}
      >
        Download ZIP ↓
      </button>
      {error && <span role="alert">{error}</span>}
    </>
  );
}
export function MaterialLinks({ content }: { content: Content }) {
  const [deckUrl, setDeckUrl] = useState(""),
    [error, setError] = useState(""),
    [revision, retry] = useState(0);
  useEffect(() => {
    let live = true,
      blobUrl = "";
    setDeckUrl("");
    setError("");
    if (content.artifact_id) {
      void (async () => {
        const url = await presentationDownload(content.artifact_id!);
        if (live) {
          setDeckUrl(url);
          if (url.startsWith("blob:")) blobUrl = url;
        } else if (url.startsWith("blob:")) URL.revokeObjectURL(url);
      })().catch((e) => {
        if (live) setError(errorMessage(e));
      });
    }
    return () => {
      live = false;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [content.artifact_id, revision]);
  return (
    <div className="material-links">
      {content.zip_id && <ZipDownload id={content.zip_id} />}
      {content.demo_url && (
        <a href={content.demo_url} target="_blank" rel="noopener noreferrer">
          Open prototype ↗
        </a>
      )}
      {content.presentation_url && (
        <a
          href={content.presentation_url}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open presentation ↗
        </a>
      )}
      {content.artifact_id &&
        (deckUrl ? (
          <>
            <a href={deckUrl} download={deckUrl.startsWith("blob:") ? "presentation.pptx" : undefined} target="_blank" rel="noopener noreferrer">
              Download presentation ↓
            </a>
            <button type="button" onClick={() => retry((v) => v + 1)}>
              Refresh download link
            </button>
          </>
        ) : (
          <span>
            {error || "Preparing download link…"}{" "}
            {error && (
              <button type="button" onClick={() => retry((v) => v + 1)}>
                Retry
              </button>
            )}
          </span>
        ))}
    </div>
  );
}
export function ProjectPreview({ content }: { content: Content }) {
  return (
    <section className="project-preview">
      <h2>{content.title || "Untitled project"}</h2>
      <p className="preserve-lines">
        {content.description || "Add a short description."}
      </p>
      <MaterialLinks content={content} />
    </section>
  );
}
export { date };
