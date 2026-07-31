export type LeadStage = "NEW" | "CONTACTED" | "QUALIFIED" | "CUSTOMER" | "REJECTED";

export const STAGES: { value: LeadStage; label: string }[] = [
  { value: "NEW", label: "Nowy" },
  { value: "CONTACTED", label: "Kontakt nawiązany" },
  { value: "QUALIFIED", label: "Zakwalifikowany" },
  { value: "CUSTOMER", label: "Klient" },
  { value: "REJECTED", label: "Odrzucony" },
];

export interface Lead {
  id: string;
  metaLeadgenId: string;
  brandId: string;
  brand: { id: string; name: string };
  formId?: string | null;
  form?: { id: string; name: string } | null;
  campaignId?: string | null;
  campaignName?: string | null;
  fullName?: string | null;
  email?: string | null;
  phone?: string | null;
  stage: LeadStage;
  assignedUserId?: string | null;
  assignedUser?: { id: string; name: string } | null;
  purchaseValue?: string | null;
  purchaseCurrency?: string | null;
  createdAt: string;
  updatedAt: string;
  lastContactedAt?: string | null;
  notes?: LeadNote[];
  tasks?: LeadTask[];
  stageEvents?: LeadStageEvent[];
  capiEvents?: CapiEventLog[];
}

export interface LeadNote {
  id: string;
  body: string;
  channel?: string | null;
  createdAt: string;
  author: { id: string; name: string };
}

export interface LeadTask {
  id: string;
  title: string;
  dueAt: string;
  done: boolean;
  lead?: { id: string; fullName?: string | null; email?: string | null; phone?: string | null };
}

export interface LeadStageEvent {
  id: string;
  fromStage: LeadStage;
  toStage: LeadStage;
  createdAt: string;
  changedBy: { id: string; name: string };
}

export interface CapiEventLog {
  id: string;
  eventName: string;
  eventId: string;
  status: "PENDING" | "SENT" | "FAILED";
  errorMessage?: string | null;
  createdAt: string;
  lead?: { id: string; fullName?: string | null; email?: string | null; brandId: string };
}

export interface Brand {
  id: string;
  name: string;
  metaAdAccountId?: string | null;
  assignmentStrategy: "MANUAL" | "ROUND_ROBIN";
  connection?: { status: string; lastError?: string | null } | null;
  pages: { id: string; name: string; metaPageId: string; subscribed: boolean; forms: { id: string; name: string; metaFormId: string; tracked: boolean }[] }[];
  members: { user: { id: string; name: string; email: string } }[];
  capiConfig?: { pixelId?: string | null; testEventCode?: string | null; testMode: boolean; qualifiedEventName: string } | null;
  _count?: { leads: number };
}

export interface AppUser {
  id: string;
  email: string;
  name: string;
  role: "ADMIN" | "SALES";
  active: boolean;
}
