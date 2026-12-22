import z from "zod";
import { HttpError } from "~~/server/errors/HttpError";
import { exahomeTestConnectionSchema } from "~~/server/model/exahome.model";
import { testExaHomeConnection } from "~~/server/services/exahome.service";
import { sendSuccess } from "~~/server/utils/response";
import { withAuth } from "~~/server/utils/withAuth";

export default withAuth(async (event) => {
  const userId = event.context.user?.id;
  if (!userId) {
    throw new HttpError(401, "UNAUTHORIZED", "User not authenticated");
  }

  const parsed = await readValidatedBody(event, (body) =>
    exahomeTestConnectionSchema.safeParse(body ?? {})
  );
  if (!parsed.success) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Invalid request data",
      z.treeifyError(parsed.error).properties
    );
  }

  const result = await testExaHomeConnection(userId, parsed.data);
  return sendSuccess(event, result, "Connection test completed");
});
