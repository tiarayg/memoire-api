import jwt from "jsonwebtoken";
import { errorResponse } from "./response.js";

/**
 * Middleware: verify JWT token and attach decoded user to req.user
 */
export function authMiddleware(req, res, next) {
  const authHeader = req.headers["authorization"];

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return errorResponse(res, "Unauthorized. Token not provided.", null, 401);
  }

  const token = authHeader.split(" ")[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    if (err.name === "TokenExpiredError") {
      return errorResponse(res, "Token has expired.", null, 401);
    }
    return errorResponse(res, "Invalid token.", null, 401);
  }
}
