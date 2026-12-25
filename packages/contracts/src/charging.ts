import { z } from "zod";
import { component } from "./registry.js";
import { dataEnvelope } from "./common.js";

export const ConnectorType = component(
  "ConnectorType",
  z.enum(["CCS2", "CHADEMO", "TYPE2_AC", "BHARAT_AC001", "BHARAT_DC001"]),
);
export type ConnectorType = z.infer<typeof ConnectorType>;

/** UNKNOWN unless the source reported it, with a time, recently. */
export const ChargerAvailability = component(
  "ChargerAvailability",
  z.enum(["AVAILABLE", "IN_USE", "OUT_OF_SERVICE", "UNKNOWN"]),
);
export type ChargerAvailability = z.infer<typeof ChargerAvailability>;

export const ChargerStationId = z
  .string()
  .max(64)
  .regex(/^[a-z0-9-]+$/);

export const ChargerStation = component(
  "ChargerStation",
  z.strictObject({
    id: ChargerStationId,
    name: z.string().min(1).max(120),
    address: z.string().max(200),
    city: z.string().max(60),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    connectors: z
      .array(
        z.strictObject({
          type: ConnectorType,
          /** Null when the source does not say. */
          powerKw: z.number().positive().max(1000).nullable(),
          count: z.number().int().positive().max(200).nullable(),
        }),
      )
      .max(20),
    availability: z.strictObject({
      status: ChargerAvailability,
      observedAt: z.iso.datetime().nullable(),
    }),
    source: z.strictObject({
      name: z.string().min(1).max(80),
      attribution: z.string().min(1).max(200),
      /** When the source last changed this record. */
      updatedAt: z.iso.datetime().nullable(),
    }),
    isDemo: z.boolean(),
  }),
  "A charging station as reported by one data source.",
);
export type ChargerStation = z.infer<typeof ChargerStation>;

export const ChargerListQuery = z.strictObject({
  city: z.string().trim().min(1).max(60).optional(),
  connector: ConnectorType.optional(),
  minKw: z.coerce.number().min(0).max(1000).optional(),
});
export type ChargerListQuery = z.infer<typeof ChargerListQuery>;
export const ChargerStationParams = z.strictObject({ id: ChargerStationId });

export const ChargerListResponse = dataEnvelope(
  "ChargerListResponse",
  z.strictObject({
    stations: z.array(ChargerStation),
    fetchedAt: z.iso.datetime(),
  }),
);
export type ChargerListResponse = z.infer<typeof ChargerListResponse>;
export const ChargerStationResponse = dataEnvelope(
  "ChargerStationResponse",
  ChargerStation,
);
export type ChargerStationResponse = z.infer<typeof ChargerStationResponse>;

export const ChargerReportCategory = component(
  "ChargerReportCategory",
  z.enum([
    "NOT_WORKING",
    "WRONG_DETAILS",
    "BLOCKED_ACCESS",
    "NO_SUCH_STATION",
    "OTHER",
  ]),
);
export type ChargerReportCategory = z.infer<typeof ChargerReportCategory>;
const ReportStatus = z.enum(["OPEN", "RESOLVED", "DISMISSED"]);

export const ChargerReportCreate = component(
  "ChargerReportCreate",
  z
    .strictObject({
      category: ChargerReportCategory,
      /** Read by admins only. No personal data. */
      note: z.string().trim().min(10).max(500).optional(),
    })
    .superRefine((input, ctx) => {
      if (input.category === "OTHER" && !input.note)
        ctx.addIssue({
          code: "custom",
          path: ["note"],
          message: "Say what is wrong (at least 10 characters)",
        });
    }),
);
export type ChargerReportCreate = z.infer<typeof ChargerReportCreate>;

export const ChargerReport = component(
  "ChargerReport",
  z.strictObject({
    id: z.uuid(),
    stationId: ChargerStationId,
    category: ChargerReportCategory,
    status: ReportStatus,
    createdAt: z.iso.datetime(),
  }),
);
export type ChargerReport = z.infer<typeof ChargerReport>;
export const ChargerReportResponse = dataEnvelope(
  "ChargerReportResponse",
  ChargerReport,
);

/** Admin view. Carries nothing that identifies the reporter. */
export const AdminChargerReport = component(
  "AdminChargerReport",
  z.strictObject({
    ...ChargerReport.shape,
    provider: z.string(),
    /** Null when the source no longer lists the station. */
    stationName: z.string().nullable(),
    note: z.string().nullable(),
    triagedAt: z.iso.datetime().nullable(),
  }),
);
export type AdminChargerReport = z.infer<typeof AdminChargerReport>;
export const AdminChargerReportQuery = z.strictObject({
  view: z.enum(["open", "closed"]).default("open"),
  cursor: z.uuid().optional(),
});
export const AdminChargerReportParams = z.strictObject({ id: z.uuid() });
export const AdminChargerReportDecision = component(
  "AdminChargerReportDecision",
  z.strictObject({ status: z.enum(["RESOLVED", "DISMISSED"]) }),
);
export type AdminChargerReportDecision = z.infer<
  typeof AdminChargerReportDecision
>;
export const AdminChargerReportListResponse = dataEnvelope(
  "AdminChargerReportListResponse",
  z.strictObject({
    items: z.array(AdminChargerReport),
    nextCursor: z.uuid().nullable(),
  }),
);
export const AdminChargerReportResponse = dataEnvelope(
  "AdminChargerReportResponse",
  AdminChargerReport,
);
