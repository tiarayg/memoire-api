/**
 * Send a successful JSON response.
 * @param {import("express").Response} res
 * @param {string} message
 * @param {*} data
 * @param {number} [statusCode=200]
 */
export function successResponse(res, message, data = null, statusCode = 200) {
  const body = { success: true, message };
  if (data !== null && data !== undefined) body.data = data;
  return res.status(statusCode).json(body);
}

/**
 * Send a client-error JSON response (4xx).
 * @param {import("express").Response} res
 * @param {string} message
 * @param {*} [errors=null]   - Validation errors or additional details
 * @param {number} [statusCode=400]
 */
export function errorResponse(res, message, errors = null, statusCode = 400) {
  const body = { success: false, message };
  if (errors !== null && errors !== undefined) body.errors = errors;
  return res.status(statusCode).json(body);
}

/**
 * Send a 500 Internal Server Error JSON response.
 * @param {import("express").Response} res
 * @param {Error|string} [err]  - The caught error (logged server-side only)
 */
export function serverErrorResponse(res, err = null) {
  if (err) console.error("[Server Error]", err);
  return res.status(500).json({
    success: false,
    message: "Internal server error. Please try again later.",
  });
}
