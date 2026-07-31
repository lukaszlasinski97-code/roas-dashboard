import { useState } from "react";

export function PurchaseValueModal({
  onConfirm,
  onCancel,
}: {
  onConfirm: (value: number, currency: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState("");
  const [currency, setCurrency] = useState("PLN");

  return (
    <div className="drawer-overlay" onClick={onCancel}>
      <div className="card" style={{ margin: "auto", width: 320 }} onClick={(e) => e.stopPropagation()}>
        <h3 style={{ marginBottom: 10 }}>Wartość transakcji</h3>
        <p style={{ color: "var(--text2)", fontSize: 12, marginBottom: 12 }}>
          Podaj kwotę, żeby wysłać do Meta zdarzenie Purchase z prawidłową wartością.
        </p>
        <div className="field">
          <label>Kwota</label>
          <input className="input" type="number" min="0" step="0.01" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
        </div>
        <div className="field">
          <label>Waluta</label>
          <input className="input" value={currency} onChange={(e) => setCurrency(e.target.value)} />
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
          <button className="btn" onClick={() => onConfirm(Number(value) || 0, currency)}>
            Zapisz i wyślij sygnał
          </button>
          <button className="btn secondary" onClick={onCancel}>
            Anuluj
          </button>
        </div>
      </div>
    </div>
  );
}
