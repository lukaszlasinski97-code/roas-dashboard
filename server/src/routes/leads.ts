import { Router } from "express";
import { z } from "zod";
import { LeadStage, type Prisma } from "@prisma/client";
import { prisma } from "../db/prisma";
import { requireAuth } from "../middleware/auth";
import { sendLeadQualityEvent } from "../services/capi";

export const leadsRouter = Router();
leadsRouter.use(requireAuth);

const listQuerySchema = z.object({
  brandId: z.string().optional(),
  formId: z.string().optional(),
  stage: z.nativeEnum(LeadStage).optional(),
  assignedUserId: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  search: z.string().optional(),
});

leadsRouter.get("/", async (req, res) => {
  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: "Nieprawidłowe filtry" });
  const { brandId, formId, stage, assignedUserId, from, to, search } = parsed.data;

  const where: Prisma.LeadWhereInput = {};
  if (req.user!.role === "SALES") {
    where.assignedUserId = req.user!.userId; // sales reps only ever see their own leads
  } else if (assignedUserId) {
    where.assignedUserId = assignedUserId;
  }
  if (brandId) where.brandId = brandId;
  if (formId) where.formId = formId;
  if (stage) where.stage = stage;
  if (from || to) {
    where.createdAt = {
      ...(from ? { gte: new Date(from) } : {}),
      ...(to ? { lte: new Date(to) } : {}),
    };
  }
  if (search) {
    where.OR = [
      { fullName: { contains: search, mode: "insensitive" } },
      { email: { contains: search, mode: "insensitive" } },
      { phone: { contains: search, mode: "insensitive" } },
    ];
  }

  const leads = await prisma.lead.findMany({
    where,
    include: { brand: true, form: true, assignedUser: { select: { id: true, name: true } } },
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  res.json(leads);
});

leadsRouter.get("/tasks/today", async (req, res) => {
  const endOfDay = new Date();
  endOfDay.setHours(23, 59, 59, 999);
  const tasks = await prisma.leadTask.findMany({
    where: {
      assignedUserId: req.user!.role === "SALES" ? req.user!.userId : undefined,
      done: false,
      dueAt: { lte: endOfDay },
    },
    include: { lead: { select: { id: true, fullName: true, email: true, phone: true, brandId: true } } },
    orderBy: { dueAt: "asc" },
  });
  res.json(tasks);
});

async function loadLeadOr404(req: any, res: any) {
  const lead = await prisma.lead.findUnique({
    where: { id: req.params.id },
    include: { brand: true, form: true, assignedUser: { select: { id: true, name: true } }, notes: { include: { author: { select: { id: true, name: true } } }, orderBy: { createdAt: "desc" } }, tasks: { orderBy: { dueAt: "asc" } }, stageEvents: { include: { changedBy: { select: { id: true, name: true } } }, orderBy: { createdAt: "desc" } }, capiEvents: { orderBy: { createdAt: "desc" } } },
  });
  if (!lead) {
    res.status(404).json({ error: "Nie znaleziono leada" });
    return null;
  }
  if (req.user.role === "SALES" && lead.assignedUserId !== req.user.userId) {
    res.status(403).json({ error: "Ten lead nie jest przypisany do Ciebie" });
    return null;
  }
  return lead;
}

leadsRouter.get("/:id", async (req, res) => {
  const lead = await loadLeadOr404(req, res);
  if (lead) res.json(lead);
});

const stageChangeSchema = z.object({
  stage: z.nativeEnum(LeadStage),
  purchaseValue: z.number().optional(),
  purchaseCurrency: z.string().optional(),
});

leadsRouter.patch("/:id/stage", async (req, res) => {
  const parsed = stageChangeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Nieprawidłowe dane" });

  const lead = await loadLeadOr404(req, res);
  if (!lead) return;

  const { stage, purchaseValue, purchaseCurrency } = parsed.data;
  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.lead.update({
      where: { id: lead.id },
      data: {
        stage,
        ...(purchaseValue !== undefined ? { purchaseValue, purchaseCurrency: purchaseCurrency ?? "PLN" } : {}),
        ...(stage === "CONTACTED" ? { lastContactedAt: new Date() } : {}),
      },
      include: { brand: true },
    });
    await tx.leadStageEvent.create({
      data: { leadId: lead.id, fromStage: lead.stage, toStage: stage, changedById: req.user!.userId },
    });
    return result;
  });

  let capiResult: Awaited<ReturnType<typeof sendLeadQualityEvent>> | null = null;
  if (stage === "QUALIFIED") {
    capiResult = await sendLeadQualityEvent(updated, "QualifiedLead");
  } else if (stage === "CUSTOMER") {
    capiResult = await sendLeadQualityEvent(updated, "Purchase", {
      value: purchaseValue ?? Number(updated.purchaseValue ?? 0),
      currency: purchaseCurrency ?? updated.purchaseCurrency ?? "PLN",
    });
  }

  res.json({ lead: updated, capi: capiResult });
});

const assignSchema = z.object({ assignedUserId: z.string().nullable() });

leadsRouter.patch("/:id/assign", async (req, res) => {
  if (req.user!.role !== "ADMIN") return res.status(403).json({ error: "Tylko administrator może zmieniać przypisanie" });
  const parsed = assignSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Nieprawidłowe dane" });
  const lead = await prisma.lead.update({ where: { id: req.params.id }, data: { assignedUserId: parsed.data.assignedUserId } });
  res.json(lead);
});

const noteSchema = z.object({ body: z.string().min(1), channel: z.enum(["phone", "email", "meeting", "other"]).optional() });

leadsRouter.post("/:id/notes", async (req, res) => {
  const lead = await loadLeadOr404(req, res);
  if (!lead) return;
  const parsed = noteSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Treść notatki jest wymagana" });
  const note = await prisma.leadNote.create({
    data: { leadId: lead.id, authorId: req.user!.userId, body: parsed.data.body, channel: parsed.data.channel },
    include: { author: { select: { id: true, name: true } } },
  });
  await prisma.lead.update({ where: { id: lead.id }, data: { lastContactedAt: new Date() } });
  res.status(201).json(note);
});

const taskSchema = z.object({ title: z.string().min(1), dueAt: z.string(), assignedUserId: z.string().optional() });

leadsRouter.post("/:id/tasks", async (req, res) => {
  const lead = await loadLeadOr404(req, res);
  if (!lead) return;
  const parsed = taskSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Nieprawidłowe dane zadania" });
  const task = await prisma.leadTask.create({
    data: {
      leadId: lead.id,
      title: parsed.data.title,
      dueAt: new Date(parsed.data.dueAt),
      assignedUserId: parsed.data.assignedUserId ?? req.user!.userId,
    },
  });
  res.status(201).json(task);
});

leadsRouter.patch("/tasks/:taskId/done", async (req, res) => {
  const task = await prisma.leadTask.update({
    where: { id: req.params.taskId },
    data: { done: true, doneAt: new Date() },
  });
  res.json(task);
});
