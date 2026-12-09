# Andona

Andona is a mobile AI assistant for language learners. You can chat with it about anything, practise English or French in short role-play scenarios (job interview, café, bakery…) where it corrects your mistakes, and talk to it instead of typing.

University mini-project, *Advanced Mobile and Cloud* (L3), 2026.

## Features

| Learner | Administrator |
|---|---|
| Register, log in, stay logged in | Everything a learner can do in Chat |
| **Chat** with the AI (Gemini, local Ollama as a fallback) | **Users**: stats, search, ban / unban, make admin / learner (logged in `admin_actions`) |
| **Coach**: pick a scenario, role-play with corrections `✏️ said → corrected (why)` | **Scenarios**: add a scenario, show / hide it for learners |
| **Voice**: read answers aloud, speak instead of typing | |
| **Settings**: language, theme, auto-read, PDF user manual, logout | |

Resources chosen by qualifiers:
- **language**: `app/src/i18n/en.json` / `fr.json`, from the phone's language or a Settings override; the PDF manual too
- **screen density**: `app/assets/images/logo.png`, `logo@2x.png`, `logo@3x.png`
- **theme**: dark / light palettes in `app/src/theme.ts`, from the phone's mode or a Settings override

## Stack

```
Expo Go (Android phone)                 Laptop
┌──────────────────────────┐   Wi-Fi   ┌──────────────────────────────┐
│ React Native + TypeScript │ ───────► │ Node + Express 5 (server/)   │
│ Expo SDK 58               │   JSON   │  ├─ JWT auth (bcrypt)         │
│ React Navigation 7        │  + Bearer│  ├─ Prisma 7 ──► PostgreSQL   │
│ expo-secure-store (token) │   token  │  └─ AI: Gemini → Ollama       │
└──────────────────────────┘           └──────────────────────────────┘
```

- `app/`: Expo SDK 58, TypeScript, React Navigation (native stack + bottom tabs), expo-secure-store, expo-speech, expo-audio, expo-localization, expo-asset, expo-file-system
- `server/`: Node 26, Express 5 (ES modules), Prisma 7 with PostgreSQL, bcrypt + JWT, express-rate-limit, Google Gemini with a local Ollama fallback

## Run the server

Needs Node 26 and PostgreSQL. Ollama is optional (it's the fallback when Gemini fails).

```bash
cd server
npm install
cp .env.example .env              # then fill in the values (JWT_SECRET, GEMINI_API_KEY, DATABASE_URL, SEED_*)
npx prisma generate --config prisma7.config.ts
npx prisma migrate deploy --config prisma7.config.ts
npm run seed                      # admin, 2 learners, app config, 2 courses, 4 scenarios
npm run dev                       # http://localhost:3000/health
```

Security tests (they start their own server on port 3999 and clean up after themselves):

```bash
node --env-file=.env scripts/security-test.mjs
```

## Run the app

Needs the **Expo Go** app on the phone, on the same Wi-Fi as the laptop.

```bash
cd app
npm install
cp .env.example .env              # EXPO_PUBLIC_API_URL=http://<laptop IP>:3000  (hostname -I)
npx expo start                    # scan the QR code with Expo Go
```

## Demo accounts

Created by `npm run seed`. The passwords are the `SEED_ADMIN_PASSWORD` and `SEED_USER_PASSWORD` values of `server/.env`; they are never committed.

| Email | Role |
|---|---|
| `admin@andona.local` | Administrator |
| `sara@andona.local` | Learner |
| `yassine@andona.local` | Learner |

## API

All bodies are JSON. Errors are always `{ "error": "..." }`.

| Route | Who | What |
|---|---|---|
| `GET /health` | anyone | server is up |
| `POST /auth/register`, `POST /auth/login` | anyone | returns `{ token, user }` (rate limited) |
| `GET /auth/me` | logged in | the current user, role read from the database |
| `POST /chat` | logged in | `{ messages, scenarioId? }` → `{ reply, provider }` (1 unit of the daily quota) |
| `POST /transcribe` | logged in | `{ audio: base64, mimeType }` → `{ text }` (1 unit, max 5 MB) |
| `GET /scenarios` | logged in | active role-play scenarios |
| `GET /admin/stats` | admin | counts for the dashboard |
| `GET /admin/users?search=` | admin | up to 100 users with today's AI requests |
| `PATCH /admin/users/:id` | admin | `{ status?, role? }`, never on yourself, logged in `admin_actions` |
| `GET /admin/scenarios`, `POST /admin/scenarios`, `PATCH /admin/scenarios/:id` | admin | manage scenarios |

## Project layout

```
app/
  App.tsx                 providers (preferences, auth) + navigator
  src/api.ts              every call to the server
  src/auth/               AuthContext: login state, token in secure storage
  src/navigation/         AuthStack, UserTabs, AdminTabs, CoachStack, RootNavigator
  src/screens/            Login, Register, Chat, Coach, Settings, admin/Users, admin/Scenarios
  src/components/         MessageBubble, small UI pieces (Field, Button, Choice…)
  src/i18n/               t() + en.json / fr.json
  src/theme.ts            dark / light palettes, useTheme()
  src/preferences.tsx     phone-only settings (language, theme, auto-read)
  src/voice.ts            read aloud + mic recording
  src/manual.ts           opens the PDF manual
  assets/                 logo (1x/2x/3x), manual_en/fr.pdf, reply sound
server/
  src/index.js            Express app: routes and their middleware order
  src/auth/               JWT tokens, requireAuth / requireAdmin
  src/routes/             auth, admin, scenarios, transcribe
  src/llm/                Gemini + Ollama providers, fallback logic
  src/coach.js            scenario check + coach system prompt
  src/usage.js            daily AI quota (per user and global)
  prisma/                 schema, migrations, seed
  scripts/                security tests
```

## Screenshots

To be added in `docs/screenshots/`.
