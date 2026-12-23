import { MediaCompleteResponse, MediaUploadResponse } from "@evone/contracts";

export const PHOTO_STORAGE_DOWN =
  "Photo storage is unavailable, so the photo was not added. Everything else is safe. Try again.";

export const isStorageDown = (error: unknown) =>
  error instanceof Error && error.message === PHOTO_STORAGE_DOWN;

/** Presign, send the bytes to storage, then have the API validate them. */
export async function uploadPhoto(
  file: File,
  post: (path: string, body: unknown) => Promise<unknown>,
) {
  try {
    const ticket = MediaUploadResponse.parse(
      await post("/media/presign", {
        contentType: file.type,
        sizeBytes: file.size,
      }),
    ).data;
    const put = await fetch(ticket.uploadUrl, {
      method: "PUT",
      headers: ticket.headers,
      body: file,
      credentials: "omit",
      signal: AbortSignal.timeout(60000),
    }).catch(() => null);
    if (!put?.ok) throw new Error(PHOTO_STORAGE_DOWN);
    return MediaCompleteResponse.parse(
      await post(`/media/${ticket.id}/complete`, {}),
    ).data.id;
  } catch (error) {
    // The API's envelope for a 503 says nothing useful about which part is down.
    if (error instanceof Error && error.message === "Service unavailable")
      throw new Error(PHOTO_STORAGE_DOWN, { cause: error });
    throw error;
  }
}
