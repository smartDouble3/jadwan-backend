// project.controller.js = CRUD projects (ปลอดภัยด้วย JOIN user->folder->project)
import { pool } from "../config/db.js";

/**
 * status (tinyint) แนะนำความหมาย:
 * 0 = active
 * 1 = archived
 * 2 = completed
 */

// GET /api/projects?folder_id=&status=
export async function listProjects(req, res) {
  try {
    const userId = req.user.id;
    const { folder_id, status } = req.query;

    let sql = `
      SELECT
        p.id, p.folder_id, p.name, p.description,
        p.last_entry_at, p.created_at, p.status,
        f.folder_name, f.color
      FROM projects p
      JOIN folders f ON f.id = p.folder_id
      WHERE f.user_id = ?
    `;

    const params = [userId];

    if (folder_id) {
      sql += " AND p.folder_id = ? ";
      params.push(Number(folder_id));
    }

    if (status === "0" || status === "1" || status === "2") {
      sql += " AND p.status = ? ";
      params.push(Number(status));
    }

    sql += " ORDER BY p.created_at DESC";

    const [rows] = await pool.query(sql, params);
    return res.json({ projects: rows });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "server error" });
  }
}

// GET /api/projects/:id
export async function getProjectById(req, res) {
  try {
    const userId = req.user.id;
    const projectId = Number(req.params.id);

    const [rows] = await pool.query(
      `
      SELECT
        p.id, p.folder_id, p.name, p.description,
        p.last_entry_at, p.created_at, p.status,
        f.folder_name, f.color
      FROM projects p
      JOIN folders f ON f.id = p.folder_id
      WHERE p.id = ? AND f.user_id = ?
      LIMIT 1
      `,
      [projectId, userId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: "project not found" });
    }

    return res.json({ project: rows[0] });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "server error" });
  }
}

// POST /api/projects
// body: { folder_id, name, description? }
export async function createProject(req, res) {
  try {
    const userId = req.user.id;
    const { folder_id, name, description } = req.body;

    if (!folder_id || !name) {
      return res.status(400).json({ message: "folder_id and name required" });
    }

    // ✅ เช็คว่า folder นี้เป็นของ user จริง
    const [ownFolder] = await pool.query(
      `SELECT id FROM folders WHERE id = ? AND user_id = ? LIMIT 1`,
      [Number(folder_id), userId]
    );

    if (ownFolder.length === 0) {
      return res.status(404).json({ message: "folder not found" });
    }

    // ✅ INSERT ต้องมี user_id
    const [result] = await pool.query(
      `
      INSERT INTO projects (user_id, folder_id, name, description, created_at, status)
      VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, 0)
      `,
      [userId, Number(folder_id), name, description || null]
    );

    return res.status(201).json({
      message: "project created",
      project_id: result.insertId,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "server error" });
  }
}

// PATCH /api/projects/:id
// body: { name?, description? }
export async function updateProject(req, res) {
  try {
    const userId = req.user.id;
    const projectId = Number(req.params.id);
    const { name, description } = req.body;

    // ownership check
    const [own] = await pool.query(
      `
      SELECT p.id
      FROM projects p
      JOIN folders f ON f.id = p.folder_id
      WHERE p.id = ? AND f.user_id = ?
      LIMIT 1
      `,
      [projectId, userId]
    );

    if (own.length === 0) {
      return res.status(404).json({ message: "project not found" });
    }

    const fields = [];
    const params = [];

    if (name !== undefined) {
      fields.push("name = ?");
      params.push(name);
    }
    if (description !== undefined) {
      fields.push("description = ?");
      params.push(description);
    }

    if (fields.length === 0) {
      return res.status(400).json({ message: "no fields to update" });
    }

    // อัปเดต last_entry_at ให้สะท้อนว่า project นี้มีการแก้ไขล่าสุด
    fields.push("last_entry_at = NOW()");

    params.push(projectId);

    await pool.query(`UPDATE projects SET ${fields.join(", ")} WHERE id = ?`, params);

    return res.json({ message: "project updated" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "server error" });
  }
}

// PATCH /api/projects/:id/status
// body: { status: 0|1|2 }
export async function setProjectStatus(req, res) {
  try {
    const userId = req.user.id;
    const projectId = Number(req.params.id);
    const { status } = req.body;

    const s = Number(status);
    if (![0, 1, 2].includes(s)) {
      return res.status(400).json({ message: "status must be 0, 1, or 2" });
    }

    // update แบบปลอดภัยด้วย JOIN
    const [result] = await pool.query(
      `
      UPDATE projects p
      JOIN folders f ON f.id = p.folder_id
      SET p.status = ?, p.last_entry_at = NOW()
      WHERE p.id = ? AND f.user_id = ?
      `,
      [s, projectId, userId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "project not found" });
    }

    return res.json({ message: "status updated" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "server error" });
  }
}

// DELETE /api/projects/:id
export async function deleteProject(req, res) {
  try {
    const userId = req.user.id;
    const projectId = Number(req.params.id);

    // ลบ project ได้เฉพาะของ user
    const [result] = await pool.query(
      `
      DELETE p FROM projects p
      JOIN folders f ON f.id = p.folder_id
      WHERE p.id = ? AND f.user_id = ?
      `,
      [projectId, userId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "project not found" });
    }

    return res.json({ message: "project deleted" });
  } catch (err) {
    // ถ้า project มี tasks ผูกอยู่ และมี foreign key ไม่ให้ลบ จะ error
    console.error(err);
    return res.status(500).json({
      message: "server error",
      hint: "If project has tasks, delete tasks first or add ON DELETE CASCADE (FK).",
    });
  }
}
