import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import express from "express";
import test from "node:test";
import {
  publishAnonymousWallEvent,
  streamAnonymousWall,
} from "./realtime.js";
import anonymousCapsuleRouter from "./route.js";

class MockResponse extends EventEmitter {
  chunks = [];
  destroyed = false;

  status() {}
  set() {}
  flushHeaders() {}
  write(chunk) {
    this.chunks.push(chunk);
  }
}

function connect(user) {
  const res = new MockResponse();
  streamAnonymousWall({ user }, res);
  return res;
}

test("post events only expose a viewer-specific delete capability", () => {
  const creator = connect({ id: 21 });
  const otherUser = connect({ id: 34 });

  publishAnonymousWallEvent(
    {
      type: "post_created",
      item: { id: 7, content: "A private thought", can_delete: true },
    },
    { actorUserId: 21 }
  );

  const creatorEvent = JSON.parse(creator.chunks.at(-1).split("data: ")[1]);
  const otherEvent = JSON.parse(otherUser.chunks.at(-1).split("data: ")[1]);
  assert.equal(creatorEvent.item.can_delete, true);
  assert.equal(otherEvent.item.can_delete, false);
  assert.doesNotMatch(creator.chunks.at(-1), /user_id|email|actorUserId/);
  assert.doesNotMatch(otherUser.chunks.at(-1), /user_id|email|actorUserId/);

  creator.emit("close");
  otherUser.emit("close");
});

test("like events update the count globally without exposing the liker", () => {
  const liker = connect({ id: 21 });
  const otherUser = connect({ id: 34 });

  publishAnonymousWallEvent(
    {
      type: "like_changed",
      id: 7,
      likes_count: 3,
      liked: true,
    },
    { actorUserId: 21 }
  );

  const likerEvent = JSON.parse(liker.chunks.at(-1).split("data: ")[1]);
  const otherEvent = JSON.parse(otherUser.chunks.at(-1).split("data: ")[1]);
  assert.equal(likerEvent.likes_count, 3);
  assert.equal(likerEvent.is_liked, true);
  assert.equal(otherEvent.likes_count, 3);
  assert.equal("is_liked" in otherEvent, false);
  assert.equal("liked" in otherEvent, false);

  liker.emit("close");
  otherUser.emit("close");
});

test("feed writes and the real-time stream require a valid JWT", async (t) => {
  const app = express();
  app.use(express.json());
  app.use("/anonymous-capsule", anonymousCapsuleRouter);
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}/anonymous-capsule`;
  const postResponse = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      user_id: 21,
      emoticon_id: 1,
      content: "A forged identity must not be trusted.",
    }),
  });
  const streamResponse = await fetch(`${baseUrl}/events`);

  assert.equal(postResponse.status, 401);
  assert.equal(streamResponse.status, 401);
});
