import { prisma } from "../db/prisma";
import { decryptSecret } from "../utils/crypto";
import { getLead, MetaGraphError, type MetaLeadgenData } from "./metaGraph";
import { pickAssignee } from "./leadAssignment";
import { sendMail, newLeadEmail } from "./email";
import { logIntegrationEvent } from "./integrationLog";
import { env } from "../env";

function fieldValue(data: MetaLeadgenData, ...keys: string[]): string | undefined {
  for (const field of data.field_data) {
    if (keys.includes(field.name.toLowerCase())) return field.values[0];
  }
  return undefined;
}

function buildDedupKey(email?: string, phone?: string): string | null {
  if (email) return `email:${email.trim().toLowerCase()}`;
  if (phone) return `phone:${phone.replace(/[^\d]/g, "")}`;
  return null;
}

export async function ingestLeadgenEvent(leadgenId: string, metaPageId: string) {
  const existingLeadRecord = await prisma.lead.findUnique({ where: { metaLeadgenId: leadgenId } });
  if (existingLeadRecord) return; // Meta may redeliver webhooks; ignore duplicates.

  const page = await prisma.page.findUnique({ where: { metaPageId }, include: { brand: true } });
  if (!page?.pageTokenEnc) {
    await logIntegrationEvent({
      level: "warn",
      source: "webhook",
      message: `Odebrano leadgen dla nieznanej/niepodłączonej strony ${metaPageId}`,
    });
    return;
  }

  let leadData: MetaLeadgenData;
  try {
    const pageToken = decryptSecret(page.pageTokenEnc);
    leadData = await getLead(leadgenId, pageToken);
  } catch (err) {
    const message = err instanceof MetaGraphError ? err.message : (err as Error).message;
    await logIntegrationEvent({
      level: "error",
      source: "webhook",
      brandId: page.brandId,
      message: `Nie udało się pobrać danych leada ${leadgenId}: ${message}`,
    });
    return;
  }

  const form = await prisma.leadForm.findUnique({ where: { metaFormId: leadData.form_id } });
  if (form && !form.tracked) return; // admin explicitly excluded this form

  const email = fieldValue(leadData, "email", "e-mail");
  const phone = fieldValue(leadData, "phone_number", "phone");
  const fullName =
    fieldValue(leadData, "full_name") ??
    ([fieldValue(leadData, "first_name"), fieldValue(leadData, "last_name")].filter(Boolean).join(" ") || undefined);
  const dedupKey = buildDedupKey(email, phone);

  const duplicate = dedupKey
    ? await prisma.lead.findFirst({ where: { brandId: page.brandId, dedupKey }, orderBy: { createdAt: "desc" } })
    : null;

  if (duplicate) {
    await prisma.$transaction([
      prisma.lead.update({
        where: { id: duplicate.id },
        data: {
          campaignId: leadData.campaign_id,
          campaignName: leadData.campaign_name,
          adsetId: leadData.adset_id,
          adId: leadData.ad_id,
          adName: leadData.ad_name,
        },
      }),
      prisma.leadNote.create({
        data: {
          leadId: duplicate.id,
          authorId: duplicate.assignedUserId ?? (await systemAuthorId()),
          channel: "other",
          body: `Kontakt wrócił z nowej kampanii "${leadData.campaign_name ?? "?"}" (formularz: ${form?.name ?? leadData.form_id}). Automatyczne połączenie z istniejącym leadem.`,
        },
      }),
    ]);
    await logIntegrationEvent({
      level: "info",
      source: "webhook",
      brandId: page.brandId,
      message: `Lead ${leadgenId} złączony z istniejącym kontaktem (${duplicate.id}) — duplikat po ${dedupKey}`,
    });
    return;
  }

  const assignedUserId = await pickAssignee(page.brandId);

  const lead = await prisma.lead.create({
    data: {
      metaLeadgenId: leadData.id,
      brandId: page.brandId,
      formId: form?.id,
      campaignId: leadData.campaign_id,
      campaignName: leadData.campaign_name,
      adsetId: leadData.adset_id,
      adId: leadData.ad_id,
      adName: leadData.ad_name,
      fullName,
      email,
      phone,
      rawFieldData: leadData.field_data as any,
      dedupKey,
      assignedUserId,
    },
  });

  await logIntegrationEvent({
    level: "info",
    source: "webhook",
    brandId: page.brandId,
    message: `Nowy lead "${fullName ?? lead.id}" zapisany (kampania: ${leadData.campaign_name ?? "?"})`,
  });

  const recipients = assignedUserId
    ? [await prisma.user.findUnique({ where: { id: assignedUserId } })].filter(Boolean)
    : await prisma.user.findMany({ where: { brandMemberships: { some: { brandId: page.brandId } } } });

  for (const recipient of recipients) {
    if (!recipient) continue;
    const { subject, html } = newLeadEmail({
      leadName: fullName ?? email ?? phone ?? "Nowy lead",
      brandName: page.brand.name,
      formName: form?.name ?? leadData.form_id,
      leadUrl: `${env.appBaseUrl}/leads/${lead.id}`,
    });
    await sendMail(recipient.email, subject, html);
  }
}

let cachedSystemAuthorId: string | null = null;
async function systemAuthorId(): Promise<string> {
  if (cachedSystemAuthorId) return cachedSystemAuthorId;
  const admin = await prisma.user.findFirst({ where: { role: "ADMIN" }, orderBy: { createdAt: "asc" } });
  if (!admin) throw new Error("Brak konta administratora do przypisania notatki systemowej");
  cachedSystemAuthorId = admin.id;
  return admin.id;
}
