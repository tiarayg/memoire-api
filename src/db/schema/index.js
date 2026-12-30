import {
  pgTable,
  serial,
  varchar,
  text,
  boolean,
  integer,
  timestamp,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// ─── email_otps ───────────────────────────────────────────────────────────────
export const email_otps = pgTable("email_otps", {
  id: serial("id").primaryKey(),
  email: varchar("email", { length: 255 }).notNull(),
  otp: varchar("otp", { length: 6 }).notNull(),
  reset_token: varchar("reset_token", { length: 255 }),
  is_verified: boolean("is_verified").default(false).notNull(),
  expires_at: timestamp("expires_at").notNull(),
  created_at: timestamp("created_at").defaultNow().notNull(),
});

// ─── emoticons ───────────────────────────────────────────────────────────────
export const emoticons = pgTable("emoticons", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
});

// ─── users ───────────────────────────────────────────────────────────────────
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  password: varchar("password", { length: 255 }),
  google_id: varchar("google_id", { length: 255 }),
  is_admin: boolean("is_admin").default(false).notNull(),
});

// ─── anonymous_capsules ───────────────────────────────────────────────────────
export const anonymous_capsules = pgTable("anonymous_capsules", {
  id: serial("id").primaryKey(),
  user_id: integer("user_id")
    .notNull()
    .references(() => users.id),
  emoticons_id: integer("emoticons_id")
    .notNull()
    .references(() => emoticons.id),
  title: varchar("title", { length: 255 }).notNull(),
  content: text("content").notNull(),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// ─── anonymous_capsule_images ─────────────────────────────────────────────────
export const anonymous_capsule_images = pgTable("anonymous_capsule_images", {
  id: serial("id").primaryKey(),
  anonymous_capsule_id: integer("anonymous_capsule_id")
    .notNull()
    .references(() => anonymous_capsules.id),
  img_url: text("img_url").notNull(),
});

// ─── anonymous_capsule_likes ──────────────────────────────────────────────────
export const anonymous_capsule_likes = pgTable("anonymous_capsule_likes", {
  id: serial("id").primaryKey(),
  anonymous_capsule_id: integer("anonymous_capsule_id")
    .notNull()
    .references(() => anonymous_capsules.id),
  user_id: integer("user_id")
    .notNull()
    .references(() => users.id),
});

// ─── capsules ─────────────────────────────────────────────────────────────────
export const capsules = pgTable("capsules", {
  id: serial("id").primaryKey(),
  unique_id: varchar("unique_id", { length: 100 }).notNull().unique(),
  password: varchar("password", { length: 255 }).notNull(),
  created_by: integer("created_by")
    .notNull()
    .references(() => users.id),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  capsule_type: varchar("capsule_type", { length: 20 }).notNull().default("group"),
  created_at: timestamp("created_at", { withTimezone: true }),
  date_open: timestamp("date_open").notNull(),
  is_open: boolean("is_open").default(false).notNull(),
});

// ─── capsule_users ────────────────────────────────────────────────────────────
export const capsule_users = pgTable("capsule_users", {
  id: serial("id").primaryKey(),
  capsule_id: integer("capsule_id")
    .notNull()
    .references(() => capsules.id),
  user_id: integer("user_id")
    .notNull()
    .references(() => users.id),
  secret_key: varchar("secret_key", { length: 255 }).notNull(),
  is_confirm_to_open: boolean("is_confirm_to_open").default(false).notNull(),
});

// ─── capsule_contents ─────────────────────────────────────────────────────────
export const capsule_contents = pgTable("capsule_contents", {
  id: serial("id").primaryKey(),
  capsule_id: integer("capsule_id")
    .notNull()
    .references(() => capsules.id),
  user_id: integer("user_id")
    .notNull()
    .references(() => users.id),
  emoticon_id: integer("emoticon_id")
    .notNull()
    .references(() => emoticons.id),
  title: varchar("title", { length: 255 }).notNull(),
  content: text("content").notNull(),
});

// ─── capsule_content_images ───────────────────────────────────────────────────
export const capsule_content_images = pgTable("capsule_content_images", {
  id: serial("id").primaryKey(),
  capsule_content_id: integer("capsule_content_id")
    .notNull()
    .references(() => capsule_contents.id),
  img_url: text("img_url").notNull(),
});

// ─── Relations ────────────────────────────────────────────────────────────────

export const usersRelations = relations(users, ({ many }) => ({
  anonymous_capsules: many(anonymous_capsules),
  anonymous_capsule_likes: many(anonymous_capsule_likes),
  capsules_created: many(capsules),
  capsule_users: many(capsule_users),
  capsule_contents: many(capsule_contents),
}));

export const emoticonsRelations = relations(emoticons, ({ many }) => ({
  anonymous_capsules: many(anonymous_capsules),
  capsule_contents: many(capsule_contents),
}));

export const anonymousCapsulesRelations = relations(
  anonymous_capsules,
  ({ one, many }) => ({
    user: one(users, {
      fields: [anonymous_capsules.user_id],
      references: [users.id],
    }),
    emoticon: one(emoticons, {
      fields: [anonymous_capsules.emoticons_id],
      references: [emoticons.id],
    }),
    images: many(anonymous_capsule_images),
    likes: many(anonymous_capsule_likes),
  })
);

export const anonymousCapsuleImagesRelations = relations(
  anonymous_capsule_images,
  ({ one }) => ({
    anonymous_capsule: one(anonymous_capsules, {
      fields: [anonymous_capsule_images.anonymous_capsule_id],
      references: [anonymous_capsules.id],
    }),
  })
);

export const anonymousCapsuleLikesRelations = relations(
  anonymous_capsule_likes,
  ({ one }) => ({
    anonymous_capsule: one(anonymous_capsules, {
      fields: [anonymous_capsule_likes.anonymous_capsule_id],
      references: [anonymous_capsules.id],
    }),
    user: one(users, {
      fields: [anonymous_capsule_likes.user_id],
      references: [users.id],
    }),
  })
);

export const capsulesRelations = relations(capsules, ({ one, many }) => ({
  creator: one(users, {
    fields: [capsules.created_by],
    references: [users.id],
  }),
  capsule_users: many(capsule_users),
  capsule_contents: many(capsule_contents),
}));

export const capsuleUsersRelations = relations(capsule_users, ({ one }) => ({
  capsule: one(capsules, {
    fields: [capsule_users.capsule_id],
    references: [capsules.id],
  }),
  user: one(users, {
    fields: [capsule_users.user_id],
    references: [users.id],
  }),
}));

export const capsuleContentsRelations = relations(
  capsule_contents,
  ({ one, many }) => ({
    capsule: one(capsules, {
      fields: [capsule_contents.capsule_id],
      references: [capsules.id],
    }),
    user: one(users, {
      fields: [capsule_contents.user_id],
      references: [users.id],
    }),
    emoticon: one(emoticons, {
      fields: [capsule_contents.emoticon_id],
      references: [emoticons.id],
    }),
    images: many(capsule_content_images),
  })
);

export const capsuleContentImagesRelations = relations(
  capsule_content_images,
  ({ one }) => ({
    capsule_content: one(capsule_contents, {
      fields: [capsule_content_images.capsule_content_id],
      references: [capsule_contents.id],
    }),
  })
);
