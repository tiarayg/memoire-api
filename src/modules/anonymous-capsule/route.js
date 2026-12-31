import { Router } from "express";
import multer from "multer";
import jwt from "jsonwebtoken";
import { authMiddleware } from "../../utils/auth_middleware.js";
import {
  getAllAnonymousCapsules,
  getAnonymousCapsuleById,
  toggleLike,
  listEmoticons,
  createAnonymousCapsule,
  deleteAnonymousCapsule,
} from "./controller.js";
import { streamAnonymousWall } from "./realtime.js";
import {
  createAnonymousCapsuleValidator,
  toggleLikeValidator,
  getAnonymousCapsuleByIdValidator,
  deleteAnonymousCapsuleValidator,
} from "./validator.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // max 10MB per image
    files: 5,                   // max 5 images
  },
});

function optionalAuthMiddleware(req, res, next) {
  const authHeader = req.headers["authorization"];
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.split(" ")[1];
    try {
      req.user = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
      req.user = null;
    }
  }
  next();
}

const router = Router();

// Endpoint list emoticon & protected routes
router.use((req, res, next) => {
  // GET /:id boleh dibuka secara publik untuk link share sosmed (selain / dan /list-emoticon)
  if (req.method === "GET" && req.path === "/events") {
    return authMiddleware(req, res, next);
  }
  if (
    req.method === "GET" &&
    req.path !== "/" &&
    req.path !== "/list-emoticon"
  ) {
    return optionalAuthMiddleware(req, res, next);
  }
  return authMiddleware(req, res, next);
});

// 1. GET /anonymous-capsule/
router.get("/", getAllAnonymousCapsules);

// Authenticated real-time stream for the shared anonymous feed.
router.get("/events", streamAnonymousWall);

// 2. GET /anonymous-capsule/list-emoticon (harus sebelum /:id)
router.get("/list-emoticon", listEmoticons);

// 3. GET /anonymous-capsule/:id (Detail publik untuk share link)
router.get("/:id", getAnonymousCapsuleByIdValidator, getAnonymousCapsuleById);

// 4. POST /anonymous-capsule/like
router.post("/like", toggleLikeValidator, toggleLike);

// 5. POST /anonymous-capsule/ (form-data: fields + images)
router.post(
  "/",
  upload.array("images", 5),
  createAnonymousCapsuleValidator,
  createAnonymousCapsule
);

// 6. DELETE /anonymous-capsule/:id
router.delete("/:id", deleteAnonymousCapsuleValidator, deleteAnonymousCapsule);

export default router;
