import { Router } from "express";
import multer from "multer";
import { authMiddleware } from "../../utils/auth_middleware.js";
import {
  listMyCapsules,
  createCapsule,
  joinCapsule,
  getCapsuleContents,
  confirmOpenCapsule,
  deleteCapsule,
  leaveCapsule,
} from "./controller.js";
import {
  createCapsuleValidator,
  joinCapsuleValidator,
  getContentsValidator,
  confirmOpenValidator,
} from "./validator.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // max 10MB per image
    files: 5,                   // max 5 images
  },
});

const router = Router();

// Seluruh rute modul ini dilindungi oleh auth_middleware.js
router.use(authMiddleware);

// 1. GET /capsules (List capsules milik user)
router.get("/", listMyCapsules);

// 2. POST /capsules (Buat capsule baru, termasuk memory awal opsional)
router.post("/", upload.array("images", 5), createCapsuleValidator, createCapsule);

// 3. POST /capsules/join (Join ke capsule via unique_id)
router.post("/join", joinCapsuleValidator, joinCapsule);

// 5. POST /capsules/confirm-open atau /capsules/:id/confirm-open (Menyetujui pembukaan capsule)
router.post("/confirm-open", confirmOpenValidator, confirmOpenCapsule);
router.post("/:id/confirm-open", confirmOpenValidator, confirmOpenCapsule);

// 4. GET /capsules/:id/contents (Lihat capsule content)
router.get("/:id/contents", getContentsValidator, getCapsuleContents);

// Delete a capsule as its creator, or leave it as a member.
router.delete("/:id/membership", getContentsValidator, leaveCapsule);
router.delete("/:id", getContentsValidator, deleteCapsule);

export default router;
