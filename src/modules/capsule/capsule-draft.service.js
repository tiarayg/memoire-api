import { eq, and, desc, sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { v4 as uuidv4 } from "uuid";
import { db } from "../../db/index.js";
import { capsules, capsule_users, capsule_contents, capsule_content_images, emoticons } from "../../db/schema/index.js";
import { deleteManyFromS3, uploadManyToS3 } from "../../utils/s3helper.js";
import { signCapsuleContentsImages } from "./mediaAccess.js";
function validateCapsuleType(value) {
  if (!["personal", "group"].includes(value)) {
    throw { status: 400, message: "Invalid capsule type." };
  }
}

async function findOwnedDraft(userId, capsuleId, executor = db) {
  const [capsule] = await executor
    .select()
    .from(capsules)
    .where(
      and(
        eq(capsules.id, Number(capsuleId)),
        eq(capsules.created_by, Number(userId)),
        eq(capsules.is_draft, true)
      )
    )
    .limit(1);

  if (!capsule) {
    throw { status: 404, message: "Draft capsule not found." };
  }
  return capsule;
}

async function saveDraftImages(tx, capsule, userId, body, uploadedImages) {
  const [existingContent] = await tx
    .select({ id: capsule_contents.id })
    .from(capsule_contents)
    .where(eq(capsule_contents.capsule_id, capsule.id))
    .limit(1);

  if (!existingContent && uploadedImages.length === 0) return;

  const emoticonId = Number(body.emoticon_id);
  if (uploadedImages.length > 0) {
    const [emoticon] = await tx
      .select({ id: emoticons.id })
      .from(emoticons)
      .where(eq(emoticons.id, emoticonId))
      .limit(1);
    if (!emoticon) {
      throw { status: 404, message: "Emoticon not found." };
    }
  }

  let content = existingContent;
  if (!content) {
    [content] = await tx
      .insert(capsule_contents)
      .values({
        capsule_id: capsule.id,
        user_id: userId,
        emoticon_id: emoticonId,
        title: capsule.name || "",
        content: capsule.description || "",
      })
      .returning({ id: capsule_contents.id });
  } else {
    const updates = {
      title: body.name?.trim() ?? capsule.name,
      content: body.description?.trim() ?? capsule.description ?? "",
    };
    if (uploadedImages.length > 0) updates.emoticon_id = emoticonId;
    await tx
      .update(capsule_contents)
      .set(updates)
      .where(eq(capsule_contents.id, content.id));
  }

  if (uploadedImages.length > 0) {
    await tx.insert(capsule_content_images).values(
      uploadedImages.map((img_url) => ({
        capsule_content_id: content.id,
        img_url,
      }))
    );
  }
}

export async function listCapsuleDraftsService(userId) {
  return db
    .select({
      id: capsules.id,
      capsule_type: capsules.capsule_type,
      name: capsules.name,
      description: capsules.description,
      created_at: capsules.created_at,
      date_open: capsules.date_open,
    })
    .from(capsules)
    .where(
      and(
        eq(capsules.created_by, Number(userId)),
        eq(capsules.is_draft, true)
      )
    )
    .orderBy(desc(capsules.id));
}

export async function getCapsuleDraftService(userId, capsuleId) {
  const capsule = await findOwnedDraft(userId, capsuleId);
  const contents = await db
    .select({
      id: capsule_contents.id,
      title: capsule_contents.title,
      content: capsule_contents.content,
      emoticon: {
        id: emoticons.id,
        name: emoticons.name,
      },
      images: sql`COALESCE(
        (
          SELECT json_agg(json_build_object('id', img.id, 'img_url', img.img_url))
          FROM ${capsule_content_images} img
          WHERE img.capsule_content_id = ${capsule_contents.id}
        ),
        '[]'::json
      )`,
    })
    .from(capsule_contents)
    .leftJoin(emoticons, eq(capsule_contents.emoticon_id, emoticons.id))
    .where(eq(capsule_contents.capsule_id, capsule.id))
    .orderBy(capsule_contents.id);

  const signedContents = await signCapsuleContentsImages(contents, userId);

  return {
    capsule: {
      id: capsule.id,
      capsule_type: capsule.capsule_type,
      name: capsule.name,
      description: capsule.description,
      created_at: capsule.created_at,
      date_open: capsule.date_open,
    },
    contents: signedContents,
  };
}

export async function createCapsuleDraftService(userId, body, files = []) {
  const capsuleType = body.capsule_type;
  validateCapsuleType(capsuleType);
  const name = String(body.name || "").trim();
  const description = String(body.description || "").trim();
  const dateOpen = body.date_open ? new Date(body.date_open) : null;
  if (dateOpen && Number.isNaN(dateOpen.getTime())) {
    throw { status: 400, message: "date_open must be a valid ISO8601 datetime." };
  }
  if (files.length > 0 && !description) {
    throw { status: 400, message: "description is required when adding images." };
  }
  if (files.length > 0) {
    const [emoticon] = await db
      .select({ id: emoticons.id })
      .from(emoticons)
      .where(eq(emoticons.id, Number(body.emoticon_id)))
      .limit(1);
    if (!emoticon) throw { status: 404, message: "Emoticon not found." };
  }

  const uploadedImages =
    files.length > 0 ? await uploadManyToS3(files, "capsules") : [];
  try {
    const uniqueId = `CAPS-${uuidv4().replace(/-/g, "").substring(0, 8).toUpperCase()}`;
    const [capsule] = await db.transaction(async (tx) => {
      const [createdCapsule] = await tx
        .insert(capsules)
        .values({
          unique_id: uniqueId,
          password: await bcrypt.hash(uuidv4(), 10),
          created_by: userId,
          name,
          description: description || null,
          capsule_type: capsuleType,
          created_at: new Date(),
          date_open: dateOpen,
          is_open: false,
          is_draft: true,
        })
        .returning();

      await tx.insert(capsule_users).values({
        capsule_id: createdCapsule.id,
        user_id: userId,
        secret_key: await bcrypt.hash(uuidv4(), 10),
      });
      await saveDraftImages(tx, createdCapsule, userId, body, uploadedImages);
      return [createdCapsule];
    });
    return { id: capsule.id, capsule_type: capsule.capsule_type };
  } catch (err) {
    if (uploadedImages.length > 0) {
      try {
        await deleteManyFromS3(uploadedImages);
      } catch (cleanupError) {
        console.error("[Capsule Draft Upload Cleanup Warning]", cleanupError);
      }
    }
    throw err;
  }
}

export async function updateCapsuleDraftService(
  userId,
  capsuleId,
  body,
  files = []
) {
  await findOwnedDraft(userId, capsuleId);
  const uploadedImages =
    files.length > 0 ? await uploadManyToS3(files, "capsules") : [];

  try {
    await db.transaction(async (tx) => {
      const [lockedDraft] = await tx
        .select()
        .from(capsules)
        .where(
          and(
            eq(capsules.id, Number(capsuleId)),
            eq(capsules.created_by, Number(userId)),
            eq(capsules.is_draft, true)
          )
        )
        .for("update")
        .limit(1);
      if (!lockedDraft) {
        throw { status: 409, message: "This capsule is no longer a draft." };
      }

      const dateOpen =
        body.date_open === undefined
          ? lockedDraft.date_open
          : body.date_open === ""
            ? null
            : new Date(body.date_open);
      if (dateOpen && Number.isNaN(dateOpen.getTime())) {
        throw { status: 400, message: "date_open must be a valid ISO8601 datetime." };
      }

      if (uploadedImages.length > 0 || body.description !== undefined) {
        const [existing] = await tx
          .select({ count: sql`count(*)`.mapWith(Number) })
          .from(capsule_content_images)
          .innerJoin(
            capsule_contents,
            eq(capsule_content_images.capsule_content_id, capsule_contents.id)
          )
          .where(eq(capsule_contents.capsule_id, lockedDraft.id));
        const totalImageCount = (existing?.count || 0) + uploadedImages.length;
        if (totalImageCount > 5) {
          throw { status: 400, message: "A capsule can have at most 5 images." };
        }
        if (
          totalImageCount > 0 &&
          !String(
            body.description === undefined
              ? lockedDraft.description || ""
              : body.description || ""
          ).trim()
        ) {
          throw {
            status: 400,
            message: "description is required when adding images.",
          };
        }
      }

      const updatedCapsule = {
        ...lockedDraft,
        name: body.name === undefined ? lockedDraft.name : String(body.name).trim(),
        description:
          body.description === undefined
            ? lockedDraft.description
            : String(body.description).trim() || null,
      };
      await tx
        .update(capsules)
        .set({
          name: updatedCapsule.name,
          description: updatedCapsule.description,
          date_open: dateOpen,
        })
        .where(eq(capsules.id, lockedDraft.id));

      await saveDraftImages(tx, updatedCapsule, userId, body, uploadedImages);
    });
  } catch (err) {
    if (uploadedImages.length > 0) {
      try {
        await deleteManyFromS3(uploadedImages);
      } catch (cleanupError) {
        console.error("[Capsule Draft Upload Cleanup Warning]", cleanupError);
      }
    }
    throw err;
  }
  return getCapsuleDraftService(userId, capsuleId);
}

export async function sealCapsuleDraftService(
  userId,
  capsuleId,
  body,
  files = []
) {
  const draft = await findOwnedDraft(userId, capsuleId);
  const name = String(body.name || "").trim();
  const dateOpen = new Date(body.date_open);
  if (!name) throw { status: 400, message: "name is required." };
  if (Number.isNaN(dateOpen.getTime())) {
    throw { status: 400, message: "date_open must be a valid ISO8601 datetime." };
  }
  if (dateOpen.getTime() <= Date.now()) {
    throw { status: 400, message: "date_open must be in the future." };
  }
  if (
    draft.capsule_type === "group" &&
    String(body.password || "").trim().length < 4
  ) {
    throw { status: 400, message: "Capsule password must be at least 4 characters." };
  }
  if (
    draft.capsule_type === "group" &&
    !String(body.capsule_user_secret_key || "").trim()
  ) {
    throw { status: 400, message: "Capsule secret key is required." };
  }
  if (files.length > 0 && !String(body.description || "").trim()) {
    throw { status: 400, message: "description is required when adding images." };
  }
  if (files.length > 0 && !body.emoticon_id) {
    throw { status: 400, message: "emoticon_id is required when adding images." };
  }

  const uploadedImages =
    files.length > 0 ? await uploadManyToS3(files, "capsules") : [];

  try {
    const hashedPassword =
      draft.capsule_type === "group"
        ? await bcrypt.hash(String(body.password).trim(), 10)
        : await bcrypt.hash(uuidv4(), 10);
    const secretKey =
      draft.capsule_type === "group"
        ? String(body.capsule_user_secret_key).trim()
        : uuidv4();
    const hashedSecretKey = await bcrypt.hash(secretKey, 10);

    await db.transaction(async (tx) => {
      const [lockedDraft] = await tx
        .select()
        .from(capsules)
        .where(
          and(
            eq(capsules.id, Number(capsuleId)),
            eq(capsules.created_by, Number(userId)),
            eq(capsules.is_draft, true)
          )
        )
        .for("update")
        .limit(1);
      if (!lockedDraft) {
        throw { status: 409, message: "This capsule is no longer a draft." };
      }

      if (
        lockedDraft.capsule_type === "group" &&
        String(body.password || "").trim().length < 4
      ) {
        throw {
          status: 400,
          message: "Capsule password must be at least 4 characters.",
        };
      }
      if (
        lockedDraft.capsule_type === "group" &&
        !String(body.capsule_user_secret_key || "").trim()
      ) {
        throw { status: 400, message: "Capsule secret key is required." };
      }

      const description =
        body.description === undefined
          ? lockedDraft.description
          : String(body.description || "").trim() || null;

      if (uploadedImages.length > 0 || body.description !== undefined) {
        const [existing] = await tx
          .select({ count: sql`count(*)`.mapWith(Number) })
          .from(capsule_content_images)
          .innerJoin(
            capsule_contents,
            eq(capsule_content_images.capsule_content_id, capsule_contents.id)
          )
          .where(eq(capsule_contents.capsule_id, lockedDraft.id));
        const totalImageCount = (existing?.count || 0) + uploadedImages.length;
        if (totalImageCount > 5) {
          throw { status: 400, message: "A capsule can have at most 5 images." };
        }
        if (totalImageCount > 0 && !String(description || "").trim()) {
          throw {
            status: 400,
            message: "description is required when adding images.",
          };
        }
      }

      const updatedCapsule = {
        ...lockedDraft,
        name,
        description,
      };
      await saveDraftImages(tx, updatedCapsule, userId, body, uploadedImages);

      await tx
        .update(capsules)
        .set({
          name,
          description,
          date_open: dateOpen,
          password: hashedPassword,
          is_draft: false,
        })
        .where(eq(capsules.id, lockedDraft.id));
      await tx
        .update(capsule_users)
        .set({ secret_key: hashedSecretKey })
        .where(
          and(
            eq(capsule_users.capsule_id, lockedDraft.id),
            eq(capsule_users.user_id, Number(userId))
          )
        );
    });
  } catch (err) {
    if (uploadedImages.length > 0) {
      try {
        await deleteManyFromS3(uploadedImages);
      } catch (cleanupError) {
        console.error("[Capsule Seal Upload Cleanup Warning]", cleanupError);
      }
    }
    throw err;
  }

  return {
    id: Number(capsuleId),
    capsule_type: draft.capsule_type,
    is_draft: false,
  };
}
