# Andona

Andona is a mobile AI assistant for language learners. It has short **Learn** lessons with hearts, XP and a daily streak; role-play practice in English or French (job interview, café, bakery…) where it corrects your mistakes; a free chat about anything; and you can talk to it instead of typing.

University mini-project, *Advanced Mobile and Cloud* (L3), 2026.

## Features

| Learner | Administrator |
|---|---|
| Register, log in, stay logged in | Everything a learner can do in Chat |
| **Learn**: a path of lessons (English for French speakers, French for English speakers). Four exercise types: multiple choice, translate, listen and type, speak. 3 hearts, XP and a daily streak, all checked and computed by the server | **Users**: stats (including lessons passed today, total XP and active streaks), search, ban / unban, make admin / learner (logged in `admin_actions`) |
| **Practise with Andona** (a card in Learn): pick a scenario, role-play with corrections `✏️ said → corrected (why)` | **Lessons**: show / hide, reorder, review the exercises with their answers, delete an exercise, **generate a lesson with AI** (saved hidden) |
| **Chat** with the AI (Gemini, local Ollama as a fallback) | **Scenarios**: add a scenario, show / hide it for learners |
| **Voice**: read answers aloud, speak instead of typing | |
| **Settings**: language, theme, auto-read, PDF user manual, logout | |

Resources chosen by qualifiers:
- **language**: `app/src/i18n/en.json` / `fr.json`, from the phone's language or a Settings override; the PDF manual too
- **screen density**: `app/assets/images/logo.png`, `logo@2x.png`, `logo@3x.png`
- **theme**: dark / light palettes in `app/src/theme.ts`, from the phone's mode or a Settings override

### How a Learn lesson works

1. `POST /lessons/:id/start` creates an attempt with 3 hearts and sends the exercises **without their answers**. A lesson is locked until the one before it is passed.
2. For each exercise the app sends only `{ exerciseId, answer }`. The server compares the answer with the expected ones after normalizing it (case, spaces, commas, final punctuation; accents only in English lessons).
3. If it doesn't match and the exercise is free text (translate, listen, speak), an **AI judge** decides whether it is still right, for example the same meaning in other words. That costs 1 unit of the daily quota. If the AI fails or the quota is used up, the exact match decides.
4. A wrong answer costs a heart; 0 hearts = FAILED, no XP. When the last exercise is answered with at least one heart left, the lesson is PASSED: 10 XP per correct answer, +5 if no heart was lost, and half the XP on a replay. The streak grows by one per calendar day with a passed lesson.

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
npm run seed                      # admin, 2 learners, app config, 2 courses, 4 scenarios, 6 lessons
npm run dev                       # http://localhost:3000/health
```

Tests (each starts its own server on a spare port and cleans up after itself):

```bash
node --env-file=.env scripts/security-test.mjs   # auth, limits, quota, refunds (a few real AI calls)
npm run test:lessons                             # Learn lessons: 115 checks, Gemini stubbed (no real AI call)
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
| `GET /lessons?language=EN` | logged in | the lesson path with `locked` / `available` / `passed` and the best XP |
| `GET /lessons/progress` | logged in | `{ totalXp, currentStreak, longestStreak, todayCounts, lessonsPassed }` |
| `POST /lessons/:id/start` | logged in | a new attempt (3 hearts) and the exercises **without answers**; 403 if locked |
| `POST /lessons/attempts/:attemptId/answer` | owner of the attempt | `{ exerciseId, answer }` → `{ correct, correctAnswer, feedback, heartsLeft, finished, status, result? }`; 409 if answered twice |
| `POST /lessons/generate` | admin | `{ language, level, topic, count: 3-10 }` → a hidden AI-written lesson (1 unit) |
| `GET /admin/stats` | admin | counts for the dashboard, including lessons passed today, total XP and active streaks |
| `GET /admin/users?search=` | admin | up to 100 users with today's AI requests |
| `PATCH /admin/users/:id` | admin | `{ status?, role? }`, never on yourself, logged in `admin_actions` |
| `GET /admin/scenarios`, `POST /admin/scenarios`, `PATCH /admin/scenarios/:id` | admin | manage scenarios |
| `GET /admin/lessons?language=`, `GET /admin/lessons/:id` | admin | every lesson (hidden too); one lesson with its answers |
| `PATCH /admin/lessons/:id` | admin | `{ title?, description?, order?, isActive? }` |
| `DELETE /admin/lessons/:id/exercises/:exerciseId` | admin | remove an exercise (never the last one) |

## Project layout

```
app/
  App.tsx                 providers (preferences, auth) + navigator
  src/api.ts              every call to the server
  src/auth/               AuthContext: login state, token in secure storage
  src/navigation/         AuthStack, UserTabs, LearnStack, AdminTabs, AdminLessonStack, RootNavigator
  src/screens/            Login, Register, Chat, LessonPath, Lesson, LessonResult, Coach, Settings
  src/screens/admin/      Users, Lessons, LessonDetail, Scenarios
  src/components/         MessageBubble, small UI pieces (Field, Button, Choice…)
  src/i18n/               t() + en.json / fr.json
  src/theme.ts            dark / light palettes, useTheme()
  src/preferences.tsx     phone-only settings (language, theme, auto-read)
  src/voice.ts            read aloud + mic recording
  src/manual.ts           opens the PDF manual
  assets/                 logo (1x/2x/3x), manual_en/fr.pdf, sounds (reply, correct, wrong)
server/
  src/index.js            Express app: routes and their middleware order
  src/auth/               JWT tokens, requireAuth / requireAdmin
  src/routes/             auth, admin, scenarios, transcribe, lessons
  src/learn.js            lesson rules: answer checking, AI judge, XP, streak, AI lesson generator
  src/llm/                Gemini + Ollama providers, fallback logic
  src/coach.js            scenario check + coach system prompt
  src/usage.js            daily AI quota (per user and global)
  src/validate.js         small shared body / id checks
  prisma/                 schema, migrations, seed
  scripts/                security tests, lessons tests, Gemini stub for tests
```

## Screenshots

To be added in `docs/screenshots/`.
