import createClient, { type Client, type ClientOptions } from "openapi-fetch";
import type { components, paths } from "./schema.js";

export type { components, paths } from "./schema.js";
export type Schemas = components["schemas"];

export interface EvoneClientOptions extends Omit<ClientOptions, "baseUrl"> {
  /** API origin, e.g. `http://127.0.0.1:4000`. `/api/v1` is appended. */
  origin: string;
  /** Applies to the built-in fetch, so a hung API fails instead of hanging. */
  timeoutMs?: number;
}

/**
 * Typed client for the EVONE API, generated from @evone/contracts'
 * openapi.json. Paths, parameters and response bodies are checked at compile
 * time; responses are not re-validated at runtime.
 */
export function createEvoneClient({
  origin,
  timeoutMs = 8000,
  ...options
}: EvoneClientOptions): Client<paths> {
  return createClient<paths>({
    baseUrl: `${origin.replace(/\/+$/, "")}/api/v1`,
    // The signal goes on the Request, not in init, where Next.js would take it
    // as a reason not to de-duplicate a render's requests (not measured).
    fetch: (request) =>
      fetch(new Request(request, { signal: AbortSignal.timeout(timeoutMs) })),
    ...options,
  });
}
