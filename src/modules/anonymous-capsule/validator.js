import { body, param } from "express-validator";

export const createAnonymousCapsuleValidator = [
  body("user_id")
    .isInt({ min: 1 })
    .withMessage("user_id must be a positive integer."),
  body("emoticon_id")
    .isInt({ min: 1 })
    .withMessage("emoticon_id must be a positive integer."),
  body("title")
    .optional({ nullable: true })
    .trim()
    .isLength({ max: 255 })
    .withMessage("title must not exceed 255 characters."),
  body("content")
    .trim()
    .notEmpty()
    .withMessage("content is required."),
];

export const toggleLikeValidator = [
  body("user_id")
    .isInt({ min: 1 })
    .withMessage("user_id must be a positive integer."),
  body("anonymous_capsule_id")
    .isInt({ min: 1 })
    .withMessage("anonymous_capsule_id must be a positive integer."),
];

export const getAnonymousCapsuleByIdValidator = [
  param("id")
    .isInt({ min: 1 })
    .withMessage("ID must be a positive integer."),
];

export const deleteAnonymousCapsuleValidator = [
  param("id")
    .isInt({ min: 1 })
    .withMessage("ID must be a positive integer."),
];
