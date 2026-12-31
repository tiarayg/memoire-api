import {
  eq,
  and,
  or,
  ilike,
  desc,
  inArray,
  lte,
  sql,
} from "drizzle-orm";
import bcrypt from "bcryptjs";
import { v4 as uuidv4 } from "uuid";
import { db } from "../../db/index.js";
import {
  capsules,
  capsule_users,
  capsule_contents,
  capsule_content_images,
  emoticons,
  users,
} from "../../db/schema/index.js";
import { parsePagination, paginatedData } from "../../utils/pagination.js";
import { deleteManyFromS3, uploadManyToS3 } from "../../utils/s3helper.js";
import { canJoinCapsule, isCapsuleOpenAt } from "./lifecycle.js";
import { signCapsuleContentsImages } from "./mediaAccess.js";

// ─── 1. GET /capsules (List capsules owned/joined by user, with optional ?search=) ──
export async function listMyCapsulesService(userId, query) {
  const { page, limit, offset } = parsePagination(query, 10);
  const search = query.search?.trim() || "";
  const capsuleType = query.capsule_type;
  const requestTime = new Date();

  if (
    capsuleType !== undefined &&
    !["personal", "group"].includes(capsuleType)
  ) {
    throw {
      status: 400,
      message: "capsule_type must be personal or group.",
    };
  }

  const memberCondition = and(
    eq(capsule_users.user_id, userId),
    eq(capsules.is_draft, false),
    or(
      eq(capsules.capsule_type, "group"),
      eq(capsules.created_by, userId)
    ),
    capsuleType ? eq(capsules.capsule_type, capsuleType) : undefined
  );
  const whereCondition = search
    ? and(
        memberCondition,
        or(
          ilike(capsules.unique_id, `%${search}%`),
          and(
            lte(capsules.date_open, requestTime),
            or(
              ilike(capsules.name, `%${search}%`),
              ilike(capsules.description, `%${search}%`)
            )
          )
        )
      )
    : memberCondition;

  const [countResult, items] = await Promise.all([
    db
      .select({ count: sql`count(*)`.mapWith(Number) })
      .from(capsule_users)
      .innerJoin(capsules, eq(capsule_users.capsule_id, capsules.id))
      .where(whereCondition),
    db
      .select({
        capsule_user_id: capsule_users.id,
        capsule: {
          id: capsules.id,
          unique_id: capsules.unique_id,
          capsule_type: capsules.capsule_type,
          name: capsules.name,
          description: capsules.description,
          created_at: capsules.created_at,
          date_open: capsules.date_open,
          is_open: capsules.is_open,
          created_by: capsules.created_by,
        },
        creator: {
          id: users.id,
          name: users.name,
          email: users.email,
        },
        total_members: sql`(
          SELECT COUNT(*)::int
          FROM ${capsule_users} cu
          WHERE cu.capsule_id = ${capsules.id}
        )`,
      })
      .from(capsule_users)
      .innerJoin(capsules, eq(capsule_users.capsule_id, capsules.id))
      .innerJoin(users, eq(capsules.created_by, users.id))
      .where(whereCondition)
      .orderBy(desc(capsules.id))
      .limit(limit)
      .offset(offset),
  ]);

  const total = countResult[0]?.count ?? 0;
  const safeItems = await Promise.all(
    items.map(async (item) => {
      const isUnlocked = isCapsuleOpenAt(item.capsule, requestTime);
      if (isUnlocked) {
        if (!item.capsule.is_open) {
          await db
            .update(capsules)
            .set({ is_open: true })
            .where(eq(capsules.id, item.capsule.id));
        }
        return {
          ...item,
          capsule: {
            ...item.capsule,
            is_open: true,
            is_unlocked: true,
          },
        };
      }

      const { name, description, created_by, ...publicCapsule } = item.capsule;
      const { creator, ...publicItem } = item;
      return {
        ...publicItem,
        capsule: {
          ...publicCapsule,
          is_open: false,
          is_unlocked: false,
        },
      };
    })
  );
  return paginatedData(safeItems, total, page, limit);
}

// ─── 2. POST /capsules (Create capsule + auto insert to capsule_users) ────────
export async function createCapsuleService(userId, body, files = []) {
  const {
    password,
    name,
    description,
    date_open,
    capsule_user_secret_key,
  } = body;
  const capsuleType = body.capsule_type || "group";

  if (!["personal", "group"].includes(capsuleType)) {
    throw { status: 400, message: "Invalid capsule type." };
  }
  if (capsuleType === "group" && String(password || "").trim().length < 4) {
    throw {
      status: 400,
      message: "Capsule password must be at least 4 characters.",
    };
  }

  const openingDate = new Date(date_open);
  if (Number.isNaN(openingDate.getTime())) {
    throw { status: 400, message: "date_open must be a valid ISO8601 datetime." };
  }
  if (openingDate.getTime() <= Date.now()) {
    throw { status: 400, message: "date_open must be in the future." };
  }

  // Generate unique_id (misal: CAPS-8CHARS)
  const unique_id = `CAPS-${uuidv4().replace(/-/g, "").substring(0, 8).toUpperCase()}`;

  // Hash capsule password
  const capsulePassword =
    capsuleType === "group" ? password.trim() : uuidv4();
  const hashedPassword = await bcrypt.hash(capsulePassword, 10);

  // Hash creator secret key
  const memberSecretKey =
    capsuleType === "group" ? capsule_user_secret_key.trim() : uuidv4();
  const hashedSecretKey = await bcrypt.hash(memberSecretKey, 10);

  let initialEmoticon = null;
  if (files.length > 0) {
    [initialEmoticon] = await db
      .select()
      .from(emoticons)
      .where(eq(emoticons.id, Number(body.emoticon_id)))
      .limit(1);

    if (!initialEmoticon) {
      throw { status: 404, message: "Emoticon not found." };
    }
  }

  const uploadedImages =
    files.length > 0 ? await uploadManyToS3(files, "capsules") : [];

  let created;
  try {
    created = await db.transaction(async (tx) => {
      const [newCapsule] = await tx
        .insert(capsules)
        .values({
          unique_id,
          password: hashedPassword,
          created_by: userId,
          name: name.trim(),
          description: description ? description.trim() : null,
          capsule_type: capsuleType,
          created_at: new Date(),
          date_open: openingDate,
          is_open: false,
        })
        .returning();

      const [newCapsuleUser] = await tx
        .insert(capsule_users)
        .values({
          capsule_id: newCapsule.id,
          user_id: userId,
          secret_key: hashedSecretKey,
        })
        .returning();

      if (uploadedImages.length > 0) {
        const [initialContent] = await tx
          .insert(capsule_contents)
          .values({
            capsule_id: newCapsule.id,
            user_id: userId,
            emoticon_id: initialEmoticon.id,
            title: name.trim(),
            content: description.trim(),
          })
          .returning({ id: capsule_contents.id });

        await tx.insert(capsule_content_images).values(
          uploadedImages.map((img_url) => ({
            capsule_content_id: initialContent.id,
            img_url,
          }))
        );
      }

      return { capsule: newCapsule, membership: newCapsuleUser };
    });
  } catch (err) {
    if (uploadedImages.length > 0) {
      try {
        await deleteManyFromS3(uploadedImages);
      } catch (cleanupError) {
        console.error("[Capsule Upload Cleanup Warning]", cleanupError);
      }
    }
    throw err;
  }

  const { capsule: newCapsule, membership: newCapsuleUser } = created;
  const isUnlocked = isCapsuleOpenAt(newCapsule);

  return {
    id: newCapsule.id,
    unique_id: newCapsule.unique_id,
    capsule_type: newCapsule.capsule_type,
    created_at: newCapsule.created_at,
    date_open: newCapsule.date_open,
    is_open: isUnlocked,
    is_unlocked: isUnlocked,
    capsule_user: {
      id: newCapsuleUser.id,
    },
  };
}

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

// ─── 3. POST /capsules/join (Join capsule via unique_id, password, secret_key) 
export async function joinCapsuleService(userId, body) {
  const { capsule_unique_id, capsule_password, capsule_user_secret_key } = body;

  // Cari capsule berdasarkan unique_id
  const [capsule] = await db
    .select()
    .from(capsules)
    .where(eq(capsules.unique_id, capsule_unique_id.trim()))
    .limit(1);

  if (!capsule) {
    throw { status: 404, message: "Capsule not found." };
  }

  if (capsule.capsule_type !== "group") {
    throw { status: 400, message: "Personal capsules cannot be joined." };
  }
  if (!canJoinCapsule(capsule)) {
    throw { status: 404, message: "Capsule not found." };
  }

  // Verifikasi capsule password
  const isPasswordValid = await bcrypt.compare(capsule_password, capsule.password);
  if (!isPasswordValid) {
    throw { status: 400, message: "Invalid capsule password." };
  }

  const [creatorMembership] = await db
    .select({ secret_key: capsule_users.secret_key })
    .from(capsule_users)
    .where(
      and(
        eq(capsule_users.capsule_id, capsule.id),
        eq(capsule_users.user_id, capsule.created_by)
      )
    )
    .limit(1);
  if (
    !creatorMembership ||
    !(await bcrypt.compare(
      String(capsule_user_secret_key || ""),
      creatorMembership.secret_key
    ))
  ) {
    throw { status: 400, message: "Invalid capsule secret key." };
  }

  // Cek apakah user sudah pernah join
  const [existingUser] = await db
    .select()
    .from(capsule_users)
    .where(
      and(
        eq(capsule_users.capsule_id, capsule.id),
        eq(capsule_users.user_id, userId)
      )
    )
    .limit(1);

  if (existingUser) {
    throw { status: 409, message: "You have already joined this capsule." };
  }

  const hashedSecretKey = await bcrypt.hash(uuidv4(), 10);

  // Daftarkan user ke capsule_users
  const [joined] = await db
    .insert(capsule_users)
    .values({
      capsule_id: capsule.id,
      user_id: userId,
      secret_key: hashedSecretKey,
    })
    .returning();

  const isUnlocked = isCapsuleOpenAt(capsule);
  if (isUnlocked && !capsule.is_open) {
    await db
      .update(capsules)
      .set({ is_open: true })
      .where(eq(capsules.id, capsule.id));
  }
  return {
    message: "Successfully joined the capsule.",
    capsule: {
      id: capsule.id,
      unique_id: capsule.unique_id,
      capsule_type: capsule.capsule_type,
      created_at: capsule.created_at,
      date_open: capsule.date_open,
      is_open: isUnlocked,
      is_unlocked: isUnlocked,
      ...(isUnlocked && {
        name: capsule.name,
        description: capsule.description,
      }),
    },
    capsule_user: {
      id: joined.id,
      is_creator: false,
    },
  };
}

// ─── 4. GET /capsules/:id/contents (View contents after the opening date) ────
export async function getCapsuleContentsService(userId, capsuleId) {
  const cId = Number(capsuleId);

  // Cek apakah capsule ada
  const [capsule] = await db
    .select()
    .from(capsules)
    .where(eq(capsules.id, cId))
    .limit(1);

  if (!capsule) {
    throw { status: 404, message: "Capsule not found." };
  }

  // Cek apakah user adalah anggota kapsul
  const [membership] = await db
    .select()
    .from(capsule_users)
    .where(
      and(
        eq(capsule_users.capsule_id, cId),
        eq(capsule_users.user_id, userId)
      )
    )
    .limit(1);

  if (!membership) {
    throw {
      status: 403,
      message: "Access denied. You are not a member of this capsule.",
    };
  }

  if (capsule.is_draft && Number(capsule.created_by) !== Number(userId)) {
    throw { status: 404, message: "Capsule not found." };
  }

  if (
    capsule.capsule_type === "personal" &&
    Number(capsule.created_by) !== Number(userId)
  ) {
    throw {
      status: 403,
      message: "Access denied. You are not the owner of this personal capsule.",
    };
  }

  const isUnlocked = isCapsuleOpenAt(capsule);
  if (isUnlocked && !capsule.is_open) {
    await db
      .update(capsules)
      .set({ is_open: true })
      .where(eq(capsules.id, cId));
  }
  let contents = [];
  if (isUnlocked) {
    contents = await db
      .select({
        id: capsule_contents.id,
        capsule_id: capsule_contents.capsule_id,
        user_id: capsule_contents.user_id,
        title: capsule_contents.title,
        content: capsule_contents.content,
        author: {
          id: users.id,
          name: users.name,
        },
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
      .leftJoin(users, eq(capsule_contents.user_id, users.id))
      .leftJoin(emoticons, eq(capsule_contents.emoticon_id, emoticons.id))
      .where(eq(capsule_contents.capsule_id, cId))
      .orderBy(capsule_contents.id);
  }

  const safeCapsule = {
    id: capsule.id,
    unique_id: capsule.unique_id,
    capsule_type: capsule.capsule_type,
    created_at: capsule.created_at,
    date_open: capsule.date_open,
    is_open: isUnlocked,
    is_unlocked: isUnlocked,
    ...(isUnlocked && {
      name: capsule.name,
      description: capsule.description,
    }),
  };

  const signedContents = isUnlocked
    ? await signCapsuleContentsImages(contents, userId)
    : [];

  return {
    capsule: safeCapsule,
    membership: {
      id: membership.id,
      is_creator: Number(capsule.created_by) === Number(userId),
    },
    contents: signedContents,
  };
}

export async function deleteCapsuleService(userId, capsuleId) {
  const cId = Number(capsuleId);
  const [capsule] = await db
    .select()
    .from(capsules)
    .where(eq(capsules.id, cId))
    .limit(1);

  if (!capsule) {
    throw { status: 404, message: "Capsule not found." };
  }

  if (Number(capsule.created_by) !== Number(userId)) {
    throw {
      status: 403,
      message: "You can only delete capsules you created.",
    };
  }

  const contents = await db
    .select({ id: capsule_contents.id })
    .from(capsule_contents)
    .where(eq(capsule_contents.capsule_id, cId));
  const contentIds = contents.map((item) => item.id);

  if (contentIds.length > 0) {
    const images = await db
      .select({ img_url: capsule_content_images.img_url })
      .from(capsule_content_images)
      .innerJoin(
        capsule_contents,
        eq(capsule_content_images.capsule_content_id, capsule_contents.id)
      )
      .where(eq(capsule_contents.capsule_id, cId));

    await deleteManyFromS3(images.map((image) => image.img_url));
  }

  await db.transaction(async (tx) => {
    if (contentIds.length > 0) {
      await tx
        .delete(capsule_content_images)
        .where(inArray(capsule_content_images.capsule_content_id, contentIds));
      await tx
        .delete(capsule_contents)
        .where(eq(capsule_contents.capsule_id, cId));
    }

    await tx.delete(capsule_users).where(eq(capsule_users.capsule_id, cId));
    await tx.delete(capsules).where(eq(capsules.id, cId));
  });

  return { id: cId };
}

export async function leaveCapsuleService(userId, capsuleId) {
  const cId = Number(capsuleId);
  const [capsule] = await db
    .select({
      id: capsules.id,
      created_by: capsules.created_by,
      capsule_type: capsules.capsule_type,
    })
    .from(capsules)
    .where(eq(capsules.id, cId))
    .limit(1);

  if (!capsule) {
    throw { status: 404, message: "Capsule not found." };
  }

  if (Number(capsule.created_by) === Number(userId)) {
    throw {
      status: 403,
      message: "The capsule creator cannot leave. Delete the capsule instead.",
    };
  }

  if (capsule.capsule_type === "personal") {
    throw {
      status: 403,
      message: "Personal capsules cannot be left by other users.",
    };
  }

  const [membership] = await db
    .select({ id: capsule_users.id })
    .from(capsule_users)
    .where(
      and(
        eq(capsule_users.capsule_id, cId),
        eq(capsule_users.user_id, userId)
      )
    )
    .limit(1);

  if (!membership) {
    throw {
      status: 403,
      message: "Access denied. You are not a member of this capsule.",
    };
  }

  await db
    .delete(capsule_users)
    .where(eq(capsule_users.id, membership.id));

  return { id: cId };
}
