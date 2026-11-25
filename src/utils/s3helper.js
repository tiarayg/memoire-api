import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { v4 as uuidv4 } from "uuid";
import path from "path";

const s3 = new S3Client({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});

const BUCKET = process.env.AWS_S3_BUCKET;

/**
 * Upload a single file buffer to S3.
 * @param {Express.Multer.File} file  - Multer file object
 * @param {string} folder             - Destination folder inside the bucket (e.g. "capsules")
 * @returns {Promise<string>}         - Public URL of the uploaded file
 */
export async function uploadToS3(file, folder = "uploads") {
  const ext = path.extname(file.originalname);
  const key = `${folder}/${uuidv4()}${ext}`;

  const command = new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    Body: file.buffer,
    ContentType: file.mimetype,
  });

  await s3.send(command);

  return `https://${BUCKET}.s3.${process.env.AWS_REGION}.amazonaws.com/${key}`;
}

/**
 * Upload multiple files to S3 in parallel.
 * @param {Express.Multer.File[]} files - Array of Multer file objects
 * @param {string} folder               - Destination folder inside the bucket
 * @returns {Promise<string[]>}         - Array of public URLs
 */
export async function uploadManyToS3(files, folder = "uploads") {
  return Promise.all(files.map((file) => uploadToS3(file, folder)));
}

/**
 * Delete a file from S3 by its full URL or key.
 * @param {string} urlOrKey - Full S3 URL or object key (e.g. "uploads/abc.jpg")
 * @returns {Promise<void>}
 */
export async function deleteFromS3(urlOrKey) {
  let key = urlOrKey;

  // Extract key from full URL if needed
  if (urlOrKey.startsWith("https://")) {
    const url = new URL(urlOrKey);
    key = url.pathname.slice(1); // remove leading "/"
  }

  const command = new DeleteObjectCommand({
    Bucket: BUCKET,
    Key: key,
  });

  await s3.send(command);
}

/**
 * Delete multiple files from S3 in parallel.
 * @param {string[]} urlsOrKeys - Array of S3 URLs or keys
 * @returns {Promise<void>}
 */
export async function deleteManyFromS3(urlsOrKeys) {
  await Promise.all(urlsOrKeys.map((u) => deleteFromS3(u)));
}
