import {
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { DbClient, Prisma } from "@evone/db";
import type {
  AdminChargerReport,
  AdminChargerReportDecision,
  ChargerListQuery,
  ChargerReport,
  ChargerReportCreate,
  ChargerStation,
} from "@evone/contracts";
import { afterCursor } from "../common/page.js";
import { DB_CLIENT } from "../database/database.token.js";
import type { AuthenticatedActor } from "../identity/actor.js";
import { reportError } from "../observability/telemetry.js";
import {
  CHARGER_PROVIDER,
  type ChargerProvider,
  readStation,
} from "./provider.js";

export type ReportCommand =
  | ({ kind: "create"; stationId: string } & ChargerReportCreate)
  | { kind: "list"; view: "open" | "closed"; cursor?: string }
  | ({ kind: "decide"; id: string } & AdminChargerReportDecision);

const reportSelect = {
  id: true,
  provider: true,
  stationId: true,
  category: true,
  note: true,
  status: true,
  createdAt: true,
  triagedAt: true,
} as const;
type Row = Prisma.ChargerReportGetPayload<{ select: typeof reportSelect }>;

// Under the web gateway's 8 s, so the person gets this service's 503.
const PROVIDER_TIMEOUT_MS = 5000;

@Injectable()
export class ChargingService {
  constructor(
    @Inject(DB_CLIENT) private readonly db: DbClient,
    @Inject(CHARGER_PROVIDER)
    private readonly provider: ChargerProvider | null,
  ) {}

  /** Everything the source offers that passes validation. */
  private async stations(requestId: string): Promise<ChargerStation[]> {
    // Production has no source until a licensed one is connected.
    if (!this.provider)
      throw new ServiceUnavailableException("No charging data source");
    let records: unknown[];
    let timer: NodeJS.Timeout | undefined;
    try {
      records = await Promise.race([
        this.provider.fetchStations(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("timeout")),
            PROVIDER_TIMEOUT_MS,
          );
        }),
      ]);
    } catch {
      reportError("charging.operation_failed", { requestId });
      throw new ServiceUnavailableException();
    } finally {
      clearTimeout(timer);
    }
    const now = new Date();
    let dropped = false;
    const stations = records.flatMap(
      (r) => readStation(r, now, () => (dropped = true)) ?? [],
    );
    if (dropped || stations.length < records.length)
      reportError("charging.provider_record_rejected", { requestId });
    return stations;
  }

  async list(requestId: string, query: ChargerListQuery) {
    const city = query.city?.toLowerCase();
    // ponytail: filtered in memory; push filters to the source when a real one
    // is connected, and paginate then.
    const stations = (await this.stations(requestId)).filter(
      (station) =>
        (!city || station.city.toLowerCase().includes(city)) &&
        // Connector and power must be true of the same plug.
        ((!query.connector && !query.minKw) ||
          station.connectors.some(
            (c) =>
              (!query.connector || c.type === query.connector) &&
              (!query.minKw ||
                (c.powerKw !== null && c.powerKw >= query.minKw)),
          )),
    );
    return { stations, fetchedAt: new Date().toISOString() };
  }

  async station(requestId: string, id: string) {
    const found = (await this.stations(requestId)).find((s) => s.id === id);
    if (!found) throw new NotFoundException("Station not found");
    return found;
  }

  async report(
    actor: AuthenticatedActor,
    requestId: string,
    command: ReportCommand,
  ) {
    try {
      const user = await this.db.user.findUnique({
        where: {
          authIssuer_authProviderId: {
            authIssuer: actor.issuer,
            authProviderId: actor.subject,
          },
        },
        select: {
          id: true,
          status: true,
          roles: {
            where: {
              active: true,
              scopeType: "GLOBAL",
              scopeId: null,
              OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
            },
            select: { role: true },
          },
        },
      });
      const allowed =
        command.kind === "create" ? ["USER", "ADMIN"] : ["ADMIN", "MODERATOR"];
      if (
        user?.status !== "ACTIVE" ||
        !user.roles.some((r) => allowed.includes(r.role))
      )
        throw new HttpException("Permission required", 403);
      const data =
        command.kind === "create"
          ? await this.create(user.id, requestId, command)
          : command.kind === "list"
            ? await this.queue(requestId, command)
            : await this.decide(user.id, requestId, command);
      return { data, meta: { requestId } };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      reportError("charging.operation_failed", { requestId });
      throw new ServiceUnavailableException();
    }
  }

  private async create(
    reporterId: string,
    requestId: string,
    command: Extract<ReportCommand, { kind: "create" }>,
  ): Promise<ChargerReport> {
    const station = await this.station(requestId, command.stationId);
    // The partial unique index allows one open report per person and station.
    const [row] = await this.db.chargerReport.createManyAndReturn({
      data: [
        {
          reporterId,
          provider: this.provider!.id,
          stationId: station.id,
          category: command.category,
          note: command.note ?? null,
        },
      ],
      skipDuplicates: true,
      select: reportSelect,
    });
    if (!row)
      throw new HttpException(
        "You already have an open report for this station",
        409,
      );
    return {
      id: row.id,
      stationId: row.stationId,
      category: row.category,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private async queue(
    requestId: string,
    command: Extract<ReportCommand, { kind: "list" }>,
  ) {
    const open = command.view === "open";
    const order = open ? "asc" : "desc";
    const rows = await this.db.chargerReport.findMany({
      ...afterCursor<Prisma.ChargerReportWhereInput>(
        { status: { in: open ? ["OPEN"] : ["RESOLVED", "DISMISSED"] } },
        command.cursor?.toLowerCase(),
      ),
      orderBy: [{ createdAt: order }, { id: order }],
      take: 21,
      select: reportSelect,
    });
    const page = rows.slice(0, 20);
    return {
      items: await this.views(requestId, page),
      nextCursor: rows.length > 20 ? page.at(-1)!.id : null,
    };
  }

  private async decide(
    triagedById: string,
    requestId: string,
    command: Extract<ReportCommand, { kind: "decide" }>,
  ) {
    const id = command.id.toLowerCase();
    const { count } = await this.db.chargerReport.updateMany({
      where: { id, status: "OPEN" },
      data: { status: command.status, triagedById, triagedAt: new Date() },
    });
    const row = await this.db.chargerReport.findUnique({
      where: { id },
      select: reportSelect,
    });
    if (!row) throw new HttpException("Report not found", 404);
    if (!count) throw new HttpException("This report was already closed", 409);
    const [view] = await this.views(requestId, [row]);
    return view!;
  }

  private async views(
    requestId: string,
    rows: Row[],
  ): Promise<AdminChargerReport[]> {
    // Triage must keep working when the source is down or gone.
    const stations = await this.stations(requestId).catch(() => []);
    const names = new Map(stations.map((s) => [s.id, s.name]));
    return rows.map(({ createdAt, triagedAt, ...row }) => ({
      ...row,
      stationName:
        row.provider === this.provider?.id
          ? (names.get(row.stationId) ?? null)
          : null,
      createdAt: createdAt.toISOString(),
      triagedAt: triagedAt?.toISOString() ?? null,
    }));
  }
}
