import { asyncHandler } from "../../utils/asyncHandler.js";
import { handleValidation } from "../../utils/validate.js";
import { successResponse } from "../../utils/response.js";
import {
  registerService,
  loginService,
  loginGoogleService,
  sendForgotPasswordOtpService,
  submitOtpService,
  resetPasswordService,
} from "./service.js";

// POST /auth/register
export const register = asyncHandler(async (req, res) => {
  if (!handleValidation(req, res)) return;
  const data = await registerService(req.body);
  return successResponse(res, "Registration successful.", data, 201);
});

// POST /auth/login
export const login = asyncHandler(async (req, res) => {
  if (!handleValidation(req, res)) return;
  const data = await loginService(req.body);
  return successResponse(res, "Login successful.", data);
});

// POST /auth/login-google
export const loginGoogle = asyncHandler(async (req, res) => {
  if (!handleValidation(req, res)) return;
  const data = await loginGoogleService(req.body);
  return successResponse(res, "Google login successful.", data);
});

// POST /auth/forgot-password/email
export const forgotPasswordEmail = asyncHandler(async (req, res) => {
  if (!handleValidation(req, res)) return;
  const data = await sendForgotPasswordOtpService(req.body);
  return successResponse(res, data.message);
});

// POST /auth/forgot-password/submit-otp
export const submitOtp = asyncHandler(async (req, res) => {
  if (!handleValidation(req, res)) return;
  const data = await submitOtpService(req.body);
  return successResponse(res, "OTP verified successfully.", data);
});

// POST /auth/forgot-password/reset-password
export const resetPassword = asyncHandler(async (req, res) => {
  if (!handleValidation(req, res)) return;
  const data = await resetPasswordService(req.body);
  return successResponse(res, data.message);
});
