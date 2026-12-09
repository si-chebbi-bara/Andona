// Scenarios for learners: the role-plays they can pick in the Coach tab.
// Mounted in index.js behind requireAuth (any logged-in user).
import { Router } from "express";
import { prisma } from "../db.js";

const router = Router();

// GET /scenarios: only the active ones; isActive and the creator are not sent.
router.get("/", async (req, res) => {
  try {
    const scenarios = await prisma.scenario.findMany({
      where: { isActive: true },
      orderBy: [{ language: "asc" }, { level: "asc" }, { id: "asc" }],
      select: { id: true, title: true, language: true, level: true, aiRole: true, goal: true, openingLine: true },
    });
    res.json({ scenarios });
  } catch (error) {
    console.error("Scenario list failed:", error.message);
    res.status(500).json({ error: "Could not load the scenarios." });
  }
});

export default router;
