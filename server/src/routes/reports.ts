import { Router } from "express";
import { prisma } from "../db/prisma";
import { requireAuth } from "../middleware/auth";

export const reportsRouter = Router();
reportsRouter.use(requireAuth);

// Simple per-rep report: handled / qualified / customers / average time-to-first-contact.
reportsRouter.get("/sales-performance", async (req, res) => {
  const targetUserId = req.user!.role === "SALES" ? req.user!.userId : (req.query.userId as string | undefined);

  const where = targetUserId ? { assignedUserId: targetUserId } : {};
  const leads = await prisma.lead.findMany({
    where,
    select: { assignedUserId: true, stage: true, createdAt: true, lastContactedAt: true, assignedUser: { select: { name: true } } },
  });

  const byUser = new Map<
    string,
    { userId: string; name: string; handled: number; qualified: number; customers: number; reactionTimesMs: number[] }
  >();

  for (const lead of leads) {
    if (!lead.assignedUserId) continue;
    const entry = byUser.get(lead.assignedUserId) ?? {
      userId: lead.assignedUserId,
      name: lead.assignedUser?.name ?? "?",
      handled: 0,
      qualified: 0,
      customers: 0,
      reactionTimesMs: [],
    };
    entry.handled += 1;
    if (lead.stage === "QUALIFIED" || lead.stage === "CUSTOMER") entry.qualified += 1;
    if (lead.stage === "CUSTOMER") entry.customers += 1;
    if (lead.lastContactedAt) entry.reactionTimesMs.push(lead.lastContactedAt.getTime() - lead.createdAt.getTime());
    byUser.set(lead.assignedUserId, entry);
  }

  const report = Array.from(byUser.values()).map((entry) => ({
    userId: entry.userId,
    name: entry.name,
    handled: entry.handled,
    qualified: entry.qualified,
    customers: entry.customers,
    avgReactionMinutes:
      entry.reactionTimesMs.length > 0
        ? Math.round(entry.reactionTimesMs.reduce((a, b) => a + b, 0) / entry.reactionTimesMs.length / 60000)
        : null,
  }));

  res.json(report);
});
