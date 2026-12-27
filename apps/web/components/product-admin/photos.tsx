"use client";
import { useState } from "react";
import { Button, TextField } from "@evone/ui";
import {
  MAX_MEDIA_BYTES,
  type AdminProduct,
  type ProductChangeRequest,
} from "@evone/contracts";
import { isStorageDown, uploadPhoto } from "@/lib/upload-photo";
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
  const [retry, setRetry] = useState<File | null>(null);
  const upload = async (file: File) => {
    let mediaAssetId = "";
    setRetry(null);
    const uploaded = await perform("Uploading photo…", async () => {
      mediaAssetId = await uploadPhoto(file, request).catch(
        (cause: unknown) => {
          if (isStorageDown(cause)) setRetry(file);
          throw cause;
        },
      );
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
        <p className="text-sm text-secondary">
          Preview links expire after a minute. If one does not load, open the
          product again from the list.
        </p>
      ) : null}
      {photos.length ? (
        <ul className="divide-y divide-line border-y border-line">
          {photos.map((photo) => (
            <li
              key={photo.id}
              className="flex flex-wrap items-center gap-4 py-3"
            >
              <Preview
                key={photo.previewUrl}
                url={photo.previewUrl}
                alt={photo.alt}
              />
              <span className="min-w-0 flex-1 basis-32 break-words">
                {photo.alt}
              </span>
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
        hint="JPEG, PNG or WebP, up to 5 MiB and 16 megapixels."
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={busy}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          setRetry(null);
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
      {retry ? (
        <Button
          variant="secondary"
          disabled={busy || !alt.trim()}
          onClick={() => void upload(retry)}
        >
          Try upload again
        </Button>
      ) : null}
    </div>
  );
}

function Preview({ url, alt }: { url?: string | null; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed)
    return (
      <span className="flex size-24 shrink-0 items-center justify-center rounded-card border border-dashed border-line text-center text-sm text-secondary">
        No preview
      </span>
    );
  return (
    // Signed, expiring link: the image optimizer must not cache it.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt={alt}
      width={96}
      height={96}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="size-24 shrink-0 rounded-card bg-mist object-contain"
    />
  );
}
