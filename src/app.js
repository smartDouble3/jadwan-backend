import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import projectRouter from "./routes/project.routes.js";
import authRouter from "./routes/auth.routes.js";
import taskRouter from "./routes/task.routes.js";
import folderRouter from "./routes/folder.routes.js";

import reportRouter from "./routes/report.routes.js";

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());



app.get("/health", (req, res) => {
  res.json({ ok: true, message: "API is running ✅" });
});

app.use("/api/auth", authRouter);
app.use("/api/tasks", taskRouter);
app.use("/api/projects", projectRouter);
app.use("/api/folders", folderRouter);
app.use("/api/reports", reportRouter);
export default app;
