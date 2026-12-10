// Tests for the Learn lessons (routes/lessons.js, learn.js and the admin lesson routes).
// Run from server/:  npm run test:lessons   (= node --env-file=.env scripts/lessons-test.mjs)
// Needs the seeded lessons (npm run seed): it plays the first two English lessons.
//
// It starts the real server as a child process on a spare port, with Gemini STUBBED
// (scripts/stub-fetch.mjs, STUB_GEMINI=lessons) and Ollama pointing to a closed port:
// no real AI call is made and no Gemini quota is used. The stub's judge accepts an answer
// only if it contains "STUB-OK"; its lesson writer returns a valid lesson, or no JSON at all
// when the topic contains "STUB-INVALID".
// Test users (...@andona-test.invalid), their attempts, progress and lessons are deleted at
// the end, and app_config / global_usage are restored.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import bcrypt from "bcryptjs";
import { prisma } from "../src/db.js";
import { todayDate } from "../src/usage.js";
import {
  normalizeAnswer,
  isExactMatch,
  tooLongForJudge,
  parseJsonReply,
  lessonXp,
  nextStreak,
  visibleStreak,
  validateGeneratedLesson,
} from "../src/learn.js";

const SERVER_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 3997;
const BASE = `http://127.0.0.1:${PORT}`;
const TEST_DOMAIN = "@andona-test.invalid";
const PASSWORD = "correct-horse-battery";
const STRONG_SECRET = "test-secret-" + "y".repeat(40); // only used by the child servers
const DAY_MS = 24 * 60 * 60 * 1000;
const STUB = ["--import", "./scripts/stub-fetch.mjs"];

let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}

// ─────────────── server helpers (same as security-test.mjs) ───────────────

function childEnv(overrides) {
  const env = { ...process.env, PORT: String(PORT), JWT_SECRET: STRONG_SECRET };
  for (const name of ["NODE_ENV", "TRUST_PROXY", "CHAT_BURST_PER_MIN", "GLOBAL_DAILY_AI_CAP", "LESSON_ACTIONS_PER_MIN"]) {
    delete env[name];
  }
  return { ...env, ...overrides };
}

async function startServer(overrides, nodeArgs) {
  const child = spawn(process.execPath, ["--env-file=.env", ...nodeArgs, "src/index.js"], {
    cwd: SERVER_DIR,
    env: childEnv(overrides),
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (d) => (output += d));
  child.stderr.on("data", (d) => (output += d));
  child.exited = new Promise((resolve) => child.on("exit", resolve));
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) break;
    try {
      if ((await fetch(`${BASE}/health`)).ok) return child;
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  child.kill();
  throw new Error("Server did not start:\n" + output);
}

// Runs fn with a fresh server: Gemini stubbed, Ollama unreachable, high rate limits
async function withServer(overrides, fn) {
  const env = { STUB_GEMINI: "lessons", OLLAMA_URL: "http://127.0.0.1:9", CHAT_BURST_PER_MIN: "1000", LESSON_ACTIONS_PER_MIN: "1000" };
  const child = await startServer({ ...env, ...overrides }, STUB);
  try {
    await fn();
  } finally {
    if (child.exitCode === null) {
      child.kill("SIGTERM");
      await child.exited;
    }
  }
}

// ─────────────── HTTP helpers ───────────────

async function api(method, pathname, { body, token, raw } = {}) {
  const headers = {};
  if (body !== undefined || raw !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(BASE + pathname, {
    method,
    headers,
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
    signal: AbortSignal.timeout(30000),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // not JSON
  }
  return { status: res.status, text, json };
}

const isJsonError = (r) => r.json !== null && typeof r.json.error === "string";
const short = (r) => `${r.status} ${r.text.slice(0, 160)}`;

async function login(email) {
  const r = await api("POST", "/auth/login", { body: { email, password: PASSWORD } });
  if (r.status !== 200) throw new Error(`login failed for ${email}: ${short(r)}`);
  return r.json.token;
}

const start = (token, lessonId) => api("POST", `/lessons/${lessonId}/start`, { token });
const answer = (token, attemptId, exerciseId, text) =>
  api("POST", `/lessons/attempts/${attemptId}/answer`, { token, body: { exerciseId, answer: text } });

// ─────────────── DB helpers ───────────────

const passwordHash = bcrypt.hashSync(PASSWORD, 10);
let userCount = 0;
async function createTestUser(label, role = "USER") {
  userCount++;
  return prisma.user.create({
    data: { name: `Test ${label}`, email: `${label}-${Date.now()}-${userCount}${TEST_DOMAIN}`, passwordHash, role, settings: { create: {} } },
  });
}

async function usageOf(userId) {
  const log = await prisma.usageLog.findUnique({ where: { userId_day: { userId, day: todayDate() } } });
  return log?.aiRequests ?? 0;
}

const setDailyLimit = (n) => prisma.appConfig.update({ where: { id: 1 }, data: { dailyAiLimit: n } });

// Exercise id -> { answer, type }, read from the database (the app can't do this)
async function answerKey(lessonId) {
  const rows = await prisma.exercise.findMany({ where: { lessonId }, select: { id: true, answer: true, type: true } });
  return new Map(rows.map((r) => [r.id, r]));
}

// Starts a lesson and answers every exercise right. Returns the last answer response.
async function playPerfect(token, lessonId) {
  const s = await start(token, lessonId);
  if (s.status !== 201) throw new Error(`start failed: ${short(s)}`);
  const key = await answerKey(lessonId);
  let last;
  for (const ex of s.json.exercises) last = await answer(token, s.json.attemptId, ex.id, key.get(ex.id).answer);
  return last;
}

// ─────────────── A. Unit tests (no server) ───────────────

function groupA() {
  console.log("\n— A. Rules (unit tests of src/learn.js)");
  const en = { ignoreAccents: true };
  const fr = { ignoreAccents: false };
  check("normalize: case, commas, spaces, final ?!", normalizeAnswer("  Hello,  how are YOU ?! ", fr) === "hello how are you");
  check("normalize: curly apostrophe = straight one", normalizeAnswer("I’m fine.", en) === "i'm fine");
  check("EN lesson ignores accents (café = cafe)", isExactMatch({ answer: "A café au lait." }, "a cafe au lait", "EN"));
  check("FR lesson keeps accents (ça ≠ ca)", !isExactMatch({ answer: "Ça va ?" }, "ca va", "FR"));
  check("FR lesson: « ça va ! » = « Ça va ? »", isExactMatch({ answer: "Ça va ?" }, "ça va !", "FR"));
  check("acceptedAnswers count as right", isExactMatch({ answer: "I am 20.", acceptedAnswers: ["I'm 20."] }, "i'm 20", "EN"));
  check("a different sentence is not an exact match", !isExactMatch({ answer: "Good morning" }, "Good night", "EN"));
  check("very long answers are not sent to the AI judge", tooLongForJudge({ answer: "Hi" }, "x".repeat(40)) && !tooLongForJudge({ answer: "Hi" }, "Hello"));
  check("parseJsonReply reads JSON inside ```json fences", parseJsonReply('```json\n{"correct": true}\n```').correct === true);

  check("XP: 7 right, no heart lost, first pass = 75", lessonXp({ correctCount: 7, heartsLeft: 3, firstPass: true }) === 75);
  check("XP: 6 right, a heart lost = 60 (no bonus)", lessonXp({ correctCount: 6, heartsLeft: 2, firstPass: true }) === 60);
  check("XP: replay gives half, rounded down (75 -> 37)", lessonXp({ correctCount: 7, heartsLeft: 3, firstPass: false }) === 37);

  const today = todayDate();
  const yesterday = new Date(today.getTime() - DAY_MS);
  const old = new Date(today.getTime() - 3 * DAY_MS);
  check("streak: first lesson ever -> 1", nextStreak(null, today).currentStreak === 1);
  check("streak: same day -> unchanged", nextStreak({ currentStreak: 4, longestStreak: 6, lastActiveDay: today }, today).currentStreak === 4);
  const plus = nextStreak({ currentStreak: 4, longestStreak: 4, lastActiveDay: yesterday }, today);
  check("streak: yesterday -> +1, longest follows", plus.currentStreak === 5 && plus.longestStreak === 5);
  const reset = nextStreak({ currentStreak: 4, longestStreak: 6, lastActiveDay: old }, today);
  check("streak: older -> reset to 1, longest kept", reset.currentStreak === 1 && reset.longestStreak === 6);
  check("shown streak is 0 once broken", visibleStreak({ currentStreak: 4, lastActiveDay: old }, today) === 0);
  check("shown streak still alive yesterday", visibleStreak({ currentStreak: 4, lastActiveDay: yesterday }, today) === 4);

  // The generator's output checker
  const good = {
    title: "Weather",
    description: "Talk about the weather.",
    isActive: true, // not allowed through
    exercises: [
      { type: "MULTIPLE_CHOICE", prompt: "Sunny?", choices: ["Sunny", "Rainy"], answer: "Sunny", createdById: 1 },
      { type: "TRANSLATE", prompt: "Il pleut.", answer: "It is raining.", acceptedAnswers: ["It's raining."] },
      { type: "LISTEN_TYPE", prompt: "It is cold.", answer: "It is cold." },
    ],
  };
  const ok = validateGeneratedLesson(good, { count: 3 });
  check(
    "generated lesson: a good one passes, unknown fields are dropped",
    ok.lesson && ok.lesson.isActive === undefined && ok.lesson.exercises[0].createdById === undefined && ok.lesson.exercises.length === 3,
    ok.error ?? "",
  );
  const variant = (change) => {
    const copy = structuredClone(good);
    change(copy);
    return validateGeneratedLesson(copy, { count: 3 }).error;
  };
  check("generated lesson: wrong exercise count is refused", !!validateGeneratedLesson(good, { count: 4 }).error);
  check("generated lesson: MC answer not in choices is refused", !!variant((c) => (c.exercises[0].answer = "Snowy")));
  check("generated lesson: unknown type is refused", !!variant((c) => (c.exercises[1].type = "ESSAY")));
  check("generated lesson: LISTEN answer different from prompt is refused", !!variant((c) => (c.exercises[2].answer = "It is hot.")));
  check("generated lesson: choices on a TRANSLATE are refused", !!variant((c) => (c.exercises[1].choices = ["a", "b"])));
  check("generated lesson: a 101-char title is refused", !!variant((c) => (c.title = "x".repeat(101))));
  check("generated lesson: not an object is refused", !!validateGeneratedLesson([good], { count: 3 }).error);
}

// ─────────────── B-I. HTTP tests (one stubbed server) ───────────────

async function httpTests() {
  const learner = await createTestUser("learner");
  const other = await createTestUser("other");
  const failer = await createTestUser("failer");
  const racer = await createTestUser("racer");
  const streaker = await createTestUser("streak");
  const admin = await createTestUser("admin", "ADMIN");

  await withServer({}, async () => {
    const [tL, tO, tF, tR, tS, tA] = await Promise.all([learner, other, failer, racer, streaker, admin].map((u) => login(u.email)));

    // The path a brand-new learner sees
    const path0 = await api("GET", "/lessons?language=EN", { token: tL });
    if (path0.status !== 200 || path0.json.lessons.length < 2) {
      throw new Error(`need at least 2 active English lessons (run npm run seed): ${short(path0)}`);
    }
    const [A, B] = path0.json.lessons;
    const keyA = await answerKey(A.id);

    console.log("\n— B. Login and roles");
    for (const [method, p] of [
      ["GET", "/lessons?language=EN"],
      ["GET", "/lessons/progress"],
      ["POST", `/lessons/${A.id}/start`],
      ["POST", "/lessons/attempts/1/answer"],
      ["POST", "/lessons/generate"],
    ]) {
      const r = await api(method, p);
      check(`${method} ${p} without token gives 401`, r.status === 401 && isJsonError(r), short(r));
    }
    for (const [method, p, body] of [
      ["GET", "/admin/lessons"],
      ["GET", `/admin/lessons/${A.id}`],
      ["PATCH", `/admin/lessons/${A.id}`, { isActive: false }],
      ["DELETE", `/admin/lessons/${A.id}/exercises/${[...keyA.keys()][0]}`],
      ["POST", "/lessons/generate", { language: "EN", level: "A1", topic: "weather", count: 4 }],
    ]) {
      const r = await api(method, p, { token: tL, body });
      check(`learner on ${method} ${p} gives 403`, r.status === 403 && isJsonError(r), short(r));
    }
    check("lesson A is still active after the learner's PATCH", (await prisma.lesson.findUnique({ where: { id: A.id } })).isActive);

    console.log("\n— C. Invalid requests give 400 (and use no quota)");
    const cases = [
      ["GET /lessons without language", "GET", "/lessons"],
      ["GET /lessons?language=en (lower case)", "GET", "/lessons?language=en"],
      ["start /lessons/abc", "POST", "/lessons/abc/start"],
      ["start /lessons/0", "POST", "/lessons/0/start"],
      ["answer to attempt 'x'", "POST", "/lessons/attempts/x/answer", { exerciseId: 1, answer: "hi" }],
    ];
    for (const [label, method, p, body] of cases) {
      const r = await api(method, p, { token: tL, body });
      check(`${label} gives 400`, r.status === 400 && isJsonError(r), short(r));
    }
    const s0 = await start(tL, A.id);
    const firstId = s0.json.exercises[0].id;
    const bodies = [
      ["a JSON array body", [1, 2]],
      ["no exerciseId", { answer: "hi" }],
      ['exerciseId "1" (a string)', { exerciseId: String(firstId), answer: "hi" }],
      ["exerciseId 1.5", { exerciseId: 1.5, answer: "hi" }],
      ["answer as a number", { exerciseId: firstId, answer: 42 }],
      ["answer with only spaces", { exerciseId: firstId, answer: "   " }],
      ["answer of 301 characters", { exerciseId: firstId, answer: "a".repeat(301) }],
    ];
    for (const [label, body] of bodies) {
      const r = await api("POST", `/lessons/attempts/${s0.json.attemptId}/answer`, { token: tL, body });
      check(`answer with ${label} gives 400`, r.status === 400 && isJsonError(r), short(r));
    }
    const bad = await api("POST", `/lessons/attempts/${s0.json.attemptId}/answer`, { token: tL, raw: '{"exerciseId": ' });
    check("malformed JSON gives 400 JSON", bad.status === 400 && isJsonError(bad), short(bad));
    const big = await api("POST", `/lessons/attempts/${s0.json.attemptId}/answer`, { token: tL, body: { exerciseId: firstId, answer: "a".repeat(11 * 1024) } });
    check("11 KB body gives 413 JSON", big.status === 413 && isJsonError(big), short(big));
    check("invalid requests used no quota", (await usageOf(learner.id)) === 0);

    console.log("\n— D. Path, unlocking, no answers sent early");
    check("new learner: lesson 1 available, lesson 2 locked", A.status === "available" && B.status === "locked", `${A.status}/${B.status}`);
    const lockedStart = await start(tL, B.id);
    check("starting lesson 2 before passing lesson 1 gives 403", lockedStart.status === 403 && isJsonError(lockedStart), short(lockedStart));
    check("start unknown lesson gives 404", (await start(tL, 999999)).status === 404);
    const allowed = new Set(["id", "order", "type", "prompt", "choices", "hint"]);
    const leaks = s0.json.exercises.filter((ex) => Object.keys(ex).some((k) => !allowed.has(k)));
    check(
      "start returns exercises without answer / acceptedAnswers",
      s0.status === 201 && s0.json.exercises.length === A.exerciseCount && leaks.length === 0 && !/"(answer|acceptedAnswers)"/.test(JSON.stringify(s0.json)),
      `keys: ${Object.keys(s0.json.exercises[0]).join(",")}`,
    );
    check("start gives 3 hearts", s0.json.heartsLeft === 3);

    console.log("\n— E. Answers, hearts, ownership");
    const ex = s0.json.exercises;
    const mc = ex.find((e) => e.type === "MULTIPLE_CHOICE");
    const tr = ex.find((e) => e.type === "TRANSLATE");
    const right = await answer(tL, s0.json.attemptId, mc.id, keyA.get(mc.id).answer);
    check(
      "right answer: correct true, hearts unchanged, correctAnswer sent after",
      right.status === 200 && right.json.correct === true && right.json.heartsLeft === 3 && right.json.correctAnswer === keyA.get(mc.id).answer,
      short(right),
    );
    const again = await answer(tL, s0.json.attemptId, mc.id, keyA.get(mc.id).answer);
    check("answering the same exercise twice gives 409", again.status === 409 && isJsonError(again), short(again));
    const stranger = await answer(tO, s0.json.attemptId, tr.id, "hello");
    check("another user's attempt gives 404", stranger.status === 404 && isJsonError(stranger), short(stranger));
    const foreign = await answer(tL, s0.json.attemptId, 999999, "hello");
    check("an exercise of another lesson gives 404", foreign.status === 404, short(foreign));

    const usage0 = await usageOf(learner.id);
    const judged = await answer(tL, s0.json.attemptId, tr.id, "STUB-OK my own wording");
    const row = await prisma.exerciseAnswer.findUnique({ where: { attemptId_exerciseId: { attemptId: s0.json.attemptId, exerciseId: tr.id } } });
    check(
      "TRANSLATE in other words: the (stubbed) AI judge accepts it, with feedback",
      judged.status === 200 && judged.json.correct === true && judged.json.feedback === "stub: accepted" && row?.judgedByAi === true,
      short(judged),
    );
    check("the AI judge used 1 unit of the learner's quota", (await usageOf(learner.id)) === usage0 + 1);

    const mc2 = ex.filter((e) => e.type === "MULTIPLE_CHOICE")[1];
    const wrong = await answer(tL, s0.json.attemptId, mc2.id, "certainly not this");
    check("wrong answer: correct false, one heart lost", wrong.status === 200 && wrong.json.correct === false && wrong.json.heartsLeft === 2, short(wrong));
    check("a wrong multiple choice never asks the AI (quota unchanged)", (await usageOf(learner.id)) === usage0 + 1);

    // Quota used up: the judge is skipped and the exact match decides (wrong)
    const config = await prisma.appConfig.findUnique({ where: { id: 1 } });
    await setDailyLimit(await usageOf(learner.id));
    const li = ex.find((e) => e.type === "LISTEN_TYPE");
    const noQuota = await answer(tL, s0.json.attemptId, li.id, "STUB-OK but no quota left");
    await setDailyLimit(config.dailyAiLimit);
    check(
      "quota used up: no AI judge, the exact match decides (wrong, not an error)",
      noQuota.status === 200 && noQuota.json.correct === false && noQuota.json.feedback === null && noQuota.json.heartsLeft === 1,
      short(noQuota),
    );

    // Starting again abandons the unfinished attempt
    const s1 = await start(tL, A.id);
    const old = await prisma.lessonAttempt.findUnique({ where: { id: s0.json.attemptId } });
    check("starting again marks the unfinished attempt FAILED", s1.status === 201 && old.status === "FAILED" && old.xpEarned === 0, old.status);
    const late = await answer(tL, s0.json.attemptId, ex.at(-1).id, "x");
    check("answering an abandoned attempt gives 409", late.status === 409, short(late));

    console.log("\n— F. Three wrong answers = FAILED, no XP");
    const sf = await start(tF, A.id);
    const fails = [];
    for (const e of sf.json.exercises.slice(0, 3)) fails.push(await answer(tF, sf.json.attemptId, e.id, "zzz wrong"));
    const lastFail = fails.at(-1).json;
    check("hearts go 2, 1, 0", fails.map((r) => r.json.heartsLeft).join(",") === "2,1,0", fails.map((r) => r.json.heartsLeft).join(","));
    check(
      "third wrong answer finishes the attempt as FAILED with 0 XP",
      lastFail.finished === true && lastFail.status === "FAILED" && lastFail.result?.xpEarned === 0,
      JSON.stringify(lastFail),
    );
    const failProgress = await prisma.learnerProgress.findUnique({ where: { userId: failer.id } });
    check("a failed lesson gives no XP and no streak", failProgress === null);
    const afterFail = await answer(tF, sf.json.attemptId, sf.json.exercises[3].id, "x");
    check("answering after FAILED gives 409", afterFail.status === 409, short(afterFail));
    const pathF = await api("GET", "/lessons?language=EN", { token: tF });
    check("lesson 2 stays locked after a failed lesson 1", pathF.json.lessons[1].status === "locked");

    console.log("\n— G. Perfect run, unlocking, replay");
    let perfect;
    for (const e of s1.json.exercises) perfect = await answer(tL, s1.json.attemptId, e.id, keyA.get(e.id).answer);
    const n = s1.json.exercises.length;
    const full = n * 10 + 5;
    check(
      `perfect run: PASSED with ${n} x 10 + 5 bonus = ${full} XP`,
      perfect.json.status === "PASSED" && perfect.json.result.xpEarned === full && perfect.json.result.firstPass === true && perfect.json.heartsLeft === 3,
      JSON.stringify(perfect.json.result),
    );
    const prog1 = await api("GET", "/lessons/progress", { token: tL });
    check(
      "progress: XP added, streak 1, today counts, 1 lesson passed",
      prog1.json.totalXp === full && prog1.json.currentStreak === 1 && prog1.json.todayCounts === true && prog1.json.lessonsPassed === 1,
      prog1.text,
    );
    const path1 = await api("GET", "/lessons?language=EN", { token: tL });
    check(
      "path: lesson 1 passed (best XP shown), lesson 2 available",
      path1.json.lessons[0].status === "passed" && path1.json.lessons[0].bestXp === full && path1.json.lessons[1].status === "available",
    );
    check("lesson 2 can now be started", (await start(tL, B.id)).status === 201);
    const replay = await playPerfect(tL, A.id);
    check(
      `replay: half XP (${Math.floor(full / 2)}), firstPass false`,
      replay.json.result.xpEarned === Math.floor(full / 2) && replay.json.result.firstPass === false,
      JSON.stringify(replay.json.result),
    );
    const prog2 = await api("GET", "/lessons/progress", { token: tL });
    check("total XP = full + half, still 1 lesson passed", prog2.json.totalXp === full + Math.floor(full / 2) && prog2.json.lessonsPassed === 1, prog2.text);

    console.log("\n— H. Streak by calendar day (lastActiveDay moved in the database)");
    await playPerfect(tS, A.id);
    await playPerfect(tS, A.id);
    let p = await prisma.learnerProgress.findUnique({ where: { userId: streaker.id } });
    check("two lessons the same day: streak stays 1", p.currentStreak === 1, String(p.currentStreak));
    const today = todayDate();
    await prisma.learnerProgress.update({ where: { userId: streaker.id }, data: { lastActiveDay: new Date(today.getTime() - DAY_MS) } });
    await playPerfect(tS, A.id);
    p = await prisma.learnerProgress.findUnique({ where: { userId: streaker.id } });
    check("last lesson yesterday: streak +1 (2), longest 2", p.currentStreak === 2 && p.longestStreak === 2, `${p.currentStreak}/${p.longestStreak}`);
    await prisma.learnerProgress.update({ where: { userId: streaker.id }, data: { lastActiveDay: new Date(today.getTime() - 3 * DAY_MS) } });
    const broken = await api("GET", "/lessons/progress", { token: tS });
    check("last lesson 3 days ago: progress shows streak 0", broken.json.currentStreak === 0 && broken.json.todayCounts === false, broken.text);
    await playPerfect(tS, A.id);
    p = await prisma.learnerProgress.findUnique({ where: { userId: streaker.id } });
    check("then a lesson today: streak reset to 1, longest stays 2", p.currentStreak === 1 && p.longestStreak === 2, `${p.currentStreak}/${p.longestStreak}`);

    console.log("\n— I. Parallel answers (database locks)");
    const sr = await start(tR, A.id);
    const e0 = sr.json.exercises[0];
    const twice = await Promise.all([1, 2].map(() => answer(tR, sr.json.attemptId, e0.id, keyA.get(e0.id).answer)));
    check(
      "same exercise twice at once: one 200, one 409",
      twice.map((r) => r.status).sort().join(",") === "200,409",
      twice.map((r) => r.status).join(","),
    );
    check("only one answer row saved", (await prisma.exerciseAnswer.count({ where: { attemptId: sr.json.attemptId } })) === 1);
    const four = await Promise.all(sr.json.exercises.slice(1, 5).map((e) => answer(tR, sr.json.attemptId, e.id, "zzz wrong")));
    const statuses = four.map((r) => r.status).sort().join(",");
    const final = await prisma.lessonAttempt.findUnique({ where: { id: sr.json.attemptId } });
    check("4 wrong answers at once: three 200, one 409", statuses === "200,200,200,409", statuses);
    check("hearts end at 0 (never below), attempt FAILED", final.heartsLeft === 0 && final.status === "FAILED", `${final.heartsLeft} ${final.status}`);

    console.log("\n— J. Generate (stubbed AI) and admin lesson routes");
    const genBad = [
      ["count 2", { language: "EN", level: "A1", topic: "weather", count: 2 }],
      ["count 11", { language: "EN", level: "A1", topic: "weather", count: 11 }],
      ['count "5"', { language: "EN", level: "A1", topic: "weather", count: "5" }],
      ['language "DE"', { language: "DE", level: "A1", topic: "weather", count: 4 }],
      ['level "Z9"', { language: "EN", level: "Z9", topic: "weather", count: 4 }],
      ["topic of 2 characters", { language: "EN", level: "A1", topic: "ab", count: 4 }],
      ["topic of 101 characters", { language: "EN", level: "A1", topic: "t".repeat(101), count: 4 }],
      ["no body", undefined],
    ];
    for (const [label, body] of genBad) {
      const r = await api("POST", "/lessons/generate", { token: tA, body });
      check(`generate with ${label} gives 400`, r.status === 400 && isJsonError(r), short(r));
    }
    check("invalid generate bodies used no quota", (await usageOf(admin.id)) === 0);

    const gen = await api("POST", "/lessons/generate", { token: tA, body: { language: "EN", level: "A2", topic: "the weather", count: 5 } });
    const g = gen.json?.lesson;
    const maxOrder = (await prisma.lesson.aggregate({ where: { language: "EN", id: { not: g?.id } }, _max: { order: true } }))._max.order;
    check(
      "generate: 201, saved HIDDEN at the end of the path, 5 exercises",
      gen.status === 201 && g.isActive === false && g.exerciseCount === 5 && g.order === maxOrder + 1,
      short(gen),
    );
    check("generate used 1 unit of the admin's quota", (await usageOf(admin.id)) === 1);
    const invalid = await api("POST", "/lessons/generate", { token: tA, body: { language: "EN", level: "A1", topic: "STUB-INVALID", count: 4 } });
    check("AI reply without valid JSON gives 502", invalid.status === 502 && isJsonError(invalid), short(invalid));
    check("an invalid AI reply is not refunded (2 units used), nothing saved", (await usageOf(admin.id)) === 2 && (await prisma.lesson.count({ where: { createdById: admin.id } })) === 1);

    const pathG = await api("GET", "/lessons?language=EN", { token: tL });
    check("hidden lesson is not in the learner path", !pathG.json.lessons.some((l) => l.id === g.id));
    check("a learner can't start the hidden lesson (404)", (await start(tL, g.id)).status === 404);

    const list = await api("GET", "/admin/lessons?language=EN", { token: tA });
    check("admin list includes the hidden lesson", list.status === 200 && list.json.lessons.some((l) => l.id === g.id && l.isActive === false));
    const detail = await api("GET", `/admin/lessons/${g.id}`, { token: tA });
    check("admin detail includes the answers", detail.status === 200 && detail.json.lesson.exercises.every((e) => typeof e.answer === "string"));
    const patched = await api("PATCH", `/admin/lessons/${g.id}`, { token: tA, body: { title: "Weather talk", order: 500 } });
    check("PATCH title + order", patched.status === 200 && patched.json.lesson.title === "Weather talk" && patched.json.lesson.order === 500, short(patched));
    for (const [label, body] of [
      ['isActive "yes"', { isActive: "yes" }],
      ["order 1.5", { order: 1.5 }],
      ["empty title", { title: "  " }],
      ["nothing", {}],
    ]) {
      const r = await api("PATCH", `/admin/lessons/${g.id}`, { token: tA, body });
      check(`PATCH with ${label} gives 400`, r.status === 400, short(r));
    }
    check("PATCH unknown lesson gives 404", (await api("PATCH", "/admin/lessons/999999", { token: tA, body: { isActive: true } })).status === 404);

    const exIds = detail.json.lesson.exercises.map((e) => e.id);
    const del = await api("DELETE", `/admin/lessons/${g.id}/exercises/${exIds[0]}`, { token: tA });
    check("DELETE an exercise", del.status === 200 && del.json.exerciseCount === 4, short(del));
    const wrongLesson = await api("DELETE", `/admin/lessons/${A.id}/exercises/${exIds[1]}`, { token: tA });
    check("DELETE an exercise through another lesson gives 404", wrongLesson.status === 404, short(wrongLesson));
    for (const id of exIds.slice(1, 4)) await api("DELETE", `/admin/lessons/${g.id}/exercises/${id}`, { token: tA });
    const lastOne = await api("DELETE", `/admin/lessons/${g.id}/exercises/${exIds[4]}`, { token: tA });
    check("the last exercise of a lesson can't be deleted (409)", lastOne.status === 409 && isJsonError(lastOne), short(lastOne));

    const stats = await api("GET", "/admin/stats", { token: tA });
    const st = stats.json;
    check(
      "admin stats include lessonsPassedToday, totalXp, activeStreaks",
      stats.status === 200 && st.lessonsPassedToday >= 6 && st.totalXp >= full + Math.floor(full / 2) && st.activeStreaks >= 2,
      `${st.lessonsPassedToday} passed today, ${st.totalXp} XP, ${st.activeStreaks} streaks`,
    );
  });
}

// ─────────────── K. Rate limit (fresh server) ───────────────

async function groupK() {
  console.log("\n— K. Rate limit on lesson actions");
  const user = await createTestUser("limit");
  await withServer({ LESSON_ACTIONS_PER_MIN: "3" }, async () => {
    const token = await login(user.email);
    const { lessons } = (await api("GET", "/lessons?language=EN", { token })).json;
    const statuses = [];
    for (let i = 0; i < 4; i++) statuses.push((await start(token, lessons[0].id)).status);
    check("LESSON_ACTIONS_PER_MIN=3: the 4th start in a minute gives 429", statuses.join(",") === "201,201,201,429", statuses.join(","));
  });
}

// ─────────────── main ───────────────

const day = todayDate();
const originalConfig = await prisma.appConfig.findUnique({ where: { id: 1 } });
const originalGlobal = await prisma.globalUsage.findUnique({ where: { day } });
if (!originalConfig) throw new Error("No app_config row: run npm run seed first.");

try {
  groupA();
  await httpTests();
  await groupK();
} catch (err) {
  failed++;
  console.log("FAIL  unexpected error:", err.message);
} finally {
  const testUsers = { email: { endsWith: TEST_DOMAIN } };
  // Lessons first: lessons.createdById is RESTRICT, so their creator can't be deleted before them
  const lessons = await prisma.lesson.deleteMany({ where: { createdBy: testUsers } });
  // Cascade removes their settings, usage, attempts, answers and progress
  const { count } = await prisma.user.deleteMany({ where: testUsers });
  await setDailyLimit(originalConfig.dailyAiLimit);
  if (originalGlobal) {
    await prisma.globalUsage.update({ where: { day }, data: { aiRequests: originalGlobal.aiRequests } });
  } else {
    await prisma.globalUsage.deleteMany({ where: { day } });
  }
  await prisma.$disconnect();
  console.log(`\nCleanup: deleted ${count} test users and ${lessons.count} test lessons, restored app_config and global_usage.`);
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}
