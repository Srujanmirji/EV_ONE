"use client";

import { FavouriteListResponse, type Favourite } from "@evone/contracts";
import {
  Button,
  buttonClasses,
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
} from "@evone/ui";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LocalWorkspaceSession } from "@/components/auth-spike/workspace-session";
import { formatInrFromPaise } from "@/lib/format";
import { usedEvDetailHref } from "@/lib/used-evs";
import { privateRequest, RequestError } from "./request";

const load = async () =>
  FavouriteListResponse.parse(await privateRequest("/saved/api")).data;

export function SaveButton({ listingId }: { listingId: string }) {
  const [saved, setSaved] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "signed-out" | "error">(
    "idle",
  );
  const touched = useRef(false);
  useEffect(() => {
    let active = true;
    // Signed-out visitors simply see the unsaved state.
    load().then(
      (items) => {
        if (
          active &&
          !touched.current &&
          items.some((item) => item.listingId === listingId)
        )
          setSaved(true);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [listingId]);

  async function toggle() {
    touched.current = true;
    setState("busy");
    try {
      if (saved) await privateRequest(`/saved/api/${listingId}`, "DELETE");
      else await privateRequest("/saved/api", "POST", { listingId });
      setSaved(!saved);
      setState("idle");
    } catch (error) {
      setState(
        error instanceof RequestError && error.status === 401
          ? "signed-out"
          : "error",
      );
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="secondary"
        disabled={state === "busy"}
        onClick={() => void toggle()}
      >
        {saved ? "Remove from saved" : "Save listing"}
      </Button>
      <div aria-live="polite" className="text-sm">
        {saved && state === "idle" ? (
          <Link
            href="/saved"
            className="inline-flex min-h-11 items-center underline underline-offset-4"
          >
            View saved listings
          </Link>
        ) : state === "signed-out" ? (
          <Link
            href="/auth-spike/email"
            className="inline-flex min-h-11 items-center underline underline-offset-4"
          >
            Sign in to save listings
          </Link>
        ) : state === "error" ? (
          <p className="text-danger">That did not work. Try again.</p>
        ) : null}
      </div>
    </div>
  );
}

function SavedList() {
  const [items, setItems] = useState<Favourite[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion((current) => current + 1);
  useEffect(() => {
    let active = true;
    load().then(
      (rows) => {
        if (!active) return;
        setItems(rows);
        setFailed(false);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [version]);

  async function remove(id: string) {
    try {
      await privateRequest(`/saved/api/${id}`, "DELETE");
      refresh();
    } catch {
      setFailed(true);
    }
  }

  if (failed)
    return (
      <ErrorState
        title="Saved listings are unavailable"
        action={<Button onClick={refresh}>Try again</Button>}
      >
        Check your connection and try again.
      </ErrorState>
    );
  if (!items) return <Skeleton label="Loading saved listings" />;
  if (!items.length)
    return (
      <EmptyState
        title="No saved listings"
        action={
          <Link href="/used-evs" className={buttonClasses("primary")}>
            Browse used EVs
          </Link>
        }
      >
        Save a listing to find it here. Listings that are sold or taken down
        drop off.
      </EmptyState>
    );
  return (
    <ul className="flex flex-col gap-4">
      {items.map((item) => (
        <li key={item.listingId}>
          <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="min-w-0">
              <Link
                href={usedEvDetailHref(item.slug)}
                className="inline-flex min-h-11 items-center font-display text-lg font-semibold break-words underline underline-offset-4"
              >
                {item.year} {item.vehicle}
              </Link>
              <p className="text-sm text-secondary">
                {formatInrFromPaise(item.askingPricePaise)} · {item.city}
              </p>
            </div>
            <Button
              variant="secondary"
              onClick={() => void remove(item.listingId)}
            >
              Remove
            </Button>
          </Card>
        </li>
      ))}
    </ul>
  );
}

export function SavedSession() {
  return (
    <LocalWorkspaceSession destination="/saved">
      <SavedList />
    </LocalWorkspaceSession>
  );
}
