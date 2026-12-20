import type { Instrumentation } from "next";

/** Server-side request errors (pages, route handlers, server actions) → lib/monitoring. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const { reportError } = await import("@/lib/monitoring");
  const err = error as Error & { digest?: string };
  await reportError({
    source: "server",
    name: err?.name,
    message: err?.message ?? String(error),
    digest: err?.digest,
    path: request.path,
    method: request.method,
    route: context.routePath,
    kind: context.routeType,
  });
};
