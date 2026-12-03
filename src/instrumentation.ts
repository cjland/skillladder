import type { Instrumentation } from "next";

/**
 * Logs every unhandled server error with its digest, so the "Error ID" shown
 * by app/error.tsx can be found in Vercel → Logs.
 */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const e = err instanceof Error ? err : new Error(String(err));
  const digest =
    typeof err === "object" && err !== null && "digest" in err ? String(err.digest) : undefined;
  console.error(
    JSON.stringify({
      level: "error",
      source: "onRequestError",
      digest,
      message: e.message,
      path: request.path,
      method: request.method,
      routePath: context.routePath,
      routeType: context.routeType,
      stack: e.stack,
    }),
  );
};
