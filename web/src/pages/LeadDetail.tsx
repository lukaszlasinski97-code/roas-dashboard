import { useState, type FormEvent } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { api, apiErrorMessage } from "../api/client";
import type { Lead } from "../types";
import { STAGES } from "../types";

export function LeadDetail() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const [noteBody, setNoteBody] = useState("");
  const [noteChannel, setNoteChannel] = useState("phone");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDue, setTaskDue] = useState("");
  const [error, setError] = useState<string | null>(null);

  const { data: lead, isLoading } = useQuery({
    queryKey: ["lead", id],
    queryFn: async () => (await api.get<Lead>(`/leads/${id}`)).data,
    enabled: !!id,
  });

  const addNote = useMutation({
    mutationFn: () => api.post(`/leads/${id}/notes`, { body: noteBody, channel: noteChannel }),
    onSuccess: () => {
      setNoteBody("");
      qc.invalidateQueries({ queryKey: ["lead", id] });
    },
    onError: (err) => setError(apiErrorMessage(err)),
  });

  const addTask = useMutation({
    mutationFn: () => api.post(`/leads/${id}/tasks`, { title: taskTitle, dueAt: taskDue }),
    onSuccess: () => {
      setTaskTitle("");
      setTaskDue("");
      qc.invalidateQueries({ queryKey: ["lead", id] });
    },
    onError: (err) => setError(apiErrorMessage(err)),
  });

  if (isLoading) return <p>Wczytywanie…</p>;
  if (!lead) return <p>Nie znaleziono leada.</p>;

  function handleNoteSubmit(e: FormEvent) {
    e.preventDefault();
    if (noteBody.trim()) addNote.mutate();
  }
  function handleTaskSubmit(e: FormEvent) {
    e.preventDefault();
    if (taskTitle.trim() && taskDue) addTask.mutate();
  }

  return (
    <div>
      <Link to="/leads" style={{ color: "var(--accent2)", fontSize: 13 }}>
        ← Wróć do listy leadów
      </Link>
      <div className="page-title" style={{ marginTop: 10 }}>
        {lead.fullName ?? lead.email ?? lead.phone ?? "Lead"}
      </div>
      <div className="page-subtitle">
        {lead.brand?.name} · {STAGES.find((s) => s.value === lead.stage)?.label}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        <div className="card">
          <h3 style={{ marginBottom: 10 }}>Dane kontaktowe</h3>
          <p>E-mail: {lead.email ?? "—"}</p>
          <p>Telefon: {lead.phone ?? "—"}</p>
          <p>Kampania: {lead.campaignName ?? "—"}</p>
          <p>Formularz: {lead.form?.name ?? "—"}</p>
          <p>Przypisany: {lead.assignedUser?.name ?? "nieprzypisany"}</p>
          <p>Utworzono: {format(new Date(lead.createdAt), "d MMM yyyy, HH:mm")}</p>

          <h3 style={{ margin: "16px 0 10px" }}>Historia etapów</h3>
          {lead.stageEvents?.length ? (
            lead.stageEvents.map((ev) => (
              <div key={ev.id} style={{ fontSize: 12, color: "var(--text2)", marginBottom: 4 }}>
                {format(new Date(ev.createdAt), "d MMM HH:mm")} — {ev.fromStage} → {ev.toStage} ({ev.changedBy.name})
              </div>
            ))
          ) : (
            <p style={{ color: "var(--text2)", fontSize: 12 }}>Brak zmian etapu.</p>
          )}

          <h3 style={{ margin: "16px 0 10px" }}>Sygnały wysłane do Meta (CAPI)</h3>
          {lead.capiEvents?.length ? (
            lead.capiEvents.map((ev) => (
              <div key={ev.id} style={{ fontSize: 12, marginBottom: 4 }}>
                <span className={`badge ${ev.status === "SENT" ? "ok" : ev.status === "FAILED" ? "stale" : "warn"}`}>{ev.status}</span>{" "}
                {ev.eventName} · {format(new Date(ev.createdAt), "d MMM HH:mm")}
                {ev.errorMessage && <div style={{ color: "var(--red)" }}>{ev.errorMessage}</div>}
              </div>
            ))
          ) : (
            <p style={{ color: "var(--text2)", fontSize: 12 }}>Brak wysłanych zdarzeń.</p>
          )}
        </div>

        <div className="card">
          <h3 style={{ marginBottom: 10 }}>Notatki z kontaktu</h3>
          <form onSubmit={handleNoteSubmit} style={{ marginBottom: 14 }}>
            <div className="field">
              <select className="input" value={noteChannel} onChange={(e) => setNoteChannel(e.target.value)}>
                <option value="phone">Telefon</option>
                <option value="email">E-mail</option>
                <option value="meeting">Spotkanie</option>
                <option value="other">Inne</option>
              </select>
            </div>
            <div className="field">
              <textarea className="input" rows={3} placeholder="Co ustalono podczas kontaktu?" value={noteBody} onChange={(e) => setNoteBody(e.target.value)} />
            </div>
            <button className="btn" type="submit" disabled={addNote.isPending}>
              Dodaj notatkę
            </button>
          </form>
          {lead.notes?.map((note) => (
            <div key={note.id} style={{ borderBottom: "1px solid var(--border)", padding: "8px 0" }}>
              <div style={{ fontSize: 12, color: "var(--text2)" }}>
                {note.author.name} · {format(new Date(note.createdAt), "d MMM HH:mm")} · {note.channel}
              </div>
              <div>{note.body}</div>
            </div>
          ))}

          <h3 style={{ margin: "16px 0 10px" }}>Zadania / przypomnienia</h3>
          <form onSubmit={handleTaskSubmit} style={{ marginBottom: 14 }}>
            <div className="field">
              <input className="input" placeholder="np. Oddzwoń jutro o 10:00" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} />
            </div>
            <div className="field">
              <input className="input" type="datetime-local" value={taskDue} onChange={(e) => setTaskDue(e.target.value)} />
            </div>
            <button className="btn secondary" type="submit" disabled={addTask.isPending}>
              Dodaj zadanie
            </button>
          </form>
          {lead.tasks?.map((task) => (
            <div key={task.id} style={{ fontSize: 13, marginBottom: 6 }}>
              <span className={`badge ${task.done ? "ok" : "warn"}`}>{task.done ? "zrobione" : "do zrobienia"}</span> {task.title} —{" "}
              {format(new Date(task.dueAt), "d MMM HH:mm")}
            </div>
          ))}
        </div>
      </div>

      {error && <div className="error-msg" style={{ marginTop: 12 }}>{error}</div>}
    </div>
  );
}
