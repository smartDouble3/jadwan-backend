import { pool } from "../config/db.js";

// GET /api/reports/summary
export async function summary(req, res) {
  try {
    const userId = req.user.id;

    const [rows] = await pool.query(
      `
      SELECT
        COUNT(*) AS total,
        SUM(t.is_done = 1) AS done,
        SUM(t.is_done = 0) AS pending
      FROM tasks t
      JOIN projects p ON p.id = t.project_id
      JOIN folders  f ON f.id = p.folder_id
      WHERE f.user_id = ?
      `,
      [userId]
    );

    return res.json(rows[0]);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "server error" });
  }
}

// GET /api/reports/upcoming
export async function upcoming(req, res) {
  try {
    const userId = req.user.id;

    const [rows] = await pool.query(
      `
      SELECT
        t.id, t.title, t.due_date, t.is_done,
        p.name AS project_name
      FROM tasks t
      JOIN projects p ON p.id = t.project_id
      JOIN folders  f ON f.id = p.folder_id
      WHERE f.user_id = ?
        AND t.is_done = 0
        AND t.due_date IS NOT NULL
        AND t.due_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY)
      ORDER BY t.due_date ASC
      `,
      [userId]
    );

    return res.json({ tasks: rows });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "server error" });
  }
}

// GET /api/reports/by-project
export async function byProject(req, res) {
  try {
    const userId = req.user.id;

    const [rows] = await pool.query(
      `
      SELECT
        p.id AS project_id,
        p.name AS project_name,
        COUNT(t.id) AS total,
        SUM(t.is_done = 1) AS done,
        SUM(t.is_done = 0) AS pending
      FROM projects p
      JOIN folders f ON f.id = p.folder_id
      LEFT JOIN tasks t ON t.project_id = p.id
      WHERE f.user_id = ?
      GROUP BY p.id, p.name
      ORDER BY p.name ASC
      `,
      [userId]
    );

    return res.json({ projects: rows });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "server error" });
  }
}

// GET /api/reports/done-daily
export async function doneDaily(req, res) {
  try {
    const userId = req.user.id;

    const [rows] = await pool.query(
      `
      SELECT
        DATE(t.updated_at) AS day,
        COUNT(*) AS done_count
      FROM tasks t
      JOIN projects p ON p.id = t.project_id
      JOIN folders  f ON f.id = p.folder_id
      WHERE f.user_id = ? AND t.is_done = 1
      GROUP BY DATE(t.updated_at)
      ORDER BY day ASC
      `,
      [userId]
    );

    return res.json({ data: rows });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "server error" });
  }
}
