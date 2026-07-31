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

## Wdrożenie (Railway/Render) — jeden serwis, bez instalowania czegokolwiek lokalnie

Root `Dockerfile` buduje backend **i** frontend w jednym obrazie: Express serwuje API pod
`/api/...` oraz zbudowany panel React na tym samym porcie/URL-u — jeden serwis, bez CORS,
bez konfigurowania proxy.

1. Załóż konto na [Railway](https://railway.app) (lub Render) i zaloguj się przez GitHub.
2. „New Project" → „Deploy from GitHub repo" → wybierz to repozytorium i branch.
3. Dodaj do projektu bazę **PostgreSQL** (Railway/Render robią to jednym kliknięciem) —
   skopiuj wygenerowany `DATABASE_URL` do zmiennych środowiskowych serwisu aplikacji.
4. Ustaw pozostałe zmienne środowiskowe serwisu (patrz `server/.env.example`):
   `JWT_SECRET`, `TOKEN_ENCRYPTION_KEY` (wygeneruj: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`),
   `APP_BASE_URL` i `API_BASE_URL` (oba = publiczny URL, który nada Railway/Render po
   pierwszym wdrożeniu). `META_*` możesz zostawić puste, jeśli na razie testujesz tylko
   panel CRM/Kanban bez prawdziwego konta Meta.
5. Po pierwszym wdrożeniu (migracje bazy odpalają się automatycznie przy starcie), zaloguj
   się jednorazowo do konsoli/„Shell" serwisu i uruchom `npm run seed`, żeby założyć konto
   administratora — dane logowania pojawią się w logu tej komendy.
6. Otwórz publiczny URL serwisu — to jest już cały panel (logowanie, Kanban, dashboard).

## Wdrożenie na Vercelu (dwa osobne projekty)

Vercel uruchamia backend jako **funkcję bezserwerową** (nie jako stały, działający proces),
dlatego backend i frontend to tu dwa osobne projekty Vercel z tego samego repozytorium.
Migracje bazy i konto administratora zakładają się **automatycznie** przy każdym wdrożeniu
(skrypt `vercel-build`) — nie trzeba nic uruchamiać ręcznie.

### 1. Baza danych

Dodaj Postgres w zakładce **Storage** dowolnego projektu Vercel (Vercel Postgres / Neon) —
skopiuj wygenerowany `DATABASE_URL`, przyda się w kroku 2.

### 2. Backend — nowy projekt Vercel

1. „Add New Project" → wybierz to repozytorium → **Root Directory: `server`**.
2. Framework Preset: „Other" (Vercel wykryje `server/vercel.json` i `server/api/index.ts`).
3. Zmienne środowiskowe (Project Settings → Environment Variables):
   - `DATABASE_URL` — z kroku 1
   - `JWT_SECRET` — dowolny długi losowy ciąg znaków
   - `TOKEN_ENCRYPTION_KEY` — 32-bajtowy klucz base64 (wygeneruj lokalnie z kolegi/znajomego
     komputera z Node: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`,
     albo poproś mnie o wygenerowanie jednego)
   - `APP_BASE_URL` — na razie wpisz cokolwiek (np. `http://localhost:5173`), zaktualizujesz
     po wdrożeniu frontendu w kroku 3 (to pole steruje CORS-em)
   - `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` — dane pierwszego konta administratora
   - `META_*` — zostaw puste, jeśli na razie testujesz tylko panel CRM/Kanban
4. Deploy. Po zakończeniu skopiuj publiczny URL tego projektu (np. `https://twoj-backend.vercel.app`).

### 3. Frontend — drugi projekt Vercel

1. „Add New Project" → to samo repozytorium → **Root Directory: `web`** (Vercel sam wykryje
   framework Vite).
2. Zmienna środowiskowa: `VITE_API_BASE_URL` = pełny URL backendu z kroku 2
   (np. `https://twoj-backend.vercel.app/api`).
3. Deploy. Po zakończeniu skopiuj URL frontendu (np. `https://twoj-panel.vercel.app`).
4. Wróć do projektu **backendu** (krok 2) i zaktualizuj `APP_BASE_URL` na ten URL frontendu,
   po czym zrób redeploy backendu (samo zapisanie zmiennej nie odpala nowego builda).

### 4. Zaloguj się

Otwórz URL frontendu, zaloguj się danymi z `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`.

## Czego świadomie brakuje w tej wersji

Zgodnie z zakresem: brak scoringu AI/ML leadów, integracji z zewnętrznymi CRM oraz
obsługi innych platform reklamowych (Google, TikTok) — tylko Meta.
