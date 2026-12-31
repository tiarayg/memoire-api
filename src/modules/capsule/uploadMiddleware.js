import { ilike, eq } from "drizzle-orm";
import { db } from "../../db/index.js";
import {
  capsules,
  capsule_contents,
  capsule_content_images,
} from "../../db/schema/index.js";

export async function capsuleUploadAccessMiddleware(req, res, next) {
  const fileName = req.originalUrl.split("?")[0].split("/").pop();
  if (!fileName) return res.sendStatus(404);

  const [image] = await db
    .select({
      date_open: capsules.date_open,
      capsule_type: capsules.capsule_type,
      is_open: capsules.is_open,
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

  const openingTime = image ? new Date(image.date_open).getTime() : NaN;
  const dateReached = Number.isFinite(openingTime) && Date.now() >= openingTime;
  const isUnlocked =
    dateReached &&
    image &&
    (image.capsule_type === "personal" || image.is_open);
  if (!isUnlocked) {
    return res.sendStatus(404);
  }

  return next();
}
