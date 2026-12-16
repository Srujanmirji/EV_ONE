"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, EmptyState, ErrorState, Skeleton } from "@evone/ui";
import {
  AdminProductListResponse,
  AdminProductResponse,
  type AdminProduct,
  type ProductChangeRequest,
} from "@evone/contracts";
import { formatInrFromPaise } from "@/lib/format";
import { CategoryForm, DetailsForm } from "./details";
import { Compatibility } from "./compatibility";
import { Photos } from "./photos";
import { StockForm } from "./stock";

/** GET without a body, POST with one. */
export type ProductRequest = (path: string, body?: unknown) => Promise<unknown>;
type List = AdminProductListResponse["data"];
/** Runs one operation with shared pending/error handling; true if it succeeded. */
export type Perform = (
  label: string,
  operation: () => Promise<void>,
  done?: string,
) => Promise<boolean>;

export function ProductWorkspace({ request }: { request: ProductRequest }) {
  const [list, setList] = useState<List | null>(null);
  const [product, setProduct] = useState<AdminProduct | null>(null);
  // Each form keeps the copy it started from, so saving one section neither
  // wipes another's unsaved edits nor hands them a newer concurrency token.
  const [details, setDetails] = useState<AdminProduct | null>(null);
  const [stock, setStock] = useState<AdminProduct["inventory"] | null>(null);
  const cursorRef = useRef<string | undefined>(undefined);
  const [creating, setCreating] = useState(false);
  const [pending, setPending] = useState<string | null>("Loading products…");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const loadList = useCallback(
    async (cursor?: string) => {
      cursorRef.current = cursor;
      setList(
        AdminProductListResponse.parse(
          await request(cursor ? `/products?cursor=${cursor}` : "/products"),
        ).data,
      );
    },
    [request],
  );
  useEffect(() => {
    let active = true;
    void request("/products")
      .then((data) => {
        if (active) setList(AdminProductListResponse.parse(data).data);
      })
      .catch(() => {
        if (active)
          setError(
            "Products could not load. Check your sign-in, admin role and API connection, then retry.",
          );
      })
      .finally(() => {
        if (active) setPending(null);
      });
    return () => {
      active = false;
    };
  }, [request]);

  const perform: Perform = async (label, operation, done) => {
    setPending(label);
    setError(null);
    setNotice(null);
    try {
      await operation();
      if (done) setNotice(done);
      return true;
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "That did not work. Retry.",
      );
      return false;
    } finally {
      setPending(null);
    }
  };
  const show = (row: AdminProduct) => {
    setProduct(row);
    setDetails(row);
    setStock(row.inventory);
    setCreating(false);
  };
  const open = (id: string) =>
    void perform("Opening product…", async () => {
      // A failed open must not leave another product's forms live.
      setProduct(null);
      show(AdminProductResponse.parse(await request(`/products/${id}`)).data);
      requestAnimationFrame(() => heading.current?.focus());
    });
  const refreshList = () =>
    loadList(cursorRef.current).catch(() =>
      setError("Your change is saved, but the list could not refresh."),
    );
  const change = (body: ProductChangeRequest, done: string) =>
    perform(
      "Saving…",
      async () => {
        if (!product) return;
        const row = AdminProductResponse.parse(
          await request(`/products/${product.id}`, body),
        ).data;
        setProduct(row);
        if (body.action === "DETAILS") setDetails(row);
        if (body.action === "STOCK") setStock(row.inventory);
        await refreshList();
      },
      done,
    );
  const busy = !!pending;

  return (
    <div className="mt-8 grid items-start gap-10 lg:grid-cols-3">
      <section aria-label="Product list" className="min-w-0 space-y-5">
        <h2 className="font-display text-xl font-semibold">Products</h2>
        {list ? (
          <>
            {list.items.length ? (
              <ul className="divide-y divide-line border-y border-line">
                {list.items.map((item) => (
                  <li key={item.id}>
                    <Button
                      variant="ghost"
                      disabled={busy}
                      aria-current={product?.id === item.id || undefined}
                      onClick={() => open(item.id)}
                      className="w-full flex-wrap justify-start rounded-none px-2 py-4 text-left whitespace-normal aria-[current]:bg-mist"
                    >
                      <span className="w-full font-semibold break-words whitespace-normal">
                        {item.name}
                      </span>
                      <span className="w-full text-sm font-normal whitespace-normal text-secondary tabular-nums">
                        {formatInrFromPaise(item.pricePaise)} · {item.available}{" "}
                        available · {item.active ? "Active" : "Hidden"}
                      </span>
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No products yet">
                Add a category, then create the first product.
              </EmptyState>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={busy || !list.categories.length}
                onClick={() => {
                  setProduct(null);
                  setCreating(true);
                  setError(null);
                  setNotice(null);
                  requestAnimationFrame(() => heading.current?.focus());
                }}
              >
                New product
              </Button>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => void perform("Refreshing…", () => loadList())}
              >
                First page
              </Button>
              {list.nextCursor ? (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() =>
                    void perform("Loading more…", () =>
                      loadList(list.nextCursor!),
                    )
                  }
                >
                  Next page
                </Button>
              ) : null}
            </div>
            <CategoryForm
              busy={busy}
              onCreate={(input) =>
                perform(
                  "Adding category…",
                  async () => {
                    await request("/product-categories", input);
                    await refreshList();
                  },
                  "Category added.",
                )
              }
            />
          </>
        ) : pending ? (
          <Skeleton label="Loading products" />
        ) : (
          <Button
            variant="secondary"
            onClick={() => void perform("Retrying…", () => loadList())}
          >
            Retry
          </Button>
        )}
      </section>
      <section
        aria-label="Product details"
        className="min-w-0 space-y-10 lg:col-span-2"
      >
        <div role="status" className="empty:hidden">
          {pending ? <p className="text-secondary">{pending}</p> : null}
          {notice ? <p className="rounded-card bg-mist p-4">{notice}</p> : null}
        </div>
        {error ? (
          <ErrorState title="That did not work">
            <span>{error}</span>
            {product ? (
              <Button
                variant="secondary"
                className="mt-4"
                disabled={busy}
                onClick={() => open(product.id)}
              >
                Reload this product
              </Button>
            ) : null}
          </ErrorState>
        ) : null}
        {list && (product || creating) ? (
          <>
            <h2
              ref={heading}
              tabIndex={-1}
              className="scroll-mt-24 font-display text-2xl font-semibold break-words"
            >
              {product ? product.fields.name : "New product"}
            </h2>
            <DetailsForm
              key={
                product && details
                  ? `${details.id}:${details.updatedAt}`
                  : "new"
              }
              initial={product ? (details?.fields ?? null) : null}
              categories={list.categories}
              busy={busy}
              onSave={(fields) =>
                product && details
                  ? change(
                      {
                        action: "DETAILS",
                        updatedAt: details.updatedAt,
                        fields,
                      },
                      "Details saved.",
                    )
                  : perform(
                      "Creating product…",
                      async () => {
                        show(
                          AdminProductResponse.parse(
                            await request("/products", { fields }),
                          ).data,
                        );
                        await refreshList();
                      },
                      "Product created. Add stock, photos and compatibility below.",
                    )
              }
            />
            {product && stock ? (
              <>
                <StockForm
                  key={`${product.id}:${stock.version}`}
                  inventory={stock}
                  busy={busy}
                  onSave={(onHand) =>
                    change(
                      {
                        action: "STOCK",
                        version: stock.version,
                        onHand,
                      },
                      "Stock saved.",
                    )
                  }
                />
                <Photos
                  key={`photos:${product.id}`}
                  photos={product.photos}
                  busy={busy}
                  request={request}
                  perform={perform}
                  change={change}
                />
                <Compatibility
                  key={`fit:${product.id}`}
                  links={product.compatibility}
                  busy={busy}
                  request={request}
                  perform={perform}
                  change={change}
                />
              </>
            ) : null}
          </>
        ) : list ? (
          <EmptyState title="Choose a product">
            Open one from the list to edit its price, stock, photos and
            compatible vehicles.
          </EmptyState>
        ) : null}
      </section>
    </div>
  );
}
