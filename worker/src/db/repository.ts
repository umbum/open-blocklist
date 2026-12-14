import { buildDistPayloads } from "../domain/blocklist.js";
import type {
  DistOutputs,
  NormalizedBlockedEntry,
  PlatformConfig,
  StoredBlockedRow,
} from "../domain/types.js";

const INSERT_CHUNK_SIZE = 14; // 14 rows * 7 params = 98 params (< D1 100-param limit per statement)

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function generateRandomToken(byteLength = 24): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function upsertContribution(
  db: D1Database,
  participantHash: string,
  platform: string,
  entries: NormalizedBlockedEntry[],
  nowIso: string = new Date().toISOString(),
): Promise<{ savedCount: number; updatedAt: string }> {
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO contributors (participant_hash, platform, updated_at)
         VALUES (?1, ?2, ?3)
         ON CONFLICT(participant_hash, platform) DO UPDATE SET updated_at = excluded.updated_at`,
      )
      .bind(participantHash, platform, nowIso),
    db
      .prepare(
        `DELETE FROM blocked_entries WHERE participant_hash = ?1 AND platform = ?2`,
      )
      .bind(participantHash, platform),
  ];

  for (let i = 0; i < entries.length; i += INSERT_CHUNK_SIZE) {
    const chunk = entries.slice(i, i + INSERT_CHUNK_SIZE);
    const placeholders = chunk
      .map((_, idx) => {
        const base = idx * 7;
        return `(?${base + 1}, ?${base + 2}, ?${base + 3}, ?${base + 4}, ?${base + 5}, ?${base + 6}, ?${base + 7})`;
      })
      .join(", ");
    const params: unknown[] = [];
    for (const entry of chunk) {
      params.push(
        participantHash,
        platform,
        entry.account_key,
        entry.platform_id,
        entry.handle,
        JSON.stringify(entry.tags),
        nowIso,
      );
    }
    statements.push(
      db
        .prepare(
          `INSERT INTO blocked_entries
           (participant_hash, platform, account_key, platform_id, handle, tags_json, updated_at)
           VALUES ${placeholders}`,
        )
        .bind(...params),
    );
  }

  await db.batch(statements);
  return { savedCount: entries.length, updatedAt: nowIso };
}

export async function getPlatformDist(
  db: D1Database,
  platformId: string,
  cfg: PlatformConfig,
  nowIso: string = new Date().toISOString(),
): Promise<DistOutputs> {
  const countResult = await db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM contributors WHERE platform = ?1`,
    )
    .bind(platformId)
    .first<{ cnt: number }>();

  const totalParticipants = Number(countResult?.cnt ?? 0);

  const rowsResult = await db
    .prepare(
      `SELECT participant_hash, account_key, handle, tags_json, updated_at
       FROM blocked_entries
       WHERE platform = ?1`,
    )
    .bind(platformId)
    .all<StoredBlockedRow>();

  return buildDistPayloads(
    platformId,
    cfg,
    totalParticipants,
    rowsResult.results ?? [],
    nowIso,
  );
}

export async function getContributorEntryCount(
  db: D1Database,
  participantHash: string,
  platform: string,
): Promise<{ count: number; updatedAt: string | null }> {
  const meta = await db
    .prepare(
      `SELECT updated_at FROM contributors WHERE participant_hash = ?1 AND platform = ?2`,
    )
    .bind(participantHash, platform)
    .first<{ updated_at: string }>();

  const countRes = await db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM blocked_entries WHERE participant_hash = ?1 AND platform = ?2`,
    )
    .bind(participantHash, platform)
    .first<{ cnt: number }>();

  return {
    count: Number(countRes?.cnt ?? 0),
    updatedAt: meta?.updated_at ?? null,
  };
}

export async function createUploadToken(
  db: D1Database,
  participantHash: string,
  platform: string,
  ttlSeconds = 900,
): Promise<{ token: string; expiresAt: string }> {
  const rawToken = `ob_${generateRandomToken(20)}`;
  const tokenHash = await sha256Hex(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000).toISOString();

  await db
    .prepare(
      `INSERT INTO upload_tokens (token_hash, participant_hash, platform, expires_at, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5)`,
    )
    .bind(tokenHash, participantHash, platform, expiresAt, now.toISOString())
    .run();

  return { token: rawToken, expiresAt };
}

export async function consumeUploadToken(
  db: D1Database,
  rawToken: string,
  expectedPlatform: string,
): Promise<{ participantHash: string } | null> {
  const tokenHash = await sha256Hex(rawToken.trim());
  const nowIso = new Date().toISOString();

  // Atomically mark unused & unexpired token as used.
  const result = await db
    .prepare(
      `UPDATE upload_tokens
       SET used_at = ?1
       WHERE token_hash = ?2
         AND platform = ?3
         AND used_at IS NULL
         AND expires_at > ?1
       RETURNING participant_hash`,
    )
    .bind(nowIso, tokenHash, expectedPlatform)
    .first<{ participant_hash: string }>();

  if (!result?.participant_hash) return null;
  return { participantHash: result.participant_hash };
}
