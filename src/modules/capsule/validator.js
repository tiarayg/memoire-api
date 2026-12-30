import { body, param } from "express-validator";

export const createCapsuleValidator = [
  body("capsule_type")
    .optional()
    .isIn(["personal", "group"])
    .withMessage("capsule_type must be personal or group."),
  body("name")
    .trim()
    .notEmpty()
    .withMessage("name is required.")
    .isLength({ max: 255 })
    .withMessage("name must not exceed 255 characters."),
  body("password").custom((value, { req }) => {
    const capsuleType = req.body.capsule_type || "group";
    if (capsuleType === "personal") return true;
    if (typeof value !== "string" || value.trim().length < 4) {
      throw new Error("password must be at least 4 characters.");
    }
    return true;
  }),
  body("description")
    .optional({ nullable: true })
    .trim(),
  body("date_open")
    .notEmpty()
    .withMessage("date_open is required.")
    .isISO8601()
    .withMessage("date_open must be a valid ISO8601 datetime."),
  body("capsule_user_secret_key").custom((value, { req }) => {
    const capsuleType = req.body.capsule_type || "group";
    if (capsuleType === "personal") return true;
    if (typeof value !== "string" || !value.trim()) {
      throw new Error("capsule_user_secret_key is required for group capsules.");
    }
    return true;
  }),
  body("description").custom((value, { req }) => {
    if (req.files?.length > 0 && !String(value ?? "").trim()) {
      throw new Error("description is required when adding initial images.");
    }
    return true;
  }),
  body("emoticon_id").custom((value, { req }) => {
    if (
      req.files?.length > 0 &&
      (!value || !Number.isInteger(Number(value)) || Number(value) < 1)
    ) {
      throw new Error("emoticon_id is required when adding initial images.");
    }
    return true;
  }),
];

export const joinCapsuleValidator = [
  body("capsule_unique_id")
    .trim()
    .notEmpty()
    .withMessage("capsule_unique_id is required."),
  body("capsule_password")
    .trim()
    .notEmpty()
    .withMessage("capsule_password is required."),
  body("capsule_user_secret_key")
    .trim()
    .notEmpty()
    .withMessage("capsule_user_secret_key is required."),
];

export const getContentsValidator = [
  param("id")
    .isInt({ min: 1 })
    .withMessage("Capsule ID must be a positive integer."),
];

export const confirmOpenValidator = [
  param("id")
    .optional()
    .isInt({ min: 1 })
    .withMessage("Capsule ID must be a positive integer."),
  body("capsule_user")
    .optional()
    .isInt({ min: 1 })
    .withMessage("capsule_user must be a positive integer."),
  body("secret_key").optional().isString().trim(),
];
