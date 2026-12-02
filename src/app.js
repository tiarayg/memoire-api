import express from "express";
import cors from "cors";
import morgan from "morgan";
import path from "path";
import authRouter from "./modules/auth/route.js";
import emoticonRouter from "./modules/emoticon/route.js";
import anonymousCapsuleRouter from "./modules/anonymous-capsule/route.js";
import capsuleRouter from "./modules/capsule/route.js";

const app = express();

app.use(cors());
app.use(morgan("dev"));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use("/uploads", express.static(path.resolve("uploads")));

// ─── Routes ───────────────────────────────────────────────────────────────────
app.use("/auth", authRouter);
app.use("/emoticons", emoticonRouter);
app.use("/anonymous-capsule", anonymousCapsuleRouter);
app.use("/capsules", capsuleRouter);
app.use("/capsule", capsuleRouter);

app.get("/", (req, res) => {
  res.json({ message: "Memoire API is running 🎉" });
});

export default app;
