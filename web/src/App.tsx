import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import { Layout } from "./components/Layout";
import { Login } from "./pages/Login";
import { Home } from "./pages/Home";
import { Leads } from "./pages/Leads";
import { LeadDetail } from "./pages/LeadDetail";
import { Campaigns } from "./pages/Campaigns";
import { SettingsIntegration } from "./pages/SettingsIntegration";
import { SettingsUsers } from "./pages/SettingsUsers";
import { SettingsLogs } from "./pages/SettingsLogs";

function RequireAuth({ children }: { children: JSX.Element }) {
  const { user, loading } = useAuth();
  if (loading) return <p style={{ padding: 24 }}>Wczytywanie…</p>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function RequireAdmin({ children }: { children: JSX.Element }) {
  const { user } = useAuth();
  if (user?.role !== "ADMIN") return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route path="/" element={<Home />} />
        <Route path="/leads" element={<Leads />} />
        <Route path="/leads/:id" element={<LeadDetail />} />
        <Route path="/campaigns" element={<Campaigns />} />
        <Route
          path="/settings/integration"
          element={
            <RequireAdmin>
              <SettingsIntegration />
            </RequireAdmin>
          }
        />
        <Route
          path="/settings/users"
          element={
            <RequireAdmin>
              <SettingsUsers />
            </RequireAdmin>
          }
        />
        <Route
          path="/settings/logs"
          element={
            <RequireAdmin>
              <SettingsLogs />
            </RequireAdmin>
          }
        />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
