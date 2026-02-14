import { pool } from "../config/db.js";

// GET /api/tasks?project_id=1
export async function listTasks(req, res) {
  try {
    const userId = req.user.id;
    const projectId = Number(req.query.project_id);

    if (!projectId) {
      return res.status(400).json({ message: "project_id required" });
    }

    // ✅ owner-check ผ่าน chain: tasks -> projects -> folders -> user
    const [rows] = await pool.query(
      `
      SELECT
        t.id,
        t.project_id,
        t.title,
        t.description,
        t.status,
        t.sort_order,
        t.due_date,
        t.created_at,
        t.updated_at
      FROM tasks t
      JOIN projects p ON p.id = t.project_id
      JOIN folders  f ON f.id = p.folder_id
      WHERE t.project_id = ? AND f.user_id = ?
      ORDER BY t.status ASC, t.sort_order ASC, t.created_at ASC
      `,
      [projectId, userId]
    );

    return res.json({ tasks: rows });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "server error" });
  }
}

// POST /api/tasks
export async function createTask(req, res) {
  try {
    const userId = req.user.id;
    const { project_id, title, description, due_date } = req.body;

    if (!project_id || !title) {
      return res.status(400).json({ message: "project_id and title required" });
    }

    // ✅ เช็ค project เป็นของ user
    const [own] = await pool.query(
      `
      SELECT p.id
      FROM projects p
      JOIN folders f ON f.id = p.folder_id
      WHERE p.id = ? AND f.user_id = ?
      LIMIT 1
      `,
      [Number(project_id), userId]
    );
    if (own.length === 0) {
      return res.status(404).json({ message: "project not found" });
    }

    // ✅ ต่อท้ายคอลัมน์ todo (status=0)
    const [[mx]] = await pool.query(
      `SELECT COALESCE(MAX(sort_order), -1) AS mx FROM tasks WHERE project_id = ? AND status = 0`,
      [Number(project_id)]
    );
    const nextOrder = Number(mx.mx) + 1;

    // ✅ ไม่ใช้ is_done แล้ว
    const [result] = await pool.query(
      `
      INSERT INTO tasks (project_id, title, description, due_date, status, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, ?, 0, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      `,
      [Number(project_id), title, description || null, due_date || null, nextOrder]
    );

    return res.status(201).json({ message: "task created", task_id: result.insertId });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "server error" });
  }
}

// PATCH /api/tasks/:id
export async function updateTask(req, res) {
  try {
    const userId = req.user.id;
    const taskId = Number(req.params.id);
    const { title, description, due_date } = req.body;

    const fields = [];
    const params = [];

    if (title !== undefined) {
      fields.push("t.title = ?");
      params.push(title);
    }
    if (description !== undefined) {
      fields.push("t.description = ?");
      params.push(description);
    }
    if (due_date !== undefined) {
      fields.push("t.due_date = ?");
      params.push(due_date || null);
    }

    if (fields.length === 0) {
      return res.status(400).json({ message: "no fields to update" });
    }

    params.push(taskId, userId);

    const [result] = await pool.query(
      `
      UPDATE tasks t
      JOIN projects p ON p.id = t.project_id
      JOIN folders  f ON f.id = p.folder_id
      SET ${fields.join(", ")}, t.updated_at = CURRENT_TIMESTAMP
      WHERE t.id = ? AND f.user_id = ?
      `,
      params
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "task not found" });
    }

    return res.json({ message: "task updated" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "server error" });
  }
}

// DELETE /api/tasks/:id
export async function deleteTask(req, res) {
  try {
    const userId = req.user.id;
    const taskId = Number(req.params.id);

    const [result] = await pool.query(
      `
      DELETE t FROM tasks t
      JOIN projects p ON p.id = t.project_id
      JOIN folders  f ON f.id = p.folder_id
      WHERE t.id = ? AND f.user_id = ?
      `,
      [taskId, userId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "task not found" });
    }

    return res.json({ message: "task deleted" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "server error" });
  }
}

// PATCH /api/tasks/reorder
// body { project_id, status, items:[{id, sort_order}] }
export async function reorderTasks(req, res) {
  const userId = req.user.id;
  const { project_id, status, items } = req.body;

  if (!Number.isInteger(project_id)) {
    return res.status(400).json({ message: "invalid project_id" });
  }
  if (!Number.isInteger(status) || status < 0 || status > 2) {
    return res.status(400).json({ message: "invalid status" });
  }
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: "items required" });
  }

  const conn = await pool.getConnection();
  try {
    // ✅ เช็คว่า project เป็นของ user ก่อน (ครั้งเดียว)
    const [own] = await conn.query(
      `
      SELECT p.id
      FROM projects p
      JOIN folders f ON f.id = p.folder_id
      WHERE p.id = ? AND f.user_id = ?
      LIMIT 1
      `,
      [project_id, userId]
    );
    if (own.length === 0) {
      conn.release();
      return res.status(404).json({ message: "project not found" });
    }

    await conn.beginTransaction();

    for (const it of items) {
      const id = Number(it.id);
      const sort_order = Number(it.sort_order);

      if (!Number.isInteger(id) || !Number.isInteger(sort_order) || sort_order < 0) {
        await conn.rollback();
        return res.status(400).json({ message: "invalid items" });
      }

      await conn.query(
        `
        UPDATE tasks t
        JOIN projects p ON p.id = t.project_id
        JOIN folders  f ON f.id = p.folder_id
        SET t.status = ?, t.sort_order = ?, t.updated_at = NOW()
        WHERE t.id = ? AND t.project_id = ? AND f.user_id = ?
        `,
        [status, sort_order, id, project_id, userId]
      );
    }

    // ✅ เผื่อกันหลุด: normalize อีกทีให้ชัวร์ (optional แต่ดี)
    await normalizeColumn(conn, project_id, status);

    await conn.commit();
    return res.json({ message: "reordered" });
  } catch (err) {
    await conn.rollback();
    console.error(err);
    return res.status(500).json({ message: "server error" });
  } finally {
    conn.release();
  }
}

// PATCH /api/tasks/:id/move
// body: { status }  // ✅ ไม่ต้องส่ง sort_order
export async function moveTask(req, res) {
  const userId = req.user.id;
  const taskId = Number(req.params.id);
  const { status: newStatus } = req.body;

  if (!Number.isInteger(taskId)) {
    return res.status(400).json({ message: "invalid task id" });
  }
  if (!Number.isInteger(newStatus) || newStatus < 0 || newStatus > 2) {
    return res.status(400).json({ message: "invalid status" });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // 1) โหลด task เดิม + owner check + ได้ project_id/oldStatus
    const [rows] = await conn.query(
      `
      SELECT
        t.id,
        t.project_id,
        t.status AS old_status
      FROM tasks t
      JOIN projects p ON p.id = t.project_id
      JOIN folders  f ON f.id = p.folder_id
      WHERE t.id = ? AND f.user_id = ?
      LIMIT 1
      `,
      [taskId, userId]
    );

    if (rows.length === 0) {
      await conn.rollback();
      return res.status(404).json({ message: "task not found" });
    }

    const projectId = Number(rows[0].project_id);
    const oldStatus = Number(rows[0].old_status);

    // ถ้าย้ายไป status เดิม => no-op
    if (oldStatus === newStatus) {
      await conn.commit();
      return res.json({ message: "no-op", id: taskId, status: newStatus });
    }

    // 2) ต่อท้ายคอลัมน์ปลายทาง
    const [[mx]] = await conn.query(
      `
      SELECT COALESCE(MAX(sort_order), -1) AS mx
      FROM tasks
      WHERE project_id = ? AND status = ?
      `,
      [projectId, newStatus]
    );
    const targetOrder = Number(mx.mx) + 1;

    // 3) ย้าย task ไปคอลัมน์ใหม่ + ต่อท้าย
    await conn.query(
      `
      UPDATE tasks
      SET status = ?, sort_order = ?, updated_at = NOW()
      WHERE id = ? AND project_id = ?
      `,
      [newStatus, targetOrder, taskId, projectId]
    );

    // 4) normalize ต้นทาง + ปลายทาง
    await normalizeColumn(conn, projectId, oldStatus);
    await normalizeColumn(conn, projectId, newStatus);

    await conn.commit();
    return res.json({ message: "task moved", id: taskId, status: newStatus });
  } catch (err) {
    await conn.rollback();
    console.error(err);
    return res.status(500).json({ message: "server error" });
  } finally {
    conn.release();
  }
}

// helper: normalize sort_order ให้เป็น 0..n-1 ตามลำดับเดิม
async function normalizeColumn(conn, projectId, status) {
  const [rows] = await conn.query(
    `
    SELECT id
    FROM tasks
    WHERE project_id = ? AND status = ?
    ORDER BY sort_order ASC, created_at ASC, id ASC
    `,
    [projectId, status]
  );

  for (let i = 0; i < rows.length; i++) {
    await conn.query(
      `
      UPDATE tasks
      SET sort_order = ?, updated_at = NOW()
      WHERE id = ? AND project_id = ?
      `,
      [i, Number(rows[i].id), projectId]
    );
  }
}

// GET /api/tasks/due?date=YYYY-MM-DD
export async function listDueTasks(req, res) {
  try {
    const userId = req.user.id;
    const date = String(req.query.date || "").trim();

    if (!date) {
      return res.status(400).json({ message: "date query required (YYYY-MM-DD)" });
    }

    const [rows] = await pool.query(
      `
      SELECT
        t.id,
        t.project_id,
        t.title,
        t.description,
        t.due_date,
        t.status,
        t.sort_order,
        t.created_at,
        t.updated_at,
        p.name AS project_name
      FROM tasks t
      JOIN projects p ON p.id = t.project_id
      JOIN folders f ON f.id = p.folder_id
      WHERE f.user_id = ?
        AND t.due_date IS NOT NULL
        AND t.due_date <= ?
        AND t.status <> 2
      ORDER BY t.due_date ASC, t.status ASC, t.sort_order ASC
      `,
      [userId, date]
    );

    return res.json({ tasks: rows });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "server error" });
  }
}

// (Optional) GET /api/tasks/all
export async function listAllTasks(req, res) {
  try {
    const userId = req.user.id;

    const [rows] = await pool.query(
      `
      SELECT
        t.id,
        t.project_id,
        t.title,
        t.description,
        t.due_date,
        t.status,
        t.sort_order,
        t.created_at,
        t.updated_at,
        p.name AS project_name
      FROM tasks t
      JOIN projects p ON p.id = t.project_id
      JOIN folders f ON f.id = p.folder_id
      WHERE f.user_id = ?
      ORDER BY t.created_at DESC
      `,
      [userId]
    );

    return res.json({ tasks: rows });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "server error" });
  }
}
// GET /api/tasks/overdue?date=YYYY-MM-DD
export async function listOverdueTasks(req, res) {
  try {
    const userId = req.user.id;
    const date = (req.query.date || "").trim();

    if (!date) {
      return res
        .status(400)
        .json({ message: "date query required (YYYY-MM-DD)" });
    }

    const [rows] = await pool.query(
      `
      SELECT
        t.id,
        t.project_id,
        t.title,
        t.description,
        t.due_date,
        t.status,
        t.sort_order,
        t.created_at,
        t.updated_at,
        p.name AS project_name
      FROM tasks t
      JOIN projects p ON p.id = t.project_id
      JOIN folders f ON f.id = p.folder_id
      WHERE f.user_id = ?
        AND t.due_date IS NOT NULL
        AND t.due_date < ?
        AND t.status <> 2
      ORDER BY t.due_date ASC, t.status ASC, t.sort_order ASC
      `,
      [userId, date]
    );

    return res.json({ tasks: rows });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "server error" });
  }
}