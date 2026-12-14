import type {
  AggregatedAccount,
  BlockedInputItem,
  DistOutputs,
  NormalizedBlockedEntry,
  PlatformConfig,
  StoredBlockedRow,
} from "./types.js";

export const SCHEMA_VERSION = 1;
export const TOP_SLICE_LIMIT = 50;
export const MAX_ENTRIES_PER_CONTRIBUTION = 5000;
export const MAX_TAGS_PER_ENTRY = 5;

export function normalizeHandle(
  raw: string,
  prefix: string,
  caseSensitive: boolean,
): string {
  let handle = raw.trim();
  if (prefix && handle.startsWith(prefix)) {
    handle = handle.slice(prefix.length);
  }
  handle = handle.replace(/\/+$/, "");
  // Extract handle if a full profile URL was pasted.
  const urlMatch = handle.match(/^https?:\/\/(?:www\.)?[^/]+\/([^/?#]+)/i);
  if (urlMatch) {
    handle = urlMatch[1];
  }
  handle = handle.trim();
  return caseSensitive ? handle : handle.toLowerCase();
}

export function normalizeTags(rawTags: unknown): string[] {
  if (!Array.isArray(rawTags)) return [];
  const unique = new Set<string>();
  for (const tag of rawTags) {
    if (typeof tag === "string") {
      const cleaned = tag.trim().toLowerCase().slice(0, 32);
      if (cleaned) unique.add(cleaned);
      if (unique.size >= MAX_TAGS_PER_ENTRY) break;
    }
  }
  return Array.from(unique).sort();
}

export function normalizeBlockedEntries(
  items: unknown[],
  cfg: PlatformConfig,
): NormalizedBlockedEntry[] {
  const deduped = new Map<string, NormalizedBlockedEntry>();

  for (const rawItem of items) {
    if (deduped.size >= MAX_ENTRIES_PER_CONTRIBUTION) break;

    let rawHandle = "";
    let rawPlatformId: string | null = null;
    let rawTags: unknown = [];

    if (typeof rawItem === "string") {
      rawHandle = rawItem;
    } else if (rawItem && typeof rawItem === "object") {
      const obj = rawItem as Partial<BlockedInputItem>;
      rawHandle = typeof obj.handle === "string" ? obj.handle : "";
      rawPlatformId =
        typeof obj.platform_id === "string" && obj.platform_id.trim()
          ? obj.platform_id.trim()
          : null;
      rawTags = obj.tags;
    } else {
      continue;
    }

    const handle = normalizeHandle(
      rawHandle,
      cfg.handle_prefix,
      cfg.case_sensitive_handle,
    );
    const accountKey = rawPlatformId || handle;
    if (!handle || !accountKey) continue;

    if (!deduped.has(accountKey)) {
      deduped.set(accountKey, {
        account_key: accountKey,
        platform_id: rawPlatformId,
        handle,
        tags: normalizeTags(rawTags),
      });
    }
  }

  return Array.from(deduped.values());
}

/**
 * Parses Instagram official data export JSON (blocked_profiles.json) or
 * plain newline/comma-separated handle lists into BlockedInputItem[].
 */
export function parseRawBlocklistInput(rawText: string): BlockedInputItem[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed
          .map((item): BlockedInputItem | null => {
            if (typeof item === "string") return { handle: item };
            if (item && typeof item === "object") {
              const obj = item as Record<string, unknown>;
              const handle =
                typeof obj.handle === "string"
                  ? obj.handle
                  : typeof obj.username === "string"
                    ? obj.username
                    : "";
              if (!handle) return null;
              return {
                handle,
                platform_id:
                  typeof obj.platform_id === "string" ? obj.platform_id : undefined,
                tags: Array.isArray(obj.tags)
                  ? obj.tags.filter((t): t is string => typeof t === "string")
                  : undefined,
              };
            }
            return null;
          })
          .filter((x): x is BlockedInputItem => x !== null);
      }
      if (parsed && typeof parsed === "object") {
        const obj = parsed as Record<string, unknown>;
        // Instagram official export format: { relationships_blocked_users: [{ title: "username", string_list_data: [...] }] }
        const igList = obj.relationships_blocked_users;
        if (Array.isArray(igList)) {
          const items: BlockedInputItem[] = [];
          for (const entry of igList) {
            if (!entry || typeof entry !== "object") continue;
            const rec = entry as Record<string, unknown>;
            const title = typeof rec.title === "string" ? rec.title.trim() : "";
            let handle = title;
            if (!handle && Array.isArray(rec.string_list_data)) {
              const first = rec.string_list_data[0] as Record<string, unknown> | undefined;
              if (first && typeof first.value === "string") {
                handle = first.value.trim();
              }
            }
            if (handle) items.push({ handle });
          }
          return items;
        }
        // Standard open-blocklist format: { blocked: [...] }
        if (Array.isArray(obj.blocked)) {
          return parseRawBlocklistInput(JSON.stringify(obj.blocked));
        }
      }
    } catch {
      // Fall through to plain-text line parsing.
    }
  }

  return trimmed
    .split(/[\r\n,]+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((handle) => ({ handle }));
}

export function buildDistPayloads(
  platformId: string,
  cfg: PlatformConfig,
  totalParticipants: number,
  rows: StoredBlockedRow[],
  nowIso: string,
): DistOutputs {
  const accountsMap = new Map<
    string,
    {
      key: string;
      handle: string;
      handleUpdatedAt: string;
      contributors: Set<string>;
      tagCounts: Map<string, number>;
    }
  >();

  for (const row of rows) {
    let entry = accountsMap.get(row.account_key);
    if (!entry) {
      entry = {
        key: row.account_key,
        handle: row.handle,
        handleUpdatedAt: row.updated_at,
        contributors: new Set<string>(),
        tagCounts: new Map<string, number>(),
      };
      accountsMap.set(row.account_key, entry);
    }

    if (row.updated_at > entry.handleUpdatedAt) {
      entry.handle = row.handle;
      entry.handleUpdatedAt = row.updated_at;
    }

    if (!entry.contributors.has(row.participant_hash)) {
      entry.contributors.add(row.participant_hash);
      let tags: string[] = [];
      try {
        tags = normalizeTags(JSON.parse(row.tags_json));
      } catch {
        tags = [];
      }
      for (const tag of tags) {
        entry.tagCounts.set(tag, (entry.tagCounts.get(tag) ?? 0) + 1);
      }
    }
  }

  const accounts: AggregatedAccount[] = [];
  for (const entry of accountsMap.values()) {
    const count = entry.contributors.size;
    const ratio =
      totalParticipants > 0
        ? Math.round((count / totalParticipants) * 10000) / 10000
        : 0;
    const sortedTags = Array.from(entry.tagCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([tag]) => tag);

    const account: AggregatedAccount = {
      key: entry.key,
      handle: entry.handle,
      profile_url: cfg.profile_url_template.replace("{handle}", entry.handle),
      block_count: count,
      ratio,
    };
    if (sortedTags.length > 0) {
      account.tags = sortedTags;
    }
    accounts.push(account);
  }

  accounts.sort(
    (a, b) => b.block_count - a.block_count || a.handle.localeCompare(b.handle),
  );

  const full = {
    schema_version: SCHEMA_VERSION,
    platform: platformId,
    total_participants: totalParticipants,
    total_accounts: accounts.length,
    updated_at: nowIso,
    recommended_policy: cfg.recommended_policy,
    accounts,
  };

  const top50 = {
    schema_version: SCHEMA_VERSION,
    platform: platformId,
    slice: `top-${TOP_SLICE_LIMIT}`,
    total_participants: totalParticipants,
    total_accounts: accounts.length,
    updated_at: nowIso,
    recommended_policy: cfg.recommended_policy,
    accounts: accounts.slice(0, TOP_SLICE_LIMIT),
  };

  const summary = {
    schema_version: SCHEMA_VERSION,
    platform: platformId,
    display_name: cfg.display_name,
    total_participants: totalParticipants,
    total_accounts: accounts.length,
    updated_at: nowIso,
    recommended_policy: cfg.recommended_policy,
    threshold_counts: {
      ratio_ge_0_10: accounts.filter((a) => a.ratio >= 0.1).length,
      ratio_ge_0_05: accounts.filter((a) => a.ratio >= 0.05).length,
      count_ge_5: accounts.filter((a) => a.block_count >= 5).length,
      count_ge_2: accounts.filter((a) => a.block_count >= 2).length,
    },
    files: {
      top_50: "top-50.json",
      full: "full.json",
    },
  };

  return { summary, top50, full };
}
