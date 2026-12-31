import { and, eq, ilike } from "drizzle-orm";
import jwt from "jsonwebtoken";
import { db } from "../../db/index.js";
import {
  capsules,
  capsule_users,
  capsule_contents,
  capsule_content_images,
} from "../../db/schema/index.js";
import {
  canAccessCapsuleImage,
  verifyLocalCapsuleImageSignature,
} from "./mediaAccess.js";

function extractAuthorizedUserId(req, fileName) {
  const authHeader = req.headers?.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.split(" ")[1];
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const jwtUserId = Number(decoded?.id);
      if (Number.isInteger(jwtUserId) && jwtUserId > 0) {
        return jwtUserId;
      }
    } catch {
      return null;
    }
  }

  return verifyLocalCapsuleImageSignature({
    fileName,
    uid: req.query?.uid,
    exp: req.query?.exp,
    sig: req.query?.sig,
  });
}

export async function capsuleUploadAccessMiddleware(req, res, next) {
  const fileName = req.originalUrl.split("?")[0].split("/").pop();
  if (!fileName) return res.sendStatus(404);

  const userId = extractAuthorizedUserId(req, fileName);
  if (!userId) {
    return res.sendStatus(401);
  }

  const [image] = await db
    .select({
      capsule_id: capsules.id,
      created_by: capsules.created_by,
      capsule_type: capsules.capsule_type,
      date_open: capsules.date_open,
      is_draft: capsules.is_draft,
    })
    .from(capsule_content_images)
    .innerJoin(
      capsule_contents,
      eq(capsule_content_images.capsule_content_id, capsule_contents.id)
    )
    .innerJoin(capsules, eq(capsule_contents.capsule_id, capsules.id))
    .where(
      ilike(
        capsule_content_images.img_url,
        `%/uploads/capsules/${fileName}`
      )
    )
    .limit(1);

  if (!image) {
    return res.sendStatus(404);
  }

  const isOwner = Number(image.created_by) === Number(userId);
  let isMember = isOwner;
  if (!isOwner && !image.is_draft && image.capsule_type === "group") {
    const [membership] = await db
      .select({ id: capsule_users.id })
      .from(capsule_users)
      .where(
        and(
          eq(capsule_users.capsule_id, image.capsule_id),
          eq(capsule_users.user_id, userId)
        )
      )
      .limit(1);
    isMember = Boolean(membership);
  }

  if (!canAccessCapsuleImage(image, userId, isMember)) {
    return res.sendStatus(404);
  }

  res.set("Cache-Control", "private, no-store");
  return next();
}
