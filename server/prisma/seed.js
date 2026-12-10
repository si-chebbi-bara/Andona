// Fills the database with the demo data: 1 admin, 2 learners, the app config,
// 2 official courses (with a few pages of text), 4 role-play scenarios and
// 6 Learn lessons (3 English lessons for French speakers, 3 French lessons for English speakers).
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

// ─────────────── 6. Learn lessons ───────────────

// Hand-written (no AI). `language` = the language being learned:
// EN lessons are for French speakers (instructions in French), FR lessons for English speakers.
// Exercise types: MC = pick a choice, TRANSLATE = type the translation,
// LISTEN = the phone reads `prompt` aloud and the learner types it, SPEAK = read `prompt` aloud.
// Small differences (case, extra spaces, final punctuation, commas) are ignored by the server,
// so `accepted` only lists real alternatives.
const MC = "MULTIPLE_CHOICE";
const TRANSLATE = "TRANSLATE";
const LISTEN = "LISTEN_TYPE";
const SPEAK = "SPEAK";

const LESSONS = [
  // ── English, for French speakers ──
  {
    language: "EN",
    level: "A1",
    order: 1,
    title: "Greetings",
    description: "Dire bonjour et au revoir, et demander comment ça va.",
    exercises: [
      { type: MC, prompt: "Comment dit-on « Bonjour » le matin ?", choices: ["Good night", "Good morning", "Goodbye", "Thank you"], answer: "Good morning" },
      { type: TRANSLATE, prompt: "Salut, comment ça va ?", answer: "Hi, how are you?", accepted: ["Hello, how are you?", "Hi, how are you doing?", "Hello, how are you doing?"], hint: "« comment ça va » = how are you" },
      { type: LISTEN, prompt: "Nice to meet you.", answer: "Nice to meet you." },
      { type: MC, prompt: "Quelle est la bonne réponse à « How are you? » ?", choices: ["I'm fine, thank you.", "My name is Sara.", "I'm twenty.", "Goodbye!"], answer: "I'm fine, thank you." },
      { type: SPEAK, prompt: "Good evening, see you tomorrow.", answer: "Good evening, see you tomorrow." },
      { type: TRANSLATE, prompt: "Au revoir, à bientôt !", answer: "Goodbye, see you soon!", accepted: ["Bye, see you soon!", "Goodbye, see you later!", "Bye, see you later!"], hint: "« à bientôt » = see you soon" },
      { type: LISTEN, prompt: "Have a nice day.", answer: "Have a nice day." },
    ],
  },
  {
    language: "EN",
    level: "A1",
    order: 2,
    title: "At the café",
    description: "Commander une boisson, demander le prix et payer.",
    exercises: [
      { type: MC, prompt: "Comment dit-on « l'addition » au café ?", choices: ["The bill", "The menu", "The table", "The waiter"], answer: "The bill" },
      { type: TRANSLATE, prompt: "Je voudrais un café, s'il vous plaît.", answer: "I would like a coffee, please.", accepted: ["I'd like a coffee, please.", "Can I have a coffee, please?", "Could I have a coffee, please?"], hint: "« je voudrais » = I would like" },
      { type: LISTEN, prompt: "Can I have the menu, please?", answer: "Can I have the menu, please?" },
      { type: MC, prompt: "Le serveur dit « Anything else? ». Que veut-il dire ?", choices: ["Autre chose ?", "Vous êtes prêt ?", "Sur place ou à emporter ?", "Bonne journée !"], answer: "Autre chose ?" },
      { type: SPEAK, prompt: "A glass of water, please.", answer: "A glass of water, please." },
      { type: TRANSLATE, prompt: "Combien ça coûte ?", answer: "How much is it?", accepted: ["How much does it cost?", "How much is this?", "How much is that?", "How much does this cost?"] },
      { type: MC, prompt: "Comment dit-on « à emporter » ?", choices: ["To go", "To stay", "To eat", "To pay"], answer: "To go" },
      { type: LISTEN, prompt: "Can I pay by card?", answer: "Can I pay by card?" },
    ],
  },
  {
    language: "EN",
    level: "A1",
    order: 3,
    title: "Introducing yourself",
    description: "Dire son nom, son âge, d'où l'on vient et ce que l'on fait.",
    exercises: [
      { type: MC, prompt: "Comment dit-on « Je m'appelle Sara » ?", choices: ["My name is Sara.", "I am called by Sara.", "Me name Sara.", "I have Sara."], answer: "My name is Sara." },
      { type: TRANSLATE, prompt: "J'ai vingt ans.", answer: "I am twenty years old.", accepted: ["I'm twenty years old.", "I am twenty.", "I'm twenty.", "I am 20 years old.", "I'm 20 years old.", "I am 20.", "I'm 20."], hint: "En anglais on dit « je suis » vingt ans" },
      { type: LISTEN, prompt: "I live in Tunis.", answer: "I live in Tunis." },
      { type: MC, prompt: "Complétez : « I ___ a student. »", choices: ["am", "is", "are", "be"], answer: "am" },
      { type: SPEAK, prompt: "I speak French and a little English.", answer: "I speak French and a little English." },
      { type: TRANSLATE, prompt: "Je suis étudiant en informatique.", answer: "I am a computer science student.", accepted: ["I'm a computer science student.", "I am a student in computer science.", "I'm a student in computer science.", "I study computer science."], hint: "informatique = computer science" },
      { type: LISTEN, prompt: "What do you do?", answer: "What do you do?" },
      { type: MC, prompt: "Que veut dire « Where are you from? » ?", choices: ["D'où viens-tu ?", "Où vas-tu ?", "Où habites-tu ?", "Qui es-tu ?"], answer: "D'où viens-tu ?" },
    ],
  },

  // ── French, for English speakers ──
  {
    language: "FR",
    level: "A1",
    order: 1,
    title: "Les salutations",
    description: "Say hello and goodbye, and ask how someone is.",
    exercises: [
      { type: MC, prompt: "How do you say “Good evening” in French?", choices: ["Bonjour", "Bonsoir", "Bonne nuit", "Salut"], answer: "Bonsoir" },
      { type: TRANSLATE, prompt: "Hello, how are you?", answer: "Bonjour, comment allez-vous ?", accepted: ["Bonjour, comment ça va ?", "Salut, comment ça va ?", "Salut, ça va ?", "Bonjour, ça va ?", "Bonjour, comment vas-tu ?", "Salut, comment vas-tu ?"], hint: "how are you = comment ça va / comment allez-vous" },
      { type: LISTEN, prompt: "Je vais bien, merci.", answer: "Je vais bien, merci." },
      { type: MC, prompt: "What does “À bientôt” mean?", choices: ["See you soon", "Good morning", "Thank you", "Excuse me"], answer: "See you soon" },
      { type: SPEAK, prompt: "Bonjour, je m'appelle Sara.", answer: "Bonjour, je m'appelle Sara." },
      { type: TRANSLATE, prompt: "Goodbye, have a nice day!", answer: "Au revoir, bonne journée !", accepted: ["Au revoir et bonne journée !"], hint: "a nice day = une bonne journée" },
      { type: LISTEN, prompt: "Merci beaucoup.", answer: "Merci beaucoup." },
    ],
  },
  {
    language: "FR",
    level: "A1",
    order: 2,
    title: "Au café",
    description: "Order a drink, ask the price and pay.",
    exercises: [
      { type: MC, prompt: "How do you ask for the bill in French?", choices: ["L'addition, s'il vous plaît.", "La carte, s'il vous plaît.", "Une table, s'il vous plaît.", "Un café, s'il vous plaît."], answer: "L'addition, s'il vous plaît." },
      { type: TRANSLATE, prompt: "A coffee, please.", answer: "Un café, s'il vous plaît.", accepted: ["Un café, s'il te plaît."], hint: "please = s'il vous plaît" },
      { type: LISTEN, prompt: "Je voudrais un croissant.", answer: "Je voudrais un croissant." },
      { type: MC, prompt: "What does “sur place ou à emporter ?” mean?", choices: ["To eat in or take away?", "Cash or card?", "Small or large?", "Hot or cold?"], answer: "To eat in or take away?" },
      { type: SPEAK, prompt: "Je voudrais un thé, s'il vous plaît.", answer: "Je voudrais un thé, s'il vous plaît." },
      { type: TRANSLATE, prompt: "How much is it?", answer: "C'est combien ?", accepted: ["Combien ça coûte ?", "Ça coûte combien ?", "Ça fait combien ?", "Combien est-ce que ça coûte ?"] },
      { type: LISTEN, prompt: "Je peux payer par carte ?", answer: "Je peux payer par carte ?" },
    ],
  },
  {
    language: "FR",
    level: "A1",
    order: 3,
    title: "Se présenter",
    description: "Give your name and age, say where you live and what you do.",
    exercises: [
      { type: MC, prompt: "How do you say “I am 20 years old” in French?", choices: ["J'ai vingt ans.", "Je suis vingt ans.", "J'ai vingt années.", "Je vingt ans."], answer: "J'ai vingt ans." },
      { type: TRANSLATE, prompt: "My name is Sara.", answer: "Je m'appelle Sara.", accepted: ["Mon nom est Sara.", "Moi, c'est Sara."], hint: "my name is = je m'appelle" },
      { type: LISTEN, prompt: "J'habite à Tunis.", answer: "J'habite à Tunis." },
      { type: MC, prompt: "Complete: « Je ___ étudiant. »", choices: ["suis", "es", "est", "sommes"], answer: "suis" },
      { type: SPEAK, prompt: "Je parle anglais et un peu français.", answer: "Je parle anglais et un peu français." },
      { type: TRANSLATE, prompt: "I am a student.", answer: "Je suis étudiant.", accepted: ["Je suis étudiante.", "Je suis un étudiant.", "Je suis une étudiante."] },
      { type: LISTEN, prompt: "D'où venez-vous ?", answer: "D'où venez-vous ?" },
    ],
  },
];

// Same rule as the rest of the seed: a lesson with the same title and language is left alone
// (an admin may have changed its order, hidden it or deleted an exercise).
async function ensureLesson(lesson, adminId) {
  const existing = await prisma.lesson.findFirst({ where: { title: lesson.title, language: lesson.language } });
  if (existing) {
    console.log(`  lesson "${lesson.title}": already there`);
    return;
  }
  const { exercises, ...fields } = lesson;
  // Nested create: the lesson and its exercises are written together
  await prisma.lesson.create({
    data: {
      ...fields,
      createdById: adminId,
      exercises: {
        create: exercises.map(({ accepted, ...exercise }, i) => ({
          ...exercise,
          order: i + 1,
          acceptedAnswers: accepted, // undefined -> NULL
        })),
      },
    },
  });
  console.log(`  lesson "${lesson.title}" (${lesson.language} ${lesson.level}): created (${exercises.length} exercises)`);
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
  for (const lesson of LESSONS) await ensureLesson(lesson, admin.id);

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
