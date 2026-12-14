import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import {
  consumeUploadToken,
  createUploadToken,
  upsertContribution,
} from "../db/repository.js";
import {
  normalizeBlockedEntries,
  parseRawBlocklistInput,
} from "../domain/blocklist.js";
import type { Env } from "../domain/types.js";
import { REGISTRY } from "../platform-assets.js";
import { getSession, SESSION_COOKIE_NAME } from "./auth.js";

export const contributeRoutes = new Hono<{ Bindings: Env }>();

contributeRoutes.post("/api/upload-token", async (c) => {
  const session = await getSession(c, getCookie(c, SESSION_COOKIE_NAME));
  if (!session) return c.json({ error: "Authentication required" }, 401);

  let body: { platform?: string } = {};
  try {
    body = await c.req.json();
  } catch {
    body = {};
  }

  const platform = body.platform || "instagram";
  if (!REGISTRY.platforms[platform]) {
    return c.json({ error: `Unknown platform: ${platform}` }, 400);
  }

  const issued = await createUploadToken(
    c.env.DB,
    session.participantHash,
    platform,
    900,
  );
  return c.json({
    platform,
    upload_token: issued.token,
    expires_at: issued.expiresAt,
  });
});

contributeRoutes.post("/api/contribute", async (c) => {
  let body: {
    platform?: string;
    blocked?: unknown[];
    raw?: string;
    upload_token?: string;
  };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const platform = body.platform || "instagram";
  const cfg = REGISTRY.platforms[platform];
  if (!cfg) {
    return c.json({ error: `Unknown platform: ${platform}` }, 400);
  }

  // Authenticate via either HttpOnly session cookie or one-time upload token.
  let participantHash: string | null = null;
  const authHeader = c.req.header("Authorization") || "";
  const bearerToken = authHeader.startsWith("Bearer ")
    ? authHeader.slice("Bearer ".length).trim()
    : body.upload_token?.trim();

  if (bearerToken) {
    const consumed = await consumeUploadToken(c.env.DB, bearerToken, platform);
    if (!consumed) {
      return c.json({ error: "Invalid, expired, or already used upload token" }, 401);
    }
    participantHash = consumed.participantHash;
  } else {
    const session = await getSession(c, getCookie(c, SESSION_COOKIE_NAME));
    if (!session) {
      return c.json({ error: "Authentication required" }, 401);
    }
    participantHash = session.participantHash;
  }

  const rawItems: unknown[] = Array.isArray(body.blocked)
    ? body.blocked
    : typeof body.raw === "string"
      ? parseRawBlocklistInput(body.raw)
      : [];

  const normalized = normalizeBlockedEntries(rawItems, cfg);
  const result = await upsertContribution(
    c.env.DB,
    participantHash,
    platform,
    normalized,
  );

  return c.json({
    ok: true,
    platform,
    saved_count: result.savedCount,
    updated_at: result.updatedAt,
  });
});
