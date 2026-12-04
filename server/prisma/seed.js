// Fills the database with the demo data: 1 admin, 2 learners, the app config,
// 2 official courses (with a few pages of text) and 4 role-play scenarios.
// Run from server/:  npm run seed
//
// Idempotent: "create what is missing, never change what exists". Running it again
// does not duplicate anything and does not overwrite data (an existing AppConfig,
// a banned demo user...).
//
// Passwords come from .env (SEED_ADMIN_PASSWORD, SEED_USER_PASSWORD), never from the code.
// In production (NODE_ENV=production): no demo learners, and SEED_ADMIN_EMAIL is required.
import bcrypt from "bcryptjs";
import { prisma } from "../src/db.js";

const SALT_ROUNDS = 10; // same cost as routes/auth.js
const MIN_PASSWORD_LENGTH = 8; // same rule as routes/auth.js
const isProduction = process.env.NODE_ENV === "production";

// Stops the script with a clear message (and exit code 1).
function fail(message) {
  console.error("Seed refused: " + message);
  process.exit(1);
}

// Reads a password from env and checks it follows the app's own rule.
function passwordFromEnv(name) {
  const value = process.env[name] ?? "";
  if (value.length < MIN_PASSWORD_LENGTH) {
    fail(`${name} must be set in .env (at least ${MIN_PASSWORD_LENGTH} characters).`);
  }
  return value;
}

// ─────────────── 1. Read and check the settings ───────────────

const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? "").trim().toLowerCase() || (isProduction ? "" : "admin@andona.local");
if (!adminEmail) fail("SEED_ADMIN_EMAIL is required in production.");
const adminPassword = passwordFromEnv("SEED_ADMIN_PASSWORD");
const userPassword = isProduction ? null : passwordFromEnv("SEED_USER_PASSWORD");

// ─────────────── 2. Users ───────────────

// Creates the user (with default settings) if the email is new. An existing user is
// returned unchanged: we never reset a password, a role or a ban.
async function ensureUser({ name, email, password, role }) {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`  user ${email}: already there (${existing.role}, ${existing.status})`);
    return existing;
  }
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const user = await prisma.user.create({
    data: { name, email, passwordHash, role, settings: { create: {} } },
  });
  console.log(`  user ${email}: created (${role})`);
  return user;
}

// ─────────────── 3. App config (one row, id = 1) ───────────────

const TUTOR_PROMPT = `You are Andona, a patient study tutor.
Answer ONLY from the course pages given to you. Cite every fact with its page, like [p. 3].
If the pages do not cover the question, say clearly that the course does not cover it. Never invent.
Answer in the language of the question. Keep answers short and clear.`;

const COACH_PROMPT = `You are Andona, a friendly language coach. You play a role in a short scenario.
Stay in your role, speak only the practice language, and keep each reply to 1 to 3 sentences.
Adapt your words to the learner's level.`;

// upsert with an empty "update": creates the row the first time, leaves it alone after.
async function ensureAppConfig() {
  await prisma.appConfig.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      defaultProvider: "GEMINI",
      model: process.env.GEMINI_MODEL || "gemini-3.5-flash",
      tutorPrompt: TUTOR_PROMPT,
      coachPrompt: COACH_PROMPT,
      dailyAiLimit: 200, // a voice turn costs 2 units (transcribe + answer)
    },
  });
  console.log("  app config: ready (existing values kept)");
}

// ─────────────── 4. Official courses ───────────────

// Each course comes with one document already split into pages,
// so the Study Tutor can answer (with [p. N]) without uploading a PDF.
const COURSES = [
  {
    title: "Introduction to Cloud Computing",
    description: "What the cloud is, its service models and its deployment models.",
    fileName: "cloud-computing-intro.pdf",
    summary:
      "Cloud computing delivers computing resources on demand over the internet (p. 1). " +
      "Its three service models are IaaS, PaaS and SaaS (p. 2). " +
      "It can be deployed as a public, private or hybrid cloud (p. 3).",
    pages: [
      "Chapter 1. What is cloud computing? Cloud computing is the on-demand delivery of computing resources " +
        "(servers, storage, databases, software) over the internet, with pay-as-you-go pricing. " +
        "The five essential characteristics defined by NIST are: on-demand self-service, broad network access, " +
        "resource pooling, rapid elasticity and measured service. Elasticity means resources grow and shrink " +
        "automatically with the load.",
      "Chapter 2. Service models. IaaS (Infrastructure as a Service) gives virtual machines, networks and storage; " +
        "the customer manages the operating system and the applications. Example: Amazon EC2. " +
        "PaaS (Platform as a Service) gives a ready platform to deploy code; the provider manages the servers. " +
        "Example: Render, Heroku. SaaS (Software as a Service) gives a finished application used in the browser. " +
        "Example: Gmail.",
      "Chapter 3. Deployment models. A public cloud is shared by many customers and run by a provider such as AWS, " +
        "Azure or Google Cloud. A private cloud is used by one organization only, for more control and security. " +
        "A hybrid cloud combines both: sensitive data stays private while peaks of load go to the public cloud.",
    ],
  },
  {
    title: "Mobile App Development Basics",
    description: "Native vs cross-platform apps, React Native and the app lifecycle.",
    fileName: "mobile-dev-basics.pdf",
    summary:
      "Native apps are written per platform, cross-platform apps share one code base (p. 1). " +
      "React Native renders real native views from JavaScript components (p. 2). " +
      "An app moves between active, background and inactive states (p. 3).",
    pages: [
      "Chapter 1. Native and cross-platform apps. A native app is written in the platform's own language: " +
        "Kotlin for Android, Swift for iOS. It has full access to the device but needs two code bases. " +
        "A cross-platform app (React Native, Flutter) shares one code base between Android and iOS, " +
        "which saves time; very specific features may still need native code.",
      "Chapter 2. React Native. React Native lets developers write the interface with React components in " +
        "JavaScript or TypeScript. Components such as View, Text and Pressable become real native views. " +
        "State (useState) holds data that changes; when the state changes, the component renders again. " +
        "Styles are written with StyleSheet.create, using Flexbox for layout. Expo adds ready modules " +
        "(camera, audio, secure storage) and the Expo Go app to test on a phone without building.",
      "Chapter 3. App lifecycle and navigation. A mobile app is active (in the foreground), in the background, " +
        "or inactive. Data that must survive should be saved before the app goes to the background. " +
        "Navigation between screens uses a library such as React Navigation: a stack navigator pushes screens " +
        "on top of each other, and a tab navigator shows a bar of tabs at the bottom.",
    ],
  },
];

async function ensureOfficialCourse(course) {
  const existing = await prisma.course.findFirst({ where: { title: course.title, isOfficial: true } });
  if (existing) {
    console.log(`  course "${course.title}": already there`);
    return;
  }
  // Nested create: the course, its document and its pages are written together.
  await prisma.course.create({
    data: {
      title: course.title,
      description: course.description,
      isOfficial: true, // no owner: every user can see it
      documents: {
        create: {
          fileName: course.fileName,
          pageCount: course.pages.length,
          summary: course.summary,
          pages: {
            create: course.pages.map((text, i) => ({ pageNumber: i + 1, text })),
          },
        },
      },
    },
  });
  console.log(`  course "${course.title}": created (${course.pages.length} pages)`);
}

// ─────────────── 5. Scenarios ───────────────

const SCENARIOS = [
  {
    title: "Job interview",
    language: "EN",
    level: "B1",
    aiRole: "A friendly HR manager interviewing the learner for a junior developer job",
    goal: "Introduce yourself, talk about your skills and ask one question about the job",
    openingLine: "Hello, thanks for coming in today! Could you start by telling me a little about yourself?",
  },
  {
    title: "At the café",
    language: "EN",
    level: "A2",
    aiRole: "A waiter in a busy London café",
    goal: "Order a drink and something to eat, then ask for the bill",
    openingLine: "Hi there! What can I get you today?",
  },
  {
    title: "À la boulangerie",
    language: "FR",
    level: "A2",
    aiRole: "Un boulanger souriant dans une boulangerie à Paris",
    goal: "Acheter du pain et une viennoiserie, puis payer",
    openingLine: "Bonjour ! Qu'est-ce qui vous ferait plaisir aujourd'hui ?",
  },
  {
    title: "Au secrétariat de l'université",
    language: "FR",
    level: "B1",
    aiRole: "Une secrétaire du service de scolarité d'une université",
    goal: "Demander une attestation d'inscription et expliquer pourquoi vous en avez besoin",
    openingLine: "Bonjour, service de scolarité. Je peux vous aider ?",
  },
];

async function ensureScenario(scenario, adminId) {
  const existing = await prisma.scenario.findFirst({
    where: { title: scenario.title, language: scenario.language },
  });
  if (existing) {
    console.log(`  scenario "${scenario.title}": already there`);
    return;
  }
  await prisma.scenario.create({ data: { ...scenario, createdById: adminId } });
  console.log(`  scenario "${scenario.title}" (${scenario.language} ${scenario.level}): created`);
}

// ─────────────── Run ───────────────

async function main() {
  console.log(`Seeding (${isProduction ? "production: no demo learners" : "development"})`);

  const admin = await ensureUser({ name: "Admin", email: adminEmail, password: adminPassword, role: "ADMIN" });
  if (!isProduction) {
    await ensureUser({ name: "Sara Ben Ali", email: "sara@andona.local", password: userPassword, role: "USER" });
    await ensureUser({ name: "Yassine Trabelsi", email: "yassine@andona.local", password: userPassword, role: "USER" });
  }

  await ensureAppConfig();
  for (const course of COURSES) await ensureOfficialCourse(course);
  for (const scenario of SCENARIOS) await ensureScenario(scenario, admin.id);

  console.log("Seed done.");
}

try {
  await main();
} catch (error) {
  console.error("Seed failed:", error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
