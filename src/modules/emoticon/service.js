import { eq, ilike, sql } from "drizzle-orm";
import { db } from "../../db/index.js";
import { emoticons } from "../../db/schema/index.js";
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
    db.select().from(emoticons).where(where).limit(limit).offset(offset),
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
  const [existing] = await db
    .select()
    .from(emoticons)
    .where(ilike(emoticons.name, name.trim()))
    .limit(1);

  if (existing) throw { status: 409, message: "Emoticon name already exists." };

  const [emoticon] = await db
    .insert(emoticons)
    .values({ name: name.trim() })
    .returning();

  return emoticon;
}

// PUT /emoticons/:id
export async function updateEmoticonService(id, { name }) {
  const [existing] = await db
    .select()
    .from(emoticons)
    .where(eq(emoticons.id, Number(id)))
    .limit(1);

  if (!existing) throw { status: 404, message: "Emoticon not found." };

  const [updated] = await db
    .update(emoticons)
    .set({ name: name.trim() })
    .where(eq(emoticons.id, Number(id)))
    .returning();

  return updated;
}

// DELETE /emoticons/:id
export async function deleteEmoticonService(id) {
  const [existing] = await db
    .select()
    .from(emoticons)
    .where(eq(emoticons.id, Number(id)))
    .limit(1);

  if (!existing) throw { status: 404, message: "Emoticon not found." };

  await db.delete(emoticons).where(eq(emoticons.id, Number(id)));
}
