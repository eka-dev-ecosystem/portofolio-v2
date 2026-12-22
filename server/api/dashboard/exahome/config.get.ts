import { HttpError } from "~~/server/errors/HttpError";
import { getSanitizedExaHomeConfig } from "~~/server/services/exahome.service";
import { sendSuccess } from "~~/server/utils/response";
import { withAuth } from "~~/server/utils/withAuth";

export default withAuth(async (event) => {
  const userId = event.context.user?.id;
  if (!userId) {
    throw new HttpError(401, "UNAUTHORIZED", "User not authenticated");
  }
  const config = await getSanitizedExaHomeConfig(userId);
  return sendSuccess(event, config, "ExaHome config retrieved");
});
