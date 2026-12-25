import type { ChargerStation, ConnectorType } from "@evone/contracts";

export const connectorLabels: Record<ConnectorType, string> = {
  CCS2: "CCS2 (DC)",
  CHADEMO: "CHAdeMO (DC)",
  TYPE2_AC: "Type 2 (AC)",
  BHARAT_AC001: "Bharat AC-001",
  BHARAT_DC001: "Bharat DC-001",
};

export const when = (iso: string | null) =>
  iso
    ? `${new Intl.DateTimeFormat("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Kolkata",
      }).format(new Date(iso))} IST`
    : "not provided";

const availability = {
  AVAILABLE: "Reported available",
  IN_USE: "Reported in use",
  OUT_OF_SERVICE: "Reported out of service",
  UNKNOWN: "Availability unknown",
} as const;

/** A time is named only beside a status that was actually taken from it. */
export const availabilityText = ({
  status,
  observedAt,
}: ChargerStation["availability"]) =>
  status === "UNKNOWN"
    ? availability.UNKNOWN
    : `${availability[status]} at ${when(observedAt)}`;

export const connectorText = (c: ChargerStation["connectors"][number]) =>
  [
    connectorLabels[c.type],
    c.powerKw === null ? "power not stated" : `${c.powerKw} kW`,
    ...(c.count === null
      ? []
      : [`${c.count} ${c.count === 1 ? "plug" : "plugs"}`]),
  ].join(", ");

export const directionsUrl = (s: ChargerStation) =>
  `https://www.google.com/maps/dir/?api=1&destination=${s.latitude},${s.longitude}`;
