import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format, subDays } from "date-fns";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { api, apiErrorMessage } from "../api/client";
import type { Brand } from "../types";

interface CampaignRow {
  campaignId: string;
  campaignName: string;
  spend: number;
  leadsCount: number;
  qualifiedCount: number;
  customersCount: number;
  costPerLead: number | null;
  costPerQualifiedLead: number | null;
  qualificationRate: number | null;
}

interface TrendPoint {
  date: string;
  totalLeads: number;
  qualifiedLeads: number;
  qualificationRate: number;
}

export function Campaigns() {
  const [brandId, setBrandId] = useState("");
  const [from, setFrom] = useState(format(subDays(new Date(), 30), "yyyy-MM-dd"));
  const [to, setTo] = useState(format(new Date(), "yyyy-MM-dd"));

  const { data: brands } = useQuery({
    queryKey: ["brands"],
    queryFn: async () => (await api.get<Brand[]>("/brands")).data,
  });

  const { data: rows, error: rowsError } = useQuery({
    queryKey: ["dashboard-campaigns", brandId, from, to],
    queryFn: async () => (await api.get<CampaignRow[]>("/dashboard/campaigns", { params: { brandId, from, to } })).data,
    enabled: !!brandId,
  });

  const { data: trend } = useQuery({
    queryKey: ["dashboard-trend", brandId],
    queryFn: async () => (await api.get<TrendPoint[]>("/dashboard/quality-trend", { params: { brandId, days: 30 } })).data,
    enabled: !!brandId,
  });

  return (
    <div>
      <div className="page-title">Wyniki kampanii</div>
      <div className="page-subtitle">Koszt na leada vs. koszt na zakwalifikowanego leada — ranking wg realnej jakości.</div>

      <div style={{ display: "flex", gap: 10, marginBottom: 20 }}>
        <select className="input" style={{ width: 220 }} value={brandId} onChange={(e) => setBrandId(e.target.value)}>
          <option value="">Wybierz markę</option>
          {brands?.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <input className="input" style={{ width: 160 }} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input className="input" style={{ width: 160 }} type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>

      {!brandId && <p style={{ color: "var(--text2)" }}>Wybierz markę, żeby zobaczyć wyniki.</p>}
      {rowsError && <div className="error-msg">{apiErrorMessage(rowsError)}</div>}

      {trend && trend.length > 0 && (
        <div className="card" style={{ marginBottom: 20, height: 260 }}>
          <h3 style={{ marginBottom: 10 }}>Trend jakości leadów (% zakwalifikowanych)</h3>
          <ResponsiveContainer width="100%" height="85%">
            <LineChart data={trend}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="date" tickFormatter={(d) => format(new Date(d), "d MMM")} stroke="var(--text2)" fontSize={11} />
              <YAxis tickFormatter={(v) => `${Math.round(v * 100)}%`} stroke="var(--text2)" fontSize={11} />
              <Tooltip
                formatter={(value: number) => `${Math.round(value * 100)}%`}
                labelFormatter={(d) => format(new Date(d), "d MMM yyyy")}
                contentStyle={{ background: "var(--bg3)", border: "1px solid var(--border2)" }}
              />
              <Line type="monotone" dataKey="qualificationRate" stroke="var(--accent2)" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {rows && (
        <table className="table">
          <thead>
            <tr>
              <th>Kampania</th>
              <th>Wydatek</th>
              <th>Leady</th>
              <th>Zakwalifikowani</th>
              <th>Klienci</th>
              <th>Koszt/lead</th>
              <th>Koszt/zakwalifikowany</th>
              <th>% jakości</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.campaignId}>
                <td>{r.campaignName}</td>
                <td>{r.spend.toFixed(2)}</td>
                <td>{r.leadsCount}</td>
                <td>{r.qualifiedCount}</td>
                <td>{r.customersCount}</td>
                <td>{r.costPerLead?.toFixed(2) ?? "—"}</td>
                <td>{r.costPerQualifiedLead?.toFixed(2) ?? "—"}</td>
                <td>{r.qualificationRate !== null ? `${Math.round(r.qualificationRate * 100)}%` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
