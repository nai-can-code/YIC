import {demoEnabled} from "./platform/demo";
import { lazy, Suspense } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useSearchParams,
} from "react-router-dom";
import {
  AuthProvider,
  RequireAccess,
  Login,
  Callback,
  Workspaces,
} from "./platform/Auth";
const Landing = lazy(() => import("./landing/PosterStudy"));
const Team = lazy(() => import("./platform/Team"));
const Advisor = lazy(() => import("./platform/Advisor"));
const Judge = lazy(() => import("./platform/Judge"));
const Organizer = lazy(() => import("./platform/Organizer"));
const Preview = demoEnabled
  ? lazy(() => import("./platform/Preview"))
  : null;
function Home() {
  const [params] = useSearchParams();
  return <Landing pageView={params.get("view") === "page"} />;
}
export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Suspense fallback={<div className="yic-loading" role="status" aria-label="Loading YIC" />}>
          <Routes>
            {Preview && (
              <Route path="/preview/:previewRole/*" element={<Preview />} />
            )}
            <Route path="/" element={<Home />} />
            <Route path="/login" element={<Login />} />
            <Route path="/auth/callback" element={<Callback />} />
            <Route
              path="/workspaces"
              element={
                <RequireAccess>
                  <Workspaces />
                </RequireAccess>
              }
            />
            <Route
              path="/team"
              element={
                <RequireAccess role="student">
                  <Team />
                </RequireAccess>
              }
            />
            <Route
              path="/advisor"
              element={
                <RequireAccess role="advisor">
                  <Advisor />
                </RequireAccess>
              }
            />
            <Route
              path="/judge"
              element={
                <RequireAccess role="judge">
                  <Judge />
                </RequireAccess>
              }
            />
            <Route
              path="/judge/projects/:projectId"
              element={
                <RequireAccess role="judge">
                  <Judge />
                </RequireAccess>
              }
            />
            <Route
              path="/organizer"
              element={
                <RequireAccess role="organizer">
                  <Organizer />
                </RequireAccess>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  );
}
