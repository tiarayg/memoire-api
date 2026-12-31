import { randomUUID } from "node:crypto";
import pg from "pg";
import { pool } from "../../db/index.js";

const CHANNEL = "memoire_anonymous_wall_events";
const MAX_SEEN_EVENT_IDS = 500;
const subscribers = new Set();
const seenEventIds = new Set();

let pubSubEnabled = false;
let listenClient = null;
let reconnectTimer = null;
let reconnectDelayMs = 1000;
let isShuttingDown = false;

function rememberEventId(eventId) {
  if (!eventId) return false;
  if (seenEventIds.has(eventId)) return true;

  seenEventIds.add(eventId);
  if (seenEventIds.size > MAX_SEEN_EVENT_IDS) {
    const oldest = seenEventIds.values().next().value;
    if (oldest !== undefined) seenEventIds.delete(oldest);
  }
  return false;
}

function removeSubscriber(subscriber) {
  clearInterval(subscriber.heartbeat);
  subscribers.delete(subscriber);
}

function formatPayloadForSubscriber(event, actorUserId, subscriber) {
  if (event.type === "post_created") {
    return {
      ...event,
      item: {
        ...event.item,
        can_delete:
          subscriber.isAdmin ||
          (actorUserId !== undefined &&
            subscriber.userId === Number(actorUserId)),
      },
    };
  }

  if (event.type === "like_changed") {
    const payload = {
      type: event.type,
      id: event.id,
      likes_count: event.likes_count,
    };
    if (subscriber.userId === Number(actorUserId)) {
      payload.is_liked = event.liked;
    }
    return payload;
  }

  return event;
}

export function broadcastToSubscribers(event, { actorUserId } = {}) {
  for (const subscriber of subscribers) {
    const payload = formatPayloadForSubscriber(event, actorUserId, subscriber);

    try {
      if (!subscriber.res.destroyed) {
        subscriber.res.write(
          `event: anonymous-wall\ndata: ${JSON.stringify(payload)}\n\n`
        );
      } else {
        removeSubscriber(subscriber);
      }
    } catch (error) {
      removeSubscriber(subscriber);
      console.error("[Anonymous Wall SSE]", error);
    }
  }
}

function scheduleReconnect() {
  if (isShuttingDown || !pubSubEnabled || reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    void connectListener();
  }, reconnectDelayMs);
  reconnectTimer.unref?.();
  reconnectDelayMs = Math.min(reconnectDelayMs * 2, 15000);
}

async function connectListener() {
  if (isShuttingDown || !pubSubEnabled || !process.env.DATABASE_URL) return;
  if (listenClient) return;

  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 10_000,
  });

  client.on("notification", (msg) => {
    if (msg.channel !== CHANNEL || !msg.payload) return;
    try {
      const message = JSON.parse(msg.payload);
      if (!message?.event || rememberEventId(message.eventId)) return;
      broadcastToSubscribers(message.event, {
        actorUserId: message.actorUserId,
      });
    } catch (error) {
      console.error("[Anonymous Wall PubSub Parse]", error);
    }
  });

  const handleDisconnect = (error) => {
    if (listenClient === client) {
      listenClient = null;
    }
    if (error && !isShuttingDown) {
      console.error("[Anonymous Wall PubSub Disconnect]", error.message);
    }
    scheduleReconnect();
  };

  client.on("error", handleDisconnect);
  client.on("end", () => handleDisconnect());

  try {
    await client.connect();
    await client.query(`LISTEN ${CHANNEL}`);
    if (isShuttingDown) {
      await client.end().catch(() => {});
      return;
    }
    listenClient = client;
    reconnectDelayMs = 1000;
  } catch (error) {
    await client.end().catch(() => {});
    handleDisconnect(error);
  }
}

export async function initAnonymousWallPubSub() {
  if (!process.env.DATABASE_URL) return;
  isShuttingDown = false;
  pubSubEnabled = true;
  await connectListener();
}

export async function closeAnonymousWallPubSub() {
  isShuttingDown = true;
  pubSubEnabled = false;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  const client = listenClient;
  listenClient = null;
  if (client) {
    await client.end().catch(() => {});
  }
}

export function streamAnonymousWall(req, res) {
  const userId = Number(req.user?.id);
  if (!Number.isInteger(userId) || userId < 1) {
    return res.status(401).end();
  }

  res.status(200);
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();
  res.write(": connected\n\n");

  const subscriber = {
    res,
    userId,
    isAdmin: Boolean(req.user?.is_admin),
    heartbeat: setInterval(() => {
      if (!res.destroyed) res.write(": keep-alive\n\n");
    }, 25000),
  };
  subscriber.heartbeat.unref?.();
  subscribers.add(subscriber);
  res.on("close", () => removeSubscriber(subscriber));
}

export function publishAnonymousWallEvent(event, { actorUserId } = {}) {
  const eventId = randomUUID();
  rememberEventId(eventId);
  broadcastToSubscribers(event, { actorUserId });

  if (pubSubEnabled && process.env.DATABASE_URL) {
    const notification = JSON.stringify({
      eventId,
      event,
      actorUserId: actorUserId === undefined ? undefined : Number(actorUserId),
    });
    void pool
      .query("SELECT pg_notify($1, $2)", [CHANNEL, notification])
      .catch((error) => {
        console.error("[Anonymous Wall PubSub Notify]", error.message);
      });
  }
}
