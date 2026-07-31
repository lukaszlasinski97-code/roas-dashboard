import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db/prisma";
import { requireAuth, requireRole } from "../middleware/auth";

export const logsRouter = Router();
logsRouter.use(requireAuth, requireRole("ADMIN"));

const capiQuery = z.object({ brandId: z.string().optional(), status: z.enum(["PENDING", "SENT", "FAILED"]).optional() });

logsRouter.get("/capi-events", async (req, res) => {
  const parsed = capiQuery.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: "Nieprawidłowe filtry" });
  const events = await prisma.capiEventLog.findMany({
    where: {
      status: parsed.data.status,
      lead: parsed.data.brandId ? { brandId: parsed.data.brandId } : undefined,
    },
    include: { lead: { select: { id: true, fullName: true, email: true, brandId: true } } },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  res.json(events);
});

const integrationQuery = z.object({ brandId: z.string().optional(), level: z.enum(["info", "warn", "error"]).optional() });

logsRouter.get("/integration", async (req, res) => {
  const parsed = integrationQuery.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: "Nieprawidłowe filtry" });
  const logs = await prisma.integrationLog.findMany({
    where: { brandId: parsed.data.brandId, level: parsed.data.level },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  res.json(logs);
});
