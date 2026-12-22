import z from "zod";
import { HttpError } from "~~/server/errors/HttpError";
import { exahomeConfigUpsertSchema } from "~~/server/model/exahome.model";
import { saveExaHomeConfig } from "~~/server/services/exahome.service";
import { sendSuccess } from "~~/server/utils/response";
import { withAuth } from "~~/server/utils/withAuth";

export default withAuth(async (event) => {
  const userId = event.context.user?.id;
  if (!userId) {
    throw new HttpError(401, "UNAUTHORIZED", "User not authenticated");
  }

  const parsed = await readValidatedBody(event, (body) =>
    exahomeConfigUpsertSchema.safeParse(body)
  );
  if (!parsed.success) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Invalid request data",
      z.treeifyError(parsed.error).properties
    );
  }

  const config = await saveExaHomeConfig(userId, parsed.data);
  return sendSuccess(event, config, "ExaHome config saved");
});
