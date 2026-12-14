import type { Env } from "../domain/types.js";
import type { OAuthProvider } from "./crypto.js";

export interface OAuthProviderConfig {
  provider: OAuthProvider;
  clientId: string;
  clientSecret: string;
  authorizeUrl: string;
  tokenUrl: string;
  userInfoUrl: string;
  scope?: string;
}

export function getOAuthConfig(
  env: Env,
  provider: OAuthProvider,
): OAuthProviderConfig | null {
  if (provider === "google") {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return null;
    return {
      provider: "google",
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
      tokenUrl: "https://oauth2.googleapis.com/token",
      userInfoUrl: "https://openidconnect.googleapis.com/v1/userinfo",
      scope: "openid",
    };
  }

  if (provider === "kakao") {
    if (!env.KAKAO_CLIENT_ID || !env.KAKAO_CLIENT_SECRET) return null;
    return {
      provider: "kakao",
      clientId: env.KAKAO_CLIENT_ID,
      clientSecret: env.KAKAO_CLIENT_SECRET,
      authorizeUrl: "https://kauth.kakao.com/oauth/authorize",
      tokenUrl: "https://kauth.kakao.com/oauth/token",
      userInfoUrl: "https://kapi.kakao.com/v2/user/me",
    };
  }

  return null;
}

export function buildAuthorizeUrl(
  cfg: OAuthProviderConfig,
  redirectUri: string,
  state: string,
): string {
  const url = new URL(cfg.authorizeUrl);
  url.searchParams.set("client_id", cfg.clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", state);
  if (cfg.scope) {
    url.searchParams.set("scope", cfg.scope);
  }
  return url.toString();
}

export async function exchangeCodeForSubjectId(
  cfg: OAuthProviderConfig,
  code: string,
  redirectUri: string,
): Promise<string> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
  });

  const tokenResp = await fetch(cfg.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  if (!tokenResp.ok) {
    throw new Error(`OAuth token exchange failed (${cfg.provider}: ${tokenResp.status})`);
  }

  const tokenData = (await tokenResp.json()) as { access_token?: string };
  if (!tokenData.access_token) {
    throw new Error(`Missing access_token from ${cfg.provider}`);
  }

  const userResp = await fetch(cfg.userInfoUrl, {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  if (!userResp.ok) {
    throw new Error(`OAuth userinfo fetch failed (${cfg.provider}: ${userResp.status})`);
  }

  const userData = (await userResp.json()) as Record<string, unknown>;
  if (cfg.provider === "google" && typeof userData.sub === "string" && userData.sub) {
    return userData.sub;
  }
  if (cfg.provider === "kakao" && (typeof userData.id === "number" || typeof userData.id === "string")) {
    return String(userData.id);
  }

  throw new Error(`Unable to extract subject ID from ${cfg.provider} userinfo`);
}
