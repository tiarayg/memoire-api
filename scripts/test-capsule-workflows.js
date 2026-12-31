import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";

if (process.env.MEMOIRE_TEST_ALLOW_TEMP_DATA !== "1") {
  throw new Error(
    "Set MEMOIRE_TEST_ALLOW_TEMP_DATA=1 to create and clean up temporary test users and capsules."
  );
}
if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be configured for capsule integration tests.");
}

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 10_000,
});
const createdUserIds = [];
const createdCapsuleIds = [];
let dbModule;

async function expectStatus(promise, status) {
  await assert.rejects(promise, (error) => error?.status === status);
}

try {
  await client.connect();
  const columns = await client.query(
    "SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'capsules'"
  );
  const columnNames = new Set(columns.rows.map((row) => row.column_name));
  assert.ok(columnNames.has("capsule_type"));
  assert.ok(columnNames.has("is_draft"));

  const suffix = randomUUID();
  const ownerResult = await client.query(
    "INSERT INTO users (name, email) VALUES ($1, $2) RETURNING id",
    ["Memoire Capsule Test Owner", `capsule-owner-${suffix}@example.invalid`]
  );
  const memberResult = await client.query(
    "INSERT INTO users (name, email) VALUES ($1, $2) RETURNING id",
    ["Memoire Capsule Test Member", `capsule-member-${suffix}@example.invalid`]
  );
  const ownerId = ownerResult.rows[0].id;
  const memberId = memberResult.rows[0].id;
  createdUserIds.push(ownerId, memberId);

  const capsuleService = await import("../src/modules/capsule/service.js");
  dbModule = await import("../src/db/index.js");
  const openingDate = new Date(Date.now() + 60 * 60 * 1000);
  const groupDraft = await capsuleService.createCapsuleDraftService(ownerId, {
    capsule_type: "group",
    name: "Private draft name",
    description: "Private draft contents",
    date_open: openingDate.toISOString(),
  });
  createdCapsuleIds.push(groupDraft.id);

  assert.equal((await capsuleService.listCapsuleDraftsService(ownerId)).length, 1);
  assert.equal((await capsuleService.listCapsuleDraftsService(memberId)).length, 0);
  assert.equal(
    (await capsuleService.getCapsuleDraftService(ownerId, groupDraft.id)).capsule.name,
    "Private draft name"
  );
  await expectStatus(
    capsuleService.getCapsuleDraftService(memberId, groupDraft.id),
    404
  );
  await capsuleService.updateCapsuleDraftService(ownerId, groupDraft.id, {
    name: "Edited private draft",
    description: "Edited private contents",
  });

  const draftCode = await client.query(
    "SELECT unique_id FROM capsules WHERE id = $1",
    [groupDraft.id]
  );
  await expectStatus(
    capsuleService.joinCapsuleService(memberId, {
      capsule_unique_id: draftCode.rows[0].unique_id,
      capsule_password: "unused",
      capsule_user_secret_key: "unused",
    }),
    404
  );

  const creatorPassword = `pw-${suffix}`;
  const creatorSecret = `secret-${suffix}`;
  await capsuleService.sealCapsuleDraftService(ownerId, groupDraft.id, {
    capsule_type: "group",
    name: "Sealed group capsule",
    description: "Group contents",
    date_open: openingDate.toISOString(),
    password: creatorPassword,
    capsule_user_secret_key: creatorSecret,
  });
  assert.equal((await capsuleService.listCapsuleDraftsService(ownerId)).length, 0);
  await expectStatus(
    capsuleService.updateCapsuleDraftService(ownerId, groupDraft.id, {
      name: "Attempted sealed edit",
    }),
    404
  );
  await expectStatus(
    capsuleService.joinCapsuleService(memberId, {
      capsule_unique_id: draftCode.rows[0].unique_id,
      capsule_password: creatorPassword,
      capsule_user_secret_key: "wrong-creator-secret",
    }),
    400
  );
  await expectStatus(
    capsuleService.joinCapsuleService(memberId, {
      capsule_unique_id: draftCode.rows[0].unique_id,
      capsule_password: "wrong-password",
      capsule_user_secret_key: creatorSecret,
    }),
    400
  );
  await capsuleService.joinCapsuleService(memberId, {
    capsule_unique_id: draftCode.rows[0].unique_id,
    capsule_password: creatorPassword,
    capsule_user_secret_key: creatorSecret,
  });

  const lockedGroup = await capsuleService.getCapsuleContentsService(
    memberId,
    groupDraft.id
  );
  const creatorLockedGroup = await capsuleService.getCapsuleContentsService(
    ownerId,
    groupDraft.id
  );
  assert.equal(lockedGroup.capsule.is_unlocked, false);
  assert.equal("name" in lockedGroup.capsule, false);
  assert.deepEqual(lockedGroup.contents, []);
  assert.equal(creatorLockedGroup.capsule.is_unlocked, false);
  await expectStatus(
    capsuleService.deleteCapsuleService(memberId, groupDraft.id),
    403
  );

  await client.query("UPDATE capsules SET date_open = $1 WHERE id = $2", [
    "2000-01-01 00:00:00",
    groupDraft.id,
  ]);
  const openedGroup = await capsuleService.getCapsuleContentsService(
    memberId,
    groupDraft.id
  );
  assert.equal(openedGroup.capsule.is_unlocked, true);
  assert.equal(openedGroup.capsule.is_open, true);
  assert.equal(openedGroup.capsule.name, "Sealed group capsule");
  assert.equal(openedGroup.capsule.description, "Group contents");
  assert.deepEqual(openedGroup.contents, []);
  const openedGroupCreator = await capsuleService.getCapsuleContentsService(
    ownerId,
    groupDraft.id
  );
  assert.equal(openedGroupCreator.capsule.is_unlocked, true);
  await expectStatus(
    capsuleService.updateCapsuleDraftService(memberId, groupDraft.id, {
      name: "Member edit attempt",
    }),
    404
  );

  const personal = await capsuleService.createCapsuleService(ownerId, {
    capsule_type: "personal",
    name: "Private personal capsule",
    description: "Personal contents",
    date_open: openingDate.toISOString(),
  });
  createdCapsuleIds.push(personal.id);
  const lockedPersonal = await capsuleService.getCapsuleContentsService(
    ownerId,
    personal.id
  );
  assert.equal(lockedPersonal.capsule.is_unlocked, false);
  assert.equal("name" in lockedPersonal.capsule, false);
  await expectStatus(
    capsuleService.getCapsuleContentsService(memberId, personal.id),
    403
  );
  await expectStatus(
    capsuleService.deleteCapsuleService(memberId, personal.id),
    403
  );
  await client.query("UPDATE capsules SET date_open = $1 WHERE id = $2", [
    "2000-01-01 00:00:00",
    personal.id,
  ]);
  const openedPersonal = await capsuleService.getCapsuleContentsService(
    ownerId,
    personal.id
  );
  assert.equal(openedPersonal.capsule.is_unlocked, true);
  assert.equal(openedPersonal.capsule.name, "Private personal capsule");

  await capsuleService.deleteCapsuleService(ownerId, groupDraft.id);
  await capsuleService.deleteCapsuleService(ownerId, personal.id);
  createdCapsuleIds.length = 0;

  console.log(
    "Capsule workflow integration passed: creator-only drafts, edit/seal lock, group join credentials, locked privacy, scheduled opening, personal owner access, and delete permissions."
  );
} catch (error) {
  console.error("Capsule workflow integration failed:", error.stack || error.message);
  process.exitCode = 1;
} finally {
  if (client.connection) {
    try {
      await client.query("BEGIN");
      if (createdCapsuleIds.length > 0) {
        await client.query(
          "DELETE FROM capsule_content_images AS image USING capsule_contents AS content WHERE image.capsule_content_id = content.id AND content.capsule_id = ANY($1::int[])",
          [createdCapsuleIds]
        );
        await client.query(
          "DELETE FROM capsule_contents WHERE capsule_id = ANY($1::int[])",
          [createdCapsuleIds]
        );
        await client.query(
          "DELETE FROM capsule_users WHERE capsule_id = ANY($1::int[])",
          [createdCapsuleIds]
        );
        await client.query(
          "DELETE FROM capsules WHERE id = ANY($1::int[])",
          [createdCapsuleIds]
        );
      }
      if (createdUserIds.length > 0) {
        await client.query("DELETE FROM users WHERE id = ANY($1::int[])", [
          createdUserIds,
        ]);
      }
      await client.query("COMMIT");
    } catch (cleanupError) {
      await client.query("ROLLBACK").catch(() => {});
      console.error("Temporary capsule test data cleanup failed:", cleanupError.message);
      process.exitCode = 1;
    }
  }
  await client.end().catch(() => {});
  await dbModule?.db.$client.end().catch(() => {});
}
