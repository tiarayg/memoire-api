import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { OAuth2Client } from "google-auth-library";
import nodemailer from "nodemailer";
import { eq, and, gt, sql } from "drizzle-orm";
import { db } from "../../db/index.js";
import { users, email_otps } from "../../db/schema/index.js";

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

// ─── Helpers ──────────────────────────────────────────────────────────────────

function generateToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, is_admin: user.is_admin },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
  );
}

function generateOtp() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

function otpExpiresAt(minutes = 10) {
  return new Date(Date.now() + minutes * 60 * 1000);
}

async function sendOtpEmail(email, otp) {
  const transporter = nodemailer.createTransport({
    host: process.env.MAIL_HOST,
    port: Number(process.env.MAIL_PORT) || 587,
    secure: false,
    auth: {
      user: process.env.MAIL_USER,
      pass: process.env.MAIL_PASS,
    },
  });

  await transporter.sendMail({
    from: `"Memoire" <${process.env.MAIL_FROM || process.env.MAIL_USER}>`,
    to: email,
    subject: "Your Memoire OTP Code",
    html: `
      <h2>Password Reset OTP</h2>
      <p>Your OTP code is: <strong style="font-size:24px">${otp}</strong></p>
      <p>This code expires in <strong>10 minutes</strong>.</p>
      <p>If you did not request this, please ignore this email.</p>
    `,
  });
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function safeUser(user) {
  const { password, google_id, ...safe } = user;
  return safe;
}

// ─── Register ─────────────────────────────────────────────────────────────────

export async function registerService({ name, email, password }) {
  const normalizedEmail = normalizeEmail(email);

  const existing = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${normalizedEmail}`)
    .limit(1);

  if (existing.length > 0) {
    throw { status: 409, message: "Email already registered." };
  }

  const hashed = await bcrypt.hash(password, 10);

  const [user] = await db
    .insert(users)
    .values({ name: name.trim(), email: normalizedEmail, password: hashed })
    .returning();

  const token = generateToken(user);

  return { user: safeUser(user), token };
}

// ─── Login ────────────────────────────────────────────────────────────────────

export async function loginService({ email, password }) {
  const normalizedEmail = normalizeEmail(email);

  const [user] = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${normalizedEmail}`)
    .limit(1);

  if (!user) {
    throw { status: 401, message: "Invalid email or password." };
  }

  if (!user.password) {
    throw { status: 401, message: "Account uses Google login. Please use Google sign-in." };
  }

  const match = await bcrypt.compare(password, user.password);
  if (!match) {
    throw { status: 401, message: "Invalid email or password." };
  }

  const token = generateToken(user);

  return { user: safeUser(user), token };
}

// ─── Login Google ─────────────────────────────────────────────────────────────

export async function loginGoogleService({ token }) {
  const ticket = await googleClient.verifyIdToken({
    idToken: token,
    audience: process.env.GOOGLE_CLIENT_ID,
  });

  const payload = ticket.getPayload();
  const { sub: google_id, email, name } = payload;
  const normalizedEmail = normalizeEmail(email);

  // Check by google_id or email
  let [user] = await db
    .select()
    .from(users)
    .where(eq(users.google_id, google_id))
    .limit(1);

  if (!user) {
    // Maybe registered via email → link account
    const [byEmail] = await db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${normalizedEmail}`)
      .limit(1);

    if (byEmail) {
      // Link google_id
      [user] = await db
        .update(users)
        .set({ google_id })
        .where(eq(users.id, byEmail.id))
        .returning();
    } else {
      // New user via Google
      [user] = await db
        .insert(users)
        .values({ name, email: normalizedEmail, google_id })
        .returning();
    }
  }

  const jwtToken = generateToken(user);

  return { user: safeUser(user), token: jwtToken };
}

// ─── Forgot Password: Send OTP ────────────────────────────────────────────────

export async function sendForgotPasswordOtpService({ email }) {
  const normalizedEmail = normalizeEmail(email);

  const [user] = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${normalizedEmail}`)
    .limit(1);

  if (!user) {
    // Don't reveal if email exists
    return { message: "If that email is registered, an OTP has been sent." };
  }

  const otp = generateOtp();
  const expires_at = otpExpiresAt(10);

  // Invalidate old OTPs for this email
  await db.delete(email_otps).where(sql`lower(${email_otps.email}) = ${normalizedEmail}`);

  await db.insert(email_otps).values({ email: normalizedEmail, otp, expires_at });

  await sendOtpEmail(normalizedEmail, otp);

  return { message: "OTP has been sent to your email." };
}

// ─── Forgot Password: Submit OTP ──────────────────────────────────────────────

export async function submitOtpService({ email, otp }) {
  const now = new Date();
  const normalizedEmail = normalizeEmail(email);

  const [record] = await db
    .select()
    .from(email_otps)
    .where(
      and(
        sql`lower(${email_otps.email}) = ${normalizedEmail}`,
        eq(email_otps.otp, otp),
        eq(email_otps.is_verified, false),
        gt(email_otps.expires_at, now)
      )
    )
    .limit(1);

  if (!record) {
    throw { status: 400, message: "Invalid or expired OTP." };
  }

  // Generate a short-lived reset token
  const reset_token = jwt.sign({ email: normalizedEmail }, process.env.JWT_SECRET, {
    expiresIn: "15m",
  });

  await db
    .update(email_otps)
    .set({ is_verified: true, reset_token })
    .where(eq(email_otps.id, record.id));

  return { reset_token };
}

// ─── Forgot Password: Reset Password ─────────────────────────────────────────

export async function resetPasswordService({ reset_token, new_password }) {
  let decoded;
  try {
    decoded = jwt.verify(reset_token, process.env.JWT_SECRET);
  } catch {
    throw { status: 400, message: "Reset token is invalid or has expired." };
  }

  const [record] = await db
    .select()
    .from(email_otps)
    .where(
      and(
        eq(email_otps.email, decoded.email),
        eq(email_otps.reset_token, reset_token),
        eq(email_otps.is_verified, true)
      )
    )
    .limit(1);

  if (!record) {
    throw { status: 400, message: "Reset token not found or already used." };
  }

  const hashed = await bcrypt.hash(new_password, 10);

  await db
    .update(users)
    .set({ password: hashed })
    .where(sql`lower(${users.email}) = ${normalizeEmail(decoded.email)}`);

  // Invalidate the OTP record
  await db.delete(email_otps).where(eq(email_otps.id, record.id));

  return { message: "Password has been reset successfully." };
}
