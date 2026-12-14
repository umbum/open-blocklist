export interface RecommendedPolicy {
  max_per_session: number;
  delay_seconds: number[];
}

export interface PlatformConfig {
  display_name: string;
  profile_url_template: string;
  case_sensitive_handle: boolean;
  handle_prefix: string;
  recommended_policy: RecommendedPolicy;
  agent_guide: string;
  dist_dir: string;
  contributors_dir: string;
}

export interface PlatformRegistry {
  schema_version: number;
  platforms: Record<string, PlatformConfig>;
}

export interface BlockedInputItem {
  platform_id?: string | null;
  handle: string;
  tags?: string[];
}

export interface NormalizedBlockedEntry {
  account_key: string;
  platform_id: string | null;
  handle: string;
  tags: string[];
}

export interface StoredBlockedRow {
  participant_hash: string;
  account_key: string;
  handle: string;
  tags_json: string;
  updated_at: string;
}

export interface AggregatedAccount {
  key: string;
  handle: string;
  profile_url: string;
  block_count: number;
  ratio: number;
  tags?: string[];
}

export interface DistOutputs {
  summary: Record<string, unknown>;
  top50: Record<string, unknown>;
  full: Record<string, unknown>;
}

export interface Env {
  DB: D1Database;
  SERVER_SECRET: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  KAKAO_CLIENT_ID?: string;
  KAKAO_CLIENT_SECRET?: string;
}
