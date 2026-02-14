import { Router } from "express";
import { requireAuth } from "../middleware/auth.middleware.js";

import {
  listTasks,
  createTask,
  updateTask,
  deleteTask,
  moveTask,
  reorderTasks,
  listDueTasks,
} from "../controllers/task.controller.js";

const router = Router();

router.use(requireAuth);

router.get("/", listTasks);
router.post("/", createTask);
router.patch("/:id", updateTask);
router.delete("/:id", deleteTask);

router.patch("/:id/move", moveTask);
router.patch("/reorder", reorderTasks);

// ✅ due
router.get("/due", listDueTasks);

export default router;