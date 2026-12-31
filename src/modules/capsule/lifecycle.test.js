import test from "node:test";
import assert from "node:assert/strict";
import { canJoinCapsule, isCapsuleOpenAt } from "./lifecycle.js";

const openingTime = new Date("2030-01-01T00:00:00.000Z");
const beforeOpening = new Date(openingTime.getTime() - 1);
const atOpening = new Date(openingTime.getTime());

test("capsules remain locked until their opening timestamp", () => {
  const capsule = {
    capsule_type: "group",
    date_open: openingTime,
    is_open: false,
    is_draft: false,
  };

  assert.equal(isCapsuleOpenAt(capsule, beforeOpening), false);
  assert.equal(isCapsuleOpenAt(capsule, atOpening), true);
});

test("group opening does not depend on member confirmations or stored is_open", () => {
  const capsule = {
    capsule_type: "group",
    date_open: openingTime,
    is_open: false,
    is_draft: false,
    member_count: 0,
    confirmations: 0,
  };

  assert.equal(isCapsuleOpenAt(capsule, atOpening), true);
});

test("drafts stay private and cannot be joined even after their scheduled date", () => {
  const draft = {
    capsule_type: "group",
    date_open: openingTime,
    is_open: true,
    is_draft: true,
  };

  assert.equal(isCapsuleOpenAt(draft, atOpening), false);
  assert.equal(canJoinCapsule(draft), false);
  assert.equal(
    isCapsuleOpenAt({ is_draft: false, date_open: null }, atOpening),
    false
  );
});

test("sealed group capsules can be joined before opening", () => {
  const capsule = {
    capsule_type: "group",
    date_open: openingTime,
    is_draft: false,
  };

  assert.equal(canJoinCapsule(capsule), true);
  assert.equal(isCapsuleOpenAt(capsule, beforeOpening), false);
});

test("personal capsules cannot be joined", () => {
  assert.equal(
    canJoinCapsule({
      capsule_type: "personal",
      is_draft: false,
    }),
    false
  );
});
