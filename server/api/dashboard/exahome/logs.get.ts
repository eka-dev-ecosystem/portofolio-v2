import z from "zod";
import { HttpError } from "~~/server/errors/HttpError";
import { exahomeLogsQuerySchema } from "~~/server/model/exahome.model";
import { getExaHomeLogs } from "~~/server/services/exahome.service";
import { sendSuccess } from "~~/server/utils/response";
import { withAuth } from "~~/server/utils/withAuth";

export default withAuth(async (event) => {
  const userId = event.context.user?.id;
  if (!userId) {
    throw new HttpError(401, "UNAUTHORIZED", "User not authenticated");
  }

  const parsed = await getValidatedQuery(event, (query) =>
    exahomeLogsQuerySchema.safeParse(query)
  );
  if (!parsed.success) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Invalid query parameters",
      z.treeifyError(parsed.error).properties
    );
  }

  const data = await getExaHomeLogs(userId, parsed.data);
  return sendSuccess(event, data, "ExaHome logs retrieved");
});
