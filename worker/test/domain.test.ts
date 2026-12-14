import { describe, expect, it } from "vitest";
import {
  buildDistPayloads,
  normalizeBlockedEntries,
  normalizeHandle,
  parseRawBlocklistInput,
} from "../src/domain/blocklist.js";
import type { PlatformConfig } from "../src/domain/types.js";

const IG_CFG: PlatformConfig = {
  display_name: "Instagram",
  profile_url_template: "https://www.instagram.com/{handle}/",
  case_sensitive_handle: false,
  handle_prefix: "@",
  recommended_policy: {
    max_per_session: 20,
    delay_seconds: [3, 6],
  },
  agent_guide: "platforms/instagram/AGENT.md",
  dist_dir: "platforms/instagram/dist",
  contributors_dir: "platforms/instagram/contributors",
};

describe("domain/blocklist", () => {
  it("normalizes handles from @prefix, uppercase, and profile URLs", () => {
    expect(normalizeHandle("@Spam_User/", "@", false)).toBe("spam_user");
    expect(
      normalizeHandle("https://www.instagram.com/MyNameIsDark1/?hl=ko", "@", false),
    ).toBe("mynameisdark1");
  });

  it("parses Instagram official blocked_profiles.json export", () => {
    const raw = JSON.stringify({
      relationships_blocked_users: [
        { title: "mynameisdark1", string_list_data: [{ timestamp: 1700000000 }] },
        { title: "", string_list_data: [{ value: "gogoker188" }] },
      ],
    });
    const parsed = parseRawBlocklistInput(raw);
    expect(parsed).toEqual([
      { handle: "mynameisdark1" },
      { handle: "gogoker188" },
    ]);
  });

  it("deduplicates entries and normalizes optional tags", () => {
    const entries = normalizeBlockedEntries(
      [
        { platform_id: "1001", handle: "@SpamA", tags: ["Spam", "ad", "spam"] },
        { platform_id: "1001", handle: "@SpamA_dup", tags: ["scam"] },
        "@OnlyHandle",
      ],
      IG_CFG,
    );
    expect(entries).toEqual([
      { account_key: "1001", platform_id: "1001", handle: "spama", tags: ["ad", "spam"] },
      { account_key: "onlyhandle", platform_id: null, handle: "onlyhandle", tags: [] },
    ]);
  });

  it("builds summary, top-50, and full payloads matching schema", () => {
    const dist = buildDistPayloads(
      "instagram",
      IG_CFG,
      2,
      [
        {
          participant_hash: "p1",
          account_key: "1001",
          handle: "old_spam",
          tags_json: '["spam","ad"]',
          updated_at: "2026-12-01T00:00:00Z",
        },
        {
          participant_hash: "p2",
          account_key: "1001",
          handle: "new_spam",
          tags_json: '["spam"]',
          updated_at: "2026-12-10T00:00:00Z",
        },
        {
          participant_hash: "p2",
          account_key: "single_target",
          handle: "single_target",
          tags_json: "[]",
          updated_at: "2026-12-10T00:00:00Z",
        },
      ],
      "2026-12-14T00:00:00Z",
    );

    expect(dist.summary).toMatchObject({
      platform: "instagram",
      total_participants: 2,
      total_accounts: 2,
      threshold_counts: {
        ratio_ge_0_10: 2,
        ratio_ge_0_05: 2,
        count_ge_5: 0,
        count_ge_2: 1,
      },
    });

    const accounts = (dist.full as { accounts: Array<Record<string, unknown>> }).accounts;
    expect(accounts[0]).toEqual({
      key: "1001",
      handle: "new_spam",
      profile_url: "https://www.instagram.com/new_spam/",
      block_count: 2,
      ratio: 1,
      tags: ["spam", "ad"],
    });
    expect(accounts[1]).toEqual({
      key: "single_target",
      handle: "single_target",
      profile_url: "https://www.instagram.com/single_target/",
      block_count: 1,
      ratio: 0.5,
    });
  });
});
