import assert from "node:assert/strict";
import test from "node:test";
import {
  canAccessCapsuleImage,
  signLocalCapsuleImageUrl,
  verifyLocalCapsuleImageSignature,
} from "./mediaAccess.js";
import { capsuleUploadAccessMiddleware } from "./uploadMiddleware.js";

const TEST_SECRET = "unit-test-capsule-media-secret";
const now = new Date("2030-01-01T12:00:00.000Z");
const pastDate = new Date("2030-01-01T11:00:00.000Z");
const futureDate = new Date("2030-01-01T13:00:00.000Z");

test("draft capsule images are visible only to the creator", () => {
  const draft = {
    created_by: 10,
    capsule_type: "group",
    is_draft: true,
    date_open: pastDate,
  };

  assert.equal(canAccessCapsuleImage(draft, 10, true, now), true);
  assert.equal(canAccessCapsuleImage(draft, 20, true, now), false);
});

test("sealed personal capsule images require unlock time and ownership", () => {
  const locked = {
    created_by: 10,
    capsule_type: "personal",
    is_draft: false,
    date_open: futureDate,
  };
  const unlocked = { ...locked, date_open: pastDate };

  assert.equal(canAccessCapsuleImage(locked, 10, true, now), false);
  assert.equal(canAccessCapsuleImage(unlocked, 10, true, now), true);
  assert.equal(canAccessCapsuleImage(unlocked, 20, true, now), false);
});

test("sealed group capsule images require unlock time and membership", () => {
  const locked = {
    created_by: 10,
    capsule_type: "group",
    is_draft: false,
    date_open: futureDate,
  };
  const unlocked = { ...locked, date_open: pastDate };

  assert.equal(canAccessCapsuleImage(locked, 10, true, now), false);
  assert.equal(canAccessCapsuleImage(locked, 20, true, now), false);
  assert.equal(canAccessCapsuleImage(unlocked, 10, false, now), true);
  assert.equal(canAccessCapsuleImage(unlocked, 20, true, now), true);
  assert.equal(canAccessCapsuleImage(unlocked, 30, false, now), false);
});

test("signed local capsule image URLs verify valid signatures and reject tampering or expiry", () => {
  const rawUrl = "http://localhost:3000/uploads/capsules/secret-photo.jpg";
  const signed = signLocalCapsuleImageUrl(rawUrl, 42, {
    expiresInSeconds: 300,
    secret: TEST_SECRET,
    now,
  });
  const parsed = new URL(signed);
  const uid = parsed.searchParams.get("uid");
  const exp = parsed.searchParams.get("exp");
  const sig = parsed.searchParams.get("sig");

  assert.equal(
    verifyLocalCapsuleImageSignature({
      fileName: "secret-photo.jpg",
      uid,
      exp,
      sig,
      secret: TEST_SECRET,
      now,
    }),
    42
  );
  // Wrong file name
  assert.equal(
    verifyLocalCapsuleImageSignature({
      fileName: "other-photo.jpg",
      uid,
      exp,
      sig,
      secret: TEST_SECRET,
      now,
    }),
    null
  );
  // Wrong user id
  assert.equal(
    verifyLocalCapsuleImageSignature({
      fileName: "secret-photo.jpg",
      uid: "99",
      exp,
      sig,
      secret: TEST_SECRET,
      now,
    }),
    null
  );
  // Expired
  assert.equal(
    verifyLocalCapsuleImageSignature({
      fileName: "secret-photo.jpg",
      uid,
      exp,
      sig,
      secret: TEST_SECRET,
      now: new Date(now.getTime() + 301 * 1000),
    }),
    null
  );
});

test("capsuleUploadAccessMiddleware rejects unauthenticated requests with 401", async () => {
  let statusCode = null;
  let nextCalled = false;

  await capsuleUploadAccessMiddleware(
    {
      originalUrl: "/uploads/capsules/secret-photo.jpg",
      headers: {},
      query: {},
    },
    {
      sendStatus(code) {
        statusCode = code;
      },
      set() {},
    },
    () => {
      nextCalled = true;
    }
  );

  assert.equal(statusCode, 401);
  assert.equal(nextCalled, false);
});
