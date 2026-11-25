import { Router } from "express";
import { authAdminMiddleware } from "../../utils/auth_admin_middleware.js";
import {
  getAllEmoticons,
  getEmoticonById,
  createEmoticon,
  updateEmoticon,
  deleteEmoticon,
} from "./controller.js";
import {
  createEmoticonValidator,
  updateEmoticonValidator,
  deleteEmoticonValidator,
} from "./validator.js";
import { param } from "express-validator";

const router = Router();

// All routes require admin
router.use(authAdminMiddleware);

router.get("/", getAllEmoticons);
router.get("/:id", [param("id").isInt({ min: 1 }).withMessage("ID must be a positive integer.")], getEmoticonById);
router.post("/", createEmoticonValidator, createEmoticon);
router.put("/:id", updateEmoticonValidator, updateEmoticon);
router.delete("/:id", deleteEmoticonValidator, deleteEmoticon);

export default router;
