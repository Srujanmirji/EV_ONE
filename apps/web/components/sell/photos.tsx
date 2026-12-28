"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button, TextField, Skeleton } from "@evone/ui";
import { MediaReadResponse, MAX_MEDIA_BYTES } from "@evone/contracts";
import type { SellerListing } from "@evone/contracts";
import type { SellerRequest } from "@/lib/sell/request";
import { isStorageDown, uploadPhoto } from "@/lib/upload-photo";

function PrivatePhoto({
  assetId,
  alt,
  request,
}: {
  assetId: string;
  alt: string;
  request: SellerRequest;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(null),
    [failed, setFailed] = useState(false),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    void request(`/media/${assetId}/read-url`)
      .then((data) => {
        if (active) {
          setUrl(MediaReadResponse.parse(data).data.readUrl);
          setFailed(false);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [assetId, request, revision]);
  return (
    <div ref={box} tabIndex={-1} role="group" aria-label={`Preview: ${alt}`}>
      {url && !failed ? ( // Private bearer URLs need native no-referrer images, not a shared image proxy/cache.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={alt}
          referrerPolicy="no-referrer"
          className="aspect-video w-full rounded-card object-cover"
          onError={() => setFailed(true)}
        />
      ) : failed ? (
        <p className="text-sm text-secondary">Photo preview is unavailable.</p>
      ) : (
        <Skeleton label="Loading private photo" />
      )}
      {failed ? (
        <Button
          variant="secondary"
          onClick={() => {
            // The button goes away once the preview loads.
            box.current?.focus();
            setRevision((value) => value + 1);
          }}
        >
          Refresh preview
        </Button>
      ) : null}
    </div>
  );
}
export function ListingPhotos({
  listing,
  request,
  mutate,
  onBusy,
  readonly = false,
}: {
  listing: SellerListing;
  request: SellerRequest;
  mutate: (
    operation: (row: SellerListing) => Promise<unknown>,
  ) => Promise<SellerListing | null>;
  onBusy: (busy: boolean) => void;
  readonly?: boolean;
}) {
  const [alt, setAlt] = useState(""),
    [message, setMessage] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<string | null>(null),
    [retry, setRetry] = useState<File | null>(null);
  const root = useRef<HTMLDivElement>(null);
  // Disabling the controls while busy drops focus; put it back in the step.
  const wasBusy = useRef(false);
  // Layout effect: focus moves in the same commit that shows the result.
  useLayoutEffect(() => {
    if (wasBusy.current && !busy && document.activeElement === document.body)
      root.current?.querySelector("input")?.focus();
    wasBusy.current = busy;
  }, [busy]);
  const operation = async (label: string, work: () => Promise<void>) => {
    setBusy(true);
    onBusy(true);
    setMessage(label);
    setError(null);
    try {
      await work();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Photo operation failed. Try again.",
      );
    } finally {
      setBusy(false);
      onBusy(false);
      setMessage(null);
    }
  };
  const upload = (file: File) =>
    void operation("Uploading and validating photo…", async () => {
      setRetry(null);
      const mediaAssetId = await uploadPhoto(file, (path, body) =>
        request(path, "POST", body),
      ).catch((cause: unknown) => {
        // Only an outage is worth resending the same file.
        if (isStorageDown(cause)) setRetry(file);
        throw cause;
      });
      const updated = await mutate((row) =>
        request(`/listings/${row.id}/media`, "POST", {
          version: row.version,
          mediaAssetId,
          alt: alt.trim(),
        }),
      );
      if (updated) setAlt("");
    });
  return (
    <div ref={root} className="space-y-6">
      <p className="text-secondary">
        Add 1–12 vehicle photos. JPEG, PNG or WebP, up to 5 MiB and 16
        megapixels each. Remove number plates, people, documents and addresses
        first. Validation does not certify photo rights or vehicle condition.
      </p>
      {!readonly ? (
        <>
          <TextField
            label="Describe the next photo"
            hint="A useful description, such as the view shown. This becomes its alternative text."
            value={alt}
            maxLength={300}
            disabled={busy}
            onChange={(event) => setAlt(event.target.value)}
          />
          <TextField
            label="Upload a vehicle photo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy || listing.media.length >= 12}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              setRetry(null);
              if (!alt.trim()) {
                setError("Describe the photo before uploading it.");
                return;
              }
              if (
                !["image/jpeg", "image/png", "image/webp"].includes(
                  file.type,
                ) ||
                file.size < 1 ||
                file.size > MAX_MEDIA_BYTES
              ) {
                setError("Choose a JPEG, PNG or WebP image up to 5 MiB.");
                return;
              }
              upload(file);
            }}
          />
        </>
      ) : null}
      {message ? <p role="status">{message}</p> : null}
      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}
      {error && retry && !readonly ? (
        <Button
          variant="secondary"
          disabled={busy || !alt.trim()}
          onClick={() => upload(retry)}
        >
          Try upload again
        </Button>
      ) : null}
      {!listing.media.length ? (
        <p className="rounded-card bg-mist p-5">
          No photos saved yet. A validated photo is required before submission.
        </p>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2">
          {listing.media.map((photo) => (
            <figure key={photo.id} className="min-w-0 space-y-3">
              <PrivatePhoto
                assetId={photo.mediaAssetId}
                alt={photo.alt}
                request={request}
              />
              <figcaption className="break-words text-sm">
                {photo.alt}
              </figcaption>
              {!readonly ? (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => {
                    if (
                      !window.confirm(
                        "Remove this photo from the draft? The private upload remains subject to storage cleanup.",
                      )
                    )
                      return;
                    setRetry(null);
                    void operation("Removing photo…", async () => {
                      await mutate((row) =>
                        request(
                          `/listings/${row.id}/media/${photo.id}`,
                          "DELETE",
                          { version: row.version },
                        ),
                      );
                    });
                  }}
                >
                  Remove photo
                </Button>
              ) : null}
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}
