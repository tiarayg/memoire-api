import crypto from "node:crypto";
import path from "node:path";
import { isCapsuleOpenAt } from "./lifecycle.js";
import { getPresignedS3GetUrl, isS3Configured } from "../../utils/s3helper.js";

const DEFAULT_MEDIA_TTL_SECONDS = Number(
  process.env.CAPSULE_MEDIA_URL_TTL_SECONDS || 300
);

function getMediaSigningSecret(overrideSecret) {
  return (
    overrideSecret ||
    process.env.CAPSULE_MEDIA_SECRET ||
    process.env.JWT_SECRET ||
    ""
  );
}

function createSignaturePayload(fileName, userId, exp) {
  return `${fileName}:${userId}:${exp}`;
}

function computeHmac(payload, secret) {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

function extractCapsuleFileName(urlOrPath) {
  if (!urlOrPath || typeof urlOrPath !== "string") return null;
  let pathname = urlOrPath;
  if (urlOrPath.startsWith("http://") || urlOrPath.startsWith("https://")) {
    try {
      pathname = new URL(urlOrPath).pathname;
    } catch {
      return null;
    }
  }
  const cleanPath = pathname.split("?")[0];
  if (!cleanPath.includes("/uploads/capsules/")) return null;
  const fileName = path.posix.basename(cleanPath);
  if (!fileName || fileName === "." || fileName === "..") return null;
  return fileName;
}

/**
 * Pure authorization rule for capsule media files.
 */
export function canAccessCapsuleImage(
  capsule,
  userId,
  isMember = false,
  now = new Date()
) {
  const requesterId = Number(userId);
  if (!capsule || !Number.isInteger(requesterId) || requesterId < 1) {
    return false;
  }

  const isOwner = Number(capsule.created_by) === requesterId;
  if (capsule.is_draft) {
    return isOwner;
  }

  if (!isCapsuleOpenAt(capsule, now)) {
    return false;
  }

  if (capsule.capsule_type === "personal") {
    return isOwner;
  }

  return isOwner || Boolean(isMember);
}

/**
 * Sign a local /uploads/capsules/<file> URL with an expiring HMAC tied to the viewer's userId.
 */
export function signLocalCapsuleImageUrl(
  imgUrl,
  userId,
  { expiresInSeconds = DEFAULT_MEDIA_TTL_SECONDS, secret, now = new Date() } = {}
) {
  const fileName = extractCapsuleFileName(imgUrl);
  const signingSecret = getMediaSigningSecret(secret);
  const viewerId = Number(userId);
  if (
    !fileName ||
    !signingSecret ||
    !Number.isInteger(viewerId) ||
    viewerId < 1
  ) {
    return imgUrl;
  }

  const ttl =
    Number.isFinite(expiresInSeconds) && expiresInSeconds > 0
      ? Math.floor(expiresInSeconds)
      : 300;
  const exp = Math.floor(now.getTime() / 1000) + ttl;
  const sig = computeHmac(createSignaturePayload(fileName, viewerId, exp), signingSecret);

  const separator = imgUrl.includes("?") ? "&" : "?";
  return `${imgUrl}${separator}uid=${viewerId}&exp=${exp}&sig=${sig}`;
}

/**
 * Verify query parameters on a signed local capsule image URL.
 * Returns the authorized userId (number) when valid, otherwise null.
 */
export function verifyLocalCapsuleImageSignature({
  fileName,
  uid,
  exp,
  sig,
  secret,
  now = new Date(),
}) {
  const signingSecret = getMediaSigningSecret(secret);
  const viewerId = Number(uid);
  const expiresAt = Number(exp);

  if (
    !fileName ||
    !signingSecret ||
    typeof sig !== "string" ||
    !/^[a-f0-9]{64}$/i.test(sig) ||
    !Number.isInteger(viewerId) ||
    viewerId < 1 ||
    !Number.isInteger(expiresAt)
  ) {
    return null;
  }

  const currentUnix = Math.floor(now.getTime() / 1000);
  if (expiresAt < currentUnix) {
    return null;
  }

  const expectedHex = computeHmac(
    createSignaturePayload(fileName, viewerId, expiresAt),
    signingSecret
  );
  const providedBuf = Buffer.from(sig, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");

  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  return viewerId;
}

/**
 * Return an expiring signed URL for both local capsule uploads and private AWS S3 objects.
 */
export async function resolveCapsuleImageUrl(
  imgUrl,
  userId,
  { expiresInSeconds = DEFAULT_MEDIA_TTL_SECONDS } = {}
) {
  if (!imgUrl) return imgUrl;

  if (extractCapsuleFileName(imgUrl)) {
    return signLocalCapsuleImageUrl(imgUrl, userId, { expiresInSeconds });
  }

  if (isS3Configured()) {
    return getPresignedS3GetUrl(imgUrl, expiresInSeconds);
  }

  return imgUrl;
}

/**
 * Attach signed image URLs to every content item returned to an authorized viewer.
 */
export async function signCapsuleContentsImages(contents, userId) {
  if (!Array.isArray(contents) || contents.length === 0) return contents;

  return Promise.all(
    contents.map(async (content) => {
      if (!Array.isArray(content.images) || content.images.length === 0) {
        return content;
      }
      const signedImages = await Promise.all(
        content.images.map(async (img) => ({
          ...img,
          img_url: await resolveCapsuleImageUrl(img.img_url, userId),
        }))
      );
      return {
        ...content,
        images: signedImages,
      };
    })
  );
}
