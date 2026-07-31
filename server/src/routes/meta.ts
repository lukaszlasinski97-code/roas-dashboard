import { Router } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { env } from "../env";
import { prisma } from "../db/prisma";
import { requireAuth, requireRole } from "../middleware/auth";
import { encryptSecret, decryptSecret } from "../utils/crypto";
import { logIntegrationEvent } from "../services/integrationLog";
import { createPendingConnection, consumePendingConnection, getPendingConnection } from "../services/pendingConnections";
import {
  exchangeCodeForToken,
  getLongLivedToken,
  listAdAccounts,
  listPages,
  listLeadForms,
  subscribePageToLeadgen,
  MetaGraphError,
} from "../services/metaGraph";

export const metaRouter = Router();

const REQUIRED_SCOPES = ["leads_retrieval", "ads_management", "ads_read", "business_management"].join(",");

// --- 1) Kick off Facebook Login for Business ---
metaRouter.get("/oauth/start", requireAuth, requireRole("ADMIN"), (req, res) => {
  const state = jwt.sign({ userId: req.user!.userId, purpose: "meta_oauth" }, env.jwtSecret, {
    expiresIn: "15m",
  });
  const url = new URL(`https://www.facebook.com/${env.meta.graphApiVersion}/dialog/oauth`);
  url.searchParams.set("client_id", env.meta.appId);
  url.searchParams.set("redirect_uri", env.meta.oauthRedirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("scope", REQUIRED_SCOPES);
  url.searchParams.set("response_type", "code");
  res.json({ url: url.toString() });
});

// --- 2) OAuth callback (browser redirect from Facebook, no auth header) ---
metaRouter.get("/oauth/callback", async (req, res) => {
  const { code, state, error, error_description } = req.query as Record<string, string>;
  if (error) {
    await logIntegrationEvent({ level: "error", source: "oauth", message: `Meta OAuth error: ${error_description ?? error}` });
    return res.redirect(`${env.appBaseUrl}/settings/integration?error=${encodeURIComponent(error_description ?? error)}`);
  }
  try {
    const payload = jwt.verify(state, env.jwtSecret) as { userId: string; purpose: string };
    if (payload.purpose !== "meta_oauth") throw new Error("invalid state purpose");

    const shortLived = await exchangeCodeForToken(code);
    const longLived = await getLongLivedToken(shortLived.access_token);

    const connectionToken = createPendingConnection(payload.userId, longLived.access_token);
    await logIntegrationEvent({ level: "info", source: "oauth", message: "Uzyskano długoterminowy token Meta, oczekiwanie na wybór konta reklamowego" });
    res.redirect(`${env.appBaseUrl}/settings/integration?ct=${connectionToken}`);
  } catch (err) {
    await logIntegrationEvent({ level: "error", source: "oauth", message: `Nie udało się dokończyć logowania Meta: ${(err as Error).message}` });
    res.redirect(`${env.appBaseUrl}/settings/integration?error=${encodeURIComponent("Logowanie do Meta nie powiodło się")}`);
  }
});

// --- 3) List ad accounts available on the pending token ---
metaRouter.get("/pending/:ct/accounts", requireAuth, requireRole("ADMIN"), async (req, res) => {
  const pending = getPendingConnection(req.params.ct);
  if (!pending || pending.userId !== req.user!.userId) {
    return res.status(404).json({ error: "Sesja połączenia z Meta wygasła, zaloguj się ponownie" });
  }
  try {
    const { data } = await listAdAccounts(pending.accessToken);
    res.json({ accounts: data });
  } catch (err) {
    const message = err instanceof MetaGraphError ? err.message : "Błąd komunikacji z Meta";
    res.status(502).json({ error: message });
  }
});

// --- 4) Turn a chosen ad account into a Brand + store the long-lived token ---
const createBrandSchema = z.object({
  ct: z.string(),
  adAccountId: z.string(),
  adAccountName: z.string(),
  brandName: z.string().min(1),
  businessId: z.string().optional(),
});

metaRouter.post("/brands", requireAuth, requireRole("ADMIN"), async (req, res) => {
  const parsed = createBrandSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Nieprawidłowe dane" });
  const { ct, adAccountId, brandName, businessId } = parsed.data;

  const pending = consumePendingConnection(ct);
  if (!pending || pending.userId !== req.user!.userId) {
    return res.status(404).json({ error: "Sesja połączenia z Meta wygasła, zaloguj się ponownie" });
  }

  const existing = await prisma.brand.findUnique({ where: { metaAdAccountId: adAccountId } });
  if (existing) {
    return res.status(409).json({ error: "To konto reklamowe jest już podłączone do innej marki" });
  }

  const brand = await prisma.brand.create({
    data: {
      name: brandName,
      metaAdAccountId: adAccountId,
      metaBusinessId: businessId,
      connection: {
        create: {
          accessTokenEnc: encryptSecret(pending.accessToken),
          connectedByUserId: pending.userId,
          scopes: REQUIRED_SCOPES.split(","),
          status: "ACTIVE",
        },
      },
    },
    include: { connection: true },
  });

  await logIntegrationEvent({ level: "info", source: "oauth", brandId: brand.id, message: `Podłączono markę "${brand.name}" do konta reklamowego ${adAccountId}` });
  res.status(201).json({ id: brand.id, name: brand.name, metaAdAccountId: brand.metaAdAccountId });
});

// --- 5) List pages available for a brand's connection ---
metaRouter.get("/brands/:brandId/pages/available", requireAuth, requireRole("ADMIN"), async (req, res) => {
  const brand = await prisma.brand.findUnique({ where: { id: req.params.brandId }, include: { connection: true } });
  if (!brand?.connection) return res.status(404).json({ error: "Marka nie ma aktywnego połączenia z Meta" });
  try {
    const token = decryptSecret(brand.connection.accessTokenEnc);
    const { data } = await listPages(token);
    res.json({ pages: data.map((p) => ({ id: p.id, name: p.name })) });
  } catch (err) {
    const message = err instanceof MetaGraphError ? err.message : "Błąd komunikacji z Meta";
    res.status(502).json({ error: message });
  }
});

// --- 6) Add a page to a brand, store its page token, subscribe to leadgen ---
const addPageSchema = z.object({ metaPageId: z.string(), name: z.string() });

metaRouter.post("/brands/:brandId/pages", requireAuth, requireRole("ADMIN"), async (req, res) => {
  const parsed = addPageSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Nieprawidłowe dane" });
  const brand = await prisma.brand.findUnique({ where: { id: req.params.brandId }, include: { connection: true } });
  if (!brand?.connection) return res.status(404).json({ error: "Marka nie ma aktywnego połączenia z Meta" });

  const userToken = decryptSecret(brand.connection.accessTokenEnc);
  const { data: pages } = await listPages(userToken);
  const match = pages.find((p) => p.id === parsed.data.metaPageId);
  if (!match) return res.status(404).json({ error: "Nie znaleziono tej strony na koncie Meta" });

  try {
    await subscribePageToLeadgen(match.id, match.access_token);
  } catch (err) {
    const message = err instanceof MetaGraphError ? err.message : "Błąd komunikacji z Meta";
    await logIntegrationEvent({ level: "error", source: "oauth", brandId: brand.id, message: `Nie udało się zasubskrybować webhooka leadgen dla strony ${match.name}: ${message}` });
    return res.status(502).json({ error: `Subskrypcja webhooka nie powiodła się: ${message}` });
  }

  const page = await prisma.page.upsert({
    where: { metaPageId: match.id },
    create: { brandId: brand.id, metaPageId: match.id, name: match.name, pageTokenEnc: encryptSecret(match.access_token), subscribed: true },
    update: { name: match.name, pageTokenEnc: encryptSecret(match.access_token), subscribed: true },
  });

  await logIntegrationEvent({ level: "info", source: "oauth", brandId: brand.id, message: `Strona "${page.name}" zasubskrybowana do webhooka leadgen` });
  res.status(201).json(page);
});

// --- 7) List / select lead forms for a page ---
metaRouter.get("/pages/:pageId/forms/available", requireAuth, requireRole("ADMIN"), async (req, res) => {
  const page = await prisma.page.findUnique({ where: { id: req.params.pageId } });
  if (!page?.pageTokenEnc) return res.status(404).json({ error: "Nie znaleziono strony" });
  try {
    const token = decryptSecret(page.pageTokenEnc);
    const { data } = await listLeadForms(page.metaPageId, token);
    res.json({ forms: data });
  } catch (err) {
    const message = err instanceof MetaGraphError ? err.message : "Błąd komunikacji z Meta";
    res.status(502).json({ error: message });
  }
});

const addFormSchema = z.object({ metaFormId: z.string(), name: z.string() });

metaRouter.post("/pages/:pageId/forms", requireAuth, requireRole("ADMIN"), async (req, res) => {
  const parsed = addFormSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Nieprawidłowe dane" });
  const page = await prisma.page.findUnique({ where: { id: req.params.pageId } });
  if (!page) return res.status(404).json({ error: "Nie znaleziono strony" });

  const form = await prisma.leadForm.upsert({
    where: { metaFormId: parsed.data.metaFormId },
    create: { pageId: page.id, metaFormId: parsed.data.metaFormId, name: parsed.data.name, tracked: true },
    update: { name: parsed.data.name, tracked: true },
  });
  res.status(201).json(form);
});
