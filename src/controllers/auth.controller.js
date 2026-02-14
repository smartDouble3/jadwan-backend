
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { pool } from "../config/db.js";

const normalizeEmail = (email) => String(email || "").trim().toLowerCase();
const isEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

function signToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, name: user.name },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES || "7d" }
  );
}

// POST /api/auth/register
export async function register(req, res) {
  try {
    const name = String(req.body?.name || "").trim();
    const email = normalizeEmail(req.body?.email);
    const password = String(req.body?.password || "");

    if (!name || !email || !password) {
      return res.status(400).json({ message: "name, email, password required" });
    }
    if (!isEmail(email)) {
      return res.status(400).json({ message: "invalid email" });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: "password must be at least 6 chars" });
    }

    // เช็ค email ซ้ำ (normalize แล้ว)
    const [exists] = await pool.query(
      "SELECT id FROM users WHERE email = ? LIMIT 1",
      [email]
    );
    if (exists.length > 0) {
      return res.status(409).json({ message: "email already used" });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    try {
      const [result] = await pool.query(
        "INSERT INTO users (name, email, password) VALUES (?, ?, ?)",
        [name, email, passwordHash]
      );

      const user = { id: result.insertId, name, email };
      const token = signToken(user);

      return res.status(201).json({ message: "registered", token, user });
    } catch (e) {
      // กันเคสชน unique แบบ race condition
      if (e?.code === "ER_DUP_ENTRY") {
        return res.status(409).json({ message: "email already used" });
      }
      throw e;
    }
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "server error" });
  }
}

// POST /api/auth/login
export async function login(req, res) {
  try {
    const email = normalizeEmail(req.body?.email);
    const password = String(req.body?.password || "");

    if (!email || !password) {
      return res.status(400).json({ message: "email, password required" });
    }

    const [rows] = await pool.query(
      "SELECT id, name, email, password FROM users WHERE email = ? LIMIT 1",
      [email]
    );

    if (rows.length === 0) {
      return res.status(401).json({ message: "invalid email or password" });
    }

    const userRow = rows[0];
    const ok = await bcrypt.compare(password, userRow.password);
    if (!ok) {
      return res.status(401).json({ message: "invalid email or password" });
    }

    const user = { id: userRow.id, name: userRow.name, email: userRow.email };
    const token = signToken(user);

    return res.json({ message: "logged in", token, user });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "server error" });
  }
}

// GET /api/auth/me
export async function me(req, res) {
  return res.json({ user: req.user });
}
