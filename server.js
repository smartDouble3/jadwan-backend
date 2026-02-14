import dotenv from "dotenv";
dotenv.config();
const conn = await pool.getConnection();
import app from "./src/app.js";
import { pool } from "./src/config/db.js";

const PORT = process.env.PORT || 3000;

async function start() {
  try {
    conn.release();
    console.log("✅ MySQL connected!");
    app.listen(PORT, "0.0.0.0", () => console.log("API running:", PORT));
    app.listen(PORT, () => {
      console.log(`✅ Server running on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error("❌ MySQL connection failed:", err.message);
    process.exit(1);
  }
}
start();
