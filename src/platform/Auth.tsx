import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import {
  client,
  supabase,
  errorMessage,
  clearRecovery,
  isDemoWorkspace,
} from "./client";
import {
  roleNames,
  rolePaths,
  safeDestination,
  type Role,
  type Roster,
} from "./types";
import LayeredWordmark from "../landing/LayeredWordmark";
import "./portal.css";
interface Access {
  session: Session | null;
  roster: Roster[];
  loading: boolean;
  error: string;
  reload: () => void;
}
const Auth = createContext<Access>({
  session: null,
  roster: [],
  loading: true,
  error: "",
  reload: () => {},
});
export const AccessPreviewProvider = Auth.Provider;
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null),
    [roster, setRoster] = useState<Roster[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [revision, revise] = useState(0);
  useEffect(() => {
    if (isDemoWorkspace() || !supabase) {
      setLoading(false);
      return;
    }
    let live = true;
    let request = 0;
    let lastUserId: string | null | undefined = null;
    const load = async (s: Session | null) => {
      if (!live) return;
      setSession(s);
      if (lastUserId === s?.user.id) return;
      lastUserId = s?.user.id;
      const serial = ++request;
      setLoading(true);
      setError("");
      setRoster([]);
      try {
        if (s) {
          const { data, error } = await client()
            .from("roster")
            .select("*")
            .eq("email", s.user.email?.toLowerCase() || "")
            .eq("active", true);
          if (error) throw error;
          if (live && serial === request) setRoster(data || []);
        }
      } catch (e) {
        if (live && serial === request) setError(errorMessage(e));
      } finally {
        if (live && serial === request) setLoading(false);
      }
    };
    void client()
      .auth.getSession()
      .then(({ data, error }) => {
        if (error) {
          if (live) {
            setError(error.message);
            setLoading(false);
          }
        } else void load(data.session);
      });
    const { data } = client().auth.onAuthStateChange((_event, s) => {
      setTimeout(() => {
        if (live) void load(s);
      }, 0);
    });
    return () => {
      live = false;
      data.subscription.unsubscribe();
    };
  }, [revision]);
  return (
    <Auth.Provider
      value={{
        session,
        roster,
        loading,
        error,
        reload: () => revise((v) => v + 1),
      }}
    >
      {children}
    </Auth.Provider>
  );
}
export const useAccess = () => useContext(Auth);
export function PortalShell({
  children,
  role,
}: {
  children: ReactNode;
  role?: Role;
}) {
  const { session, roster } = useAccess();
  const navigate = useNavigate(),
    [error, setError] = useState("");
  const roles = [...new Set(roster.flatMap((r) => r.roles))];
  const logout = async () => {
    try {
      const { error } = await client().auth.signOut();
      if (error) throw error;
      if (session) clearRecovery(session.user.id);
      navigate("/login");
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  return (
    <div className="portal" data-workspace={role}>
      <a className="portal-skip" href="#workspace-content">
        Skip to workspace
      </a>
      <header className="portal-header">
        <Link to="/?view=page" aria-label="YIC home" className="portal-brand">
          <LayeredWordmark />
        </Link>
        <nav aria-label="Workspace navigation">
          {role && <span>{roleNames[role]}</span>}
          {roles.length > 1 && (
            <Link to="/workspaces?choose=1">Switch workspace</Link>
          )}
          {session && !isDemoWorkspace() && (
            <button onClick={logout}>Sign out</button>
          )}
        </nav>
      </header>
      <main id="workspace-content" className="portal-main">
        {error && (
          <p role="alert" className="notice error">
            {error}
          </p>
        )}
        {children}
      </main>
    </div>
  );
}
export function Login() {
  const { session, roster, loading, error, reload } = useAccess();
  const [failure, setFailure] = useState(""),
    [busy, setBusy] = useState(false);
  const loc = useLocation();
  const destination = safeDestination(
    new URLSearchParams(loc.search).get("next") ||
      sessionStorage.getItem("yic-return"),
  );
  const waiting =
    destination === "/team" &&
    !!session &&
    !roster.length &&
    !loading &&
    !error;
  const [queued, setQueued] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    let live = true;
    setFailure("");
    setQueued(false);
    void client()
      .rpc("request_team")
      .then(({ error }) => {
        if (!live) return;
        if (error) setFailure(error.message);
        else setQueued(true);
      });
    return () => {
      live = false;
    };
  }, [waiting, session?.user.id]);
  if (loading)
    return (
      <PortalShell>
        <p role="status">Checking your access…</p>
      </PortalShell>
    );
  if (session && roster.length) return <Navigate to={destination} replace />;
  const signIn = async () => {
    setBusy(true);
    setFailure("");
    sessionStorage.setItem("yic-return", destination);
    try {
      const { error } = await client().auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: location.origin + "/auth/callback",
          queryParams: { prompt: "select_account" },
        },
      });
      if (error) throw error;
    } catch (e) {
      setFailure(errorMessage(e));
      setBusy(false);
    }
  };
  return (
    <PortalShell>
      <section className="login-panel">
        <p className="eyebrow">YIC 2026</p>
        <h1>
          {waiting && queued
            ? "Waiting for your team."
            : session
              ? "Find your workspace."
              : "Sign in to YIC."}
        </h1>
        <p>
          {!supabase
            ? "Google sign-in is being connected."
            : waiting
              ? queued
                ? "Your organizer can now assign you to a team. Check back here once they’re done."
                : failure
                  ? "We couldn’t request a team."
                  : "Requesting a team…"
              : destination === "/team" && !session
                ? "Sign in with Google so your organizer can see your name and email and assign you to a team."
                : session
                  ? "This Google account isn’t on the YIC roster. Use the address shared with the organizers."
                  : "Use the Google account you shared with the YIC organizers."}
        </p>
        {session && <p className="muted">{session.user.email}</p>}
        {(failure || error) && (
          <p className="notice error" role="alert">
            {failure || error}
          </p>
        )}
        {(error || waiting) && (
          <button className="primary" onClick={reload}>
            {queued ? "Check team access" : "Retry access check"}
          </button>
        )}
        {session && <p>Sign out above to switch accounts.</p>}
        <div className="login-actions">
          {!session && (
            <button
              className="primary"
              disabled={!supabase || busy}
              onClick={signIn}
            >
              {busy ? "Opening Google…" : "Continue with Google"}{" "}
              <span aria-hidden="true">↗</span>
            </button>
          )}
          {session && !error && destination === "/workspaces" && (
            <Link className="primary" to="/team">Request a team</Link>
          )}
          <Link to="/?view=page">Back to YIC</Link>
        </div>
        {import.meta.env.DEV && (
          <div className="local-preview-links">
            <p className="eyebrow">Local design preview</p>
            <p>
              Explore the workspaces with sample data while sign-in is being
              connected.
            </p>
            <div>
              <Link to="/preview/team">Team ↗</Link>
              <Link to="/preview/advisor">Advisor ↗</Link>
              <Link to="/preview/judge">Judge ↗</Link>
            </div>
          </div>
        )}
      </section>
    </PortalShell>
  );
}
export function Callback() {
  const { loading, error, session } = useAccess();
  const oauthError = new URLSearchParams(location.search).get(
    "error_description",
  );
  if (error || oauthError)
    return (
      <PortalShell>
        <h1>Sign-in didn’t finish.</h1>
        <p role="alert">{error || oauthError}</p>
        <Link to="/login">Try again</Link>
      </PortalShell>
    );
  if (loading)
    return (
      <PortalShell>
        <p role="status">Finishing sign-in…</p>
      </PortalShell>
    );
  return (
    <Navigate
      to={
        session
          ? safeDestination(sessionStorage.getItem("yic-return"))
          : "/login"
      }
      replace
    />
  );
}
export function RequireAccess({
  role,
  children,
}: {
  role?: Role;
  children: ReactNode;
}) {
  const a = useAccess(),
    loc = useLocation();
  if (a.loading)
    return (
      <PortalShell>
        <p role="status">Opening your workspace…</p>
      </PortalShell>
    );
  if (a.error)
    return (
      <PortalShell>
        <p role="alert" className="notice error">
          {a.error}
        </p>
        <button onClick={a.reload}>Retry</button>
      </PortalShell>
    );
  if (!a.session || !a.roster.length)
    return (
      <Navigate
        replace
        to={"/login?next=" + encodeURIComponent(loc.pathname)}
      />
    );
  if (role && !a.roster.some((r) => r.roles.includes(role)))
    return (
      <PortalShell>
        <h1>This workspace isn’t assigned to you.</h1>
        <Link to="/workspaces">Your workspaces</Link>
      </PortalShell>
    );
  return <>{children}</>;
}
export function Workspaces() {
  const { roster } = useAccess();
  const location = useLocation();
  const roles = [...new Set(roster.flatMap((r) => r.roles))];
  if (roles.length === 1) return <Navigate to={rolePaths[roles[0]]} replace />;
  const last = localStorage.getItem("yic-workspace") as Role | null;
  if (!location.search && last && roles.includes(last))
    return <Navigate to={rolePaths[last]} replace />;
  return (
    <PortalShell>
      <p className="eyebrow">YIC 2026</p>
      <h1>Where are you headed?</h1>
      <div className="workspace-links">
        {roles.map((r) => (
          <Link
            key={r}
            to={rolePaths[r]}
            onClick={() => localStorage.setItem("yic-workspace", r)}
          >
            {roleNames[r]} <span>↗</span>
          </Link>
        ))}
      </div>
    </PortalShell>
  );
}
