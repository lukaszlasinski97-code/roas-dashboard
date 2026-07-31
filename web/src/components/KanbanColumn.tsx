import { useDroppable } from "@dnd-kit/core";
import type { Lead, LeadStage } from "../types";
import { LeadCard } from "./LeadCard";

export function KanbanColumn({ stage, label, leads }: { stage: LeadStage; label: string; leads: Lead[] }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  return (
    <div className="kanban-column" ref={setNodeRef} style={{ outline: isOver ? "2px solid var(--accent)" : undefined }}>
      <h3>
        {label} ({leads.length})
      </h3>
      {leads.map((lead) => (
        <LeadCard key={lead.id} lead={lead} />
      ))}
    </div>
  );
}
