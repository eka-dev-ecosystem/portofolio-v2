import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { HttpError } from "~~/server/errors/HttpError";
import type {
  ExaHomeAcMideaInput,
  ExaHomeConfigUpsertInput,
  ExaHomeDeviceTestInput,
  ExaHomeLayoutInput,
  ExaHomeLogsQueryInput,
  ExaHomePressButtonInput,
  ExaHomeSyncStateInput,
  ExaHomeTestConnectionInput,
} from "~~/server/model/exahome.model";
import {
  deleteExaHomeConfig,
  getExaHomeConfigByUserId,
  upsertExaHomeConfig,
} from "~~/server/repositories/exahome.repository";
import { logger } from "~~/server/utils/logger";

const ENC_PREFIX = "enc:v1:";

export type ExaHomeConfigSource = "database" | "env" | "none";

export interface ExaHomeResolvedCredentials {
  configured: boolean;
  source: ExaHomeConfigSource;
  baseUrl: string;
  secret: string;
  secretHint: string;
  label: string;
  timeoutMs: number;
  updatedAt: string | null;
}

export interface ExaHomeSanitizedConfig {
  configured: boolean;
  source: ExaHomeConfigSource;
  base_url: string;
  has_secret: boolean;
  secret_hint: string;
  label: string;
  timeout_ms: number;
  env_fallback_available: boolean;
  updated_at: string | null;
}

export interface ExaHomeConnectionTestResult {
  reachable: boolean;
  authenticated: boolean;
  latency_ms: number;
  base_url: string;
  version: string;
  port: number | null;
  auth_status: string;
  scope: string;
  secret_name: string;
  error?: string;
}

function deriveEncryptionKey(keyMaterial: string): Buffer {
  if (!keyMaterial || !keyMaterial.trim()) {
    throw new HttpError(
      500,
      "ENCRYPTION_KEY_MISSING",
      "Server encryption key is not configured (set NUXT_EXAHOME_ENCRYPTION_KEY or NUXT_JWT_SECRET)."
    );
  }
  return createHash("sha256").update(keyMaterial.trim(), "utf8").digest();
}

export function normalizeExaHomeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new HttpError(400, "INVALID_URL", "URL ExaHome tidak boleh kosong.");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new HttpError(400, "INVALID_URL", "Format URL ExaHome tidak valid.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new HttpError(
      400,
      "INVALID_URL",
      "URL ExaHome harus menggunakan http:// atau https://"
    );
  }
  let pathname = parsed.pathname.replace(/\/+$/, "");
  if (pathname.endsWith("/api/v1")) {
    pathname = pathname.slice(0, -"/api/v1".length);
  }
  return `${parsed.origin}${pathname}`;
}

export function maskExaHomeSecret(secret: string): string {
  const clean = secret.trim();
  if (!clean) return "";
  if (clean.startsWith("exh_") && clean.length > 8) {
    return `${clean.slice(0, 8)}••••`;
  }
  if (clean.length <= 4) {
    return "••••";
  }
  return `${clean.slice(0, 4)}••••`;
}

export function encryptExaHomeSecret(plain: string, keyMaterial: string): string {
  const key = deriveEncryptionKey(keyMaterial);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptExaHomeSecret(payload: string, keyMaterial: string): string {
  if (!payload.startsWith(ENC_PREFIX)) {
    throw new HttpError(
      500,
      "INVALID_SECRET_PAYLOAD",
      "Format secret terenkripsi ExaHome tidak valid."
    );
  }
  const key = deriveEncryptionKey(keyMaterial);
  const body = payload.slice(ENC_PREFIX.length);
  const parts = body.split(":");
  if (parts.length !== 3) {
    throw new HttpError(
      500,
      "INVALID_SECRET_PAYLOAD",
      "Data secret terenkripsi ExaHome rusak."
    );
  }
  const [ivHex, tagHex, dataHex] = parts;
  if (!ivHex || !tagHex || !dataHex) {
    throw new HttpError(
      500,
      "INVALID_SECRET_PAYLOAD",
      "Komponen secret terenkripsi ExaHome tidak lengkap."
    );
  }
  try {
    const iv = Buffer.from(ivHex, "hex");
    const tag = Buffer.from(tagHex, "hex");
    const encrypted = Buffer.from(dataHex, "hex");
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString("utf8");
  } catch {
    throw new HttpError(
      500,
      "SECRET_DECRYPT_FAILED",
      "Gagal mendekripsi secret ExaHome. Periksa NUXT_EXAHOME_ENCRYPTION_KEY atau simpan ulang secret di Dashboard."
    );
  }
}

function getRuntimeExaHomeEnv() {
  const config = useRuntimeConfig();
  const baseUrl = String(config.exahomeBaseUrl || "").trim();
  const secret = String(config.exahomeSecret || "").trim();
  const encryptionKey = String(
    config.exahomeEncryptionKey || config.jwtSecret || ""
  ).trim();
  return { baseUrl, secret, encryptionKey };
}

export async function resolveExaHomeCredentials(
  userId: string
): Promise<ExaHomeResolvedCredentials> {
  const env = getRuntimeExaHomeEnv();
  const dbRecord = await getExaHomeConfigByUserId(userId);

  if (dbRecord) {
    const secret = decryptExaHomeSecret(dbRecord.secret_encrypted, env.encryptionKey);
    return {
      configured: Boolean(dbRecord.base_url && secret),
      source: "database",
      baseUrl: normalizeExaHomeUrl(dbRecord.base_url),
      secret,
      secretHint: dbRecord.secret_hint || maskExaHomeSecret(secret),
      label: dbRecord.label || "Home Server",
      timeoutMs: dbRecord.timeout_ms || 10000,
      updatedAt: dbRecord.updated_at ? new Date(dbRecord.updated_at).toISOString() : null,
    };
  }

  if (env.baseUrl && env.secret) {
    return {
      configured: true,
      source: "env",
      baseUrl: normalizeExaHomeUrl(env.baseUrl),
      secret: env.secret,
      secretHint: maskExaHomeSecret(env.secret),
      label: "Env Fallback",
      timeoutMs: 10000,
      updatedAt: null,
    };
  }

  return {
    configured: false,
    source: "none",
    baseUrl: env.baseUrl ? normalizeExaHomeUrl(env.baseUrl) : "",
    secret: "",
    secretHint: "",
    label: "Home Server",
    timeoutMs: 10000,
    updatedAt: null,
  };
}

export async function getSanitizedExaHomeConfig(
  userId: string
): Promise<ExaHomeSanitizedConfig> {
  const env = getRuntimeExaHomeEnv();
  const dbRecord = await getExaHomeConfigByUserId(userId);
  const envFallbackAvailable = Boolean(env.baseUrl && env.secret);

  if (dbRecord) {
    return {
      configured: Boolean(dbRecord.base_url && dbRecord.secret_encrypted),
      source: "database",
      base_url: normalizeExaHomeUrl(dbRecord.base_url),
      has_secret: Boolean(dbRecord.secret_encrypted),
      secret_hint: dbRecord.secret_hint,
      label: dbRecord.label || "Home Server",
      timeout_ms: dbRecord.timeout_ms || 10000,
      env_fallback_available: envFallbackAvailable,
      updated_at: dbRecord.updated_at ? new Date(dbRecord.updated_at).toISOString() : null,
    };
  }

  if (envFallbackAvailable) {
    return {
      configured: true,
      source: "env",
      base_url: normalizeExaHomeUrl(env.baseUrl),
      has_secret: true,
      secret_hint: maskExaHomeSecret(env.secret),
      label: "Env Fallback",
      timeout_ms: 10000,
      env_fallback_available: true,
      updated_at: null,
    };
  }

  return {
    configured: false,
    source: "none",
    base_url: env.baseUrl ? normalizeExaHomeUrl(env.baseUrl) : "",
    has_secret: false,
    secret_hint: "",
    label: "Home Server",
    timeout_ms: 10000,
    env_fallback_available: false,
    updated_at: null,
  };
}

export async function saveExaHomeConfig(
  userId: string,
  input: ExaHomeConfigUpsertInput
): Promise<ExaHomeSanitizedConfig> {
  const env = getRuntimeExaHomeEnv();
  const baseUrl = normalizeExaHomeUrl(input.base_url);
  const existing = await getExaHomeConfigByUserId(userId);

  let secretToEncrypt = input.secret?.trim() || "";
  if (!secretToEncrypt) {
    if (existing?.secret_encrypted) {
      secretToEncrypt = decryptExaHomeSecret(existing.secret_encrypted, env.encryptionKey);
    } else if (env.secret) {
      secretToEncrypt = env.secret;
    } else {
      throw new HttpError(
        400,
        "SECRET_REQUIRED",
        "Access Secret ExaHome wajib diisi saat konfigurasi pertama kali."
      );
    }
  }

  const secretEncrypted = encryptExaHomeSecret(secretToEncrypt, env.encryptionKey);
  const secretHint = maskExaHomeSecret(secretToEncrypt);

  await upsertExaHomeConfig({
    user_id: userId,
    base_url: baseUrl,
    secret_encrypted: secretEncrypted,
    secret_hint: secretHint,
    label: input.label || "Home Server",
    timeout_ms: input.timeout_ms || 10000,
  });

  return getSanitizedExaHomeConfig(userId);
}

export async function removeExaHomeConfig(
  userId: string
): Promise<{ deleted: boolean; config: ExaHomeSanitizedConfig }> {
  const deleted = await deleteExaHomeConfig(userId);
  const config = await getSanitizedExaHomeConfig(userId);
  return { deleted, config };
}

function ensureConfigured(creds: ExaHomeResolvedCredentials): void {
  if (!creds.configured || !creds.baseUrl || !creds.secret) {
    throw new HttpError(
      400,
      "EXAHOME_NOT_CONFIGURED",
      "ExaHome belum dikonfigurasi. Isi URL tunnel & Access Secret di pengaturan ExaHome."
    );
  }
}

async function proxyExaHome<T = any>(
  creds: ExaHomeResolvedCredentials,
  apiPath: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "DELETE";
    body?: unknown;
    includeAuth?: boolean;
  } = {}
): Promise<T> {
  const method = options.method || "GET";
  const url = `${creds.baseUrl}${apiPath}`;
  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent": "EkaDev-Portfolio-v2/ExaHome-Bridge",
  };
  if (options.includeAuth !== false && creds.secret) {
    headers["Authorization"] = `Bearer ${creds.secret}`;
  }
  let body: string | undefined;
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body,
      signal: AbortSignal.timeout(creds.timeoutMs),
    });
  } catch (err: any) {
    const isTimeout =
      err?.name === "TimeoutError" ||
      err?.name === "AbortError" ||
      /timeout|aborted/i.test(String(err?.message || ""));
    logger.warn(
      { url, method, error: err?.message, isTimeout },
      "[exahome.service] Upstream request failed"
    );
    if (isTimeout) {
      throw new HttpError(
        504,
        "EXAHOME_TIMEOUT",
        `Timeout (${creds.timeoutMs} ms) saat menghubungi server ExaHome.`
      );
    }
    throw new HttpError(
      502,
      "EXAHOME_UNREACHABLE",
      `Tidak bisa terhubung ke server ExaHome di ${creds.baseUrl}. Pastikan tunnel aktif.`
    );
  }

  let payload: any = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  } else {
    const text = await response.text().catch(() => "");
    payload = text ? { raw: text.slice(0, 300) } : null;
  }

  if (!response.ok) {
    const upstreamMsg =
      payload?.error ||
      payload?.message ||
      `ExaHome mengembalikan status HTTP ${response.status}.`;
    const code =
      response.status === 401
        ? "EXAHOME_UNAUTHORIZED"
        : response.status === 403
          ? "EXAHOME_FORBIDDEN"
          : response.status === 429
            ? "EXAHOME_RATE_LIMITED"
            : "EXAHOME_UPSTREAM_ERROR";
    throw new HttpError(response.status, code, upstreamMsg, payload ?? undefined);
  }

  return payload as T;
}

export async function testExaHomeConnection(
  userId: string,
  override?: ExaHomeTestConnectionInput
): Promise<ExaHomeConnectionTestResult> {
  const saved = await resolveExaHomeCredentials(userId);
  const baseUrl = override?.base_url ? normalizeExaHomeUrl(override.base_url) : saved.baseUrl;
  const secret = override?.secret?.trim() || saved.secret;
  const timeoutMs = override?.timeout_ms || saved.timeoutMs || 10000;

  if (!baseUrl) {
    throw new HttpError(400, "INVALID_URL", "Masukkan URL tunnel ExaHome terlebih dahulu.");
  }

  const creds: ExaHomeResolvedCredentials = {
    ...saved,
    configured: Boolean(baseUrl && secret),
    baseUrl,
    secret,
    timeoutMs,
  };

  const t0 = Date.now();
  try {
    const health = await proxyExaHome<{
      ok: boolean;
      service?: string;
      version?: string;
      port?: number;
    }>(creds, "/api/v1/health", { includeAuth: false });

    let auth = {
      authenticated: false,
      auth_status: "NO_SECRET",
      scope: "",
      secret_name: "",
    };

    if (secret) {
      auth = await proxyExaHome<{
        authenticated: boolean;
        auth_status: string;
        scope: string;
        secret_name: string;
      }>(creds, "/api/v1/auth/status", { includeAuth: true });
    }

    return {
      reachable: Boolean(health?.ok),
      authenticated: Boolean(auth?.authenticated),
      latency_ms: Date.now() - t0,
      base_url: baseUrl,
      version: health?.version || "",
      port: health?.port ?? null,
      auth_status: auth?.auth_status || "",
      scope: auth?.scope || "",
      secret_name: auth?.secret_name || "",
      error:
        secret && !auth?.authenticated
          ? "Server aktif, tetapi Access Secret ditolak (401 / tidak valid)."
          : !secret
            ? "Server aktif, tetapi Access Secret belum diisi."
            : undefined,
    };
  } catch (err: any) {
    return {
      reachable: false,
      authenticated: false,
      latency_ms: Date.now() - t0,
      base_url: baseUrl,
      version: "",
      port: null,
      auth_status: "UNREACHABLE",
      scope: "",
      secret_name: "",
      error: err?.message || "Gagal menghubungi server ExaHome.",
    };
  }
}

export async function getExaHomeDashboardState(userId: string) {
  const creds = await resolveExaHomeCredentials(userId);
  const config = await getSanitizedExaHomeConfig(userId);
  if (!creds.configured) {
    return {
      configured: false,
      reachable: false,
      config,
      health: null,
      auth: null,
      state: null,
    };
  }

  const [health, auth, state] = await Promise.all([
    proxyExaHome(creds, "/api/v1/health", { includeAuth: false }),
    proxyExaHome(creds, "/api/v1/auth/status", { includeAuth: true }),
    proxyExaHome(creds, "/api/v1/state", { includeAuth: true }),
  ]);

  return {
    configured: true,
    reachable: true,
    config,
    health,
    auth,
    state,
  };
}

export async function pressExaHomeButton(
  userId: string,
  input: ExaHomePressButtonInput
) {
  const creds = await resolveExaHomeCredentials(userId);
  ensureConfigured(creds);
  return proxyExaHome(
    creds,
    `/api/v1/remotes/${encodeURIComponent(input.remote_id)}/buttons/${encodeURIComponent(input.button_id)}/press`,
    { method: "POST" }
  );
}

export async function controlExaHomeMideaAc(
  userId: string,
  input: ExaHomeAcMideaInput
) {
  const creds = await resolveExaHomeCredentials(userId);
  ensureConfigured(creds);
  return proxyExaHome(
    creds,
    `/api/v1/remotes/${encodeURIComponent(input.remote_id)}/ac-midea`,
    {
      method: "POST",
      body: {
        power: input.power,
        temp: input.temp,
        mode: input.mode,
        fan: input.fan,
      },
    }
  );
}

export function parseSseEventsChunk(
  rawBuffer: string
): { events: string[]; rest: string } {
  const blocks = rawBuffer.split("\n\n");
  const rest = blocks.pop() ?? "";
  const events: string[] = [];
  for (const block of blocks) {
    const dataLines = block
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart());
    if (dataLines.length > 0) {
      events.push(dataLines.join("\n"));
    }
  }
  return { events, rest };
}

export async function syncExaHomeRemoteState(
  userId: string,
  input: ExaHomeSyncStateInput
) {
  const creds = await resolveExaHomeCredentials(userId);
  ensureConfigured(creds);
  return proxyExaHome(
    creds,
    `/api/v1/remotes/${encodeURIComponent(input.remote_id)}/state`,
    {
      method: "PUT",
      body: {
        power: input.power,
        mode: input.mode,
        button_id: input.button_id,
        values: input.values,
        ac: input.ac,
        reset_defaults: input.reset_defaults,
        clear: input.clear,
      },
    }
  );
}

export async function updateExaHomeRemoteLayout(
  userId: string,
  input: ExaHomeLayoutInput
) {
  const creds = await resolveExaHomeCredentials(userId);
  ensureConfigured(creds);
  return proxyExaHome(
    creds,
    `/api/v1/remotes/${encodeURIComponent(input.remote_id)}/layout`,
    {
      method: "PUT",
      body: {
        layout: input.layout,
        button_order: input.button_order,
      },
    }
  );
}

export async function openExaHomeEventStream(
  userId: string,
  signal: AbortSignal
): Promise<Response> {
  const creds = await resolveExaHomeCredentials(userId);
  ensureConfigured(creds);
  const response = await fetch(`${creds.baseUrl}/api/v1/events`, {
    method: "GET",
    headers: {
      Accept: "text/event-stream",
      Authorization: `Bearer ${creds.secret}`,
      "User-Agent": "EkaDev-Portfolio-v2/ExaHome-SSE-Bridge",
    },
    signal,
  });
  if (!response.ok || !response.body) {
    throw new HttpError(
      response.status || 502,
      response.status === 401 ? "EXAHOME_UNAUTHORIZED" : "EXAHOME_SSE_FAILED",
      `Gagal membuka realtime stream ExaHome (HTTP ${response.status}).`
    );
  }
  return response;
}

export async function testExaHomeDevice(
  userId: string,
  input: ExaHomeDeviceTestInput
) {
  const creds = await resolveExaHomeCredentials(userId);
  ensureConfigured(creds);
  return proxyExaHome(
    creds,
    `/api/v1/devices/${encodeURIComponent(input.device_id)}/test`,
    { method: "POST" }
  );
}

export async function getExaHomeLogs(
  userId: string,
  queryParams: ExaHomeLogsQueryInput
) {
  const creds = await resolveExaHomeCredentials(userId);
  ensureConfigured(creds);
  const qs = new URLSearchParams();
  qs.set("limit", String(queryParams.limit || 40));
  if (queryParams.status && queryParams.status !== "ALL") {
    qs.set("status", queryParams.status);
  }
  if (queryParams.search) {
    qs.set("search", queryParams.search);
  }
  return proxyExaHome(creds, `/api/v1/logs?${qs.toString()}`, { method: "GET" });
}
