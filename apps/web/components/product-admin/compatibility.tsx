"use client";
import { useState } from "react";
import { Button, SelectField, TextField } from "@evone/ui";
import {
  ProductVariantListResponse,
  type AdminProduct,
  type ProductChangeRequest,
} from "@evone/contracts";
import type { Perform, ProductRequest } from "./workspace";

type Link = AdminProduct["compatibility"][number];
type Status = Link["status"];
const labels: Record<Status, string> = {
  UNCONFIRMED: "Not checked",
  CONFIRMED: "Confirmed to fit",
  INCOMPATIBLE: "Does not fit",
};
type Editing = {
  variantId: string;
  vehicle: string;
  status: Status;
  notes: string;
  expected: { status: Status; notes: string | null } | null;
};

export function Compatibility({
  links,
  busy,
  request,
  perform,
  change,
}: {
  links: AdminProduct["compatibility"];
  busy: boolean;
  request: ProductRequest;
  perform: Perform;
  change: (body: ProductChangeRequest, done: string) => Promise<boolean>;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<
    ProductVariantListResponse["data"]["items"] | null
  >(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const search = () => {
    const q = query.trim();
    if (!q) return;
    void perform("Searching vehicles…", async () => {
      setResults(
        ProductVariantListResponse.parse(
          await request(`/product-variants?q=${encodeURIComponent(q)}`),
        ).data.items,
      );
    });
  };
  const edit = (variantId: string, vehicle: string) => {
    const link = links.find((item) => item.variantId === variantId);
    setResults(null);
    setEditing({
      variantId,
      vehicle,
      status: link?.status ?? "UNCONFIRMED",
      notes: link?.notes ?? "",
      expected: link ? { status: link.status, notes: link.notes } : null,
    });
  };
  return (
    <div className="space-y-4 border-t border-line pt-8">
      <h3 className="font-display text-xl font-semibold">
        Compatible vehicles
      </h3>
      {links.length ? (
        <ul className="divide-y divide-line border-y border-line">
          {links.map((link) => (
            <li
              key={link.variantId}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <span className="min-w-0">
                <span className="block font-semibold break-words">
                  {link.vehicle}
                </span>
                <span className="block text-sm break-words text-secondary">
                  {labels[link.status]}
                  {link.notes ? ` · ${link.notes}` : ""}
                </span>
              </span>
              <Button
                variant="secondary"
                disabled={busy}
                aria-label={`Change ${link.vehicle}`}
                onClick={() => edit(link.variantId, link.vehicle)}
              >
                Change
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-secondary">No vehicles added yet.</p>
      )}
      {editing ? (
        <form
          noValidate
          className="space-y-4 rounded-card border border-control bg-paper p-5"
          onSubmit={(event) => {
            event.preventDefault();
            void change(
              {
                action: "COMPATIBILITY",
                variantId: editing.variantId,
                status: editing.status,
                notes: editing.notes.trim() || null,
                expected: editing.expected,
              },
              "Compatibility saved.",
            ).then((ok) => ok && setEditing(null));
          }}
        >
          <p className="font-semibold break-words">{editing.vehicle}</p>
          <SelectField
            label="Does it fit?"
            hint="“Confirmed to fit” and “Does not fit” are recorded with your name and today’s date."
            value={editing.status}
            disabled={busy}
            onChange={(event) =>
              setEditing({ ...editing, status: event.target.value as Status })
            }
          >
            {Object.entries(labels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Notes (optional)"
            hint="With a note, buyers see “Fit not checked” instead of “Confirmed to fit”. Changing the product’s name or SKU also resets confirmations."
            value={editing.notes}
            maxLength={1000}
            disabled={busy}
            onChange={(event) =>
              setEditing({ ...editing, notes: event.target.value })
            }
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy}>
              Save compatibility
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => setEditing(null)}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <form
          role="search"
          noValidate
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            search();
          }}
        >
          <TextField
            label="Find a vehicle to add"
            hint="Brand, model or variant."
            value={query}
            maxLength={100}
            disabled={busy}
            onChange={(event) => setQuery(event.target.value)}
          />
          <Button type="submit" variant="secondary" disabled={busy}>
            Search vehicles
          </Button>
          {results ? (
            results.length ? (
              <ul className="divide-y divide-line border-y border-line">
                {results.map((item) => (
                  <li key={item.id}>
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={busy}
                      className="w-full justify-start rounded-none px-2 py-3 text-left whitespace-normal"
                      onClick={() => edit(item.id, item.vehicle)}
                    >
                      {item.vehicle}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p role="status" className="text-secondary">
                No published vehicle matches that.
              </p>
            )
          ) : null}
        </form>
      )}
    </div>
  );
}
