import { sendStream, setResponseHeaders } from "h3";
import { HttpError } from "~~/server/errors/HttpError";
import { openExaHomeEventStream } from "~~/server/services/exahome.service";
import { withAuth } from "~~/server/utils/withAuth";

export default withAuth(async (event) => {
  const userId = event.context.user?.id;
  if (!userId) {
    throw new HttpError(401, "UNAUTHORIZED", "User not authenticated");
  }

  const controller = new AbortController();
  const onClose = () => {
    controller.abort();
  };
  event.node.req.on("close", onClose);

  try {
    const upstream = await openExaHomeEventStream(userId, controller.signal);
    setResponseHeaders(event, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });

    const reader = upstream.body!.getReader();
    const stream = new ReadableStream({
      async pull(ctrl) {
        try {
          const { done, value } = await reader.read();
          if (done) {
            ctrl.close();
            event.node.req.off("close", onClose);
            return;
          }
          ctrl.enqueue(value);
        } catch {
          try {
            ctrl.close();
          } catch {
            // already closed
          }
          event.node.req.off("close", onClose);
        }
      },
      cancel() {
        controller.abort();
        event.node.req.off("close", onClose);
      },
    });

    return sendStream(event, stream);
  } catch (err) {
    event.node.req.off("close", onClose);
    throw err;
  }
});
