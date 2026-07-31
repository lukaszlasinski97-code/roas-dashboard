import { useState, type FormEvent } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, apiErrorMessage } from "../api/client";
import type { AppUser } from "../types";

export function SettingsUsers() {
  const qc = useQueryClient();
  const { data: users } = useQuery({
    queryKey: ["users"],
    queryFn: async () => (await api.get<AppUser[]>("/auth/users")).data,
  });

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<"ADMIN" | "SALES">("SALES");
  const [error, setError] = useState<string | null>(null);

  const createUser = useMutation({
    mutationFn: () => api.post("/auth/users", { email, password, name, role }),
    onSuccess: () => {
      setEmail("");
      setPassword("");
      setName("");
      qc.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err) => setError(apiErrorMessage(err)),
  });

  const toggleActive = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => api.patch(`/auth/users/${id}`, { active }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["users"] }),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    createUser.mutate();
  }

  return (
    <div>
      <div className="page-title">Użytkownicy</div>
      <div className="page-subtitle">Zarządzaj kontami administratorów i handlowców.</div>

      <div className="card" style={{ marginBottom: 20 }}>
        <h3 style={{ marginBottom: 10 }}>Dodaj użytkownika</h3>
        <form onSubmit={handleSubmit} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 140px auto", gap: 10, alignItems: "end" }}>
          <div className="field">
            <label>Imię i nazwisko</label>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="field">
            <label>E-mail</label>
            <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div className="field">
            <label>Hasło tymczasowe</label>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
          </div>
          <div className="field">
            <label>Rola</label>
            <select className="input" value={role} onChange={(e) => setRole(e.target.value as any)}>
              <option value="SALES">Handlowiec</option>
              <option value="ADMIN">Administrator</option>
            </select>
          </div>
          <button className="btn" type="submit" disabled={createUser.isPending}>
            Dodaj
          </button>
        </form>
        {error && <div className="error-msg">{error}</div>}
      </div>

      <table className="table">
        <thead>
          <tr>
            <th>Imię i nazwisko</th>
            <th>E-mail</th>
            <th>Rola</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {users?.map((u) => (
            <tr key={u.id}>
              <td>{u.name}</td>
              <td>{u.email}</td>
              <td>{u.role === "ADMIN" ? "Administrator" : "Handlowiec"}</td>
              <td>
                <span className={`badge ${u.active ? "ok" : "stale"}`}>{u.active ? "aktywny" : "wyłączony"}</span>
              </td>
              <td>
                <button className="btn secondary" onClick={() => toggleActive.mutate({ id: u.id, active: !u.active })}>
                  {u.active ? "Wyłącz" : "Włącz"}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
