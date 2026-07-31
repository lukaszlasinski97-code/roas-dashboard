import axios from "axios";
import { env } from "../env";

const GRAPH_BASE = `https://graph.facebook.com/${env.meta.graphApiVersion}`;

export class MetaGraphError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly body?: unknown,
  ) {
    super(message);
  }
}

async function graphGet<T>(path: string, accessToken: string, params: Record<string, string> = {}): Promise<T> {
  try {
    const { data } = await axios.get<T>(`${GRAPH_BASE}/${path}`, {
      params: { access_token: accessToken, ...params },
    });
    return data;
  } catch (err) {
    if (axios.isAxiosError(err)) {
      throw new MetaGraphError(
        err.response?.data?.error?.message ?? err.message,
        err.response?.status,
        err.response?.data,
      );
    }
    throw err;
  }
}

async function graphPost<T>(path: string, accessToken: string, body: Record<string, unknown> = {}): Promise<T> {
  try {
    const { data } = await axios.post<T>(`${GRAPH_BASE}/${path}`, null, {
      params: { access_token: accessToken, ...body },
    });
    return data;
  } catch (err) {
    if (axios.isAxiosError(err)) {
      throw new MetaGraphError(
        err.response?.data?.error?.message ?? err.message,
        err.response?.status,
        err.response?.data,
      );
    }
    throw err;
  }
}

// --- OAuth ---

export async function exchangeCodeForToken(code: string): Promise<{ access_token: string; expires_in?: number }> {
  const { data } = await axios.get("https://graph.facebook.com/" + env.meta.graphApiVersion + "/oauth/access_token", {
    params: {
      client_id: env.meta.appId,
      client_secret: env.meta.appSecret,
      redirect_uri: env.meta.oauthRedirectUri,
      code,
    },
  });
  return data;
}

// Short-lived user token -> long-lived user token (~60 days)
export async function getLongLivedToken(shortLivedToken: string): Promise<{ access_token: string; expires_in: number }> {
  const { data } = await axios.get("https://graph.facebook.com/" + env.meta.graphApiVersion + "/oauth/access_token", {
    params: {
      grant_type: "fb_exchange_token",
      client_id: env.meta.appId,
      client_secret: env.meta.appSecret,
      fb_exchange_token: shortLivedToken,
    },
  });
  return data;
}

// --- Ad accounts / pages / forms discovery ---

export interface MetaAdAccount {
  id: string; // act_XXXXXXXXXX
  account_id: string;
  name: string;
  business?: { id: string; name: string };
}

export function listAdAccounts(accessToken: string) {
  return graphGet<{ data: MetaAdAccount[] }>("me/adaccounts", accessToken, {
    fields: "id,account_id,name,business",
  });
}

export interface MetaPage {
  id: string;
  name: string;
  access_token: string; // page access token, needed for webhook subscription
}

export function listPages(accessToken: string) {
  return graphGet<{ data: MetaPage[] }>("me/accounts", accessToken, {
    fields: "id,name,access_token",
  });
}

export interface MetaLeadForm {
  id: string;
  name: string;
  status: string;
}

export function listLeadForms(pageId: string, pageAccessToken: string) {
  return graphGet<{ data: MetaLeadForm[] }>(`${pageId}/leadgen_forms`, pageAccessToken, {
    fields: "id,name,status",
  });
}

export function subscribePageToLeadgen(pageId: string, pageAccessToken: string) {
  return graphPost(`${pageId}/subscribed_apps`, pageAccessToken, {
    subscribed_fields: "leadgen",
  });
}

// --- Lead retrieval ---

export interface MetaLeadField {
  name: string;
  values: string[];
}

export interface MetaLeadgenData {
  id: string;
  created_time: string;
  ad_id?: string;
  ad_name?: string;
  adset_id?: string;
  adset_name?: string;
  campaign_id?: string;
  campaign_name?: string;
  form_id: string;
  field_data: MetaLeadField[];
}

export function getLead(leadgenId: string, accessToken: string) {
  return graphGet<MetaLeadgenData>(leadgenId, accessToken, {
    fields: "id,created_time,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,form_id,field_data",
  });
}

// --- Insights (for campaign performance dashboard) ---

export interface MetaInsightRow {
  campaign_id: string;
  campaign_name: string;
  adset_id?: string;
  adset_name?: string;
  spend: string;
  actions?: { action_type: string; value: string }[];
  date_start: string;
  date_stop: string;
}

export function getCampaignInsights(
  adAccountId: string,
  accessToken: string,
  params: { since: string; until: string; level?: "campaign" | "adset" },
) {
  return graphGet<{ data: MetaInsightRow[] }>(`${adAccountId}/insights`, accessToken, {
    level: params.level ?? "campaign",
    fields: "campaign_id,campaign_name,adset_id,adset_name,spend,actions",
    time_range: JSON.stringify({ since: params.since, until: params.until }),
    time_increment: "1",
  });
}

// --- Custom conversions & optimization goal (stage 5, optional) ---

export function createCustomConversion(
  adAccountId: string,
  accessToken: string,
  params: { name: string; eventSourceType: "pixel" | "app"; customEventType: string; pixelId?: string },
) {
  return graphPost(`${adAccountId}/customconversions`, accessToken, {
    name: params.name,
    custom_event_type: params.customEventType,
    event_source_type: params.eventSourceType,
    ...(params.pixelId ? { pixel_id: params.pixelId } : {}),
  });
}

export function updateAdSetOptimizationGoal(adSetId: string, accessToken: string, optimizationGoal: string) {
  return graphPost(adSetId, accessToken, { optimization_goal: optimizationGoal });
}
