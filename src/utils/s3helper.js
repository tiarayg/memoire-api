import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { v4 as uuidv4 } from "uuid";
import path from "path";
import fs from "fs/promises";

const UPLOADS_ROOT = path.resolve("uploads");

export function isS3Configured() {
  const { AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_S3_BUCKET } =
    process.env;
  if (!AWS_REGION || !AWS_ACCESS_KEY_ID || !AWS_SECRET_ACCESS_KEY || !AWS_S3_BUCKET) {
    return false;
  }
  if (
    AWS_ACCESS_KEY_ID.startsWith("your_") ||
    AWS_SECRET_ACCESS_KEY.startsWith("your_") ||
    AWS_S3_BUCKET.startsWith("your_")
  ) {
    return false;
  }
  return true;
}

let s3Client = null;
function getS3Client() {
  if (!s3Client) {
    s3Client = new S3Client({
      region: process.env.AWS_REGION,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
      },
    });
  }
  return s3Client;
}

function getLocalBaseUrl() {
  const port = process.env.PORT || 3000;
  return (process.env.APP_URL || `http://localhost:${port}`).replace(/\/$/, "");
}

function sanitizeFolder(folder) {
  return String(folder || "uploads").replace(/[^a-zA-Z0-9_-]/g, "") || "uploads";
}

function extractLocalUploadRelativePath(urlOrKey) {
  if (!urlOrKey) return null;
  let pathname = urlOrKey;

  if (urlOrKey.startsWith("http://") || urlOrKey.startsWith("https://")) {
    try {
      pathname = new URL(urlOrKey).pathname;
    } catch {
      return null;
    }
  }

  if (pathname.startsWith("/uploads/")) {
    return pathname.slice("/uploads/".length);
  }
  if (pathname.startsWith("uploads/")) {
    return pathname.slice("uploads/".length);
  }
  return null;
}

function extractS3Key(urlOrKey) {
  if (!urlOrKey || typeof urlOrKey !== "string") return null;
  if (urlOrKey.startsWith("https://") || urlOrKey.startsWith("http://")) {
    try {
      return new URL(urlOrKey).pathname.replace(/^\/+/, "");
    } catch {
      return null;
    }
  }
  return urlOrKey.replace(/^\/+/, "");
}

/**
 * Generate a short-lived presigned GET URL for a private S3 object.
 * Requires @aws-sdk/s3-request-presigner when AWS S3 credentials are enabled.
 */
export async function getPresignedS3GetUrl(urlOrKey, expiresInSeconds = 300) {
  if (!urlOrKey || !isS3Configured()) return urlOrKey;
  const key = extractS3Key(urlOrKey);
  if (!key) return urlOrKey;

  let getSignedUrl;
  try {
    ({ getSignedUrl } = await import("@aws-sdk/s3-request-presigner"));
  } catch {
    console.warn(
      "[S3 Presign] Install @aws-sdk/s3-request-presigner to generate presigned URLs for private S3 capsule images."
    );
    return urlOrKey;
  }

  const command = new GetObjectCommand({
    Bucket: process.env.AWS_S3_BUCKET,
    Key: key,
  });

  const ttl =
    Number.isFinite(expiresInSeconds) && expiresInSeconds > 0
      ? Math.floor(expiresInSeconds)
      : 300;
  return getSignedUrl(getS3Client(), command, { expiresIn: ttl });
}

/**
 * Upload a single file buffer to S3 (keep bucket private with Block Public Access enabled),
 * or save locally under /uploads when S3 credentials are not configured.
 * @param {Express.Multer.File} file  - Multer file object
 * @param {string} folder             - Destination folder inside the bucket / uploads dir (e.g. "capsules")
 * @returns {Promise<string>}         - Storage URL of the uploaded file
 */
export async function uploadToS3(file, folder = "uploads") {
  const safeFolder = sanitizeFolder(folder);
  const ext = path.extname(file.originalname || "").replace(/[^a-zA-Z0-9.]/g, "");
  const filename = `${uuidv4()}${ext}`;
  const key = `${safeFolder}/${filename}`;

  if (isS3Configured()) {
    const bucket = process.env.AWS_S3_BUCKET;
    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: file.buffer,
      ContentType: file.mimetype,
    });

    await getS3Client().send(command);

    return `https://${bucket}.s3.${process.env.AWS_REGION}.amazonaws.com/${key}`;
  }

  // Fallback: local disk storage in ./uploads/<folder>/<filename>
  const targetDir = path.join(UPLOADS_ROOT, safeFolder);
  await fs.mkdir(targetDir, { recursive: true });
  await fs.writeFile(path.join(targetDir, filename), file.buffer);

  return `${getLocalBaseUrl()}/uploads/${key}`;
}

/**
 * Upload multiple files in parallel (S3 or local fallback).
 * @param {Express.Multer.File[]} files - Array of Multer file objects
 * @param {string} folder               - Destination folder
 * @returns {Promise<string[]>}         - Array of public URLs
 */
export async function uploadManyToS3(files, folder = "uploads") {
  return Promise.all(files.map((file) => uploadToS3(file, folder)));
}

/**
 * Delete a file from local storage or S3 by its full URL or key.
 * @param {string} urlOrKey - Full URL or object key (e.g. "uploads/abc.jpg")
 * @returns {Promise<void>}
 */
export async function deleteFromS3(urlOrKey) {
  if (!urlOrKey) return;

  const localRelPath = extractLocalUploadRelativePath(urlOrKey);
  if (localRelPath) {
    const resolvedPath = path.resolve(UPLOADS_ROOT, localRelPath);
    if (!resolvedPath.startsWith(UPLOADS_ROOT + path.sep)) {
      return;
    }
    try {
      await fs.unlink(resolvedPath);
    } catch (err) {
      if (err.code !== "ENOENT") throw err;
    }
    return;
  }

  if (!isS3Configured()) return;

  let key = urlOrKey;
  if (urlOrKey.startsWith("https://")) {
    const url = new URL(urlOrKey);
    key = url.pathname.slice(1); // remove leading "/"
  }

  const command = new DeleteObjectCommand({
    Bucket: process.env.AWS_S3_BUCKET,
    Key: key,
  });

  await getS3Client().send(command);
}

/**
 * Delete multiple files in parallel (local or S3).
 * @param {string[]} urlsOrKeys - Array of URLs or keys
 * @returns {Promise<void>}
 */
export async function deleteManyFromS3(urlsOrKeys) {
  await Promise.all(urlsOrKeys.map((u) => deleteFromS3(u)));
}
