import { validationResult } from "express-validator";
import { successResponse, errorResponse, serverErrorResponse } from "../../utils/response.js";
import {
  registerService,
  loginService,
  loginGoogleService,
  sendForgotPasswordOtpService,
  submitOtpService,
  resetPasswordService,
} from "./service.js";

function handleValidation(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    errorResponse(res, "Validation failed.", errors.array(), 422);
    return false;
  }
  return true;
}

// POST /auth/register
export async function register(req, res) {
  if (!handleValidation(req, res)) return;
  try {
    const data = await registerService(req.body);
    return successResponse(res, "Registration successful.", data, 201);
  } catch (err) {
    if (err.status) return errorResponse(res, err.message, null, err.status);
    return serverErrorResponse(res, err);
  }
}

// POST /auth/login
export async function login(req, res) {
  if (!handleValidation(req, res)) return;
  try {
    const data = await loginService(req.body);
    return successResponse(res, "Login successful.", data);
  } catch (err) {
    if (err.status) return errorResponse(res, err.message, null, err.status);
    return serverErrorResponse(res, err);
  }
}

// POST /auth/login-google
export async function loginGoogle(req, res) {
  if (!handleValidation(req, res)) return;
  try {
    const data = await loginGoogleService(req.body);
    return successResponse(res, "Google login successful.", data);
  } catch (err) {
    if (err.status) return errorResponse(res, err.message, null, err.status);
    return serverErrorResponse(res, err);
  }
}

// POST /auth/forgot-password/email
export async function forgotPasswordEmail(req, res) {
  if (!handleValidation(req, res)) return;
  try {
    const data = await sendForgotPasswordOtpService(req.body);
    return successResponse(res, data.message);
  } catch (err) {
    if (err.status) return errorResponse(res, err.message, null, err.status);
    return serverErrorResponse(res, err);
  }
}

// POST /auth/forgot-password/submit-otp
export async function submitOtp(req, res) {
  if (!handleValidation(req, res)) return;
  try {
    const data = await submitOtpService(req.body);
    return successResponse(res, "OTP verified successfully.", data);
  } catch (err) {
    if (err.status) return errorResponse(res, err.message, null, err.status);
    return serverErrorResponse(res, err);
  }
}

// POST /auth/forgot-password/reset-password
export async function resetPassword(req, res) {
  if (!handleValidation(req, res)) return;
  try {
    const data = await resetPasswordService(req.body);
    return successResponse(res, data.message);
  } catch (err) {
    if (err.status) return errorResponse(res, err.message, null, err.status);
    return serverErrorResponse(res, err);
  }
}
