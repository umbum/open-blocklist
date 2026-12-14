import { describe, expect, it } from "vitest";
import {
  deriveParticipantHash,
  signSessionToken,
  verifySessionToken,
} from "../src/auth/crypto.js";

const SECRET = "test-secret-key-for-unit-tests-only";

describe("auth/crypto", () => {
  it("derives deterministic provider-scoped HMAC participant hashes", async () => {
    const g1 = await deriveParticipantHash(SECRET, "google", "12345");
    const g2 = await deriveParticipantHash(SECRET, "google", "12345");
    const k1 = await deriveParticipantHash(SECRET, "kakao", "12345");

    expect(g1).toBe(g2);
    expect(g1).not.toBe(k1);
    expect(g1).toHaveLength(64);
  });

  it("signs and verifies session tokens and rejects tampered or expired tokens", async () => {
    const token = await signSessionToken(SECRET, {
      participantHash: "abc123",
      provider: "kakao",
      exp: 2000,
    });

    const verified = await verifySessionToken(SECRET, token, 1500);
    expect(verified).toEqual({
      participantHash: "abc123",
      provider: "kakao",
      exp: 2000,
    });

    expect(await verifySessionToken(SECRET, token, 2000)).toBeNull();
    expect(await verifySessionToken("wrong-secret", token, 1500)).toBeNull();
    expect(await verifySessionToken(SECRET, `${token}x`, 1500)).toBeNull();
  });
});
