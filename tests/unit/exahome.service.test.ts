import { describe, expect, it } from "vitest";
import {
  exahomeAcMideaSchema,
  exahomeConfigUpsertSchema,
  exahomeLayoutSchema,
  exahomeLogsQuerySchema,
  exahomePressButtonSchema,
  exahomeSyncStateSchema,
  exahomeTestConnectionSchema,
} from "~~/server/model/exahome.model";
import {
  decryptExaHomeSecret,
  encryptExaHomeSecret,
  maskExaHomeSecret,
  normalizeExaHomeUrl,
  parseSseEventsChunk,
} from "~~/server/services/exahome.service";

describe("ExaHome Service - URL, Masking & Crypto Utilities", () => {
  it("normalizes ExaHome URLs and strips trailing slashes and /api/v1", () => {
    expect(normalizeExaHomeUrl("https://home.eka-dev.cloud/")).toBe("https://home.eka-dev.cloud");
    expect(normalizeExaHomeUrl("https://home.eka-dev.cloud/api/v1/")).toBe("https://home.eka-dev.cloud");
    expect(normalizeExaHomeUrl("http://127.0.0.1:5050///")).toBe("http://127.0.0.1:5050");
  });

  it("rejects empty, malformed, or non-http(s) URLs", () => {
    expect(() => normalizeExaHomeUrl("")).toThrow();
    expect(() => normalizeExaHomeUrl("not-a-url")).toThrow();
    expect(() => normalizeExaHomeUrl("ftp://home.eka-dev.cloud")).toThrow();
  });

  it("masks secrets cleanly without exposing full value", () => {
    expect(maskExaHomeSecret("")).toBe("");
    expect(maskExaHomeSecret("exh_1234567890abcdef")).toBe("exh_1234••••");
    expect(maskExaHomeSecret("abcd")).toBe("••••");
    expect(maskExaHomeSecret("supersecret")).toBe("supe••••");
  });

  it("encrypts and decrypts secrets using AES-256-GCM round-trip", () => {
    const key = "unit-test-encryption-key-material";
    const secret = "exh_0123456789abcdef0123456789abcdef";

    const encrypted = encryptExaHomeSecret(secret, key);
    expect(encrypted.startsWith("enc:v1:")).toBe(true);
    expect(encrypted).not.toContain(secret);

    const decrypted = decryptExaHomeSecret(encrypted, key);
    expect(decrypted).toBe(secret);
  });

  it("fails decryption with wrong key or tampered ciphertext", () => {
    const encrypted = encryptExaHomeSecret("exh_testsecretvalue", "correct-key");
    expect(() => decryptExaHomeSecret(encrypted, "wrong-key")).toThrow();

    const parts = encrypted.split(":");
    const last = parts[4]!;
    const tampered = `${parts.slice(0, 4).join(":")}:${last[0] === "a" ? "b" : "a"}${last.slice(1)}`;
    expect(() => decryptExaHomeSecret(tampered, "correct-key")).toThrow();
  });
});

describe("ExaHome - Zod Validation Schemas", () => {
  it("validates config upsert payloads", () => {
    const ok = exahomeConfigUpsertSchema.safeParse({
      base_url: "https://home.eka-dev.cloud",
      secret: "exh_abcdef123456",
      label: "Rumah",
      timeout_ms: "8000",
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.timeout_ms).toBe(8000);
    }

    const badProtocol = exahomeConfigUpsertSchema.safeParse({
      base_url: "javascript:alert(1)",
    });
    expect(badProtocol.success).toBe(false);

    const badTimeout = exahomeConfigUpsertSchema.safeParse({
      base_url: "https://home.eka-dev.cloud",
      timeout_ms: 500,
    });
    expect(badTimeout.success).toBe(false);
  });

  it("validates optional test connection payload", () => {
    expect(exahomeTestConnectionSchema.safeParse({}).success).toBe(true);
    expect(
      exahomeTestConnectionSchema.safeParse({
        base_url: "http://127.0.0.1:5050",
        timeout_ms: 5000,
      }).success
    ).toBe(true);
  });

  it("validates press button & sync state schemas", () => {
    expect(
      exahomePressButtonSchema.safeParse({ remote_id: "rem_1", button_id: "btn_1" }).success
    ).toBe(true);
    expect(
      exahomePressButtonSchema.safeParse({ remote_id: "", button_id: "btn_1" }).success
    ).toBe(false);

    expect(
      exahomeSyncStateSchema.safeParse({ remote_id: "rem_1", power: "ON", mode: "COOL 24°C" }).success
    ).toBe(true);
    expect(
      exahomeSyncStateSchema.safeParse({ remote_id: "rem_1", power: "INVALID" }).success
    ).toBe(false);
  });

  it("enforces Midea AC temperature and enum bounds", () => {
    const valid = exahomeAcMideaSchema.safeParse({
      remote_id: "rem_ac",
      power: true,
      temp: "25",
      mode: "cool",
      fan: "low",
    });
    expect(valid.success).toBe(true);
    if (valid.success) expect(valid.data.temp).toBe(25);

    expect(
      exahomeAcMideaSchema.safeParse({ remote_id: "rem_ac", power: true, temp: 15 }).success
    ).toBe(false);
    expect(
      exahomeAcMideaSchema.safeParse({ remote_id: "rem_ac", power: true, temp: 35 }).success
    ).toBe(false);
    expect(
      exahomeAcMideaSchema.safeParse({ remote_id: "rem_ac", power: true, mode: "turbo" }).success
    ).toBe(false);
  });

  it("coerces and bounds logs query parameters", () => {
    const ok = exahomeLogsQuerySchema.safeParse({ limit: "60", status: "UNAUTHORIZED" });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.limit).toBe(60);

    expect(exahomeLogsQuerySchema.safeParse({ limit: 500 }).success).toBe(false);
  });

  it("validates real-state sync values, AC override, reset_defaults, and drag-drop layout", () => {
    const syncOk = exahomeSyncStateSchema.safeParse({
      remote_id: "rem_ac",
      values: { ai: "ON", led: "OFF", color: "Merah" },
      ac: { temp: "23", mode: "cool", fan: "low" },
      reset_defaults: false,
    });
    expect(syncOk.success).toBe(true);
    if (syncOk.success) expect(syncOk.data.ac?.temp).toBe(23);

    expect(
      exahomeSyncStateSchema.safeParse({ remote_id: "rem_ac", reset_defaults: true }).success
    ).toBe(true);

    expect(
      exahomeLayoutSchema.safeParse({
        remote_id: "rem_ac",
        layout: ["ac", "status", "buttons", "history"],
        button_order: ["btn_1", "btn_2"],
      }).success
    ).toBe(true);

    expect(
      exahomeLayoutSchema.safeParse({
        remote_id: "rem_ac",
        layout: ["invalid_section"],
      }).success
    ).toBe(false);
  });

  it("parses chunked SSE event frames cleanly including partial trailing chunks", () => {
    const res1 = parseSseEventsChunk('data: {"event":"snapshot"}\n\n: keep-alive\n\ndata: {"event":"rem');
    expect(res1.events).toEqual(['{"event":"snapshot"}']);
    expect(res1.rest).toBe('data: {"event":"rem');

    const res2 = parseSseEventsChunk(`${res1.rest}ote_state"}\n\n`);
    expect(res2.events).toEqual(['{"event":"remote_state"}']);
    expect(res2.rest).toBe("");
  });
});
