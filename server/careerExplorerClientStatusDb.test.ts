import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MySqlDialect } from "drizzle-orm/mysql-core";

// The DB module under test is real, but its only connection factory is replaced.
// Even the synthetic DATABASE_URL can never open a database connection.
const { drizzleMock } = vi.hoisted(() => ({ drizzleMock: vi.fn() }));
vi.mock("drizzle-orm/mysql2", () => ({ drizzle: drizzleMock }));

let db: typeof import("./db");
let analysisReports: typeof import("../drizzle/schema").analysisReports;
let careerExplorerSessions: typeof import("../drizzle/schema").careerExplorerSessions;
let clientProfiles: typeof import("../drizzle/schema").clientProfiles;
let select: ReturnType<typeof vi.fn>;
let queries: Array<{ from: ReturnType<typeof vi.fn>; where: ReturnType<typeof vi.fn>; orderBy: ReturnType<typeof vi.fn>; limit: ReturnType<typeof vi.fn> }>;
const profile = { firstName: " Synthetic ", lastName: " Client ", careerExplorerUnlocked: true };
const report = { status: "done", hasPdf: true, hasSource: true };

function queueRows(rows: unknown[]) {
  const query = {
    from: vi.fn(), where: vi.fn(), orderBy: vi.fn(), limit: vi.fn().mockResolvedValue(rows),
  };
  query.from.mockReturnValue(query);
  query.where.mockReturnValue(query);
  query.orderBy.mockReturnValue(query);
  queries.push(query);
  select.mockReturnValueOnce(query);
  return query;
}

beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.stubEnv("DATABASE_URL", "mysql://synthetic.invalid/no-live-database");
  select = vi.fn(() => { throw new Error("Unexpected DB selection"); });
  queries = [];
  drizzleMock.mockReturnValue({
    select,
    insert: vi.fn(() => { throw new Error("No DB writes allowed"); }),
    update: vi.fn(() => { throw new Error("No DB writes allowed"); }),
    delete: vi.fn(() => { throw new Error("No DB writes allowed"); }),
  });
  db = await import("./db");
  ({ analysisReports, careerExplorerSessions, clientProfiles } = await import("../drizzle/schema"));
});

afterEach(() => {
  const connection = drizzleMock.mock.results.find(result => result.type === "return")?.value;
  if (connection) {
    expect(connection.insert).not.toHaveBeenCalled();
    expect(connection.update).not.toHaveBeenCalled();
    expect(connection.delete).not.toHaveBeenCalled();
  }
  vi.unstubAllEnvs();
});

describe("getCareerExplorerClientStatus read-only projection", () => {
  it("selects only profile name/access and SQL report presence, never report prose or legacy statuses", async () => {
    queueRows([profile]);
    queueRows([report]);
    expect(await db.getCareerExplorerClientStatus(900101)).toEqual({
      clientName: "Synthetic Client", accessUnlocked: true, reportReady: true,
    });
    expect(select).toHaveBeenCalledTimes(2);
    const [profileProjection] = select.mock.calls[0];
    expect(profileProjection).toEqual({
      firstName: clientProfiles.firstName,
      lastName: clientProfiles.lastName,
      careerExplorerUnlocked: clientProfiles.careerExplorerUnlocked,
    });
    const [reportProjection] = select.mock.calls[1];
    expect(Object.keys(reportProjection)).toEqual(["status", "hasPdf", "hasSource"]);
    expect(reportProjection.status).toBe(analysisReports.wowReportStatus);
    const dialect = new MySqlDialect();
    expect(dialect.sqlToQuery(reportProjection.hasPdf).sql).toBe("`analysis_reports`.`wowReportPdfUrl` is not null and length(`analysis_reports`.`wowReportPdfUrl`) > 0");
    expect(dialect.sqlToQuery(reportProjection.hasSource).sql).toBe("`analysis_reports`.`wowReportJson` is not null and length(`analysis_reports`.`wowReportJson`) > 0");
    // MySQL booleans are 0/1: the expressions decode without retrieving text.
    expect(reportProjection.hasPdf.decoder.mapFromDriverValue(0)).toBe(false);
    expect(reportProjection.hasPdf.decoder.mapFromDriverValue(1)).toBe(true);
    expect(reportProjection.hasSource.decoder.mapFromDriverValue(0)).toBe(false);
    expect(reportProjection.hasSource.decoder.mapFromDriverValue(1)).toBe(true);
    expect(queries[0].from).toHaveBeenCalledWith(clientProfiles);
    expect(queries[1].from).toHaveBeenCalledWith(analysisReports);
    for (const query of queries) {
      expect(query.limit).toHaveBeenCalledWith(1);
      expect(dialect.sqlToQuery(query.where.mock.calls[0][0]).params).toEqual([900101]);
    }
  });

  it.each(["not_started", "in_progress", "completed"])("ignores legacy analysisStatus=%s for authoritative completed WOW source", async analysisStatus => {
    queueRows([{ ...profile, analysisStatus }]);
    queueRows([{ status: "done", hasPdf: false, hasSource: true }]);
    expect((await db.getCareerExplorerClientStatus(900101))?.reportReady).toBe(true);
  });

  it.each([
    { hasPdf: true, hasSource: false, ready: true },
    { hasPdf: false, hasSource: true, ready: true },
    { hasPdf: true, hasSource: true, ready: true },
    { hasPdf: false, hasSource: false, ready: false },
  ])("requires done plus stored source OR PDF: %j", async ({ hasPdf, hasSource, ready }) => {
    queueRows([profile]);
    queueRows([{ status: "done", hasPdf, hasSource }]);
    expect((await db.getCareerExplorerClientStatus(900101))?.reportReady).toBe(ready);
  });

  it.each([null, "pending", "generating", "pdf_pending", "error", "completed"])("does not use legacy completed status or artifact existence to bypass WOW status=%s", async status => {
    queueRows([{ ...profile, analysisStatus: "completed" }]);
    queueRows([{ ...report, status }]);
    expect((await db.getCareerExplorerClientStatus(900101))?.reportReady).toBe(false);
  });

  it("returns reportReady false for no analysis row while preserving profile access metadata", async () => {
    queueRows([profile]);
    queueRows([]);
    expect(await db.getCareerExplorerClientStatus(900101)).toEqual({
      clientName: "Synthetic Client", accessUnlocked: true, reportReady: false,
    });
  });

  it.each([
    { firstName: null, lastName: null, expected: null },
    { firstName: "  ", lastName: "\t", expected: null },
    { firstName: " Synthetic ", lastName: null, expected: "Synthetic" },
    { firstName: null, lastName: " Client ", expected: "Client" },
  ])("normalises nullable profile names without extra user/profile reads: %j", async ({ firstName, lastName, expected }) => {
    queueRows([{ firstName, lastName, careerExplorerUnlocked: false }]);
    queueRows([report]);
    expect(await db.getCareerExplorerClientStatus(900101)).toEqual({ clientName: expected, accessUnlocked: false, reportReady: true });
  });

  it("returns null only for a genuinely missing profile and avoids report lookup", async () => {
    queueRows([]);
    expect(await db.getCareerExplorerClientStatus(900101)).toBeNull();
    expect(select).toHaveBeenCalledTimes(1);
  });

  it("throws if no DB is configured rather than reporting a missing profile", async () => {
    vi.stubEnv("DATABASE_URL", "");
    await expect(db.getCareerExplorerClientStatus(900101)).rejects.toThrow("DB not available");
    expect(drizzleMock).not.toHaveBeenCalled();
    expect(select).not.toHaveBeenCalled();
  });

  it.each([0, 1])("propagates selection errors from query %s", async failedQuery => {
    const profileQuery = queueRows([profile]);
    const reportQuery = queueRows([report]);
    [profileQuery, reportQuery][failedQuery].limit.mockRejectedValue(new Error("Synthetic DB read failed"));
    await expect(db.getCareerExplorerClientStatus(900101)).rejects.toThrow("Synthetic DB read failed");
  });
});

describe("getCareerExplorerSession DB absence is not session absence", () => {
  it("throws for unavailable DB instead of returning null", async () => {
    vi.stubEnv("DATABASE_URL", "");
    await expect(db.getCareerExplorerSession(900101)).rejects.toThrow("DB not available");
    expect(drizzleMock).not.toHaveBeenCalled();
  });

  it("still returns null when a successful query finds no session", async () => {
    const query = queueRows([]);
    expect(await db.getCareerExplorerSession(900101)).toBeNull();
    expect(query.from).toHaveBeenCalledWith(careerExplorerSessions);
    expect(query.orderBy).toHaveBeenCalledTimes(1);
  });

  it("preserves the saved session without creating or modifying it", async () => {
    const session = { id: 900103, clientId: 900101, messages: "[]", preferredName: "Synthetic" };
    queueRows([session]);
    expect(await db.getCareerExplorerSession(900101)).toBe(session);
  });

  it("propagates session selection failures", async () => {
    queueRows([]).limit.mockRejectedValue(new Error("Synthetic session DB failure"));
    await expect(db.getCareerExplorerSession(900101)).rejects.toThrow("Synthetic session DB failure");
  });
});
