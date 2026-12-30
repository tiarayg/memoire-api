import express from "express";
import cors from "cors";
import morgan from "morgan";
import path from "path";
import multer from "multer";
import authRouter from "./modules/auth/route.js";
import emoticonRouter from "./modules/emoticon/route.js";
import anonymousCapsuleRouter from "./modules/anonymous-capsule/route.js";
import capsuleRouter from "./modules/capsule/route.js";
import { capsuleUploadAccessMiddleware } from "./modules/capsule/uploadMiddleware.js";
import { errorResponse } from "./utils/response.js";

const app = express();

app.use(cors());
app.use(morgan("dev"));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use("/uploads/capsules", capsuleUploadAccessMiddleware);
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

// ─── Global Error Handler (Multer & Malformed JSON) ──────────────────────────
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return errorResponse(res, "File size exceeds the 10MB limit.", null, 400);
    }
    if (err.code === "LIMIT_FILE_COUNT") {
      return errorResponse(res, "Maximum 5 images are allowed per upload.", null, 400);
    }
    return errorResponse(res, err.message, null, 400);
  }

  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    return errorResponse(res, "Invalid JSON request body.", null, 400);
  }

  return next(err);
});

export default app;
