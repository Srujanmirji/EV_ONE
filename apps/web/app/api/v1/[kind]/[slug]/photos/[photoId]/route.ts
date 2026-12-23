import {
  PublicListingPreviewParams,
  PublicProductPhotoParams,
} from "@evone/contracts";

export const dynamic = "force-dynamic";

const params = {
  "used-evs": PublicListingPreviewParams,
  products: PublicProductPhotoParams,
} as const;

const empty = (status: number) =>
  new Response(null, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });

/**
 * Same-origin relay for public photos, so the browser never needs the API's
 * address. The API alone decides visibility; nothing is cached here, so
 * withdrawing a listing or product withdraws its photos at once.
 */
export async function GET(
  _request: Request,
  context: {
    params: Promise<{ kind: string; slug: string; photoId: string }>;
  },
) {
  const { kind, ...rest } = await context.params;
  if (kind !== "used-evs" && kind !== "products") return empty(404);
  const parsed = params[kind].safeParse(rest);
  if (!parsed.success) return empty(404);
  const origin = process.env.API_BASE_URL;
  if (!origin) return empty(503);
  const { slug, photoId } = parsed.data;
  try {
    const upstream = await fetch(
      new URL(`/api/v1/${kind}/${slug}/photos/${photoId}`, origin),
      {
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(8000),
      },
    );
    if (upstream.status === 404) return empty(404);
    if (!upstream.ok || upstream.headers.get("content-type") !== "image/webp")
      return empty(503);
    return new Response(await upstream.arrayBuffer(), {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return empty(503);
  }
}
