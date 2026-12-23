import z from "zod";

const httpUrlSchema = z
  .string()
  .trim()
  .url("URL tunnel ExaHome harus valid (contoh: https://home.domain.com)")
  .refine(
    (val) => {
      try {
        const parsed = new URL(val);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "URL hanya mendukung protokol http:// atau https://" }
  );

export const exahomeConfigUpsertSchema = z.object({
  base_url: httpUrlSchema,
  secret: z
    .string()
    .trim()
    .min(4, "Secret minimal 4 karakter")
    .max(256, "Secret maksimal 256 karakter")
    .optional(),
  label: z
    .string()
    .trim()
    .min(1, "Label minimal 1 karakter")
    .max(100, "Label maksimal 100 karakter")
    .optional()
    .default("Home Server"),
  timeout_ms: z.coerce
    .number()
    .int("Timeout harus bilangan bulat")
    .min(2000, "Timeout minimal 2000 ms")
    .max(30000, "Timeout maksimal 30000 ms")
    .optional()
    .default(10000),
});

export type ExaHomeConfigUpsertInput = z.infer<typeof exahomeConfigUpsertSchema>;

export const exahomeTestConnectionSchema = z
  .object({
    base_url: httpUrlSchema.optional(),
    secret: z.string().trim().max(256).optional(),
    timeout_ms: z.coerce.number().int().min(2000).max(30000).optional(),
  })
  .optional()
  .default({});

export type ExaHomeTestConnectionInput = z.infer<typeof exahomeTestConnectionSchema>;

export const exahomePressButtonSchema = z.object({
  remote_id: z.string().trim().min(1, "remote_id wajib diisi").max(128),
  button_id: z.string().trim().min(1, "button_id wajib diisi").max(128),
});

export type ExaHomePressButtonInput = z.infer<typeof exahomePressButtonSchema>;

export const exahomeAcModeEnum = z.enum(["cool", "auto", "dry", "fan", "heat"]);
export const exahomeAcFanEnum = z.enum(["auto", "low", "med", "high"]);

export const exahomeAcMideaSchema = z.object({
  remote_id: z.string().trim().min(1, "remote_id wajib diisi").max(128),
  power: z.boolean(),
  temp: z.coerce.number().int().min(17).max(30).optional().default(24),
  mode: exahomeAcModeEnum.optional().default("cool"),
  fan: exahomeAcFanEnum.optional().default("auto"),
});

export type ExaHomeAcMideaInput = z.infer<typeof exahomeAcMideaSchema>;

export const exahomeAcObjectSchema = z.object({
  temp: z.coerce.number().int().min(17).max(30),
  mode: exahomeAcModeEnum,
  fan: exahomeAcFanEnum,
});

export const exahomeSyncStateSchema = z.object({
  remote_id: z.string().trim().min(1, "remote_id wajib diisi").max(128),
  power: z.enum(["", "ON", "OFF"]).optional(),
  mode: z.string().trim().max(64).optional(),
  button_id: z.string().trim().max(128).optional(),
  values: z.record(z.string().max(64), z.string().max(120)).optional(),
  ac: exahomeAcObjectSchema.optional(),
  reset_defaults: z.boolean().optional().default(false),
  clear: z.boolean().optional().default(false),
});

export type ExaHomeSyncStateInput = z.infer<typeof exahomeSyncStateSchema>;

export const exahomeLayoutSectionEnum = z.enum(["status", "ac", "buttons", "history"]);

export const exahomeLayoutSchema = z.object({
  remote_id: z.string().trim().min(1, "remote_id wajib diisi").max(128),
  layout: z.array(exahomeLayoutSectionEnum).max(8).optional(),
  button_order: z.array(z.string().trim().min(1).max(128)).max(200).optional(),
});

export type ExaHomeLayoutInput = z.infer<typeof exahomeLayoutSchema>;

export const exahomeDeviceTestSchema = z.object({
  device_id: z.string().trim().min(1, "device_id wajib diisi").max(128),
});

export type ExaHomeDeviceTestInput = z.infer<typeof exahomeDeviceTestSchema>;

export const exahomeLogsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(40),
  status: z.string().trim().max(32).optional(),
  search: z.string().trim().max(120).optional(),
});

export type ExaHomeLogsQueryInput = z.infer<typeof exahomeLogsQuerySchema>;
