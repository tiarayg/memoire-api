import { errorResponse, serverErrorResponse } from "./response.js";

/**
 * Wrap an async Express route handler so service errors ({ status, message })
 * and unexpected exceptions are formatted consistently without repeating try/catch.
 */
export function asyncHandler(fn) {
  return async (req, res, next) => {
    try {
      return await fn(req, res, next);
    } catch (err) {
      if (err?.status) {
        return errorResponse(res, err.message, null, err.status);
      }
      return serverErrorResponse(res, err);
    }
  };
}
