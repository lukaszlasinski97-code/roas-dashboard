import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db/prisma";
import { requireAuth } from "../middleware/auth";
import { decryptSecret } from "../utils/crypto";
import { getCampaignInsights, MetaGraphError } from "../services/metaGraph";

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);

const rangeSchema = z.object({
  brandId: z.string(),
  from: z.string(),
  to: z.string(),
});

dashboardRouter.get("/campaigns", async (req, res) => {
  const parsed = rangeSchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: "brandId, from, to są wymagane" });
  const { brandId, from, to } = parsed.data;

  const brand = await prisma.brand.findUnique({ where: { id: brandId }, include: { connection: true } });
  if (!brand?.connection || !brand.metaAdAccountId) {
    return res.status(404).json({ error: "Marka nie ma aktywnego połączenia z Meta" });
  }

  let spendByCampaign = new Map<string, { name: string; spend: number }>();
  try {
    const token = decryptSecret(brand.connection.accessTokenEnc);
    const { data } = await getCampaignInsights(brand.metaAdAccountId, token, { since: from, until: to, level: "campaign" });
    for (const row of data) {
      const existing = spendByCampaign.get(row.campaign_id) ?? { name: row.campaign_name, spend: 0 };
      existing.spend += Number(row.spend ?? 0);
      spendByCampaign.set(row.campaign_id, existing);
    }
  } catch (err) {
    const message = err instanceof MetaGraphError ? err.message : "Błąd komunikacji z Meta";
    return res.status(502).json({ error: `Nie udało się pobrać wydatków z Meta: ${message}` });
  }

  const leads = await prisma.lead.findMany({
    where: { brandId, createdAt: { gte: new Date(from), lte: new Date(to) } },
    select: { campaignId: true, campaignName: true, stage: true },
  });

  const perCampaign = new Map<string, { name: string; leads: number; qualified: number; customers: number }>();
  for (const lead of leads) {
    const key = lead.campaignId ?? "unknown";
    const entry = perCampaign.get(key) ?? { name: lead.campaignName ?? "Nieznana kampania", leads: 0, qualified: 0, customers: 0 };
    entry.leads += 1;
    if (lead.stage === "QUALIFIED" || lead.stage === "CUSTOMER") entry.qualified += 1;
    if (lead.stage === "CUSTOMER") entry.customers += 1;
    perCampaign.set(key, entry);
  }

  const campaignIds = new Set([...spendByCampaign.keys(), ...perCampaign.keys()]);
  const rows = Array.from(campaignIds).map((campaignId) => {
    const spendEntry = spendByCampaign.get(campaignId);
    const leadEntry = perCampaign.get(campaignId);
    const spend = spendEntry?.spend ?? 0;
    const leadsCount = leadEntry?.leads ?? 0;
    const qualified = leadEntry?.qualified ?? 0;
    return {
      campaignId,
      campaignName: spendEntry?.name ?? leadEntry?.name ?? campaignId,
      spend,
      leadsCount,
      qualifiedCount: qualified,
      customersCount: leadEntry?.customers ?? 0,
      costPerLead: leadsCount > 0 ? spend / leadsCount : null,
      costPerQualifiedLead: qualified > 0 ? spend / qualified : null,
      qualificationRate: leadsCount > 0 ? qualified / leadsCount : null,
    };
  });

  rows.sort((a, b) => (b.qualificationRate ?? 0) - (a.qualificationRate ?? 0));
  res.json(rows);
});

// Meta generally recommends ~50 optimization events in a rolling week before
// switching an ad set's optimization goal so it can exit the learning phase reliably.
const QUALIFIED_LEAD_OPTIMIZATION_THRESHOLD = 50;

dashboardRouter.get("/adsets", async (req, res) => {
  const parsed = rangeSchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: "brandId, from, to są wymagane" });
  const { brandId, from, to } = parsed.data;

  const brand = await prisma.brand.findUnique({ where: { id: brandId }, include: { connection: true } });
  if (!brand?.connection || !brand.metaAdAccountId) {
    return res.status(404).json({ error: "Marka nie ma aktywnego połączenia z Meta" });
  }

  const spendByAdset = new Map<string, { name: string; campaignName: string; spend: number }>();
  try {
    const token = decryptSecret(brand.connection.accessTokenEnc);
    const { data } = await getCampaignInsights(brand.metaAdAccountId, token, { since: from, until: to, level: "adset" });
    for (const row of data) {
      if (!row.adset_id) continue;
      const existing = spendByAdset.get(row.adset_id) ?? {
        name: row.adset_name ?? row.adset_id,
        campaignName: row.campaign_name,
        spend: 0,
      };
      existing.spend += Number(row.spend ?? 0);
      spendByAdset.set(row.adset_id, existing);
    }
  } catch (err) {
    const message = err instanceof MetaGraphError ? err.message : "Błąd komunikacji z Meta";
    return res.status(502).json({ error: `Nie udało się pobrać wydatków z Meta: ${message}` });
  }

  const leads = await prisma.lead.findMany({
    where: { brandId, adsetId: { not: null }, createdAt: { gte: new Date(from), lte: new Date(to) } },
    select: { adsetId: true, campaignName: true, stage: true },
  });

  const perAdset = new Map<string, { campaignName: string; leads: number; qualified: number }>();
  for (const lead of leads) {
    const key = lead.adsetId as string;
    const entry = perAdset.get(key) ?? { campaignName: lead.campaignName ?? "—", leads: 0, qualified: 0 };
    entry.leads += 1;
    if (lead.stage === "QUALIFIED" || lead.stage === "CUSTOMER") entry.qualified += 1;
    perAdset.set(key, entry);
  }

  const adsetIds = new Set([...spendByAdset.keys(), ...perAdset.keys()]);
  const rows = Array.from(adsetIds).map((adsetId) => {
    const spendEntry = spendByAdset.get(adsetId);
    const leadEntry = perAdset.get(adsetId);
    const spend = spendEntry?.spend ?? 0;
    const leadsCount = leadEntry?.leads ?? 0;
    const qualified = leadEntry?.qualified ?? 0;
    return {
      adsetId,
      adsetName: spendEntry?.name ?? adsetId,
      campaignName: spendEntry?.campaignName ?? leadEntry?.campaignName ?? "—",
      spend,
      leadsCount,
      qualifiedCount: qualified,
      costPerQualifiedLead: qualified > 0 ? spend / qualified : null,
      readyToOptimize: qualified >= QUALIFIED_LEAD_OPTIMIZATION_THRESHOLD,
    };
  });

  rows.sort((a, b) => b.qualifiedCount - a.qualifiedCount);
  res.json({ threshold: QUALIFIED_LEAD_OPTIMIZATION_THRESHOLD, rows });
});

const trendSchema = z.object({ brandId: z.string(), days: z.coerce.number().min(1).max(365).default(30) });

dashboardRouter.get("/quality-trend", async (req, res) => {
  const parsed = trendSchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: "brandId jest wymagany" });
  const { brandId, days } = parsed.data;
  const since = new Date();
  since.setDate(since.getDate() - days);

  const rows = await prisma.$queryRaw<{ day: Date; total: bigint; qualified: bigint }[]>`
    SELECT date_trunc('day', "createdAt") AS day,
           COUNT(*)::bigint AS total,
           COUNT(*) FILTER (WHERE "stage" IN ('QUALIFIED', 'CUSTOMER'))::bigint AS qualified
    FROM "Lead"
    WHERE "brandId" = ${brandId} AND "createdAt" >= ${since}
    GROUP BY 1
    ORDER BY 1 ASC
  `;

  res.json(
    rows.map((r) => ({
      date: r.day,
      totalLeads: Number(r.total),
      qualifiedLeads: Number(r.qualified),
      qualificationRate: Number(r.total) > 0 ? Number(r.qualified) / Number(r.total) : 0,
    })),
  );
});
