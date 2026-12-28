import {
  ChargerStationParams,
  ListingParams,
  PublicListingPathParams,
} from "@evone/contracts";

/** Every fixed page sign-in may return to, and the link text that offers it. */
const workspaceLabels = {
  "/account": "Continue to your account",
  "/finance": "Continue to loans and insurance",
  "/admin/finance": "Continue to finance requests",
  "/sell": "Continue to seller workspace",
  "/admin/catalogue": "Continue to catalogue workspace",
  "/admin/listings": "Continue to listing review",
  "/admin/products": "Continue to accessories admin",
  "/admin/articles": "Continue to editorial workspace",
  "/admin/verifications": "Continue to badge evidence",
  "/admin/deletion-requests": "Continue to deletion requests",
  "/admin/charger-reports": "Continue to station reports",
  "/admin/audit": "Continue to audit log",
  "/admin/listing-reports": "Continue to listing reports",
  "/cart": "Continue to your cart",
  "/saved": "Continue to saved listings",
  "/seller/enquiries": "Continue to buyer enquiries",
  "/dealer": "Continue to dealer console",
  "/admin/dealers": "Continue to dealer review",
  "/checkout": "Continue to checkout",
  "/orders": "Continue to your orders",
  "/admin/orders": "Continue to order handling",
} as const;

export type WorkspaceDestination = keyof typeof workspaceLabels;
export type Destination =
  | WorkspaceDestination
  | `/used-evs/${string}`
  | `/charging/${string}`
  | `/admin/listings?listing=${string}`;

const listingPrefix = "/used-evs/";
const stationPrefix = "/charging/";
/** A listing report links into review with the listing's id. */
const reviewPrefix = "/admin/listings?listing=";
const isWorkspace = (path: string): path is WorkspaceDestination =>
  Object.hasOwn(workspaceLabels, path);

/**
 * The only gate for a return path. The value is untrusted: it must be a fixed
 * page, or a listing or station page with a contract-valid id, never a free URL.
 */
export function parseDestination(value: unknown): Destination | undefined {
  if (typeof value !== "string") return undefined;
  if (isWorkspace(value)) return value;
  if (value.startsWith(reviewPrefix))
    return ListingParams.safeParse({ id: value.slice(reviewPrefix.length) })
      .success
      ? (value as Destination)
      : undefined;
  if (value.startsWith(stationPrefix))
    return ChargerStationParams.safeParse({
      id: value.slice(stationPrefix.length),
    }).success
      ? (value as Destination)
      : undefined;
  return value.startsWith(listingPrefix) &&
    PublicListingPathParams.safeParse({
      slug: value.slice(listingPrefix.length),
    }).success
    ? (value as Destination)
    : undefined;
}

export const destinationLabel = (destination: Destination) =>
  isWorkspace(destination)
    ? workspaceLabels[destination]
    : destination.startsWith(reviewPrefix)
      ? workspaceLabels["/admin/listings"]
      : destination.startsWith(stationPrefix)
        ? "Continue to the station"
        : "Continue to the listing";

export const loginHref = (destination: Destination | undefined) =>
  destination ? { pathname: "/login", query: { next: destination } } : "/login";
