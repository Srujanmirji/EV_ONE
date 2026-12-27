type ServerFailure =
  | "web.api_not_configured"
  | "web.api_request_failed"
  | "web.api_error_response";

/**
 * One JSON line per server failure, shaped like the API's logEvent. It takes no
 * error object or URL on purpose: both can carry query strings and addresses.
 */
export function logError(
  event: ServerFailure,
  route: string,
  requestId?: string,
) {
  console.error(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: "error",
      event,
      route,
      requestId,
    }),
  );
}
