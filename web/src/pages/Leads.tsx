import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { DndContext, type DragEndEvent } from "@dnd-kit/core";
import { api, apiErrorMessage } from "../api/client";
import type { Brand, Lead, LeadStage } from "../types";
import { STAGES } from "../types";
import { KanbanColumn } from "../components/KanbanColumn";
import { PurchaseValueModal } from "../components/PurchaseValueModal";
import { useAuth } from "../context/AuthContext";

export function Leads() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [brandId, setBrandId] = useState("");
  const [search, setSearch] = useState("");
  const [pendingCustomerDrop, setPendingCustomerDrop] = useState<{ leadId: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: brands } = useQuery({
    queryKey: ["brands"],
    queryFn: async () => (await api.get<Brand[]>("/brands")).data,
  });

  const { data: leads, isLoading } = useQuery({
    queryKey: ["leads", brandId, search],
    queryFn: async () =>
      (
        await api.get<Lead[]>("/leads", {
          params: { brandId: brandId || undefined, search: search || undefined },
        })
      ).data,
  });

  const changeStage = useMutation({
    mutationFn: ({ leadId, stage, purchaseValue, purchaseCurrency }: { leadId: string; stage: LeadStage; purchaseValue?: number; purchaseCurrency?: string }) =>
      api.patch(`/leads/${leadId}/stage`, { stage, purchaseValue, purchaseCurrency }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["leads"] }),
    onError: (err) => setError(apiErrorMessage(err, "Nie udało się zmienić etapu")),
  });

  const byStage = useMemo(() => {
    const map: Record<LeadStage, Lead[]> = { NEW: [], CONTACTED: [], QUALIFIED: [], CUSTOMER: [], REJECTED: [] };
    for (const lead of leads ?? []) map[lead.stage].push(lead);
    return map;
  }, [leads]);

  function handleDragEnd(event: DragEndEvent) {
    const leadId = event.active.id as string;
    const newStage = event.over?.id as LeadStage | undefined;
    if (!newStage) return;
    const lead = leads?.find((l) => l.id === leadId);
    if (!lead || lead.stage === newStage) return;

    if (newStage === "CUSTOMER") {
      setPendingCustomerDrop({ leadId });
      return;
    }
    changeStage.mutate({ leadId, stage: newStage });
  }

  return (
    <div>
      <div className="page-title">Leady</div>
      <div className="page-subtitle">Przeciągnij kartę leada między etapami — zmiana od razu wysyła sygnał jakości do Meta.</div>

      <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
        {user?.role === "ADMIN" && (
          <select className="input" style={{ width: 220 }} value={brandId} onChange={(e) => setBrandId(e.target.value)}>
            <option value="">Wszystkie marki</option>
            {brands?.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        )}
        <input
          className="input"
          style={{ width: 260 }}
          placeholder="Szukaj po e-mailu, telefonie, imieniu…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {error && <div className="error-msg" style={{ marginBottom: 12 }}>{error}</div>}
      {isLoading && <p>Wczytywanie…</p>}

      <DndContext onDragEnd={handleDragEnd}>
        <div className="kanban">
          {STAGES.map((s) => (
            <KanbanColumn key={s.value} stage={s.value} label={s.label} leads={byStage[s.value]} />
          ))}
        </div>
      </DndContext>

      {pendingCustomerDrop && (
        <PurchaseValueModal
          onCancel={() => setPendingCustomerDrop(null)}
          onConfirm={(value, currency) => {
            changeStage.mutate({ leadId: pendingCustomerDrop.leadId, stage: "CUSTOMER", purchaseValue: value, purchaseCurrency: currency });
            setPendingCustomerDrop(null);
          }}
        />
      )}
    </div>
  );
}
