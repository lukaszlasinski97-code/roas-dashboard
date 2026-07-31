import { prisma } from "../db/prisma";
import { logger } from "../utils/logger";

type Level = "info" | "warn" | "error";

export async function logIntegrationEvent(params: {
  level: Level;
  source: "webhook" | "oauth" | "capi" | "marketing_api";
  message: string;
  brandId?: string;
  meta?: Record<string, unknown>;
}) {
  logger[params.level]({ source: params.source, brandId: params.brandId, meta: params.meta }, params.message);
  await prisma.integrationLog.create({
    data: {
      level: params.level,
      source: params.source,
      message: params.message,
      brandId: params.brandId,
      meta: params.meta as any,
    },
  });
}
