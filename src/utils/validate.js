import { validationResult } from "express-validator";
import { errorResponse } from "./response.js";

/**
 * Checks express-validator results and sends a 422 response if invalid.
 * Returns true if valid, false if invalid (response already sent).
 *
 * @param {import("express").Request}  req
 * @param {import("express").Response} res
 * @returns {boolean}
 */
export function handleValidation(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    errorResponse(res, "Validation failed.", errors.array(), 422);
    return false;
  }
  return true;
}
