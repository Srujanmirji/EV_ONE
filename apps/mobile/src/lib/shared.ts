/**
 * Formatting, spec rows and calculator fields are the web app's own, so the two
 * clients word things identically. These files import only types.
 * ponytail: a relative reach into apps/web; move them to a shared package if a
 * third client appears or one of them gains a web-only import.
 */
export * from "../../../web/lib/format";
export * from "../../../web/lib/specs";
export * from "../../../web/lib/savings-form";
