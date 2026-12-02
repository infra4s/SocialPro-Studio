import { describe, expect, it } from "vitest";
import { generateToken, isTokenShape, sha256Hex } from "../tokens";

describe("link tokens", () => {
  it("generates 64-char hex tokens that are unique", () => {
    const a = generateToken();
    expect(isTokenShape(a)).toBe(true);
    expect(a).not.toBe(generateToken());
  });
  it("stores a SHA-256 hash, never the token itself", async () => {
    const t = generateToken();
    const h = await sha256Hex(t);
    expect(h).toMatch(/^[a-f0-9]{64}$/);
    expect(h).not.toBe(t);
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("rejects malformed tokens", () => {
    expect(isTokenShape("abc")).toBe(false);
  });
});
