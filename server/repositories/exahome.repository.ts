import { query } from "~~/server/db/postgres";
import { logger } from "~~/server/utils/logger";

export interface ExaHomeConfigRecord {
  id: number;
  user_id: string;
  base_url: string;
  secret_encrypted: string;
  secret_hint: string;
  label: string;
  timeout_ms: number;
  created_at: string;
  updated_at: string;
}

export interface UpsertExaHomeConfigRecordInput {
  user_id: string;
  base_url: string;
  secret_encrypted: string;
  secret_hint: string;
  label: string;
  timeout_ms: number;
}

let tableEnsuredPromise: Promise<void> | null = null;

/**
 * Ensures exahome_configs table exists even before async container migrations finish.
 */
export async function ensureExahomeConfigsTable(): Promise<void> {
  if (!tableEnsuredPromise) {
    tableEnsuredPromise = query(`
      CREATE TABLE IF NOT EXISTS exahome_configs (
        id serial PRIMARY KEY NOT NULL,
        user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
        base_url text NOT NULL,
        secret_encrypted text NOT NULL,
        secret_hint varchar(32) NOT NULL DEFAULT '',
        label varchar(100) NOT NULL DEFAULT 'Home Server',
        timeout_ms integer NOT NULL DEFAULT 10000,
        created_at timestamp with time zone NOT NULL DEFAULT current_timestamp,
        updated_at timestamp with time zone NOT NULL DEFAULT current_timestamp
      )
    `)
      .then(() => undefined)
      .catch((err: any) => {
        tableEnsuredPromise = null;
        logger.error({ err: err?.message }, "[exahome.repository] ensureExahomeConfigsTable failed");
        throw err;
      });
  }
  return tableEnsuredPromise;
}

export async function getExaHomeConfigByUserId(
  userId: string
): Promise<ExaHomeConfigRecord | null> {
  await ensureExahomeConfigsTable();
  const result = await query<ExaHomeConfigRecord>(
    `SELECT id, user_id, base_url, secret_encrypted, secret_hint, label, timeout_ms, created_at, updated_at
     FROM exahome_configs
     WHERE user_id = $1
     LIMIT 1`,
    [userId]
  );
  return result.rows[0] ?? null;
}

export async function upsertExaHomeConfig(
  input: UpsertExaHomeConfigRecordInput
): Promise<ExaHomeConfigRecord> {
  await ensureExahomeConfigsTable();
  const result = await query<ExaHomeConfigRecord>(
    `INSERT INTO exahome_configs (
       user_id, base_url, secret_encrypted, secret_hint, label, timeout_ms, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, current_timestamp)
     ON CONFLICT (user_id)
     DO UPDATE SET
       base_url = EXCLUDED.base_url,
       secret_encrypted = EXCLUDED.secret_encrypted,
       secret_hint = EXCLUDED.secret_hint,
       label = EXCLUDED.label,
       timeout_ms = EXCLUDED.timeout_ms,
       updated_at = current_timestamp
     RETURNING id, user_id, base_url, secret_encrypted, secret_hint, label, timeout_ms, created_at, updated_at`,
    [
      input.user_id,
      input.base_url,
      input.secret_encrypted,
      input.secret_hint,
      input.label,
      input.timeout_ms,
    ]
  );
  return result.rows[0]!;
}

export async function deleteExaHomeConfig(userId: string): Promise<boolean> {
  await ensureExahomeConfigsTable();
  const result = await query(
    `DELETE FROM exahome_configs WHERE user_id = $1`,
    [userId]
  );
  return (result.rowCount ?? 0) > 0;
}
