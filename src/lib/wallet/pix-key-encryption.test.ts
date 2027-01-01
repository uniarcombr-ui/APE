import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { decryptPixKey, encryptPixKey } from "./pix-key-encryption";

describe("Pix key encryption", () => {
  beforeEach(() => {
    vi.stubEnv("PIX_KEY_ENCRYPTION_KEY", "11".repeat(32));
  });

  it("round-trips without storing the plaintext", () => {
    const secret = "joao@example.com";
    const ciphertext = encryptPixKey(secret);
    expect(ciphertext).not.toContain(secret);
    expect(decryptPixKey(ciphertext)).toBe(secret);
  });

  it("accepts a 64-character high-entropy secret that is not hexadecimal", () => {
    vi.stubEnv("PIX_KEY_ENCRYPTION_KEY", "Z".repeat(64));
    const ciphertext = encryptPixKey("11999990000");
    expect(decryptPixKey(ciphertext)).toBe("11999990000");
  });

  it("accepts a canonical base64 secret representing exactly 32 bytes", () => {
    const secret = Buffer.alloc(32, 7).toString("base64");
    vi.stubEnv("PIX_KEY_ENCRYPTION_KEY", secret);
    const ciphertext = encryptPixKey("jogador@example.com");
    expect(decryptPixKey(ciphertext)).toBe("jogador@example.com");
  });

  it("uses a fresh nonce for every encryption", () => {
    const a = encryptPixKey("key");
    const b = encryptPixKey("key");
    expect(a).not.toBe(b);
    expect(decryptPixKey(a)).toBe("key");
    expect(decryptPixKey(b)).toBe("key");
  });

  it("rejects tampered ciphertext", () => {
    const ciphertext = encryptPixKey("secret");
    const parts = ciphertext.split(".");
    parts[2] = Buffer.from("tampered").toString("base64url");
    expect(() => decryptPixKey(parts.join("."))).toThrow();
  });
});
