import axios from "axios";
import { env } from "../env";
import { prisma } from "../db/prisma";
import { sha256Normalized, normalizedPhone } from "../utils/crypto";
import { logIntegrationEvent } from "./integrationLog";
import type { Lead } from "@prisma/client";

const GRAPH_BASE = `https://graph.facebook.com/${env.meta.graphApiVersion}`;

export type QualityEventName = "QualifiedLead" | "Purchase";

interface SendResult {
  status: "SENT" | "FAILED" | "SKIPPED";
  reason?: string;
}

// Sends one CAPI event for a lead's stage change. Idempotent per (lead, eventName):
// the DB unique constraint on CapiEventLog.eventId prevents duplicate sends if this
// is triggered twice (e.g. a double drag-and-drop or a retried request).
export async function sendLeadQualityEvent(
  lead: Lead & { brand: { id: string } },
  eventName: QualityEventName,
  opts: { value?: number; currency?: string } = {},
): Promise<SendResult> {
  const config = await prisma.capiConfig.findUnique({ where: { brandId: lead.brandId } });
  const connection = await prisma.metaConnection.findUnique({ where: { brandId: lead.brandId } });

  if (!config?.pixelId || !connection) {
    const reason = !connection
      ? "Marka nie ma aktywnego połączenia z Meta (brak MetaConnection)"
      : "Brak skonfigurowanego Pixel ID w ustawieniach CAPI tej marki";
    await logIntegrationEvent({
      level: "warn",
      source: "capi",
      brandId: lead.brandId,
      message: `Pominięto wysyłkę zdarzenia ${eventName} dla leada ${lead.id}: ${reason}`,
    });
    return { status: "SKIPPED", reason };
  }

  const eventId = `${lead.id}:${eventName}`;
  const alreadySent = await prisma.capiEventLog.findUnique({ where: { eventId } });
  if (alreadySent?.status === "SENT") {
    return { status: "SENT", reason: "Zdarzenie już wcześniej wysłane (deduplikacja po event_id)" };
  }

  const { decryptSecret } = await import("../utils/crypto");
  const accessToken = decryptSecret(connection.accessTokenEnc);

  const userData: Record<string, string[]> = {};
  if (lead.email) userData.em = [sha256Normalized(lead.email)];
  if (lead.phone) userData.ph = [sha256Normalized(normalizedPhone(lead.phone))];

  const eventPayload: Record<string, unknown> = {
    event_name: eventName,
    event_time: Math.floor(Date.now() / 1000),
    event_id: eventId,
    action_source: "system_generated",
    user_data: userData,
  };
  if (eventName === "Purchase") {
    eventPayload.custom_data = {
      value: opts.value ?? 0,
      currency: opts.currency ?? "PLN",
    };
  }

  const body: Record<string, unknown> = {
    data: [eventPayload],
    access_token: accessToken,
  };
  if (config.testMode && config.testEventCode) {
    body.test_event_code = config.testEventCode;
  }

  const logEntry = await prisma.capiEventLog.upsert({
    where: { eventId },
    create: { leadId: lead.id, eventName, eventId, requestBody: eventPayload as any, status: "PENDING" },
    update: { requestBody: eventPayload as any, status: "PENDING" },
  });

  try {
    const { data } = await axios.post(`${GRAPH_BASE}/${config.pixelId}/events`, body);
    await prisma.capiEventLog.update({
      where: { id: logEntry.id },
      data: { status: "SENT", responseBody: data },
    });
    return { status: "SENT" };
  } catch (err) {
    const message = axios.isAxiosError(err) ? err.response?.data?.error?.message ?? err.message : (err as Error).message;
    await prisma.capiEventLog.update({
      where: { id: logEntry.id },
      data: { status: "FAILED", errorMessage: message, responseBody: axios.isAxiosError(err) ? err.response?.data : undefined },
    });
    await logIntegrationEvent({
      level: "error",
      source: "capi",
      brandId: lead.brandId,
      message: `Wysyłka zdarzenia ${eventName} dla leada ${lead.id} nie powiodła się: ${message}`,
    });
    return { status: "FAILED", reason: message };
  }
}
