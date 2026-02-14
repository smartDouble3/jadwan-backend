// project.routes.js = เส้นทางของ projects (ต้อง login ก่อนทุกครั้ง)
import { Router } from "express";
import { requireAuth } from "../middleware/auth.middleware.js";
import {
  listProjects,
  getProjectById,
  createProject,
  updateProject,
  setProjectStatus,
  deleteProject,
} from "../controllers/project.controller.js";

const router = Router();

// ต้อง login ก่อน
router.use(requireAuth);

// GET /api/projects?folder_id=1&status=0
router.get("/", listProjects);

// GET /api/projects/:id
router.get("/:id", getProjectById);

// POST /api/projects
router.post("/", createProject);

// PATCH /api/projects/:id
router.patch("/:id", updateProject);

// PATCH /api/projects/:id/status   body: { status: 0|1|2 }
router.patch("/:id/status", setProjectStatus);

// DELETE /api/projects/:id
router.delete("/:id", deleteProject);

export default router;
