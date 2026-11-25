import { Router } from "express";
import {
  register,
  login,
  loginGoogle,
  forgotPasswordEmail,
  submitOtp,
  resetPassword,
} from "./controller.js";
import {
  registerValidator,
  loginValidator,
  loginGoogleValidator,
  forgotPasswordEmailValidator,
  submitOtpValidator,
  resetPasswordValidator,
} from "./validator.js";

const router = Router();

router.post("/register", registerValidator, register);
router.post("/login", loginValidator, login);
router.post("/login-google", loginGoogleValidator, loginGoogle);
router.post("/forgot-password/email", forgotPasswordEmailValidator, forgotPasswordEmail);
router.post("/forgot-password/submit-otp", submitOtpValidator, submitOtp);
router.post("/forgot-password/reset-password", resetPasswordValidator, resetPassword);

export default router;
