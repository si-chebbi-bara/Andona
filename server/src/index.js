import express from "express";
import cors from "cors";
import { chat } from "./llm/index.js";
import authRouter from "./routes/auth.js";
import adminRouter from "./routes/admin.js";
import scenariosRouter from "./routes/scenarios.js";
import transcribeRouter from "./routes/transcribe.js";
import lessonsRouter from "./routes/lessons.js";
import { loadScenario, buildCoachPrompt } from "./coach.js";
import { requireAuth, requireAdmin } from "./auth/middleware.js";
import { reserveDailyUnit, refundUnit } from "./usage.js";
import { assertEnv } from "./env.js";
import { chatBurstLimiter } from "./middleware/rateLimits.js";
import { validateChatBody } from "./middleware/validateChatBody.js";
import { notFound, errorHandler } from "./middleware/errors.js";

assertEnv(); // stop here if the config is unsafe

const app = express();
const PORT = process.env.PORT || 3000;

app.disable("x-powered-by"); // don't advertise "Express" to scanners

// Behind a proxy (Render), req.ip would be the proxy's IP, so every user would share
// one rate-limit bucket. TRUST_PROXY = number of proxy hops to trust. Never `true`
// (then anyone could fake their IP with an X-Forwarded-For header).
// Leave it unset locally and on the LAN; set it to the real hop count on Render.
if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY));

// CORS only matters for browsers (Expo web). Native Expo apps ignore it.
// CORS_ORIGINS = comma-separated list, e.g. http://localhost:8081. Empty = no browser origin allowed.
const corsOrigins = (process.env.CORS_ORIGINS ?? "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);
app.use(cors(corsOrigins.length ? { origin: corsOrigins } : { origin: false }));

// No global JSON parser: each route gets a body-size limit that fits it.
// /health needs no body at all.
app.get("/health", (req, res) => {
  res.status(200).json({ status: "OK", app: "Andona" });
});

// /auth/register and /auth/login. Small bodies only (10 KB).
// The parser runs before the limiters, because loginEmailLimiter reads req.body.email.
app.use("/auth", express.json({ limit: "10kb" }), authRouter);

// Active role-play scenarios for the Coach tab (any logged-in user, no body).
app.use("/scenarios", requireAuth, scenariosRouter);

// Needs a login. Body: { messages: [{ role, content }], provider?: "gemini" | "ollama", scenarioId? }
// Order matters: who are you -> not too fast -> parse (150 KB fits 30 x 4000 chars)
// -> body valid -> scenario exists (if any) -> reserve a unit of today's quota -> call the AI.
// Auth and the burst limiter only read headers and req.user, so they run BEFORE the
// parser: strangers and spammers are rejected without us parsing up to 150 KB.
app.post(
  "/chat",
  requireAuth,
  chatBurstLimiter,
  express.json({ limit: "150kb" }),
  validateChatBody,
  loadScenario,
  reserveDailyUnit,
  async (req, res) => {
    // validateChatBody already cleaned the body: only these fields exist.
    const { messages, provider } = req.body;
    try {
      // In a role-play, the server adds the coach instructions as a system prompt
      const system = req.scenario ? await buildCoachPrompt(req.scenario) : undefined;
      const result = await chat(messages, provider, system); // { reply, provider }
      res.json(result);
    } catch (error) {
      console.error("All AI providers failed:", error.message);
      // Give the user's unit back only if every provider had an outage (429, 5xx, no
      // connection) and none timed out; see llm/index.js. Otherwise the unit stays used.
      // The global unit is never refunded.
      if (error.refundable) {
        await refundUnit(req.user.id, req.usageDay).catch((e) => console.error("Refund failed:", e.message));
      }
      res.status(500).json({ error: "AI request failed" });
    }
  },
);

// Speech to text for the mic button. Same order as /chat; 7 MB fits 5 MB of audio in base64.
// The burst limiter is shared with /chat, so a voice turn counts twice per minute.
app.use("/transcribe", requireAuth, chatBurstLimiter, express.json({ limit: "7mb" }), transcribeRouter);

// Learn lessons: path, progress, start, answer (+ /lessons/generate for admins, checked inside).
// Small bodies only: an answer is at most 300 characters.
app.use("/lessons", requireAuth, express.json({ limit: "10kb" }), lessonsRouter);

// Admin routes (users, stats, scenarios). Who are you -> are you an admin -> parse.
// Auth runs before the parser, so non-admins are rejected without reading the body.
app.use("/admin", requireAuth, requireAdmin, express.json({ limit: "10kb" }), adminRouter);

// Must come AFTER every route and router.
app.use(notFound);
app.use(errorHandler);

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server is running on port ${PORT}`);
});
