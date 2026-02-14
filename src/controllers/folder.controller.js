import { pool } from "../config/db.js";

// =======================
// GET /api/folders
// =======================
export async function listFolders(req, res) {
  try {
    const userId = req.user.id;
    const [rows] = await pool.query(
      `SELECT id, folder_name, color, created_at
       FROM folders
       WHERE user_id = ?
       ORDER BY created_at DESC`,
      [userId]
    );
    return res.json({ folders: rows });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "server error" });
  }
}

// =======================
// POST /api/folders
// =======================
export async function createFolder(req, res) {
  try {
    const userId = req.user.id;
    const { folder_name, color } = req.body;

    if (!folder_name) {
      return res.status(400).json({ message: "folder_name required" });
    }

    const [result] = await pool.query(
      `INSERT INTO folders (user_id, folder_name, color, created_at)
       VALUES (?, ?, ?, CURRENT_TIMESTAMP)`,
      [userId, folder_name, color || null]
    );

    return res.status(201).json({
      message: "folder created",
      folder_id: result.insertId,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "server error" });
  }
}

// =======================
// PATCH /api/folders/:id
// =======================
export async function updateFolder(req, res) {
  try {
    const userId = req.user.id;
    const folderId = Number(req.params.id);
    const { folder_name, color } = req.body;

    const fields = [];
    const params = [];

    if (folder_name !== undefined) {
      fields.push("folder_name = ?");
      params.push(folder_name);
    }
    if (color !== undefined) {
      fields.push("color = ?");
      params.push(color);
    }

    if (fields.length === 0) {
      return res.status(400).json({ message: "no fields to update" });
    }

    params.push(folderId, userId);

    const [result] = await pool.query(
      `UPDATE folders SET ${fields.join(", ")}
       WHERE id = ? AND user_id = ?`,
      params
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "folder not found" });
    }

    return res.json({ message: "folder updated" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "server error" });
  }
}

// =======================
// DELETE /api/folders/:id  (SAFE)
// =======================
export async function deleteFolder(req, res) {
  try {
    const userId = req.user.id;
    const folderId = Number(req.params.id);

    const [hasProjects] = await pool.query(
      `SELECT 1
       FROM projects p
       JOIN folders f ON f.id = p.folder_id
       WHERE p.folder_id = ? AND f.user_id = ?
       LIMIT 1`,
      [folderId, userId]
    );

    if (hasProjects.length > 0) {
      return res.status(409).json({
        message: "folder has projects",
        hint: "delete/move projects first",
      });
    }

    const [result] = await pool.query(
      `DELETE FROM folders WHERE id = ? AND user_id = ?`,
      [folderId, userId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "folder not found" });
    }

    return res.json({ message: "folder deleted" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "server error" });
  }
}

// =======================
// DELETE /api/folders/:id/cascade  (DELETE ALL)
// =======================
export async function deleteFolderCascade(req, res) {
  const userId = req.user.id;
  const folderId = Number(req.params.id);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // ตรวจสอบว่า folder เป็นของ user จริง
    const [fRows] = await conn.query(
      `SELECT id FROM folders WHERE id = ? AND user_id = ?`,
      [folderId, userId]
    );
    if (fRows.length === 0) {
      await conn.rollback();
      return res.status(404).json({ message: "folder not found" });
    }

    // ลบ tasks
    await conn.query(
      `DELETE t
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       JOIN folders f ON f.id = p.folder_id
       WHERE p.folder_id = ? AND f.user_id = ?`,
      [folderId, userId]
    );

    // ลบ projects
    await conn.query(
      `DELETE p
       FROM projects p
       JOIN folders f ON f.id = p.folder_id
       WHERE p.folder_id = ? AND f.user_id = ?`,
      [folderId, userId]
    );

    // ลบ folder
    await conn.query(
      `DELETE FROM folders WHERE id = ? AND user_id = ?`,
      [folderId, userId]
    );

    await conn.commit();
    return res.json({ message: "folder cascade deleted" });
  } catch (err) {
    await conn.rollback();
    console.error(err);
    return res.status(500).json({ message: "server error" });
  } finally {
    conn.release();
  }
}