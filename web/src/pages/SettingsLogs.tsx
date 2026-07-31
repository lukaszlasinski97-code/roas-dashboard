import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { api } from "../api/client";
import type { CapiEventLog } from "../types";

interface IntegrationLogRow {
  id: string;
  level: "info" | "warn" | "error";
  source: string;
  message: string;
  createdAt: string;
}

export function SettingsLogs() {
  const { data: capiEvents } = useQuery({
    queryKey: ["capi-logs"],
    queryFn: async () => (await api.get<CapiEventLog[]>("/logs/capi-events")).data,
    refetchInterval: 15000,
  });

  const { data: integrationLogs } = useQuery({
    queryKey: ["integration-logs"],
    queryFn: async () => (await api.get<IntegrationLogRow[]>("/logs/integration")).data,
    refetchInterval: 15000,
  });

  return (
    <div>
      <div className="page-title">Logi integracji</div>
      <div className="page-subtitle">Podgląd wysyłek do Conversions API oraz błędów integracji z Meta (wygasłe tokeny, nieudane webhooki).</div>

      <h3 style={{ marginBottom: 10 }}>Zdarzenia Conversions API</h3>
      <table className="table" style={{ marginBottom: 24 }}>
        <thead>
          <tr>
            <th>Data</th>
            <th>Lead</th>
            <th>Zdarzenie</th>
            <th>Status</th>
            <th>Błąd</th>
          </tr>
        </thead>
        <tbody>
          {capiEvents?.map((ev) => (
            <tr key={ev.id}>
              <td>{format(new Date(ev.createdAt), "d MMM HH:mm")}</td>
              <td>{ev.lead?.fullName ?? ev.lead?.email ?? ev.lead?.id}</td>
              <td>{ev.eventName}</td>
              <td>
                <span className={`badge ${ev.status === "SENT" ? "ok" : ev.status === "FAILED" ? "stale" : "warn"}`}>{ev.status}</span>
              </td>
              <td style={{ color: "var(--red)" }}>{ev.errorMessage ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3 style={{ marginBottom: 10 }}>Logi integracji (webhooki, OAuth, Marketing API)</h3>
      <table className="table">
        <thead>
          <tr>
            <th>Data</th>
            <th>Poziom</th>
            <th>Źródło</th>
            <th>Wiadomość</th>
          </tr>
        </thead>
        <tbody>
          {integrationLogs?.map((log) => (
            <tr key={log.id}>
              <td>{format(new Date(log.createdAt), "d MMM HH:mm")}</td>
              <td>
                <span className={`badge ${log.level === "error" ? "stale" : log.level === "warn" ? "warn" : "ok"}`}>{log.level}</span>
              </td>
              <td>{log.source}</td>
              <td>{log.message}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
