import { useState } from "react";

const GOAL_OPTIONS = [
  { value: "OFFSITE_CONVERSIONS", label: "Konwersje (zdarzenie niestandardowe / Pixel)" },
  { value: "QUALITY_LEAD", label: "Jakość leada (Quality Lead)" },
  { value: "LEAD_GENERATION", label: "Liczba leadów (domyślny cel formularzy)" },
];

export function OptimizationGoalModal({
  adsetName,
  onConfirm,
  onCancel,
}: {
  adsetName: string;
  onConfirm: (optimizationGoal: string) => void;
  onCancel: () => void;
}) {
  const [goal, setGoal] = useState("OFFSITE_CONVERSIONS");

  return (
    <div className="drawer-overlay" onClick={onCancel}>
      <div className="card" style={{ margin: "auto", width: 420 }} onClick={(e) => e.stopPropagation()}>
        <h3 style={{ marginBottom: 10 }}>Zmiana celu optymalizacji</h3>
        <p style={{ fontSize: 13, marginBottom: 12 }}>
          Zestaw reklam: <strong>{adsetName}</strong>
        </p>
        <p style={{ color: "var(--amber)", fontSize: 12, marginBottom: 14 }}>
          Uwaga: to działanie od razu zmienia ustawienia żywej, aktywnej kampanii w Meta Ads Manager.
        </p>
        <div className="field">
          <label>Nowy cel optymalizacji</label>
          <select className="input" value={goal} onChange={(e) => setGoal(e.target.value)}>
            {GOAL_OPTIONS.map((g) => (
              <option key={g.value} value={g.value}>
                {g.label}
              </option>
            ))}
          </select>
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
          <button className="btn" onClick={() => onConfirm(goal)}>
            Potwierdzam, zmień cel optymalizacji
          </button>
          <button className="btn secondary" onClick={onCancel}>
            Anuluj
          </button>
        </div>
      </div>
    </div>
  );
}
