import { Router } from "express";
import multer from "multer";
import { authMiddleware } from "../../utils/auth_middleware.js";
import {
  getAllAnonymousCapsules,
  toggleLike,
  listEmoticons,
  createAnonymousCapsule,
  deleteAnonymousCapsule,
} from "./controller.js";
import {
  createAnonymousCapsuleValidator,
  toggleLikeValidator,
  deleteAnonymousCapsuleValidator,
} from "./validator.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // max 10MB per image
    files: 5,                   // max 5 images
  },
});

const router = Router();

// Semua endpoint modul ini dilindungi oleh auth_middleware.js
router.use(authMiddleware);

// 1. GET /anonymous-capsule/
router.get("/", getAllAnonymousCapsules);

// 2. POST /anonymous-capsule/like
router.post("/like", toggleLikeValidator, toggleLike);

// 3. GET /anonymous-capsule/list-emoticon
router.get("/list-emoticon", listEmoticons);

// 4. POST /anonymous-capsule/ (form-data: fields + images)
router.post(
  "/",
  upload.array("images", 5),
  createAnonymousCapsuleValidator,
  createAnonymousCapsule
);

// 5. DELETE /anonymous-capsule/:id
router.delete("/:id", deleteAnonymousCapsuleValidator, deleteAnonymousCapsule);

export default router;
