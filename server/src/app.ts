import express from "express";
import cors from "cors";
import path from "path";
import fs from "fs";
import pinoHttp from "pino-http";
import { env } from "./env";
import { logger } from "./utils/logger";
import { authRouter } from "./routes/auth";
import { metaRouter } from "./routes/meta";
import { webhookRouter } from "./routes/webhook";
import { leadsRouter } from "./routes/leads";
import { brandsRouter } from "./routes/brands";
import { dashboardRouter } from "./routes/dashboard";
import { logsRouter } from "./routes/logs";
import { reportsRouter } from "./routes/reports";

export const app = express();

app.use(cors({ origin: env.appBaseUrl }));
app.use(pinoHttp({ logger }));

// The webhook route needs the raw request body to validate Meta's
// X-Hub-Signature-256 header, so capture it before JSON parsing kicks in.
app.use(
  express.json({
    verify: (req, _res, buf) => {
      (req as any).rawBody = buf;
    },
  }),
);

app.get("/health", (_req, res) => res.json({ ok: true }));

app.use("/api/webhook", webhookRouter);
app.use("/api/auth", authRouter);
app.use("/api/meta", metaRouter);
app.use("/api/leads", leadsRouter);
app.use("/api/brands", brandsRouter);
app.use("/api/dashboard", dashboardRouter);
app.use("/api/logs", logsRouter);
app.use("/api/reports", reportsRouter);

// Single-service deploy option (Docker/Railway/Render): if a built frontend is
// present next to this server, serve it and fall back to index.html for
// client-side routes so the whole app works behind one URL/port. Not used on
// Vercel, where the frontend is deployed as its own project.
const staticDir = path.join(__dirname, "..", "public");
if (fs.existsSync(staticDir)) {
  app.use(express.static(staticDir));
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(staticDir, "index.html")));
}

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  logger.error({ err }, "Nieobsłużony błąd");
  res.status(500).json({ error: "Wewnętrzny błąd serwera" });
});
