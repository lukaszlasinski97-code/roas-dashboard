import axios from "axios";

// Same-origin "/api" works when the frontend is served by the backend itself
// (single-service Docker/Railway/Render deploy). Set VITE_API_BASE_URL at
// build time when the frontend is deployed as its own project (e.g. Vercel)
// pointing at the backend's own URL.
export const api = axios.create({ baseURL: import.meta.env.VITE_API_BASE_URL || "/api" });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      if (!location.pathname.startsWith("/login")) location.href = "/login";
    }
    return Promise.reject(err);
  },
);

export function apiErrorMessage(err: unknown, fallback = "Wystąpił błąd"): string {
  if (axios.isAxiosError(err)) {
    return (err.response?.data as { error?: string } | undefined)?.error ?? fallback;
  }
  return fallback;
}
