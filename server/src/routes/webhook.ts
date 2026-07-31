import { Router } from "express";
import crypto from "crypto";
import { env } from "../env";
import { logIntegrationEvent } from "../services/integrationLog";
import { ingestLeadgenEvent } from "../services/leadIngestion";

export const webhookRouter = Router();

// GET: subscription verification handshake (hub.challenge / hub.verify_token)
webhookRouter.get("/meta", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === env.meta.webhookVerifyToken) {
    return res.status(200).send(challenge);
  }
  return res.status(403).send("Weryfikacja nieudana");
});

// POST: actual leadgen notifications. Requires the raw body (captured by the
// verify hook wired up in index.ts) to validate X-Hub-Signature-256.
webhookRouter.post("/meta", (req, res) => {
  const signature = req.header("x-hub-signature-256");
  const rawBody = (req as any).rawBody as Buffer | undefined;

  if (!signature || !rawBody || !isValidSignature(rawBody, signature)) {
    logIntegrationEvent({ level: "error", source: "webhook", message: "Odrzucono webhook: nieprawidłowy podpis X-Hub-Signature-256" });
    return res.status(403).send("Invalid signature");
  }

  // Respond immediately — Meta expects a fast 200 OK and will retry on timeout.
  res.status(200).send("EVENT_RECEIVED");

  const body = req.body as {
    entry?: { id: string; changes?: { field: string; value: { leadgen_id: string; page_id: string } }[] }[];
  };

  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== "leadgen") continue;
      const { leadgen_id, page_id } = change.value;
      ingestLeadgenEvent(leadgen_id, page_id ?? entry.id).catch((err) => {
        logIntegrationEvent({
          level: "error",
          source: "webhook",
          message: `Błąd przetwarzania leadgen_id=${leadgen_id}: ${(err as Error).message}`,
        });
      });
    }
  }
});

function isValidSignature(rawBody: Buffer, signatureHeader: string): boolean {
  const expected =
    "sha256=" + crypto.createHmac("sha256", env.meta.appSecret).update(rawBody).digest("hex");
  const expectedBuf = Buffer.from(expected);
  const actualBuf = Buffer.from(signatureHeader);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}
