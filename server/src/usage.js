import { prisma } from "./db.js";

const DEFAULT_LIMIT = 50;
const DEFAULT_GLOBAL_CAP = 500;

// The `day` column is a DATE (no time of day), so we build "today" at midnight UTC.
// Side effect: the counter resets at 00:00 UTC (1 am in Tunisia), which is fine here.
export function todayDate() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

// The limit comes from the single AppConfig row (id = 1) that the admin edits.
// If that row doesn't exist yet (the seed step creates it later), fall back to 50.
export async function getDailyLimit() {
  const config = await prisma.appConfig.findUnique({ where: { id: 1 } });
  return config?.dailyAiLimit ?? DEFAULT_LIMIT;
}

// Max AI requests per day for ALL users together (protects the Gemini bill).
function globalCap() {
  const n = Number(process.env.GLOBAL_DAILY_AI_CAP);
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_GLOBAL_CAP;
}

// Gives one unit back to the user. Never goes below 0. Used in two cases:
// - the global cap rejects the request (below),
// - every AI provider had an outage, with no timeout (see the /chat handler).
export function refundUnit(userId, day) {
  return prisma.usageLog.updateMany({
    where: { userId, day, aiRequests: { gt: 0 } },
    data: { aiRequests: { decrement: 1 } },
  });
}

// Same atomic trick as below, on the app-wide counter. true = a unit was reserved.
async function reserveGlobalUnit(day) {
  await prisma.globalUsage.createMany({ data: [{ day }], skipDuplicates: true });
  const { count } = await prisma.globalUsage.updateMany({
    where: { day, aiRequests: { lt: globalCap() } },
    data: { aiRequests: { increment: 1 } },
  });
  return count === 1;
}

// Reserves one unit of the user's daily quota (and one of the global cap) BEFORE an AI call,
// so parallel requests can't slip past the limit.
// Returns { day } when a unit was reserved, or { status, error } when it was refused.
// Used by the middleware below and, directly, by the lesson AI judge (routes/lessons.js).
export async function reserveUnit(userId) {
  const day = todayDate(); // computed once, reused for refunds
  const limit = await getDailyLimit();
  // INSERT ... ON CONFLICT DO NOTHING: two first requests of the day cannot crash each other
  await prisma.usageLog.createMany({ data: [{ userId, day }], skipDuplicates: true });
  // ONE atomic statement: Postgres re-checks the WHERE after waiting for the row lock
  const { count } = await prisma.usageLog.updateMany({
    where: { userId, day, aiRequests: { lt: limit } },
    data: { aiRequests: { increment: 1 } },
  });
  if (count === 0) {
    return { status: 429, error: `Daily AI limit reached (${limit} messages). Try again tomorrow.` };
  }
  if (!(await reserveGlobalUnit(day))) {
    await refundUnit(userId, day); // the user did nothing wrong
    return { status: 503, error: "The AI service is at capacity today. Try again tomorrow." };
  }
  return { day };
}

// Gatekeeper for AI routes. Use it AFTER requireAuth (it needs req.user).
// A failed AI call keeps the unit, except when every provider had an outage (429, 5xx,
// no connection) and none timed out: then the route refunds it. Timeouts, empty replies,
// safety blocks and 4xx are never refunded (users can trigger them, and they may be billed).
export async function reserveDailyUnit(req, res, next) {
  try {
    const result = await reserveUnit(req.user.id);
    if (result.error) return res.status(result.status).json({ error: result.error });
    req.usageDay = result.day;
    next();
  } catch (err) {
    next(err); // Express 5 also forwards async errors; this goes to the error handler
  }
}
