import { eq, and, or, ilike, desc, sql } from "drizzle-orm";
import { db } from "../../db/index.js";
import {
  anonymous_capsules,
  anonymous_capsule_images,
  anonymous_capsule_likes,
  emoticons,
  users,
} from "../../db/schema/index.js";
import { parsePagination, paginatedData } from "../../utils/pagination.js";
import { uploadManyToS3, deleteManyFromS3 } from "../../utils/s3helper.js";

// ─── 1. GET /anonymous-capsule (Latest-first by default or Random if sort=random) ──
export async function getAllAnonymousCapsulesService(query, currentUserId = null) {
  // Paginasi default 5 data
  const { page, limit, offset } = parsePagination(query, 5);
  const search = query.search?.trim() || "";
  const emoticonId = query.emoticon_id ? Number(query.emoticon_id) : null;
  const seed = query.seed?.trim() || "";
  const sort = query.sort?.trim() || "latest";

  const conditions = [];
  if (search) {
    conditions.push(
      or(
        ilike(anonymous_capsules.title, `%${search}%`),
        ilike(anonymous_capsules.content, `%${search}%`)
      )
    );
  }
  if (emoticonId && Number.isInteger(emoticonId) && emoticonId > 0) {
    conditions.push(eq(anonymous_capsules.emoticons_id, emoticonId));
  }

  const whereCondition = conditions.length > 0 ? and(...conditions) : undefined;
  const orderByArgs =
    sort === "random"
      ? [
          seed
            ? sql`md5(${anonymous_capsules.id}::text || ':' || ${seed})`
            : sql`RANDOM()`,
        ]
      : [desc(anonymous_capsules.created_at), desc(anonymous_capsules.id)];

  const [countResult, items] = await Promise.all([
    db
      .select({ count: sql`count(*)`.mapWith(Number) })
      .from(anonymous_capsules)
      .where(whereCondition),
    db
      .select({
        id: anonymous_capsules.id,
        user_id: anonymous_capsules.user_id,
        emoticons_id: anonymous_capsules.emoticons_id,
        title: anonymous_capsules.title,
        content: anonymous_capsules.content,
        created_at: anonymous_capsules.created_at,
        emoticon: {
          id: emoticons.id,
          name: emoticons.name,
        },
        images: sql`COALESCE(
          (
            SELECT json_agg(json_build_object('id', img.id, 'img_url', img.img_url))
            FROM ${anonymous_capsule_images} img
            WHERE img.anonymous_capsule_id = ${anonymous_capsules.id}
          ),
          '[]'::json
        )`,
        likes_count: sql`(
          SELECT COUNT(*)::int
          FROM ${anonymous_capsule_likes} lk
          WHERE lk.anonymous_capsule_id = ${anonymous_capsules.id}
        )`,
        is_liked: currentUserId
          ? sql`EXISTS (
              SELECT 1
              FROM ${anonymous_capsule_likes} lk2
              WHERE lk2.anonymous_capsule_id = ${anonymous_capsules.id}
                AND lk2.user_id = ${Number(currentUserId)}
            )`
          : sql`false`,
      })
      .from(anonymous_capsules)
      .leftJoin(emoticons, eq(anonymous_capsules.emoticons_id, emoticons.id))
      .where(whereCondition)
      .orderBy(...orderByArgs)
      .limit(limit)
      .offset(offset),
  ]);

  const total = countResult[0]?.count ?? 0;
  return paginatedData(items, total, page, limit);
}

// ─── 1b. GET /anonymous-capsule/:id (Detail by ID untuk share link) ──────────
export async function getAnonymousCapsuleByIdService(id, currentUserId = null) {
  const capsuleId = Number(id);

  const [item] = await db
    .select({
      id: anonymous_capsules.id,
      user_id: anonymous_capsules.user_id,
      emoticons_id: anonymous_capsules.emoticons_id,
      title: anonymous_capsules.title,
      content: anonymous_capsules.content,
      created_at: anonymous_capsules.created_at,
      emoticon: {
        id: emoticons.id,
        name: emoticons.name,
      },
      images: sql`COALESCE(
        (
          SELECT json_agg(json_build_object('id', img.id, 'img_url', img.img_url))
          FROM ${anonymous_capsule_images} img
          WHERE img.anonymous_capsule_id = ${anonymous_capsules.id}
        ),
        '[]'::json
      )`,
      likes_count: sql`(
        SELECT COUNT(*)::int
        FROM ${anonymous_capsule_likes} lk
        WHERE lk.anonymous_capsule_id = ${anonymous_capsules.id}
      )`,
      is_liked: currentUserId
        ? sql`EXISTS (
            SELECT 1
            FROM ${anonymous_capsule_likes} lk2
            WHERE lk2.anonymous_capsule_id = ${anonymous_capsules.id}
              AND lk2.user_id = ${Number(currentUserId)}
          )`
        : sql`false`,
    })
    .from(anonymous_capsules)
    .leftJoin(emoticons, eq(anonymous_capsules.emoticons_id, emoticons.id))
    .where(eq(anonymous_capsules.id, capsuleId))
    .limit(1);

  if (!item) {
    throw { status: 404, message: "Anonymous capsule not found." };
  }

  return item;
}

// ─── 2. POST /anonymous-capsule/like (Toggle Like/Unlike) ─────────────────────
export async function toggleLikeService({ user_id, anonymous_capsule_id }) {
  // Validasi keberadaan capsule
  const [capsule] = await db
    .select()
    .from(anonymous_capsules)
    .where(eq(anonymous_capsules.id, Number(anonymous_capsule_id)))
    .limit(1);

  if (!capsule) {
    throw { status: 404, message: "Anonymous capsule not found." };
  }

  // Validasi keberadaan user
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, Number(user_id)))
    .limit(1);

  if (!user) {
    throw { status: 404, message: "User not found." };
  }

  // Cek apakah sudah like sebelumnya
  const [existingLike] = await db
    .select()
    .from(anonymous_capsule_likes)
    .where(
      and(
        eq(anonymous_capsule_likes.anonymous_capsule_id, Number(anonymous_capsule_id)),
        eq(anonymous_capsule_likes.user_id, Number(user_id))
      )
    )
    .limit(1);

  if (existingLike) {
    // Unlike
    await db
      .delete(anonymous_capsule_likes)
      .where(eq(anonymous_capsule_likes.id, existingLike.id));

    return {
      liked: false,
      message: "Anonymous capsule unliked successfully.",
    };
  } else {
    // Like
    await db.insert(anonymous_capsule_likes).values({
      user_id: Number(user_id),
      anonymous_capsule_id: Number(anonymous_capsule_id),
    });

    return {
      liked: true,
      message: "Anonymous capsule liked successfully.",
    };
  }
}

// ─── 3. GET /anonymous-capsule/list-emoticon (List semua isi table emoticons) ──
export async function listEmoticonsService() {
  const emoticonList = await db
    .select({
      id: emoticons.id,
      name: emoticons.name,
    })
    .from(emoticons)
    .orderBy(emoticons.id);

  return emoticonList;
}

// ─── 4. POST /anonymous-capsule (Create Anonymous Capsule + Upload S3) ────────
export async function createAnonymousCapsuleService(body, files = []) {
  const { user_id, emoticon_id, title, content } = body;

  // Validasi user
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, Number(user_id)))
    .limit(1);

  if (!user) {
    throw { status: 404, message: "User not found." };
  }

  // Validasi emoticon
  const [emoticon] = await db
    .select()
    .from(emoticons)
    .where(eq(emoticons.id, Number(emoticon_id)))
    .limit(1);

  if (!emoticon) {
    throw { status: 404, message: "Emoticon not found." };
  }

  // Insert anonymous_capsule
  const cleanTitle = typeof title === "string" ? title.trim() : "";

  const [capsule] = await db
    .insert(anonymous_capsules)
    .values({
      user_id: Number(user_id),
      emoticons_id: Number(emoticon_id),
      title: cleanTitle,
      content: content.trim(),
      created_at: new Date(),
    })
    .returning();

  // Upload images ke S3 jika ada
  let uploadedImages = [];
  if (files && files.length > 0) {
    const urls = await uploadManyToS3(files, "anonymous-capsules");
    uploadedImages = await db
      .insert(anonymous_capsule_images)
      .values(
        urls.map((img_url) => ({
          anonymous_capsule_id: capsule.id,
          img_url,
        }))
      )
      .returning({
        id: anonymous_capsule_images.id,
        img_url: anonymous_capsule_images.img_url,
      });
  }

  return {
    ...capsule,
    emoticon: {
      id: emoticon.id,
      name: emoticon.name,
    },
    images: uploadedImages,
    likes_count: 0,
  };
}

// ─── 5. DELETE /anonymous-capsule/:id (Delete Anonymous Capsule) ─────────────
export async function deleteAnonymousCapsuleService(id, currentUser = null) {
  const capsuleId = Number(id);

  // Cek keberadaan capsule
  const [capsule] = await db
    .select()
    .from(anonymous_capsules)
    .where(eq(anonymous_capsules.id, capsuleId))
    .limit(1);

  if (!capsule) {
    throw { status: 404, message: "Anonymous capsule not found." };
  }

  // Hanya pemilik atau admin yang boleh menghapus
  if (
    currentUser &&
    !currentUser.is_admin &&
    capsule.user_id !== Number(currentUser.id)
  ) {
    throw {
      status: 403,
      message: "Forbidden. You can only delete your own anonymous capsule.",
    };
  }

  // Ambil list gambar untuk dihapus dari S3
  const images = await db
    .select()
    .from(anonymous_capsule_images)
    .where(eq(anonymous_capsule_images.anonymous_capsule_id, capsuleId));

  if (images.length > 0) {
    try {
      await deleteManyFromS3(images.map((img) => img.img_url));
    } catch (s3Err) {
      console.error("[S3 Delete Warning]", s3Err);
    }
  }

  // Hapus data berelasi di DB
  await db
    .delete(anonymous_capsule_images)
    .where(eq(anonymous_capsule_images.anonymous_capsule_id, capsuleId));

  await db
    .delete(anonymous_capsule_likes)
    .where(eq(anonymous_capsule_likes.anonymous_capsule_id, capsuleId));

  await db
    .delete(anonymous_capsules)
    .where(eq(anonymous_capsules.id, capsuleId));

  return { id: capsuleId };
}
