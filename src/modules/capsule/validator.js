import { body, param } from "express-validator";

export const createCapsuleValidator = [
  body("name")
    .trim()
    .notEmpty()
    .withMessage("name is required.")
    .isLength({ max: 255 })
    .withMessage("name must not exceed 255 characters."),
  body("password")
    .trim()
    .notEmpty()
    .withMessage("password is required.")
    .isLength({ min: 4 })
    .withMessage("password must be at least 4 characters."),
  body("description")
    .optional({ nullable: true })
    .trim(),
  body("date_open")
    .notEmpty()
    .withMessage("date_open is required.")
    .isISO8601()
    .withMessage("date_open must be a valid ISO8601 datetime."),
  body("capsule_user_secret_key")
    .trim()
    .notEmpty()
    .withMessage("capsule_user_secret_key is required."),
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

export const addContentValidator = [
  param("id")
    .isInt({ min: 1 })
    .withMessage("Capsule ID must be a positive integer."),
  body("emoticon_id")
    .isInt({ min: 1 })
    .withMessage("emoticon_id must be a positive integer."),
  body("title")
    .trim()
    .notEmpty()
    .withMessage("title is required.")
    .isLength({ max: 255 })
    .withMessage("title must not exceed 255 characters."),
  body("content")
    .trim()
    .notEmpty()
    .withMessage("content is required."),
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
  body("secret_key")
    .trim()
    .notEmpty()
    .withMessage("secret_key is required."),
];
