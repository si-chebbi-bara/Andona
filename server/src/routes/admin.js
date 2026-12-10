// Admin routes. Mounted in index.js behind requireAuth + requireAdmin,
// so every handler here knows the caller is a logged-in, non-banned ADMIN (req.user).
import { Router } from "express";
import { prisma } from "../db.js";
import { todayDate } from "../usage.js";
import { LANGUAGES, LEVELS, isPlainObject, parseId, cleanText } from "../validate.js";

const router = Router();

// Sets, not object lookups, so names like "constructor" are never "found"
const STATUSES = new Set(["ACTIVE", "BANNED"]);
const ROLES = new Set(["USER", "ADMIN"]);
const MAX_SEARCH_LENGTH = 100;
const MAX_USERS = 100; // the list never sends more rows than this

// Max length of each text field of a scenario
const SCENARIO_TEXT_FIELDS = { title: 100, aiRole: 300, goal: 300, openingLine: 500 };

const DAY_MS = 24 * 60 * 60 * 1000;

// What the admin sees about a user: never the password hash.
const USER_FIELDS = { id: true, name: true, email: true, role: true, status: true, createdAt: true, lastLoginAt: true };

// ─────────────── Stats ───────────────

// GET /admin/stats: the numbers at the top of the admin's Users screen
router.get("/stats", async (req, res) => {
  try {
    const today = todayDate();
    const yesterday = new Date(today.getTime() - DAY_MS);
    // The counts are independent, so the database runs them in parallel
    const [totalUsers, activeUsers, bannedUsers, usage, scenarios, officialCourses, lessonsPassedToday, xp, activeStreaks] =
      await Promise.all([
        prisma.user.count(),
        prisma.user.count({ where: { status: "ACTIVE" } }),
        prisma.user.count({ where: { status: "BANNED" } }),
        prisma.usageLog.aggregate({ where: { day: today }, _sum: { aiRequests: true } }),
        prisma.scenario.count(),
        prisma.course.count({ where: { isOfficial: true } }),
        // Learn: lessons passed since 00:00 UTC, XP of everyone, streaks still alive
        prisma.lessonAttempt.count({ where: { status: "PASSED", finishedAt: { gte: today } } }),
        prisma.learnerProgress.aggregate({ _sum: { totalXp: true } }),
        // A streak is alive if the learner passed a lesson today or yesterday
        prisma.learnerProgress.count({ where: { currentStreak: { gt: 0 }, lastActiveDay: { gte: yesterday } } }),
      ]);
    res.json({
      totalUsers,
      activeUsers,
      bannedUsers,
      aiRequestsToday: usage._sum.aiRequests ?? 0, // null when nobody used the AI today
      scenarios,
      officialCourses,
      lessonsPassedToday,
      totalXp: xp._sum.totalXp ?? 0,
      activeStreaks,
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

// ─────────────── Learn lessons ───────────────
// The AI generator itself is POST /lessons/generate (routes/lessons.js).

const LESSON_FIELDS = {
  id: true,
  language: true,
  level: true,
  title: true,
  description: true,
  order: true,
  isActive: true,
  createdAt: true,
  _count: { select: { exercises: true } },
};

// Prisma puts the count in _count.exercises: flatten it to exerciseCount
const flatLesson = ({ _count, ...lesson }) => ({ ...lesson, exerciseCount: _count.exercises });

// GET /admin/lessons?language=EN : every lesson (hidden ones too), in path order
router.get("/lessons", async (req, res) => {
  const { language } = req.query;
  if (language !== undefined && !LANGUAGES.has(language)) {
    return res.status(400).json({ error: 'language must be "EN" or "FR".' });
  }
  try {
    const lessons = await prisma.lesson.findMany({
      where: language ? { language } : {},
      orderBy: [{ language: "asc" }, { order: "asc" }, { id: "asc" }],
      select: LESSON_FIELDS,
    });
    res.json({ lessons: lessons.map(flatLesson) });
  } catch (error) {
    console.error("Admin lesson list failed:", error.message);
    res.status(500).json({ error: "Could not load the lessons." });
  }
});

// GET /admin/lessons/:id : one lesson with all its exercises, answers included (admins only)
router.get("/lessons/:id", async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Invalid lesson id." });
  try {
    const lesson = await prisma.lesson.findUnique({
      where: { id },
      select: { ...LESSON_FIELDS, exercises: { orderBy: { order: "asc" } } },
    });
    if (!lesson) return res.status(404).json({ error: "Lesson not found." });
    res.json({ lesson: flatLesson(lesson) });
  } catch (error) {
    console.error("Admin lesson detail failed:", error.message);
    res.status(500).json({ error: "Could not load the lesson." });
  }
});

// PATCH /admin/lessons/:id  { title?, description?, order?, isActive? }
router.patch("/lessons/:id", async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Invalid lesson id." });

  const body = req.body;
  if (!isPlainObject(body)) return res.status(400).json({ error: "Expected a JSON object body." });
  const data = {};
  if (body.title !== undefined) {
    data.title = cleanText(body.title, 100);
    if (!data.title) return res.status(400).json({ error: "title must be a non-empty text of at most 100 characters." });
  }
  if (body.description !== undefined) {
    data.description = cleanText(body.description, 300);
    if (!data.description) {
      return res.status(400).json({ error: "description must be a non-empty text of at most 300 characters." });
    }
  }
  if (body.order !== undefined) {
    if (!Number.isInteger(body.order) || body.order < 1 || body.order > 1000) {
      return res.status(400).json({ error: "order must be a whole number from 1 to 1000." });
    }
    data.order = body.order;
  }
  if (body.isActive !== undefined) {
    if (typeof body.isActive !== "boolean") return res.status(400).json({ error: "isActive must be true or false." });
    data.isActive = body.isActive;
  }
  if (Object.keys(data).length === 0) return res.status(400).json({ error: "Nothing to update." });

  try {
    const lesson = await prisma.lesson.update({ where: { id }, data, select: LESSON_FIELDS });
    res.json({ lesson: flatLesson(lesson) });
  } catch (err) {
    if (err.code === "P2025") return res.status(404).json({ error: "Lesson not found." });
    console.error("Admin lesson update failed:", err.message);
    res.status(500).json({ error: "Could not update the lesson." });
  }
});

// DELETE /admin/lessons/:id/exercises/:exerciseId : remove a bad exercise (e.g. a weak AI one)
router.delete("/lessons/:id/exercises/:exerciseId", async (req, res) => {
  const lessonId = parseId(req.params.id);
  const exerciseId = parseId(req.params.exerciseId);
  if (!lessonId || !exerciseId) return res.status(400).json({ error: "Invalid id." });

  try {
    // The exercise must belong to THIS lesson
    const exercise = await prisma.exercise.findFirst({ where: { id: exerciseId, lessonId } });
    if (!exercise) return res.status(404).json({ error: "Exercise not found in this lesson." });
    // An empty lesson could never be finished
    const count = await prisma.exercise.count({ where: { lessonId } });
    if (count <= 1) return res.status(409).json({ error: "A lesson needs at least one exercise." });

    await prisma.exercise.delete({ where: { id: exerciseId } });
    res.json({ deletedId: exerciseId, exerciseCount: count - 1 });
  } catch (err) {
    if (err.code === "P2025") return res.status(404).json({ error: "Exercise not found in this lesson." });
    console.error("Admin exercise delete failed:", err.message);
    res.status(500).json({ error: "Could not delete the exercise." });
  }
});

export default router;
