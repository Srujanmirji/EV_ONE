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
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LocalWorkspaceSession } from "@/components/auth/workspace-session";
import { loginHref, parseDestination } from "@/lib/auth/destination";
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
  const returnPath = parseDestination(usePathname());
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
            href={loginHref(returnPath)}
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
  const [removing, setRemoving] = useState<string[]>([]);
  const [removed, setRemoved] = useState("");
  const [notRemoved, setNotRemoved] = useState("");
  const inFlight = useRef(new Set<string>());
  const region = useRef<HTMLElement>(null);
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

  // Buttons stay enabled so a failed removal does not drop keyboard focus.
  async function remove({ listingId, year, vehicle }: Favourite) {
    if (inFlight.current.has(listingId)) return;
    inFlight.current.add(listingId);
    setRemoving([...inFlight.current]);
    setRemoved("");
    setNotRemoved("");
    try {
      await privateRequest(`/saved/api/${listingId}`, "DELETE");
      setItems(
        (rows) => rows?.filter((row) => row.listingId !== listingId) ?? null,
      );
      setRemoved(`Removed ${year} ${vehicle} from saved listings.`);
      region.current?.focus();
    } catch {
      setNotRemoved(`${year} ${vehicle} could not be removed. Try again.`);
    } finally {
      inFlight.current.delete(listingId);
      setRemoving([...inFlight.current]);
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
  return (
    <section
      ref={region}
      tabIndex={-1}
      aria-label="Saved listings"
      className="flex flex-col gap-4"
    >
      <p role="status" className="sr-only">
        {removed}
      </p>
      {notRemoved ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {notRemoved}
        </p>
      ) : null}
      {items.length ? (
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
                  aria-busy={removing.includes(item.listingId) || undefined}
                  onClick={() => void remove(item)}
                >
                  {removing.includes(item.listingId) ? "Removing…" : "Remove"}
                </Button>
              </Card>
            </li>
          ))}
        </ul>
      ) : (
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
      )}
    </section>
  );
}

export function SavedSession() {
  return (
    <LocalWorkspaceSession destination="/saved">
      <SavedList />
    </LocalWorkspaceSession>
  );
}
