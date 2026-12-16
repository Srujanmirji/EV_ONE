"use client";
import { useState } from "react";
import { Button, TextField } from "@evone/ui";
import {
  MAX_MEDIA_BYTES,
  MediaCompleteResponse,
  MediaUploadResponse,
  type AdminProduct,
  type ProductChangeRequest,
} from "@evone/contracts";
import type { Perform, ProductRequest } from "./workspace";

export function Photos({
  photos,
  busy,
  request,
  perform,
  change,
}: {
  photos: AdminProduct["photos"];
  busy: boolean;
  request: ProductRequest;
  perform: Perform;
  change: (body: ProductChangeRequest, done: string) => Promise<boolean>;
}) {
  const [alt, setAlt] = useState("");
  const [error, setError] = useState<string>();
  const upload = async (file: File) => {
    let mediaAssetId = "";
    const uploaded = await perform("Uploading photo…", async () => {
      const ticket = MediaUploadResponse.parse(
        await request("/media/presign", {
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
      });
      if (!put.ok)
        throw new Error("The upload failed. Check the storage connection.");
      mediaAssetId = MediaCompleteResponse.parse(
        await request(`/media/${ticket.id}/complete`, {}),
      ).data.id;
    });
    if (
      uploaded &&
      (await change(
        { action: "ADD_PHOTO", mediaAssetId, alt: alt.trim() },
        "Photo added.",
      ))
    )
      setAlt("");
  };
  return (
    <div className="space-y-4 border-t border-line pt-8">
      <h3 className="font-display text-xl font-semibold">
        Photos ({photos.length})
      </h3>
      {photos.length ? (
        <ul className="divide-y divide-line border-y border-line">
          {photos.map((photo) => (
            <li
              key={photo.id}
              className="flex items-center justify-between gap-4 py-3"
            >
              <span className="min-w-0 break-words">{photo.alt}</span>
              <Button
                variant="secondary"
                disabled={busy}
                aria-label={`Remove photo: ${photo.alt}`}
                onClick={() => {
                  if (window.confirm(`Remove the photo “${photo.alt}”?`))
                    void change(
                      { action: "REMOVE_PHOTO", photoId: photo.id },
                      "Photo removed.",
                    );
                }}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-secondary">No photos yet.</p>
      )}
      <TextField
        label="Describe the next photo"
        hint="Becomes its alternative text, for example “Charging cable, coiled”."
        value={alt}
        maxLength={300}
        disabled={busy}
        error={error}
        onChange={(event) => setAlt(event.target.value)}
      />
      <TextField
        label="Upload a product photo"
        hint="JPEG, PNG or WebP, up to 5 MiB."
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={busy}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          if (!alt.trim()) return setError("Describe the photo first.");
          if (
            !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
            file.size < 1 ||
            file.size > MAX_MEDIA_BYTES
          )
            return setError("Choose a JPEG, PNG or WebP image up to 5 MiB.");
          setError(undefined);
          void upload(file);
        }}
      />
    </div>
  );
}
