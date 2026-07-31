import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export function Layout() {
  const { user, logout } = useAuth();

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="logo">
          Lead<em>Signal</em>
        </div>
        <nav>
          <NavLink to="/" end className={({ isActive }) => "nav-item" + (isActive ? " active" : "")}>
            Start
          </NavLink>
          <NavLink to="/leads" className={({ isActive }) => "nav-item" + (isActive ? " active" : "")}>
            Leady
          </NavLink>
          <NavLink to="/campaigns" className={({ isActive }) => "nav-item" + (isActive ? " active" : "")}>
            Wyniki kampanii
          </NavLink>
          {user?.role === "ADMIN" && (
            <>
              <NavLink to="/settings/integration" className={({ isActive }) => "nav-item" + (isActive ? " active" : "")}>
                Integracja Meta
              </NavLink>
              <NavLink to="/settings/users" className={({ isActive }) => "nav-item" + (isActive ? " active" : "")}>
                Użytkownicy
              </NavLink>
              <NavLink to="/settings/logs" className={({ isActive }) => "nav-item" + (isActive ? " active" : "")}>
                Logi integracji
              </NavLink>
            </>
          )}
        </nav>
        <div className="user-box">
          <div>{user?.name}</div>
          <div style={{ opacity: 0.7 }}>{user?.role === "ADMIN" ? "Administrator" : "Handlowiec"}</div>
          <button onClick={logout}>Wyloguj</button>
        </div>
      </aside>
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
