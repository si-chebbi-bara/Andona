// Learn lessons. Mounted in index.js behind requireAuth, so req.user is the logged-in learner.
// The server decides everything that counts: whether an answer is right, the hearts, the XP
// and the streak. The app only sends { exerciseId, answer } and never sees an answer before
// the learner has answered.
import { Router } from "express";
import { prisma } from "../db.js";
import { requireAdmin } from "../auth/middleware.js";
import { chatBurstLimiter, lessonLimiter } from "../middleware/rateLimits.js";
import { reserveUnit, reserveDailyUnit, refundUnit, todayDate } from "../usage.js";
import { LANGUAGES, LEVELS, isPlainObject, parseId, cleanText } from "../validate.js";
import {
  START_HEARTS,
  MAX_ANSWER_LENGTH,
  AI_JUDGED_TYPES,
  isExactMatch,
  tooLongForJudge,
  judgeAnswer,
  lessonXp,
  nextStreak,
  visibleStreak,
  generateLesson,
} from "../learn.js";

const router = Router();

// An error with an HTTP status, thrown inside a transaction to roll it back
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// The learner's path for one language: active lessons in order, each with its status.
// "passed" = at least one PASSED attempt; the first lesson, and any lesson right after a
// passed one, is "available"; every other lesson is "locked".
async function lessonPath(userId, language) {
  const lessons = await prisma.lesson.findMany({
    where: { language, isActive: true, exercises: { some: {} } }, // an empty lesson can't be played
    orderBy: [{ order: "asc" }, { id: "asc" }],
    select: { id: true, title: true, description: true, level: true, order: true, _count: { select: { exercises: true } } },
  });
  // Best XP of each lesson this learner has passed (one row per passed lesson)
  const passed = await prisma.lessonAttempt.groupBy({
    by: ["lessonId"],
    where: { userId, status: "PASSED", lessonId: { in: lessons.map((l) => l.id) } },
    _max: { xpEarned: true },
  });
  const bestXp = new Map(passed.map((p) => [p.lessonId, p._max.xpEarned ?? 0]));

  let previousPassed = true; // so the first lesson is open
  return lessons.map(({ _count, ...lesson }) => {
    const isPassed = bestXp.has(lesson.id);
    const status = isPassed ? "passed" : previousPassed ? "available" : "locked";
    previousPassed = isPassed;
    return { ...lesson, exerciseCount: _count.exercises, status, bestXp: bestXp.get(lesson.id) ?? 0 };
  });
}

// GET /lessons?language=EN : the path (EN = learn English, FR = learn French)
router.get("/", async (req, res) => {
  const { language } = req.query;
  if (!LANGUAGES.has(language)) return res.status(400).json({ error: 'language must be "EN" or "FR".' });
  try {
    res.json({ lessons: await lessonPath(req.user.id, language) });
  } catch (error) {
    console.error("Lesson list failed:", error.message);
    res.status(500).json({ error: "Could not load the lessons." });
  }
});

// GET /lessons/progress : XP and streak for the path header
router.get("/progress", async (req, res) => {
  try {
    const today = todayDate();
    const [progress, passed] = await Promise.all([
      prisma.learnerProgress.findUnique({ where: { userId: req.user.id } }),
      prisma.lessonAttempt.groupBy({ by: ["lessonId"], where: { userId: req.user.id, status: "PASSED" } }),
    ]);
    res.json({
      totalXp: progress?.totalXp ?? 0,
      currentStreak: visibleStreak(progress, today), // 0 if the streak is already broken
      longestStreak: progress?.longestStreak ?? 0,
      todayCounts: progress?.lastActiveDay?.getTime() === today.getTime(), // today already in the streak
      lessonsPassed: passed.length,
    });
  } catch (error) {
    console.error("Lesson progress failed:", error.message);
    res.status(500).json({ error: "Could not load your progress." });
  }
});

// POST /lessons/generate  { language, level, topic, count }  (admins only)
// The AI writes a lesson; it is checked strictly and saved HIDDEN until an admin activates it.
// It costs one unit of the admin's own daily AI quota.
router.post("/generate", requireAdmin, chatBurstLimiter, validateGenerateBody, reserveDailyUnit, async (req, res) => {
  const { language, level, topic, count } = req.body;
  let result;
  try {
    result = await generateLesson({ language, level, topic, count });
  } catch (error) {
    console.error("Lesson generation failed:", error.message);
    // Same refund rule as /chat: only when every provider had an outage
    if (error.refundable) await refundUnit(req.user.id, req.usageDay).catch((e) => console.error("Refund failed:", e.message));
    return res.status(500).json({ error: "Lesson generation failed. Please try again." });
  }
  if (result.error) {
    console.error("Generated lesson rejected:", result.error);
    return res.status(502).json({ error: "The AI returned an invalid lesson. Please try again." });
  }

  try {
    // New lessons go to the end of the path of their language
    const last = await prisma.lesson.aggregate({ where: { language }, _max: { order: true } });
    const { exercises, ...fields } = result.lesson;
    const lesson = await prisma.lesson.create({
      data: {
        ...fields,
        language,
        level,
        order: (last._max.order ?? 0) + 1,
        isActive: false,
        createdById: req.user.id,
        exercises: { create: exercises },
      },
      select: { id: true, language: true, level: true, title: true, description: true, order: true, isActive: true },
    });
    res.status(201).json({ lesson: { ...lesson, exerciseCount: exercises.length } });
  } catch (error) {
    console.error("Saving the generated lesson failed:", error.message);
    res.status(500).json({ error: "Could not save the lesson." });
  }
});

// Checks the generator body and rebuilds req.body with only the known fields
function validateGenerateBody(req, res, next) {
  const body = req.body;
  if (!isPlainObject(body)) return res.status(400).json({ error: "Expected a JSON object body." });
  if (!LANGUAGES.has(body.language)) return res.status(400).json({ error: 'language must be "EN" or "FR".' });
  if (!LEVELS.has(body.level)) return res.status(400).json({ error: "level must be one of A1, A2, B1, B2, C1, C2." });
  const topic = cleanText(body.topic, 100);
  if (!topic || topic.length < 3) return res.status(400).json({ error: "topic must be a text of 3 to 100 characters." });
  if (!Number.isInteger(body.count) || body.count < 3 || body.count > 10) {
    return res.status(400).json({ error: "count must be a whole number from 3 to 10." });
  }
  req.body = { language: body.language, level: body.level, topic, count: body.count };
  next();
}

// POST /lessons/:id/start : a new attempt with 3 hearts, and the exercises WITHOUT answers
router.post("/:id/start", lessonLimiter, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Invalid lesson id." });
  const userId = req.user.id;

  try {
    const lesson = await prisma.lesson.findUnique({ where: { id } });
    if (!lesson || !lesson.isActive) return res.status(404).json({ error: "Lesson not found." });

    // Same rule as the path the learner sees
    const entry = (await lessonPath(userId, lesson.language)).find((l) => l.id === id);
    if (!entry) return res.status(404).json({ error: "Lesson not found." });
    if (entry.status === "locked") {
      return res.status(403).json({ error: "This lesson is locked. Pass the previous lesson first." });
    }

    const [, attempt, exercises] = await prisma.$transaction([
      // Starting again abandons an unfinished try (no XP), so a learner can't run two at once
      prisma.lessonAttempt.updateMany({
        where: { userId, lessonId: id, status: "IN_PROGRESS" },
        data: { status: "FAILED", finishedAt: new Date() },
      }),
      prisma.lessonAttempt.create({ data: { userId, lessonId: id, heartsLeft: START_HEARTS } }),
      // `select` lists what the app may see: never answer or acceptedAnswers
      prisma.exercise.findMany({
        where: { lessonId: id },
        orderBy: { order: "asc" },
        select: { id: true, order: true, type: true, prompt: true, choices: true, hint: true },
      }),
    ]);

    res.status(201).json({
      attemptId: attempt.id,
      heartsLeft: attempt.heartsLeft,
      lesson: { id: lesson.id, title: lesson.title, language: lesson.language, level: lesson.level },
      exercises,
    });
  } catch (error) {
    console.error("Lesson start failed:", error.message);
    res.status(500).json({ error: "Could not start the lesson." });
  }
});

// POST /lessons/attempts/:attemptId/answer  { exerciseId, answer }
// Returns { correct, correctAnswer, feedback, heartsLeft, finished, status, result? }
router.post("/attempts/:attemptId/answer", lessonLimiter, async (req, res) => {
  const attemptId = parseId(req.params.attemptId);
  if (!attemptId) return res.status(400).json({ error: "Invalid attempt id." });
  const body = req.body;
  if (!isPlainObject(body)) return res.status(400).json({ error: "Expected a JSON object body." });
  const exerciseId = Number.isInteger(body.exerciseId) && body.exerciseId > 0 ? body.exerciseId : null;
  if (!exerciseId) return res.status(400).json({ error: "exerciseId must be a positive whole number." });
  const given = cleanText(body.answer, MAX_ANSWER_LENGTH);
  if (!given) return res.status(400).json({ error: `answer must be a non-empty text of at most ${MAX_ANSWER_LENGTH} characters.` });
  const userId = req.user.id;

  try {
    const attempt = await prisma.lessonAttempt.findUnique({
      where: { id: attemptId },
      include: { lesson: { select: { language: true } } },
    });
    // Someone else's attempt looks exactly like a missing one (no hint that it exists)
    if (!attempt || attempt.userId !== userId) return res.status(404).json({ error: "Attempt not found." });
    if (attempt.status !== "IN_PROGRESS") return res.status(409).json({ error: "This attempt is already finished." });

    const exercise = await prisma.exercise.findFirst({ where: { id: exerciseId, lessonId: attempt.lessonId } });
    if (!exercise) return res.status(404).json({ error: "Exercise not found in this lesson." });
    const already = await prisma.exerciseAnswer.findUnique({ where: { attemptId_exerciseId: { attemptId, exerciseId } } });
    if (already) return res.status(409).json({ error: "This exercise was already answered." });

    // 1. Exact match after normalizing (free)
    const language = attempt.lesson.language;
    let correct = isExactMatch(exercise, given, language);
    let feedback = null;
    let judgedByAi = false;

    // 2. Not exact: for free-text types, ask the AI judge (one unit of the learner's quota).
    // If the quota is used up or the AI fails, the exact-match result stands.
    if (!correct && AI_JUDGED_TYPES.has(exercise.type) && !tooLongForJudge(exercise, given)) {
      const unit = await reserveUnit(userId);
      if (!unit.error) {
        try {
          ({ correct, feedback } = await judgeAnswer(exercise, given, language));
          judgedByAi = true;
        } catch (error) {
          console.error("AI judge failed, using the exact match:", error.message);
          if (error.refundable) await refundUnit(userId, unit.day).catch((e) => console.error("Refund failed:", e.message));
        }
      }
    }

    // 3. Save the answer and update the attempt in ONE transaction
    const outcome = await prisma.$transaction(async (tx) => {
      // First statement locks the attempt row: parallel answers to the same attempt wait here.
      // The WHERE re-checks IN_PROGRESS after the wait, so a finished attempt can't change.
      const { count } = await tx.lessonAttempt.updateMany({
        where: { id: attemptId, status: "IN_PROGRESS" },
        data: correct ? { correctCount: { increment: 1 } } : { heartsLeft: { decrement: 1 } },
      });
      if (count === 0) throw new HttpError(409, "This attempt is already finished.");
      // @@unique([attemptId, exerciseId]): a second answer to this exercise fails here (P2002)
      await tx.exerciseAnswer.create({ data: { attemptId, exerciseId, given, isCorrect: correct, judgedByAi } });

      const now = await tx.lessonAttempt.findUnique({ where: { id: attemptId } });
      const answered = await tx.exerciseAnswer.count({ where: { attemptId } });
      const total = await tx.exercise.count({ where: { lessonId: attempt.lessonId } });
      const finished = now.heartsLeft <= 0 || answered >= total;
      if (!finished) return { heartsLeft: now.heartsLeft, finished: false, status: "IN_PROGRESS" };

      if (now.heartsLeft <= 0) {
        await tx.lessonAttempt.update({ where: { id: attemptId }, data: { status: "FAILED", finishedAt: new Date() } });
        return {
          heartsLeft: 0,
          finished: true,
          status: "FAILED",
          result: { xpEarned: 0, correctCount: now.correctCount, answered, total, firstPass: false },
        };
      }

      // Passed. Full XP only if this lesson was never passed before (this attempt isn't PASSED yet).
      const passedBefore = await tx.lessonAttempt.count({ where: { userId, lessonId: attempt.lessonId, status: "PASSED" } });
      const firstPass = passedBefore === 0;
      const xpEarned = lessonXp({ correctCount: now.correctCount, heartsLeft: now.heartsLeft, firstPass });
      await tx.lessonAttempt.update({
        where: { id: attemptId },
        data: { status: "PASSED", finishedAt: new Date(), xpEarned },
      });

      // XP and streak. createMany + skipDuplicates: the row is created once, even in a race.
      await tx.learnerProgress.createMany({ data: [{ userId }], skipDuplicates: true });
      const progress = await tx.learnerProgress.findUnique({ where: { userId } });
      const streak = nextStreak(progress, todayDate());
      const saved = await tx.learnerProgress.update({
        where: { userId },
        data: { totalXp: { increment: xpEarned }, ...streak },
      });

      return {
        heartsLeft: now.heartsLeft,
        finished: true,
        status: "PASSED",
        result: {
          xpEarned,
          correctCount: now.correctCount,
          answered,
          total,
          firstPass,
          totalXp: saved.totalXp,
          currentStreak: saved.currentStreak,
        },
      };
    });

    // The correct answer is sent only now, after the learner has answered
    res.json({ correct, correctAnswer: exercise.answer, feedback, ...outcome });
  } catch (error) {
    if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
    // P2002 = unique constraint: the same exercise was answered twice at the same moment
    if (error.code === "P2002") return res.status(409).json({ error: "This exercise was already answered." });
    console.error("Lesson answer failed:", error.message);
    res.status(500).json({ error: "Could not check the answer." });
  }
});

export default router;
