import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { api } from "../api/client";
import type { LeadTask } from "../types";
import { useAuth } from "../context/AuthContext";

export function Home() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const { data: tasks, isLoading } = useQuery({
    queryKey: ["tasks", "today"],
    queryFn: async () => (await api.get<LeadTask[]>("/leads/tasks/today")).data,
  });

  const markDone = useMutation({
    mutationFn: (taskId: string) => api.patch(`/leads/tasks/${taskId}/done`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tasks", "today"] }),
  });

  return (
    <div>
      <div className="page-title">Cześć, {user?.name?.split(" ")[0]} 👋</div>
      <div className="page-subtitle">Twoje zadania na dziś — żaden lead nie powinien zostać bez odpowiedzi.</div>

      <div className="card">
        {isLoading && <p>Wczytywanie…</p>}
        {tasks && tasks.length === 0 && <p style={{ color: "var(--text2)" }}>Brak zaplanowanych zadań na dziś. 🎉</p>}
        {tasks?.map((task) => (
          <div
            key={task.id}
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "10px 0",
              borderBottom: "1px solid var(--border)",
            }}
          >
            <div>
              <div style={{ fontWeight: 600 }}>{task.title}</div>
              <div style={{ fontSize: 12, color: "var(--text2)" }}>
                {task.lead && (
                  <Link to={`/leads/${task.lead.id}`} style={{ color: "var(--accent2)" }}>
                    {task.lead.fullName ?? task.lead.email ?? task.lead.phone ?? "Lead"}
                  </Link>
                )}
                {" · termin: "}
                {format(new Date(task.dueAt), "d MMM HH:mm")}
              </div>
            </div>
            <button className="btn secondary" onClick={() => markDone.mutate(task.id)}>
              Zrobione
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
