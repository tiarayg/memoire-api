import { eq, ne, and, ilike, sql } from "drizzle-orm";
import { db } from "../../db/index.js";
import {
  emoticons,
  anonymous_capsules,
  capsule_contents,
} from "../../db/schema/index.js";
import { parsePagination, paginatedData } from "../../utils/pagination.js";

// GET /emoticons — paginated list with optional ?search=
export async function getAllEmoticonsService(query) {
  const { page, limit, offset } = parsePagination(query);
  const search = query.search?.trim() || "";

  const where = search ? ilike(emoticons.name, `%${search}%`) : undefined;

  const [countResult, items] = await Promise.all([
    db
      .select({ count: sql`count(*)`.mapWith(Number) })
      .from(emoticons)
      .where(where),
    db
      .select()
      .from(emoticons)
      .where(where)
      .orderBy(emoticons.id)
      .limit(limit)
      .offset(offset),
  ]);

  const total = countResult[0]?.count ?? 0;
  return paginatedData(items, total, page, limit);
}

// GET /emoticons/:id
export async function getEmoticonByIdService(id) {
  const [emoticon] = await db
    .select()
    .from(emoticons)
    .where(eq(emoticons.id, Number(id)))
    .limit(1);

  if (!emoticon) throw { status: 404, message: "Emoticon not found." };
  return emoticon;
}

// POST /emoticons
export async function createEmoticonService({ name }) {
  const trimmedName = name.trim();
  const [existing] = await db
    .select()
    .from(emoticons)
    .where(sql`lower(${emoticons.name}) = ${trimmedName.toLowerCase()}`)
    .limit(1);

  if (existing) throw { status: 409, message: "Emoticon name already exists." };

  const [emoticon] = await db
    .insert(emoticons)
    .values({ name: trimmedName })
    .returning();

  return emoticon;
}

// PUT /emoticons/:id
export async function updateEmoticonService(id, { name }) {
  const emoticonId = Number(id);
  const trimmedName = name.trim();

  const [existing] = await db
    .select()
    .from(emoticons)
    .where(eq(emoticons.id, emoticonId))
    .limit(1);

  if (!existing) throw { status: 404, message: "Emoticon not found." };

  const [duplicate] = await db
    .select()
    .from(emoticons)
    .where(
      and(
        ne(emoticons.id, emoticonId),
        sql`lower(${emoticons.name}) = ${trimmedName.toLowerCase()}`
      )
    )
    .limit(1);

  if (duplicate) throw { status: 409, message: "Emoticon name already exists." };

  const [updated] = await db
    .update(emoticons)
    .set({ name: trimmedName })
    .where(eq(emoticons.id, emoticonId))
    .returning();

  return updated;
}

// DELETE /emoticons/:id
export async function deleteEmoticonService(id) {
  const emoticonId = Number(id);

  const [existing] = await db
    .select()
    .from(emoticons)
    .where(eq(emoticons.id, emoticonId))
    .limit(1);

  if (!existing) throw { status: 404, message: "Emoticon not found." };

  const [[usedInAnonymous], [usedInCapsule]] = await Promise.all([
    db
      .select({ id: anonymous_capsules.id })
      .from(anonymous_capsules)
      .where(eq(anonymous_capsules.emoticons_id, emoticonId))
      .limit(1),
    db
      .select({ id: capsule_contents.id })
      .from(capsule_contents)
      .where(eq(capsule_contents.emoticon_id, emoticonId))
      .limit(1),
  ]);

  if (usedInAnonymous || usedInCapsule) {
    throw {
      status: 409,
      message: "Emoticon is currently in use and cannot be deleted.",
    };
  }

  await db.delete(emoticons).where(eq(emoticons.id, emoticonId));
}
