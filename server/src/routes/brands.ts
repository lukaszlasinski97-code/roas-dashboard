import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db/prisma";
import { requireAuth, requireRole } from "../middleware/auth";
import { decryptSecret } from "../utils/crypto";
import { createCustomConversion, updateAdSetOptimizationGoal, MetaGraphError } from "../services/metaGraph";
import { logIntegrationEvent } from "../services/integrationLog";

export const brandsRouter = Router();
brandsRouter.use(requireAuth);

brandsRouter.get("/", async (req, res) => {
  const brands = await prisma.brand.findMany({
    where:
      req.user!.role === "SALES"
        ? { members: { some: { userId: req.user!.userId } } }
        : undefined,
    include: {
      connection: { select: { status: true, lastError: true, tokenExpiresAt: true } },
      pages: { include: { forms: true } },
      members: { include: { user: { select: { id: true, name: true, email: true } } } },
      capiConfig: true,
      _count: { select: { leads: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  res.json(brands);
});

const strategySchema = z.object({ assignmentStrategy: z.enum(["MANUAL", "ROUND_ROBIN"]) });

brandsRouter.patch("/:id/assignment-strategy", requireRole("ADMIN"), async (req, res) => {
  const parsed = strategySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Nieprawidłowe dane" });
  const brand = await prisma.brand.update({ where: { id: req.params.id }, data: parsed.data });
  res.json(brand);
});

const memberSchema = z.object({ userId: z.string() });

brandsRouter.post("/:id/members", requireRole("ADMIN"), async (req, res) => {
  const parsed = memberSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Nieprawidłowe dane" });
  const member = await prisma.brandUser.upsert({
    where: { brandId_userId: { brandId: req.params.id, userId: parsed.data.userId } },
    create: { brandId: req.params.id, userId: parsed.data.userId },
    update: {},
  });
  res.status(201).json(member);
});

brandsRouter.delete("/:id/members/:userId", requireRole("ADMIN"), async (req, res) => {
  await prisma.brandUser.delete({ where: { brandId_userId: { brandId: req.params.id, userId: req.params.userId } } }).catch(() => null);
  res.status(204).send();
});

const capiConfigSchema = z.object({
  pixelId: z.string().optional(),
  testEventCode: z.string().optional(),
  testMode: z.boolean().optional(),
  qualifiedEventName: z.string().optional(),
});

brandsRouter.put("/:id/capi-config", requireRole("ADMIN"), async (req, res) => {
  const parsed = capiConfigSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Nieprawidłowe dane" });
  const config = await prisma.capiConfig.upsert({
    where: { brandId: req.params.id },
    create: { brandId: req.params.id, ...parsed.data },
    update: parsed.data,
  });
  res.json(config);
});

// --- Stage 5 (optional): custom conversion creation + optimization goal switch ---

const customConversionSchema = z.object({ name: z.string().min(1), eventName: z.string().min(1) });

brandsRouter.post("/:id/custom-conversions", requireRole("ADMIN"), async (req, res) => {
  const parsed = customConversionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Nieprawidłowe dane" });

  const brand = await prisma.brand.findUnique({ where: { id: req.params.id }, include: { connection: true, capiConfig: true } });
  if (!brand?.connection || !brand.metaAdAccountId) return res.status(404).json({ error: "Marka nie ma aktywnego połączenia z Meta" });

  try {
    const token = decryptSecret(brand.connection.accessTokenEnc);
    const result = await createCustomConversion(brand.metaAdAccountId, token, {
      name: parsed.data.name,
      eventSourceType: "pixel",
      customEventType: "OTHER",
      pixelId: brand.capiConfig?.pixelId ?? undefined,
    });
    const record = await prisma.customConversion.create({
      data: {
        brandId: brand.id,
        name: parsed.data.name,
        eventName: parsed.data.eventName,
        metaCustomConversionId: (result as any).id,
      },
    });
    res.status(201).json(record);
  } catch (err) {
    const message = err instanceof MetaGraphError ? err.message : "Błąd komunikacji z Meta";
    res.status(502).json({ error: message });
  }
});

brandsRouter.get("/:id/custom-conversions", async (req, res) => {
  const list = await prisma.customConversion.findMany({ where: { brandId: req.params.id }, orderBy: { createdAt: "desc" } });
  res.json(list);
});

// Requires explicit confirmation in the request body — this mutates a live campaign.
const optimizationGoalSchema = z.object({
  adSetId: z.string().min(1),
  optimizationGoal: z.string().min(1),
  confirm: z.literal(true),
});

brandsRouter.post("/:id/optimization-goal", requireRole("ADMIN"), async (req, res) => {
  const parsed = optimizationGoalSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Ta operacja zmienia żywą kampanię i wymaga potwierdzenia (confirm: true)" });
  }
  const brand = await prisma.brand.findUnique({ where: { id: req.params.id }, include: { connection: true } });
  if (!brand?.connection) return res.status(404).json({ error: "Marka nie ma aktywnego połączenia z Meta" });

  try {
    const token = decryptSecret(brand.connection.accessTokenEnc);
    await updateAdSetOptimizationGoal(parsed.data.adSetId, token, parsed.data.optimizationGoal);
    await logIntegrationEvent({
      level: "info",
      source: "marketing_api",
      brandId: brand.id,
      message: `Zmieniono cel optymalizacji zestawu reklam ${parsed.data.adSetId} na ${parsed.data.optimizationGoal}`,
    });
    res.json({ ok: true });
  } catch (err) {
    const message = err instanceof MetaGraphError ? err.message : "Błąd komunikacji z Meta";
    res.status(502).json({ error: message });
  }
});
