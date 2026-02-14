import { Router } from "express";
import {
  summary,
  upcoming,
  byProject,
  doneDaily,
} from "../controllers/report.controller.js";

const router = Router();

router.get("/summary", summary);
router.get("/upcoming", upcoming);
router.get("/by-project", byProject);
router.get("/done-daily", doneDaily);

export default router;
