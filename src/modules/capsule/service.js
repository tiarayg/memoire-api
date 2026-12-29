import { eq, and, or, ilike, desc, sql } from "drizzle-orm";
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
import { uploadManyToS3 } from "../../utils/s3helper.js";

// ─── 1. GET /capsules (List capsules owned/joined by user, with optional ?search=) ──
export async function listMyCapsulesService(userId, query) {
  const { page, limit, offset } = parsePagination(query, 10);
  const search = query.search?.trim() || "";

  const whereCondition = search
    ? and(
        eq(capsule_users.user_id, userId),
        or(
          ilike(capsules.name, `%${search}%`),
          ilike(capsules.unique_id, `%${search}%`),
          ilike(capsules.description, `%${search}%`)
        )
      )
    : eq(capsule_users.user_id, userId);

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
          name: capsules.name,
          description: capsules.description,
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
  return paginatedData(items, total, page, limit);
}

// ─── 2. POST /capsules (Create capsule + auto insert to capsule_users) ────────
export async function createCapsuleService(userId, body) {
  const { password, name, description, date_open, capsule_user_secret_key } = body;

  // Generate unique_id (misal: CAPS-8CHARS)
  const unique_id = `CAPS-${uuidv4().replace(/-/g, "").substring(0, 8).toUpperCase()}`;

  // Hash capsule password
  const hashedPassword = await bcrypt.hash(password, 10);

  // Hash creator secret key
  const hashedSecretKey = await bcrypt.hash(capsule_user_secret_key, 10);

  // 1. Insert capsule
  const [newCapsule] = await db
    .insert(capsules)
    .values({
      unique_id,
      password: hashedPassword,
      created_by: userId,
      name: name.trim(),
      description: description ? description.trim() : null,
      date_open: new Date(date_open),
      is_open: false,
    })
    .returning();

  // 2. Otomatis daftarkan pembuat ke capsule_users
  const [newCapsuleUser] = await db
    .insert(capsule_users)
    .values({
      capsule_id: newCapsule.id,
      user_id: userId,
      secret_key: hashedSecretKey,
      is_confirm_to_open: false,
    })
    .returning();

  return {
    id: newCapsule.id,
    unique_id: newCapsule.unique_id,
    name: newCapsule.name,
    description: newCapsule.description,
    date_open: newCapsule.date_open,
    is_open: newCapsule.is_open,
    created_by: newCapsule.created_by,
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

  return {
    message: "Successfully joined the capsule.",
    capsule: {
      id: capsule.id,
      unique_id: capsule.unique_id,
      name: capsule.name,
      description: capsule.description,
      date_open: capsule.date_open,
      is_open: capsule.is_open,
    },
    capsule_user: {
      id: joined.id,
      is_confirm_to_open: joined.is_confirm_to_open,
    },
  };
}

// ─── 4. GET /capsules/:id/contents (View contents: own if closed, all if open) ─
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

  // Logika pembukaan konten:
  // Jika is_open == false: hanya konten milik userId sendiri
  // Jika is_open == true: seluruh konten dari semua anggota
  const whereCondition = capsule.is_open
    ? eq(capsule_contents.capsule_id, cId)
    : and(
        eq(capsule_contents.capsule_id, cId),
        eq(capsule_contents.user_id, userId)
      );

  const contents = await db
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
    .where(whereCondition)
    .orderBy(capsule_contents.id);

  return {
    capsule: {
      id: capsule.id,
      unique_id: capsule.unique_id,
      name: capsule.name,
      description: capsule.description,
      date_open: capsule.date_open,
      is_open: capsule.is_open,
    },
    membership: {
      id: membership.id,
      is_confirm_to_open: membership.is_confirm_to_open,
    },
    contents,
  };
}

// ─── 5. POST /capsules/:id/contents (Add capsule content with S3 upload) ─────
export async function addCapsuleContentService(userId, capsuleId, body, files = []) {
  const cId = Number(capsuleId);
  const { emoticon_id, title, content } = body;

  // Cek keberadaan capsule
  const [capsule] = await db
    .select()
    .from(capsules)
    .where(eq(capsules.id, cId))
    .limit(1);

  if (!capsule) {
    throw { status: 404, message: "Capsule not found." };
  }

  // Cek keanggotaan user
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

  // Validasi emoticon
  const [emoticon] = await db
    .select()
    .from(emoticons)
    .where(eq(emoticons.id, Number(emoticon_id)))
    .limit(1);

  if (!emoticon) {
    throw { status: 404, message: "Emoticon not found." };
  }

  // Insert capsule_contents
  const [newContent] = await db
    .insert(capsule_contents)
    .values({
      capsule_id: cId,
      user_id: userId,
      emoticon_id: Number(emoticon_id),
      title: title.trim(),
      content: content.trim(),
    })
    .returning();

  // Upload gambar ke S3 jika ada
  let uploadedImages = [];
  if (files && files.length > 0) {
    const urls = await uploadManyToS3(files, "capsules");
    uploadedImages = await db
      .insert(capsule_content_images)
      .values(
        urls.map((img_url) => ({
          capsule_content_id: newContent.id,
          img_url,
        }))
      )
      .returning({
        id: capsule_content_images.id,
        img_url: capsule_content_images.img_url,
      });
  }

  return {
    ...newContent,
    emoticon: {
      id: emoticon.id,
      name: emoticon.name,
    },
    images: uploadedImages,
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
