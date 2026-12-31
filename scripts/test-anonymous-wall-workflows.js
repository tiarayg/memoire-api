import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir } from "node:fs/promises";
import express from "express";
import jwt from "jsonwebtoken";
import path from "node:path";
import pg from "pg";

if (process.env.MEMOIRE_TEST_ALLOW_TEMP_DATA !== "1") {
  throw new Error(
    "Set MEMOIRE_TEST_ALLOW_TEMP_DATA=1 to create and clean up temporary test data."
  );
}
if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be configured for Anonymous Wall integration tests.");
}
if (!process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET must be configured for Anonymous Wall integration tests.");
}

const databaseUrl = new URL(process.env.DATABASE_URL);
if (!["localhost", "127.0.0.1", "::1"].includes(databaseUrl.hostname)) {
  throw new Error("Temporary Anonymous Wall tests are restricted to a local database.");
}

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 10_000,
});
const createdUserIds = [];
const createdPostIds = [];
let createdEmoticonId;
let dbModule;
let server;
let streamController;
let streamReader;
let connected = false;
let uploadRollbackVerified = false;

function isS3Configured() {
  const required = [
    process.env.AWS_REGION,
    process.env.AWS_ACCESS_KEY_ID,
    process.env.AWS_SECRET_ACCESS_KEY,
    process.env.AWS_S3_BUCKET,
  ];
  return required.every((value) => value && !value.startsWith("your_"));
}

async function readWallEvent(reader, expectedType, expectedId) {
  let buffer = "";
  const decoder = new TextDecoder();
  const timeoutAt = Date.now() + 5000;

  while (Date.now() < timeoutAt) {
    const remaining = timeoutAt - Date.now();
    const result = await Promise.race([
      reader.read(),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Timed out waiting for feed event.")), remaining)
      ),
    ]);
    if (result.done) throw new Error("Anonymous Wall event stream closed unexpectedly.");
    buffer += decoder.decode(result.value, { stream: true });

    const frames = buffer.split(/\r?\n\r?\n/);
    buffer = frames.pop() || "";
    for (const frame of frames) {
      const line = frame.split(/\r?\n/).find((entry) => entry.startsWith("data:"));
      if (!line) continue;
      const event = JSON.parse(line.slice(5).trimStart());
      if (
        event.type === expectedType &&
        (expectedId === undefined || event.id === expectedId || event.item?.id === expectedId)
      ) {
        return event;
      }
    }
  }

  throw new Error(`Timed out waiting for ${expectedType}.`);
}

async function request(baseUrl, endpoint, token, options = {}) {
  const headers = new Headers(options.headers || {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`${baseUrl}${endpoint}`, {
    ...options,
    headers,
  });
  const body = await response.json();
  return { response, body };
}

async function localAnonymousUploadFiles() {
  try {
    return (await readdir(path.resolve("uploads/anonymous-capsules"))).sort();
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

try {
  await client.connect();
  connected = true;
  const suffix = randomUUID();
  const users = await client.query(
    "INSERT INTO users (name, email) VALUES ($1, $2), ($3, $4) RETURNING id",
    [
      `Anonymous Wall Test ${suffix}`,
      `wall-owner-${suffix}@example.invalid`,
      `Anonymous Wall Test Member ${suffix}`,
      `wall-member-${suffix}@example.invalid`,
    ]
  );
  const ownerId = users.rows[0].id;
  const memberId = users.rows[1].id;
  createdUserIds.push(ownerId, memberId);

  const emoticon = await client.query(
    "INSERT INTO emoticons (name) VALUES ($1) RETURNING id",
    [`wall-test-${suffix}`]
  );
  createdEmoticonId = emoticon.rows[0].id;

  const [{ default: app }, importedDb] = await Promise.all([
    import("../src/app.js"),
    import("../src/db/index.js"),
  ]);
  dbModule = importedDb;
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}/anonymous-capsule`;
  const ownerToken = jwt.sign(
    { id: ownerId, email: `wall-owner-${suffix}@example.invalid`, is_admin: false },
    process.env.JWT_SECRET,
    { expiresIn: "5m" }
  );
  const memberToken = jwt.sign(
    { id: memberId, email: `wall-member-${suffix}@example.invalid`, is_admin: false },
    process.env.JWT_SECRET,
    { expiresIn: "5m" }
  );
  const streamResponse = await fetch(`${baseUrl}/events`, {
    headers: { Authorization: `Bearer ${memberToken}` },
    signal: (streamController = new AbortController()).signal,
  });
  assert.equal(streamResponse.status, 200);
  assert.match(streamResponse.headers.get("content-type"), /text\/event-stream/);
  streamReader = streamResponse.body.getReader();
  const initial = await streamReader.read();
  assert.match(new TextDecoder().decode(initial.value), /connected/);

  const content = `Shared anonymous post ${suffix}`;
  const form = new FormData();
  form.append("user_id", String(memberId));
  form.append("emoticon_id", String(createdEmoticonId));
  form.append("title", `Wall title ${suffix}`);
  form.append("content", content);

  const localStorageFallback = !isS3Configured();
  if (localStorageFallback) {
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jO1sAAAAASUVORK5CYII=",
      "base64"
    );
    form.append("images", new Blob([png], { type: "image/png" }), "wall.png");
  }

  const created = await request(baseUrl, "/", ownerToken, {
    method: "POST",
    body: form,
  });
  assert.equal(created.response.status, 201);
  const post = created.body.data;
  createdPostIds.push(post.id);
  assert.equal(post.can_delete, true);
  assert.equal(post.images.length, localStorageFallback ? 1 : 0);
  assert.equal("user_id" in post, false);
  assert.doesNotMatch(JSON.stringify(post), /wall-owner-|wall-member-|email/i);

  const streamedPost = await readWallEvent(streamReader, "post_created", post.id);
  assert.equal(streamedPost.item.can_delete, false);
  assert.equal("user_id" in streamedPost.item, false);
  assert.doesNotMatch(JSON.stringify(streamedPost), /wall-owner-|wall-member-|email/i);

  const search = encodeURIComponent(content);
  const [ownerFeed, memberFeed, publicDetail] = await Promise.all([
    request(baseUrl, `/?page=1&limit=10&sort=random&search=${search}`, ownerToken),
    request(baseUrl, `/?page=1&limit=10&sort=random&search=${search}`, memberToken),
    request(baseUrl, `/${post.id}`, null),
  ]);
  assert.deepEqual(
    ownerFeed.body.data.items.map((item) => item.id),
    memberFeed.body.data.items.map((item) => item.id)
  );
  assert.equal(ownerFeed.body.data.items[0].can_delete, true);
  assert.equal(memberFeed.body.data.items[0].can_delete, false);
  assert.equal(publicDetail.body.data.can_delete, false);
  const [ownerGlobalFeed, memberGlobalFeed, firstPage, secondPage] =
    await Promise.all([
      request(baseUrl, "/?page=1&limit=100&sort=random", ownerToken),
      request(baseUrl, "/?page=1&limit=100&sort=random", memberToken),
      request(baseUrl, "/?page=1&limit=1", ownerToken),
      request(baseUrl, "/?page=2&limit=1", ownerToken),
    ]);
  const globalIds = ownerGlobalFeed.body.data.items.map((item) => item.id);
  assert.deepEqual(
    globalIds,
    memberGlobalFeed.body.data.items.map((item) => item.id)
  );
  assert.equal(new Set(globalIds).size, globalIds.length);
  for (let index = 1; index < ownerGlobalFeed.body.data.items.length; index += 1) {
    const previous = ownerGlobalFeed.body.data.items[index - 1];
    const current = ownerGlobalFeed.body.data.items[index];
    assert.ok(
      new Date(previous.created_at) > new Date(current.created_at) ||
        (new Date(previous.created_at).getTime() ===
          new Date(current.created_at).getTime() &&
          previous.id > current.id)
    );
  }
  if (firstPage.body.data.pagination.has_next) {
    assert.notEqual(
      firstPage.body.data.items[0].id,
      secondPage.body.data.items[0].id
    );
  }
  for (const payload of [
    ownerFeed.body.data,
    memberFeed.body.data,
    publicDetail.body.data,
  ]) {
    assert.doesNotMatch(JSON.stringify(payload), /user_id|wall-owner-|wall-member-/i);
  }

  const liked = await request(baseUrl, "/like", memberToken, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      user_id: ownerId,
      anonymous_capsule_id: post.id,
    }),
  });
  assert.equal(liked.response.status, 200);
  assert.equal(liked.body.data.liked, true);
  assert.equal(liked.body.data.likes_count, 1);
  const likeEvent = await readWallEvent(streamReader, "like_changed", post.id);
  assert.equal(likeEvent.is_liked, true);
  assert.equal("liked" in likeEvent, false);

  const [ownerAfterLike, memberAfterLike] = await Promise.all([
    request(baseUrl, `/${post.id}`, ownerToken),
    request(baseUrl, `/${post.id}`, memberToken),
  ]);
  assert.equal(ownerAfterLike.body.data.is_liked, false);
  assert.equal(memberAfterLike.body.data.is_liked, true);
  assert.equal(ownerAfterLike.body.data.likes_count, 1);

  const concurrentToggles = await Promise.all([
    request(baseUrl, "/like", memberToken, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ anonymous_capsule_id: post.id }),
    }),
    request(baseUrl, "/like", memberToken, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ anonymous_capsule_id: post.id }),
    }),
  ]);
  assert.deepEqual(
    concurrentToggles.map((result) => result.body.data.liked).sort(),
    [false, true]
  );
  const finalMemberView = await request(baseUrl, `/${post.id}`, memberToken);
  assert.equal(finalMemberView.body.data.is_liked, true);
  assert.equal(finalMemberView.body.data.likes_count, 1);

  const forbiddenDelete = await request(baseUrl, `/${post.id}`, memberToken, {
    method: "DELETE",
  });
  assert.equal(forbiddenDelete.response.status, 403);
  const deleted = await request(baseUrl, `/${post.id}`, ownerToken, {
    method: "DELETE",
  });
  assert.equal(deleted.response.status, 200);
  await readWallEvent(streamReader, "post_deleted", post.id);
  createdPostIds.length = 0;

  if (localStorageFallback) {
    const service = await import("../src/modules/anonymous-capsule/service.js");
    const failedContent = `Upload rollback ${suffix}`;
    const uploadsBeforeFailure = await localAnonymousUploadFiles();
    await assert.rejects(
      service.createAnonymousCapsuleService(
        ownerId,
        {
          emoticon_id: createdEmoticonId,
          title: "x".repeat(256),
          content: failedContent,
        },
        [
          {
            originalname: "rollback.png",
            mimetype: "image/png",
            buffer: Buffer.from("test image"),
          },
        ]
      )
    );
    const result = await service.getAllAnonymousCapsulesService(
      { search: failedContent },
      ownerId
    );
    assert.equal(result.items.length, 0);
    assert.deepEqual(await localAnonymousUploadFiles(), uploadsBeforeFailure);
    uploadRollbackVerified = true;
  }

  console.log(
    `Anonymous Wall integration passed: JWT ownership, identity-free responses, shared latest feed, authenticated SSE, likes, delete permissions, pagination, and ${
      uploadRollbackVerified ? "local upload rollback" : "API consistency (S3 upload rollback skipped)"
    }.`
  );
} catch (error) {
  console.error("Anonymous Wall integration failed:", error.stack || error.message);
  process.exitCode = 1;
} finally {
  streamController?.abort();
  await streamReader?.cancel().catch(() => {});
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }

  if (connected) {
    try {
      const images = createdPostIds.length
        ? await client.query(
            "SELECT img_url FROM anonymous_capsule_images WHERE anonymous_capsule_id = ANY($1::int[])",
            [createdPostIds]
          )
        : { rows: [] };
      if (images.rows.length) {
        const { deleteManyFromS3 } = await import("../src/utils/s3helper.js");
        await deleteManyFromS3(images.rows.map((image) => image.img_url));
      }

      await client.query("BEGIN");
      if (createdPostIds.length) {
        await client.query(
          "DELETE FROM anonymous_capsule_likes WHERE anonymous_capsule_id = ANY($1::int[])",
          [createdPostIds]
        );
        await client.query(
          "DELETE FROM anonymous_capsule_images WHERE anonymous_capsule_id = ANY($1::int[])",
          [createdPostIds]
        );
        await client.query(
          "DELETE FROM anonymous_capsules WHERE id = ANY($1::int[])",
          [createdPostIds]
        );
      }
      if (createdEmoticonId) {
        await client.query("DELETE FROM emoticons WHERE id = $1", [
          createdEmoticonId,
        ]);
      }
      if (createdUserIds.length) {
        await client.query("DELETE FROM users WHERE id = ANY($1::int[])", [
          createdUserIds,
        ]);
      }
      await client.query("COMMIT");
    } catch (cleanupError) {
      await client.query("ROLLBACK").catch(() => {});
      console.error("Anonymous Wall temporary data cleanup failed:", cleanupError);
      process.exitCode = 1;
    }
  }

  await client.end().catch(() => {});
  await dbModule?.db.$client.end().catch(() => {});
}
