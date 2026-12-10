// Rate limits (express-rate-limit v8). Counters live in memory, so they reset when
// the server restarts and are per server instance. Good enough for one Render instance.
import { rateLimit, ipKeyGenerator } from "express-rate-limit";

const MINUTE = 60 * 1000;

// Reads a positive integer from env, or uses the default.
function envInt(name, fallback) {
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

const shared = {
  standardHeaders: "draft-7", // one "RateLimit" header + "RateLimit-Policy"
  legacyHeaders: false, // no old X-RateLimit-* headers
  message: { error: "Too many attempts. Try again later." },
};

// Account creation: few per hour per IP (slows down spam accounts and email probing).
export const registerLimiter = rateLimit({
  ...shared,
  windowMs: 60 * MINUTE,
  limit: envInt("REGISTER_LIMIT_PER_HOUR", 5),
});

// Password guessing from one IP. Successful logins don't count.
export const loginIpLimiter = rateLimit({
  ...shared,
  windowMs: 15 * MINUTE,
  limit: envInt("LOGIN_LIMIT_PER_15MIN", 10),
  skipSuccessfulRequests: true,
});

// Password guessing against one account, even from many IPs.
// Trade-off (accepted): someone spamming an email can lock that account's login for 15 min.
export const loginEmailLimiter = rateLimit({
  ...shared,
  windowMs: 15 * MINUTE,
  limit: 10,
  skipSuccessfulRequests: true,
  // Needs the JSON parser to run first (reads req.body.email).
  keyGenerator: (req) => {
    const email = req.body?.email;
    if (typeof email === "string") {
      const clean = email.trim().toLowerCase();
      if (clean && clean.length <= 254) return "email:" + clean;
    }
    return ipKeyGenerator(req.ip); // no usable email: fall back to the IP (IPv6-safe)
  },
});

// Lesson starts and answers, per user. A quick learner does about 20 a minute; this only
// stops scripts. Higher than the chat limit because most answers need no AI call.
export const lessonLimiter = rateLimit({
  ...shared,
  windowMs: MINUTE,
  limit: envInt("LESSON_ACTIONS_PER_MIN", 60),
  keyGenerator: (req) => `user:${req.user.id}`,
});

// Short bursts on /chat, per user. Runs after requireAuth, so req.user exists.
export const chatBurstLimiter = rateLimit({
  ...shared,
  windowMs: MINUTE,
  limit: envInt("CHAT_BURST_PER_MIN", 10),
  keyGenerator: (req) => `user:${req.user.id}`,
});
