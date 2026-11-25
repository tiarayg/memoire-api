import jwt from "jsonwebtoken";
import { errorResponse } from "./response.js";

/**
 * Middleware: verify JWT token AND ensure user is admin (is_admin === true)
 */
export function authAdminMiddleware(req, res, next) {
  const authHeader = req.headers["authorization"];

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return errorResponse(res, "Unauthorized. Token not provided.", null, 401);
  }

  const token = authHeader.split(" ")[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    if (!decoded.is_admin) {
      return errorResponse(res, "Forbidden. Admin access required.", null, 403);
    }

    req.user = decoded;
    next();
  } catch (err) {
    if (err.name === "TokenExpiredError") {
      return errorResponse(res, "Token has expired.", null, 401);
    }
    return errorResponse(res, "Invalid token.", null, 401);
  }
}
