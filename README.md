# LeadSignal — CRM leadów Meta Ads + Conversions API

Aplikacja do zbierania leadów z Meta Lead Ads (Facebook/Instagram), kwalifikacji w panelu
CRM i automatycznej wysyłki sygnałów jakości z powrotem do Meta przez Conversions API —
tak aby kampanie optymalizowały się pod wartościowych klientów, a nie pod liczbę formularzy.

## Architektura

```
Meta Graph API/CAPI ── webhook (leadgen) ──▶ server/ (Express + TS) ──▶ PostgreSQL (Prisma)
        ▲                                          │
        └──────────── Conversions API ◀── zmiana etapu w Kanbanie
                                                     │
                                              web/ (React + Vite) — panel admina/handlowca
```

- **server/** — Node.js + Express + TypeScript + Prisma. OAuth (Facebook Login for
  Business), webhook `leadgen` z weryfikacją podpisu, CRM API, wysyłka zdarzeń CAPI,
  odczyt Marketing API (wydatki/insighty).
- **web/** — React + Vite + TypeScript. Panel logowania, Kanban leadów (drag & drop),
  karta leada z notatkami/zadaniami, ustawienia integracji Meta, użytkownicy, logi.
- **PostgreSQL** — leady, historia etapów, konta reklamowe/marki, logi wysyłek CAPI.

Etapy budowy (zgodnie z planem): 1) OAuth + webhook, 2) CRM/Kanban, 3) CAPI, 4) Dashboard
wyników, 5) (opcjonalnie) zarządzanie optymalizacją kampanii z panelu.

## Wymagania wstępne

1. **Aplikacja Meta (developers.facebook.com)** z produktem *Facebook Login for
   Business* oraz *Webhooks*. Potrzebne będą uprawnienia `leads_retrieval`,
   `ads_management`, `ads_read`, `business_management` — uprawnienia zaawansowane
   wymagają **App Review** Meta zanim zadziałają dla kont spoza roli deweloperskiej.
2. **PostgreSQL 16** (lokalnie, w Dockerze, albo hostowany np. na Railway/Render).
3. **Node.js 22**.

## Konfiguracja środowiska

```bash
cp server/.env.example server/.env
# uzupełnij: DATABASE_URL, JWT_SECRET, TOKEN_ENCRYPTION_KEY (32 bajty base64),
# META_APP_ID, META_APP_SECRET, META_WEBHOOK_VERIFY_TOKEN, META_OAUTH_REDIRECT_URI,
# dane SMTP do powiadomień e-mail o nowych leadach.

# wygenerowanie klucza szyfrującego tokeny Meta:
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

## Uruchomienie lokalne

```bash
# baza danych
docker compose up -d postgres

# backend
cd server
npm install
npm run prisma:migrate     # tworzy schemat w bazie
npm run seed                # zakłada pierwsze konto administratora (admin@example.com)
npm run dev                 # http://localhost:4000

# frontend (w drugim terminalu)
cd web
npm install
npm run dev                  # http://localhost:5173 (proxy do /api na backend)
```

Zaloguj się kontem z outputu `npm run seed` i **od razu zmień hasło**.

## Podłączenie Meta (krok po kroku, z panelu „Integracja Meta")

1. Admin klika „Połącz nowe konto Meta" → przechodzi przez Facebook Login for Business
   z wymaganymi uprawnieniami.
2. Po powrocie wybiera konto reklamowe → tworzy się „Marka" powiązana z tym kontem.
3. Dla marki dodaje stronę Facebook — aplikacja automatycznie subskrybuje webhook
   `leadgen` na tej stronie (`/{page-id}/subscribed_apps`).
4. Dla strony dodaje formularz(e) leadowe do śledzenia.
5. Uzupełnia Pixel ID i (na start) `test_event_code` w sekcji Conversions API — zdarzenia
   będą wysyłane w trybie testowym, weryfikowalnym w Meta Events Manager, dopóki nie
   wyłączysz trybu testowego.

**Webhook w Meta App Dashboard**: URL `https://TWOJA-DOMENA/api/webhook/meta`,
Verify Token = wartość `META_WEBHOOK_VERIFY_TOKEN`, pole `leadgen`.

## Wdrożenie (Railway/Render)

- `server/Dockerfile` buduje i uruchamia backend (`prisma migrate deploy` przy starcie).
- `docker-compose.yml` pokazuje układ usług (postgres + server + web) — na Railway/Render
  wystarczy podpiąć repo, ustawić zmienne środowiskowe z `.env.example` i dodać
  managed PostgreSQL.
- Frontend (`web/`) można zbudować (`npm run build`) i hostować jako statyczne pliki
  (`dist/`) na tym samym lub osobnym serwisie — ustaw `APP_BASE_URL` na jego adres.

## Czego świadomie brakuje w tej wersji

Zgodnie z zakresem: brak scoringu AI/ML leadów, integracji z zewnętrznymi CRM oraz
obsługi innych platform reklamowych (Google, TikTok) — tylko Meta.
