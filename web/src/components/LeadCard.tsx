import { useDraggable } from "@dnd-kit/core";
import { Link } from "react-router-dom";
import { formatDistanceToNow } from "date-fns";
import { pl } from "date-fns/locale";
import type { Lead } from "../types";

function staleness(lead: Lead): "ok" | "warn" | "stale" | null {
  if (lead.stage !== "NEW" && lead.stage !== "CONTACTED") return null;
  const hours = (Date.now() - new Date(lead.createdAt).getTime()) / 36e5;
  if (hours > 48) return "stale";
  if (hours > 24) return "warn";
  return null;
}

export function LeadCard({ lead }: { lead: Lead }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: lead.id });
  const style = transform ? { transform: `translate(${transform.x}px, ${transform.y}px)` } : undefined;
  const stale = staleness(lead);

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      className={"lead-card" + (isDragging ? " dragging" : "")}
    >
      <Link to={`/leads/${lead.id}`} onClick={(e) => isDragging && e.preventDefault()}>
        <div className="name">{lead.fullName ?? lead.email ?? lead.phone ?? "Bez nazwy"}</div>
        <div className="meta">
          {lead.brand?.name} · {lead.campaignName ?? "brak kampanii"}
        </div>
        <div className="meta" style={{ marginTop: 4 }}>
          {formatDistanceToNow(new Date(lead.createdAt), { addSuffix: true, locale: pl })}
          {lead.assignedUser && ` · ${lead.assignedUser.name}`}
        </div>
        {stale && (
          <div style={{ marginTop: 6 }}>
            <span className={`badge ${stale}`}>{stale === "stale" ? "> 48h bez kontaktu" : "> 24h bez kontaktu"}</span>
          </div>
        )}
      </Link>
    </div>
  );
}
