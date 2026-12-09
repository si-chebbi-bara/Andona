// Admin routes. Mounted in index.js behind requireAuth + requireAdmin,
// so every handler here knows the caller is a logged-in, non-banned ADMIN (req.user).
import { Router } from "express";
import { prisma } from "../db.js";
import { todayDate } from "../usage.js";

const router = Router();

// Sets, not object lookups, so names like "constructor" are never "found"
const STATUSES = new Set(["ACTIVE", "BANNED"]);
const ROLES = new Set(["USER", "ADMIN"]);
const LANGUAGES = new Set(["EN", "FR"]);
const LEVELS = new Set(["A1", "A2", "B1", "B2", "C1", "C2"]);
const MAX_SEARCH_LENGTH = 100;
const MAX_USERS = 100; // the list never sends more rows than this

// Max length of each text field of a scenario
const SCENARIO_TEXT_FIELDS = { title: 100, aiRole: 300, goal: 300, openingLine: 500 };

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// "12" -> 12. Anything else ("abc", "1.5", "-3") -> null
function parseId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// What the admin sees about a user: never the password hash.
const USER_FIELDS = { id: true, name: true, email: true, role: true, status: true, createdAt: true, lastLoginAt: true };

// ─────────────── Stats ───────────────

// GET /admin/stats: the numbers at the top of the admin's Users screen
router.get("/stats", async (req, res) => {
  try {
    // The six counts are independent, so the database runs them in parallel
    const [totalUsers, activeUsers, bannedUsers, usage, scenarios, officialCourses] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { status: "ACTIVE" } }),
      prisma.user.count({ where: { status: "BANNED" } }),
      prisma.usageLog.aggregate({ where: { day: todayDate() }, _sum: { aiRequests: true } }),
      prisma.scenario.count(),
      prisma.course.count({ where: { isOfficial: true } }),
    ]);
    res.json({
      totalUsers,
      activeUsers,
      bannedUsers,
      aiRequestsToday: usage._sum.aiRequests ?? 0, // null when nobody used the AI today
      scenarios,
      officialCourses,
    });
  } catch (error) {
    console.error("Admin stats failed:", error.message);
    res.status(500).json({ error: "Could not load the stats." });
  }
});

// ─────────────── Users ───────────────

// GET /admin/users?search=sara : newest first, at most 100, with today's AI requests
router.get("/users", async (req, res) => {
  const search = req.query.search ?? "";
  // ?search=a&search=b gives an array: refuse anything that is not one short string
  if (typeof search !== "string" || search.length > MAX_SEARCH_LENGTH) {
    return res.status(400).json({ error: `search must be a text of at most ${MAX_SEARCH_LENGTH} characters.` });
  }
  const text = search.trim();

  try {
    const users = await prisma.user.findMany({
      // Prisma escapes the value: no SQL injection. "insensitive" = ignore upper/lower case.
      where: text
        ? {
            OR: [
              { name: { contains: text, mode: "insensitive" } },
              { email: { contains: text, mode: "insensitive" } },
            ],
          }
        : {},
      orderBy: { createdAt: "desc" },
      take: MAX_USERS,
      select: {
        ...USER_FIELDS,
        // Only today's usage row (0 or 1 row per user thanks to @@unique([userId, day]))
        usageLogs: { where: { day: todayDate() }, select: { aiRequests: true } },
      },
    });

    // Flatten usageLogs into one number per user
    res.json({
      users: users.map(({ usageLogs, ...user }) => ({ ...user, aiRequestsToday: usageLogs[0]?.aiRequests ?? 0 })),
    });
  } catch (error) {
    console.error("Admin user list failed:", error.message);
    res.status(500).json({ error: "Could not load the users." });
  }
});

// PATCH /admin/users/:id  { status?: "ACTIVE" | "BANNED", role?: "USER" | "ADMIN" }
// Bans/unbans a user or changes their role, and logs each change in admin_actions.
router.patch("/users/:id", async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Invalid user id." });

  const body = req.body;
  if (!isPlainObject(body)) return res.status(400).json({ error: "Expected a JSON object body." });
  const { status, role } = body;
  if (status === undefined && role === undefined) {
    return res.status(400).json({ error: "Send status and/or role." });
  }
  if (status !== undefined && !STATUSES.has(status)) {
    return res.status(400).json({ error: 'status must be "ACTIVE" or "BANNED".' });
  }
  if (role !== undefined && !ROLES.has(role)) {
    return res.status(400).json({ error: 'role must be "USER" or "ADMIN".' });
  }

  // An admin can't ban or demote themselves (they could lock everyone out)
  if (id === req.user.id) {
    return res.status(403).json({ error: "You can't change your own account." });
  }

  try {
    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) return res.status(404).json({ error: "User not found." });

    // Only real changes are saved and logged (banning a banned user does nothing)
    const data = {};
    const actions = [];
    if (status !== undefined && status !== target.status) {
      data.status = status;
      actions.push(status === "BANNED" ? "BAN" : "UNBAN");
    }
    if (role !== undefined && role !== target.role) {
      data.role = role;
      actions.push("CHANGE_ROLE");
    }

    if (actions.length === 0) {
      // Same fields as below: copy only the ones listed in USER_FIELDS
      const unchanged = Object.fromEntries(Object.keys(USER_FIELDS).map((key) => [key, target[key]]));
      return res.json({ user: unchanged });
    }

    // One transaction: the change and its log lines are saved together, or not at all
    const [user] = await prisma.$transaction([
      prisma.user.update({ where: { id }, data, select: USER_FIELDS }),
      ...actions.map((type) => prisma.adminAction.create({ data: { adminId: req.user.id, targetUserId: id, type } })),
    ]);

    // The banned user's next request is refused at once: requireAuth reads the status
    // from the database on every request, not from the token.
    res.json({ user });
  } catch (error) {
    console.error("Admin user update failed:", error.message);
    res.status(500).json({ error: "Could not update the user." });
  }
});

// ─────────────── Scenarios ───────────────

// Checks a scenario body. partial = true for PATCH (any subset of the fields).
// Returns { data } with only the known, cleaned fields, or { error }.
function validateScenario(body, { partial }) {
  if (!isPlainObject(body)) return { error: "Expected a JSON object body." };
  const data = {};

  for (const [field, maxLength] of Object.entries(SCENARIO_TEXT_FIELDS)) {
    const value = body[field];
    if (value === undefined) {
      if (!partial) return { error: `${field} is required.` };
      continue;
    }
    if (typeof value !== "string" || !value.trim()) return { error: `${field} must be a non-empty text.` };
    if (value.trim().length > maxLength) return { error: `${field} is longer than ${maxLength} characters.` };
    data[field] = value.trim();
  }

  if (body.language !== undefined || !partial) {
    if (!LANGUAGES.has(body.language)) return { error: 'language must be "EN" or "FR".' };
    data.language = body.language;
  }
  if (body.level !== undefined || !partial) {
    if (!LEVELS.has(body.level)) return { error: "level must be one of A1, A2, B1, B2, C1, C2." };
    data.level = body.level;
  }
  if (body.isActive !== undefined) {
    if (typeof body.isActive !== "boolean") return { error: "isActive must be true or false." };
    data.isActive = body.isActive;
  }

  if (Object.keys(data).length === 0) return { error: "Nothing to update." };
  return { data };
}

const SCENARIO_FIELDS = {
  id: true,
  title: true,
  language: true,
  level: true,
  aiRole: true,
  goal: true,
  openingLine: true,
  isActive: true,
};

// GET /admin/scenarios: all of them, the inactive ones too
router.get("/scenarios", async (req, res) => {
  try {
    const scenarios = await prisma.scenario.findMany({ orderBy: { id: "asc" }, select: SCENARIO_FIELDS });
    res.json({ scenarios });
  } catch (error) {
    console.error("Admin scenario list failed:", error.message);
    res.status(500).json({ error: "Could not load the scenarios." });
  }
});

// POST /admin/scenarios  { title, language, level, aiRole, goal, openingLine, isActive? }
router.post("/scenarios", async (req, res) => {
  const { data, error } = validateScenario(req.body, { partial: false });
  if (error) return res.status(400).json({ error });

  try {
    const scenario = await prisma.scenario.create({
      data: { ...data, createdById: req.user.id },
      select: SCENARIO_FIELDS,
    });
    res.status(201).json({ scenario });
  } catch (err) {
    console.error("Admin scenario create failed:", err.message);
    res.status(500).json({ error: "Could not create the scenario." });
  }
});

// PATCH /admin/scenarios/:id  any of the fields above (e.g. { isActive: false } to hide it)
router.patch("/scenarios/:id", async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Invalid scenario id." });

  const { data, error } = validateScenario(req.body, { partial: true });
  if (error) return res.status(400).json({ error });

  try {
    const scenario = await prisma.scenario.update({ where: { id }, data, select: SCENARIO_FIELDS });
    res.json({ scenario });
  } catch (err) {
    // P2025 = the row to update does not exist
    if (err.code === "P2025") return res.status(404).json({ error: "Scenario not found." });
    console.error("Admin scenario update failed:", err.message);
    res.status(500).json({ error: "Could not update the scenario." });
  }
});

export default router;
