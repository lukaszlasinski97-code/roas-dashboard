import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, apiErrorMessage } from "../api/client";
import type { Brand, AppUser } from "../types";

interface MetaAdAccount {
  id: string;
  account_id: string;
  name: string;
  business?: { id: string; name: string };
}
interface MetaPageOption {
  id: string;
  name: string;
}
interface MetaFormOption {
  id: string;
  name: string;
  status: string;
}

export function SettingsIntegration() {
  const qc = useQueryClient();
  const [connectionToken, setConnectionToken] = useState<string | null>(null);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [brandName, setBrandName] = useState("");
  const [selectedAccount, setSelectedAccount] = useState<MetaAdAccount | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get("ct")) setConnectionToken(params.get("ct"));
    if (params.get("error")) setOauthError(params.get("error"));
    if (params.get("ct") || params.get("error")) history.replaceState(null, "", location.pathname);
  }, []);

  const startOAuth = useMutation({
    mutationFn: async () => (await api.get<{ url: string }>("/meta/oauth/start")).data,
    onSuccess: (data) => {
      location.href = data.url;
    },
  });

  const { data: accountsData } = useQuery({
    queryKey: ["pending-accounts", connectionToken],
    queryFn: async () => (await api.get<{ accounts: MetaAdAccount[] }>(`/meta/pending/${connectionToken}/accounts`)).data,
    enabled: !!connectionToken,
  });

  const createBrand = useMutation({
    mutationFn: () =>
      api.post("/meta/brands", {
        ct: connectionToken,
        adAccountId: selectedAccount!.id,
        adAccountName: selectedAccount!.name,
        brandName: brandName || selectedAccount!.name,
        businessId: selectedAccount!.business?.id,
      }),
    onSuccess: () => {
      setConnectionToken(null);
      setSelectedAccount(null);
      setBrandName("");
      qc.invalidateQueries({ queryKey: ["brands"] });
    },
  });

  const { data: brands } = useQuery({
    queryKey: ["brands"],
    queryFn: async () => (await api.get<Brand[]>("/brands")).data,
  });

  const { data: users } = useQuery({
    queryKey: ["users"],
    queryFn: async () => (await api.get<AppUser[]>("/auth/users")).data,
  });

  return (
    <div>
      <div className="page-title">Integracja z Meta</div>
      <div className="page-subtitle">Podłącz konta reklamowe, strony i formularze leadowe. Każda marka = osobne konto reklamowe.</div>

      {oauthError && <div className="error-msg" style={{ marginBottom: 16 }}>{oauthError}</div>}

      <div className="card" style={{ marginBottom: 20 }}>
        <button className="btn" onClick={() => startOAuth.mutate()} disabled={startOAuth.isPending}>
          Połącz nowe konto Meta (Facebook Login for Business)
        </button>
        <p style={{ fontSize: 12, color: "var(--text2)", marginTop: 8 }}>
          Wymagane uprawnienia: leads_retrieval, ads_management, ads_read, business_management.
        </p>
      </div>

      {connectionToken && accountsData && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginBottom: 10 }}>Wybierz konto reklamowe do podłączenia</h3>
          {accountsData.accounts.map((acc) => (
            <label key={acc.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0" }}>
              <input type="radio" name="account" checked={selectedAccount?.id === acc.id} onChange={() => setSelectedAccount(acc)} />
              {acc.name} ({acc.account_id})
            </label>
          ))}
          {selectedAccount && (
            <div style={{ marginTop: 12 }}>
              <div className="field">
                <label>Nazwa marki w panelu</label>
                <input className="input" placeholder={selectedAccount.name} value={brandName} onChange={(e) => setBrandName(e.target.value)} />
              </div>
              <button className="btn" onClick={() => createBrand.mutate()} disabled={createBrand.isPending}>
                Podłącz markę
              </button>
              {createBrand.isError && <div className="error-msg">{apiErrorMessage(createBrand.error)}</div>}
            </div>
          )}
        </div>
      )}

      {brands?.map((brand) => (
        <BrandCard key={brand.id} brand={brand} users={users ?? []} />
      ))}
    </div>
  );
}

function BrandCard({ brand, users }: { brand: Brand; users: AppUser[] }) {
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: ["brands"] });

  const [showPagePicker, setShowPagePicker] = useState(false);
  const pagesQuery = useQuery({
    queryKey: ["available-pages", brand.id, showPagePicker],
    queryFn: async () => (await api.get<{ pages: MetaPageOption[] }>(`/meta/brands/${brand.id}/pages/available`)).data,
    enabled: showPagePicker,
  });

  const addPage = useMutation({
    mutationFn: (page: MetaPageOption) => api.post(`/meta/brands/${brand.id}/pages`, { metaPageId: page.id, name: page.name }),
    onSuccess: () => {
      invalidate();
      setShowPagePicker(false);
    },
  });

  const strategy = useMutation({
    mutationFn: (assignmentStrategy: "MANUAL" | "ROUND_ROBIN") => api.patch(`/brands/${brand.id}/assignment-strategy`, { assignmentStrategy }),
    onSuccess: invalidate,
  });

  const [pixelId, setPixelId] = useState(brand.capiConfig?.pixelId ?? "");
  const [testEventCode, setTestEventCode] = useState(brand.capiConfig?.testEventCode ?? "");
  const [testMode, setTestMode] = useState(brand.capiConfig?.testMode ?? true);
  const saveCapiConfig = useMutation({
    mutationFn: () => api.put(`/brands/${brand.id}/capi-config`, { pixelId, testEventCode, testMode }),
    onSuccess: invalidate,
  });

  const addMember = useMutation({
    mutationFn: (userId: string) => api.post(`/brands/${brand.id}/members`, { userId }),
    onSuccess: invalidate,
  });
  const removeMember = useMutation({
    mutationFn: (userId: string) => api.delete(`/brands/${brand.id}/members/${userId}`),
    onSuccess: invalidate,
  });

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h3>{brand.name}</h3>
        <span className={`badge ${brand.connection?.status === "ACTIVE" ? "ok" : "stale"}`}>{brand.connection?.status ?? "brak połączenia"}</span>
      </div>
      <p style={{ fontSize: 12, color: "var(--text2)" }}>Konto reklamowe: {brand.metaAdAccountId} · Leadów: {brand._count?.leads ?? 0}</p>

      <h4 style={{ margin: "14px 0 6px" }}>Strony</h4>
      {brand.pages.map((page) => (
        <div key={page.id} style={{ marginBottom: 8 }}>
          <div>
            {page.name} {page.subscribed && <span className="badge ok">webhook aktywny</span>}
          </div>
          <FormPicker pageId={page.id} existingForms={page.forms} />
        </div>
      ))}
      <button className="btn secondary" onClick={() => setShowPagePicker(true)}>
        Dodaj stronę
      </button>
      {showPagePicker && pagesQuery.data && (
        <div style={{ marginTop: 8 }}>
          {pagesQuery.data.pages.map((p) => (
            <button key={p.id} className="btn secondary" style={{ marginRight: 8, marginBottom: 8 }} onClick={() => addPage.mutate(p)}>
              {p.name}
            </button>
          ))}
        </div>
      )}

      <h4 style={{ margin: "14px 0 6px" }}>Przypisywanie leadów</h4>
      <select className="input" style={{ width: 220, marginBottom: 8 }} value={brand.assignmentStrategy} onChange={(e) => strategy.mutate(e.target.value as any)}>
        <option value="MANUAL">Ręczne</option>
        <option value="ROUND_ROBIN">Round-robin (automatyczne)</option>
      </select>
      <div style={{ fontSize: 12, color: "var(--text2)", marginBottom: 6 }}>Handlowcy przypisani do tej marki:</div>
      {brand.members.map((m) => (
        <span key={m.user.id} className="badge ok" style={{ marginRight: 6 }}>
          {m.user.name}{" "}
          <button onClick={() => removeMember.mutate(m.user.id)} style={{ background: "none", border: "none", color: "inherit", cursor: "pointer" }}>
            ×
          </button>
        </span>
      ))}
      <select
        className="input"
        style={{ width: 220, marginTop: 8 }}
        value=""
        onChange={(e) => e.target.value && addMember.mutate(e.target.value)}
      >
        <option value="">+ dodaj handlowca</option>
        {users
          .filter((u) => u.role === "SALES" && !brand.members.some((m) => m.user.id === u.id))
          .map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
      </select>

      <h4 style={{ margin: "14px 0 6px" }}>Conversions API</h4>
      <div className="field">
        <label>Pixel ID</label>
        <input className="input" value={pixelId} onChange={(e) => setPixelId(e.target.value)} />
      </div>
      <div className="field">
        <label>Test Event Code (Meta Events Manager)</label>
        <input className="input" value={testEventCode} onChange={(e) => setTestEventCode(e.target.value)} />
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10 }}>
        <input type="checkbox" checked={testMode} onChange={(e) => setTestMode(e.target.checked)} />
        Tryb testowy (wysyłaj z test_event_code)
      </label>
      <button className="btn" onClick={() => saveCapiConfig.mutate()}>
        Zapisz konfigurację CAPI
      </button>

      <h4 style={{ margin: "14px 0 6px" }}>Custom Conversion (opcjonalnie)</h4>
      <CustomConversionsSection brandId={brand.id} />
    </div>
  );
}

interface CustomConversion {
  id: string;
  name: string;
  eventName: string;
  metaCustomConversionId?: string | null;
  createdAt: string;
}

function CustomConversionsSection({ brandId }: { brandId: string }) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [eventName, setEventName] = useState("QualifiedLead");

  const { data: conversions } = useQuery({
    queryKey: ["custom-conversions", brandId],
    queryFn: async () => (await api.get<CustomConversion[]>(`/brands/${brandId}/custom-conversions`)).data,
  });

  const createConversion = useMutation({
    mutationFn: () => api.post(`/brands/${brandId}/custom-conversions`, { name, eventName }),
    onSuccess: () => {
      setName("");
      qc.invalidateQueries({ queryKey: ["custom-conversions", brandId] });
    },
  });

  return (
    <div>
      <p style={{ fontSize: 12, color: "var(--text2)", marginBottom: 8 }}>
        Utwórz w Meta niestandardową konwersję na zdarzeniu CAPI (np. QualifiedLead), żeby móc zoptymalizować kampanię
        pod tę konwersję zamiast pod samą liczbę leadów.
      </p>
      {conversions?.map((c) => (
        <div key={c.id} style={{ fontSize: 12, marginBottom: 4 }}>
          <span className="badge ok">{c.name}</span> ({c.eventName})
        </div>
      ))}
      <div style={{ display: "flex", gap: 8, marginTop: 8, alignItems: "end" }}>
        <div className="field" style={{ flex: 1 }}>
          <label>Nazwa konwersji</label>
          <input className="input" placeholder="np. Zakwalifikowany lead" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field" style={{ width: 160 }}>
          <label>Zdarzenie CAPI</label>
          <input className="input" value={eventName} onChange={(e) => setEventName(e.target.value)} />
        </div>
        <button className="btn secondary" disabled={!name || createConversion.isPending} onClick={() => createConversion.mutate()}>
          Utwórz
        </button>
      </div>
      {createConversion.isError && <div className="error-msg">{apiErrorMessage(createConversion.error)}</div>}
    </div>
  );
}

function FormPicker({ pageId, existingForms }: { pageId: string; existingForms: { id: string; name: string; tracked: boolean }[] }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const formsQuery = useQuery({
    queryKey: ["available-forms", pageId, open],
    queryFn: async () => (await api.get<{ forms: MetaFormOption[] }>(`/meta/pages/${pageId}/forms/available`)).data,
    enabled: open,
  });
  const addForm = useMutation({
    mutationFn: (form: MetaFormOption) => api.post(`/meta/pages/${pageId}/forms`, { metaFormId: form.id, name: form.name }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["brands"] });
      setOpen(false);
    },
  });

  return (
    <div style={{ marginLeft: 12, marginTop: 4 }}>
      {existingForms.map((f) => (
        <span key={f.id} className="badge ok" style={{ marginRight: 6 }}>
          {f.name}
        </span>
      ))}
      <button className="btn secondary" style={{ padding: "4px 10px", fontSize: 12 }} onClick={() => setOpen(true)}>
        + formularz
      </button>
      {open && formsQuery.data && (
        <div style={{ marginTop: 6 }}>
          {formsQuery.data.forms.map((f) => (
            <button key={f.id} className="btn secondary" style={{ marginRight: 8, marginBottom: 6, fontSize: 12 }} onClick={() => addForm.mutate(f)}>
              {f.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
