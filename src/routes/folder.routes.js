import { Router } from "express";
import { requireAuth } from "../middleware/auth.middleware.js";
import {
  listFolders,
  createFolder,
  updateFolder,
  deleteFolder,
  deleteFolderCascade, // ✅ เพิ่ม
} from "../controllers/folder.controller.js";

const router = Router();

router.use(requireAuth);

router.get("/", listFolders);
router.post("/", createFolder);
router.patch("/:id", updateFolder);

// ✅ Safe delete (กันมีโปรเจค)
router.delete("/:id", deleteFolder);

// ✅ Cascade delete (ลบ folder + projects + tasks)
router.delete("/:id/cascade", deleteFolderCascade);

export default router;