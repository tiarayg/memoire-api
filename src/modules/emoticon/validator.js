import { body, param } from "express-validator";

export const createEmoticonValidator = [
  body("name").trim().notEmpty().withMessage("Name is required."),
];

export const updateEmoticonValidator = [
  param("id").isInt({ min: 1 }).withMessage("ID must be a positive integer."),
  body("name").trim().notEmpty().withMessage("Name is required."),
];

export const deleteEmoticonValidator = [
  param("id").isInt({ min: 1 }).withMessage("ID must be a positive integer."),
];
