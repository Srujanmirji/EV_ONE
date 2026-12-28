import { ErrorEnvelope } from "@evone/contracts";

export class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function privateRequest(
  url: string,
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" = "GET",
  body: unknown = {},
): Promise<unknown> {
  const response = await fetch(url, {
    method,
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
    ...(method === "GET"
      ? {}
      : {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
  });
  const data: unknown = await response.json();
  if (response.ok) return data;
  const error = ErrorEnvelope.safeParse(data);
  throw new RequestError(
    response.status,
    error.success ? error.data.error.message : "Something went wrong. Retry.",
  );
}
