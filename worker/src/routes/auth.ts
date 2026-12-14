import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import {
  deriveParticipantHash,
  signSessionToken,
  verifySessionToken,
  type OAuthProvider,
  type SessionPayload,
} from "../auth/crypto.js";
import {
  buildAuthorizeUrl,
  exchangeCodeForSubjectId,
  getOAuthConfig,
} from "../auth/oauth.js";
import {
  generateRandomToken,
  getContributorEntryCount,
} from "../db/repository.js";
import type { Env } from "../domain/types.js";
import { REGISTRY } from "../platform-assets.js";

export const SESSION_COOKIE_NAME = "ob_session";
const STATE_COOKIE_NAME = "ob_oauth_state";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export async function getSession(
  c: { env: Env },
  cookieValue: string | undefined,
): Promise<SessionPayload | null> {
  if (!cookieValue || !c.env.SERVER_SECRET) return null;
  return verifySessionToken(c.env.SERVER_SECRET, cookieValue);
}

function isSecureRequest(url: string): boolean {
  return new URL(url).protocol === "https:";
}

function parseProvider(raw: string): OAuthProvider | null {
  if (raw === "google" || raw === "kakao") return raw;
  return null;
}

export const authRoutes = new Hono<{ Bindings: Env }>();

authRoutes.get("/auth/:provider", (c) => {
  const provider = parseProvider(c.req.param("provider"));
  if (!provider) return c.text("Unsupported OAuth provider", 404);

  const cfg = getOAuthConfig(c.env, provider);
  if (!cfg) {
    return c.text(`OAuth provider '${provider}' is not configured on this server.`, 503);
  }

  const origin = new URL(c.req.url).origin;
  const redirectUri = `${origin}/auth/${provider}/callback`;
  const state = generateRandomToken(16);

  setCookie(c, STATE_COOKIE_NAME, `${provider}:${state}`, {
    httpOnly: true,
    secure: isSecureRequest(c.req.url),
    sameSite: "Lax",
    path: "/",
    maxAge: 600,
  });

  return c.redirect(buildAuthorizeUrl(cfg, redirectUri, state));
});

authRoutes.get("/auth/:provider/callback", async (c) => {
  const provider = parseProvider(c.req.param("provider"));
  if (!provider) return c.text("Unsupported OAuth provider", 404);

  const cfg = getOAuthConfig(c.env, provider);
  if (!cfg || !c.env.SERVER_SECRET) {
    return c.text("OAuth or server secret is not configured.", 503);
  }

  const code = c.req.query("code");
  const state = c.req.query("state");
  const expectedState = getCookie(c, STATE_COOKIE_NAME);
  deleteCookie(c, STATE_COOKIE_NAME, { path: "/" });

  if (!code || !state || expectedState !== `${provider}:${state}`) {
    return c.text("Invalid or expired OAuth state.", 400);
  }

  const origin = new URL(c.req.url).origin;
  const redirectUri = `${origin}/auth/${provider}/callback`;

  try {
    const subjectId = await exchangeCodeForSubjectId(cfg, code, redirectUri);
    const participantHash = await deriveParticipantHash(
      c.env.SERVER_SECRET,
      provider,
      subjectId,
    );
    const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
    const token = await signSessionToken(c.env.SERVER_SECRET, {
      participantHash,
      provider,
      exp,
    });

    setCookie(c, SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      secure: isSecureRequest(c.req.url),
      sameSite: "Lax",
      path: "/",
      maxAge: SESSION_TTL_SECONDS,
    });

    return c.redirect("/contribute");
  } catch (err) {
    console.error("OAuth callback error:", err);
    return c.text("Authentication failed. Please try again.", 502);
  }
});

authRoutes.post("/auth/logout", (c) => {
  deleteCookie(c, SESSION_COOKIE_NAME, { path: "/" });
  return c.json({ ok: true });
});

authRoutes.get("/api/me", async (c) => {
  const session = await getSession(c, getCookie(c, SESSION_COOKIE_NAME));
  const providers = {
    google: Boolean(getOAuthConfig(c.env, "google")),
    kakao: Boolean(getOAuthConfig(c.env, "kakao")),
  };

  if (!session) {
    return c.json({ authenticated: false, providers });
  }

  const contributions: Record<string, { count: number; updatedAt: string | null }> = {};
  for (const platformId of Object.keys(REGISTRY.platforms)) {
    contributions[platformId] = await getContributorEntryCount(
      c.env.DB,
      session.participantHash,
      platformId,
    );
  }

  return c.json({
    authenticated: true,
    provider: session.provider,
    participant_id_preview: session.participantHash.slice(0, 8),
    providers,
    contributions,
  });
});
