import { eq, and, or, ilike, desc, inArray, lte, sql } from "drizzle-orm";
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
              eq(capsules.capsule_type, "personal"),
              eq(capsules.is_open, true)
            ),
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
        is_confirm_to_open: capsule_users.is_confirm_to_open,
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
        confirmed_members: sql`(
          SELECT COUNT(*)::int
          FROM ${capsule_users} cu
          WHERE cu.capsule_id = ${capsules.id} AND cu.is_confirm_to_open = true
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
  const safeItems = items.map((item) => {
    const dateReached =
      requestTime.getTime() >= new Date(item.capsule.date_open).getTime();
    const isUnlocked =
      dateReached &&
      (item.capsule.capsule_type === "personal" || item.capsule.is_open);
    if (isUnlocked) {
      return {
        ...item,
        capsule: {
          ...item.capsule,
          is_open:
            item.capsule.capsule_type === "personal" || item.capsule.is_open,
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
  });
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
          date_open: new Date(date_open),
          is_open: false,
        })
        .returning();

      const [newCapsuleUser] = await tx
        .insert(capsule_users)
        .values({
          capsule_id: newCapsule.id,
          user_id: userId,
          secret_key: hashedSecretKey,
          is_confirm_to_open: capsuleType === "personal",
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
  const dateReached = Date.now() >= new Date(newCapsule.date_open).getTime();
  const isUnlocked =
    dateReached &&
    (newCapsule.capsule_type === "personal" || newCapsule.is_open);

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
      is_confirm_to_open: newCapsuleUser.is_confirm_to_open,
    },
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

  // Verifikasi capsule password
  const isPasswordValid = await bcrypt.compare(capsule_password, capsule.password);
  if (!isPasswordValid) {
    throw { status: 400, message: "Invalid capsule password." };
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

  // Hash secret key user
  const hashedSecretKey = await bcrypt.hash(capsule_user_secret_key, 10);

  // Daftarkan user ke capsule_users
  const [joined] = await db
    .insert(capsule_users)
    .values({
      capsule_id: capsule.id,
      user_id: userId,
      secret_key: hashedSecretKey,
      is_confirm_to_open: false,
    })
    .returning();

  const dateReached = Date.now() >= new Date(capsule.date_open).getTime();
  const isUnlocked =
    dateReached &&
    (capsule.capsule_type === "personal" || capsule.is_open);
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
      is_confirm_to_open: joined.is_confirm_to_open,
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

  if (
    capsule.capsule_type === "personal" &&
    Number(capsule.created_by) !== Number(userId)
  ) {
    throw {
      status: 403,
      message: "Access denied. You are not the owner of this personal capsule.",
    };
  }

  const dateReached = Date.now() >= new Date(capsule.date_open).getTime();
  const isUnlocked =
    dateReached &&
    (capsule.capsule_type === "personal" || capsule.is_open);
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

  return {
    capsule: safeCapsule,
    membership: {
      id: membership.id,
      is_confirm_to_open: membership.is_confirm_to_open,
      is_creator: Number(capsule.created_by) === Number(userId),
    },
    contents,
  };
}

// ─── 6. POST /capsules/confirm-open atau /capsules/:id/confirm-open ──────────
export async function confirmOpenCapsuleService(userId, paramId, body) {
  const { capsule_user, secret_key } = body;

  // Temukan record capsule_users untuk user yang sedang login
  let member = null;

  if (capsule_user) {
    // 1. Coba cari berdasarkan id capsule_users
    const [byCuId] = await db
      .select()
      .from(capsule_users)
      .where(
        and(
          eq(capsule_users.id, Number(capsule_user)),
          eq(capsule_users.user_id, userId)
        )
      )
      .limit(1);

    if (byCuId) member = byCuId;

    // 2. Jika tidak ketemu, coba anggap capsule_user adalah capsule_id
    if (!member) {
      const [byCapId] = await db
        .select()
        .from(capsule_users)
        .where(
          and(
            eq(capsule_users.capsule_id, Number(capsule_user)),
            eq(capsule_users.user_id, userId)
          )
        )
        .limit(1);

      if (byCapId) member = byCapId;
    }
  }

  // 3. Jika belum ketemu dan ada paramId
  if (!member && paramId) {
    const [byParam] = await db
      .select()
      .from(capsule_users)
      .where(
        and(
          eq(capsule_users.capsule_id, Number(paramId)),
          eq(capsule_users.user_id, userId)
        )
      )
      .limit(1);

    if (byParam) member = byParam;
  }

  if (!member) {
    throw {
      status: 404,
      message: "Capsule user membership not found or you are not a member.",
    };
  }

  // Ambil data capsule
  const [capsule] = await db
    .select()
    .from(capsules)
    .where(eq(capsules.id, member.capsule_id))
    .limit(1);

  if (!capsule) {
    throw { status: 404, message: "Capsule not found." };
  }

  if (capsule.capsule_type === "personal") {
    throw {
      status: 400,
      message: "Personal capsules do not require opening confirmation.",
    };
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

  if (!secret_key?.trim()) {
    throw { status: 400, message: "Secret key is required." };
  }

  // Aturan 1: is_open harus masih false
  if (capsule.is_open) {
    throw { status: 400, message: "Capsule is already opened." };
  }

  // Aturan 2: Date harus wajib melewati capsule->date_open
  const now = new Date();
  const dateOpen = new Date(capsule.date_open);

  if (now < dateOpen) {
    throw {
      status: 400,
      message: `Capsule cannot be opened yet. The opening date is ${dateOpen.toISOString()}.`,
    };
  }

  // Aturan 3: Validasi secret_key
  const isSecretValid =
    (await bcrypt.compare(secret_key, member.secret_key).catch(() => false)) ||
    secret_key === member.secret_key;

  if (!isSecretValid) {
    throw { status: 400, message: "Invalid secret key." };
  }

  // Set is_confirm_to_open = true pada capsule_user tersebut
  await db
    .update(capsule_users)
    .set({ is_confirm_to_open: true })
    .where(eq(capsule_users.id, member.id));

  // Aturan 4: Cek apakah seluruh anggota di capsule_users pada capsule tersebut sudah true semua
  const allMembers = await db
    .select()
    .from(capsule_users)
    .where(eq(capsule_users.capsule_id, capsule.id));

  const totalMembers = allMembers.length;
  // Karena member baru saja diupdate, hitung total yang true
  const confirmedCount = allMembers.filter(
    (m) => m.id === member.id || m.is_confirm_to_open === true
  ).length;

  const isAllConfirmed = confirmedCount === totalMembers;

  // Jika sudah true semua, set capsule->is_open = true
  if (isAllConfirmed) {
    await db
      .update(capsules)
      .set({ is_open: true })
      .where(eq(capsules.id, capsule.id));
  }

  return {
    capsule_user_id: member.id,
    is_confirm_to_open: true,
    is_capsule_opened: isAllConfirmed,
    total_members: totalMembers,
    confirmed_members: confirmedCount,
    message: isAllConfirmed
      ? "All members have confirmed their secret keys! Capsule is now fully OPENED 🎉"
      : "Your confirmation has been recorded. Waiting for other members to confirm.",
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
