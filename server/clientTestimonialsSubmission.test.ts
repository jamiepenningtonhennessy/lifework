import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, type SQL } from "drizzle-orm";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import type { TrpcContext } from "./_core/context";
import {
  CLIENT_TESTIMONIAL_CONSENT,
  CLIENT_TESTIMONIAL_CONSENT_VERSION,
  CLIENT_TESTIMONIAL_PATH,
  TESTIMONIAL_ATTRIBUTION_LIMIT,
  TESTIMONIAL_QUOTE_LIMIT,
} from "../shared/verifiedTestimonials";

// Keep the real router AND public query helpers, but replace their only database
// connection factory. No test can open a real database, even with a live env URL.
const { drizzleMock } = vi.hoisted(() => ({ drizzleMock: vi.fn() }));
vi.mock("drizzle-orm/mysql2", () => ({ drizzle: drizzleMock }));

type Row = Record<string, unknown>;
type Table = Parameters<typeof getTableName>[0];
type ContextRow = Record<string, Row>;
const TESTIMONIALS = "verified_testimonials";
const PLACEMENTS = "testimonial_placements";
const submittedAt = new Date("2026-12-03T13:20:21.456Z");
const validInput = {
  quote: "  My own words: Lifework helped me find a clearer direction.\nI felt heard — thank you!  ",
  attribution: "  A. Client (display name)  ",
  consentConfirmed: true,
};

let tables: Record<string, Row[]>;
let router: typeof import("./routers/verifiedTestimonials").verifiedTestimonialsRouter;
let resetAttempts: typeof import("./routers/verifiedTestimonials").resetPublicTestimonialDraftAttempts;
let insert: ReturnType<typeof vi.fn>;
let insertValues: ReturnType<typeof vi.fn>;
let update: ReturnType<typeof vi.fn>;
let remove: ReturnType<typeof vi.fn>;
let select: ReturnType<typeof vi.fn>;
const dialect = new MySqlDialect();

function matches(condition: SQL | undefined, row: ContextRow) {
  if (!condition) return true;
  const { sql, params } = dialect.sqlToQuery(condition);
  const comparisons = Array.from(sql.matchAll(/`([^`]+)`\.`([^`]+)` = \?/g));
  if (!comparisons.length || comparisons.length !== params.length) {
    throw new Error(`Unsupported in-memory predicate: ${sql}`);
  }
  return comparisons.every(([, table, field], index) => row[table]?.[field] === params[index]);
}

function memorySelect(projection?: Record<string, { table: Table; name: string }>) {
  let table: Table;
  let joined: Table | undefined;
  let condition: SQL | undefined;
  function execute() {
    const name = getTableName(table);
    let contexts: ContextRow[] = tables[name].map(row => ({ [name]: row }));
    if (joined) {
      const joinedName = getTableName(joined);
      contexts = contexts.flatMap(context => tables[joinedName]
        .filter(row => row.id === context[name].testimonialId)
        .map(row => ({ ...context, [joinedName]: row })));
    }
    return contexts.filter(row => matches(condition, row)).map(context => projection
      ? Object.fromEntries(Object.entries(projection).map(([key, column]) => [
        key, context[getTableName(column.table)][column.name],
      ]))
      : { ...context[name] });
  }
  const query = {
    from(value: Table) { table = value; return query; },
    innerJoin(value: Table) { joined = value; return query; },
    where(value: SQL) { condition = value; return query; },
    orderBy: (..._args: unknown[]) => Promise.resolve(execute()),
    limit: (count: number) => Promise.resolve(execute().slice(0, count)),
    then: (resolve: (rows: Row[]) => unknown, reject: (error: unknown) => unknown) =>
      Promise.resolve().then(execute).then(resolve, reject),
  };
  return query;
}

function context(role: "admin" | "user" | "counselor" | null = null, ip = "192.0.2.41"): TrpcContext {
  return {
    req: { headers: {}, ip } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
    user: role ? {
      id: 9001, openId: "synthetic-test-user", name: "Synthetic Test User", email: null,
      role, loginMethod: "test", createdAt: submittedAt, updatedAt: submittedAt, lastSignedIn: submittedAt,
    } : null,
  };
}

function caller(role: "admin" | "user" | "counselor" | null = null, ip?: string) {
  return router.createCaller(context(role, ip));
}

// Deliberately bypass compile-time input typing for hostile/malformed payloads.
function submitUnknown(input: unknown) {
  return caller().submitClientFeedback(input as Parameters<ReturnType<typeof caller>["submitClientFeedback"]>[0]);
}

beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.stubEnv("DATABASE_URL", "mysql://synthetic.invalid/never-a-real-database");
  vi.useFakeTimers();
  vi.setSystemTime(submittedAt);
  tables = { [TESTIMONIALS]: [], [PLACEMENTS]: [] };
  insertValues = vi.fn(async (table: Table, values: Row) => {
    const name = getTableName(table);
    if (!(name in tables)) throw new Error("Unexpected table write");
    tables[name].push({
      id: tables[name].length + 1,
      ...(name === TESTIMONIALS ? {
        status: "draft", consentConfirmed: false, approvedAt: null,
        approvedByUserId: null, archivedAt: null,
      } : {}),
      createdAt: new Date(), updatedAt: new Date(), ...values,
    });
    return [{ insertId: tables[name].length }];
  });
  insert = vi.fn((table: Table) => ({ values: (values: Row) => insertValues(table, values) }));
  update = vi.fn((table: Table) => ({ set: (values: Row) => ({ where: async (condition: SQL) => {
    const name = getTableName(table);
    tables[name].filter(row => matches(condition, { [name]: row })).forEach(row => Object.assign(row, values));
  } }) }));
  remove = vi.fn(() => { throw new Error("Unexpected delete"); });
  select = vi.fn(memorySelect);
  drizzleMock.mockReturnValue({ insert, update, delete: remove, select });
  const module = await import("./routers/verifiedTestimonials");
  router = module.verifiedTestimonialsRouter;
  resetAttempts = module.resetPublicTestimonialDraftAttempts;
  resetAttempts();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("verifiedTestimonials.submitClientFeedback", () => {
  it("stores an anonymous client's trimmed original wording as a reviewable draft with exact server-owned consent provenance", async () => {
    expect(CLIENT_TESTIMONIAL_PATH).toBe("/share-your-experience");
    expect(CLIENT_TESTIMONIAL_CONSENT).toBe("These are my own words about my experience of Lifework. I give permission for Lifework to quote this testimonial publicly with the display name I have chosen.");
    await expect(caller().submitClientFeedback(validInput)).resolves.toEqual({ success: true, submitted: true });
    const [row] = await caller("admin").list();
    expect(row).toMatchObject({
      quote: validInput.quote.trim(), attribution: validInput.attribution.trim(),
      status: "draft", consentConfirmed: true, approvedAt: null, approvedByUserId: null,
    });
    expect(row.sourceReference).toBe([
      `Direct client self-submission via ${CLIENT_TESTIMONIAL_PATH}.`,
      `Submitted at (UTC): ${submittedAt.toISOString()}`,
      "Consent is self-declared; identity is not verified. Pending administrator review.",
      `Consent version: ${CLIENT_TESTIMONIAL_CONSENT_VERSION}`,
      `Consent wording: ${CLIENT_TESTIMONIAL_CONSENT}`,
    ].join("\n"));
    expect(insert).toHaveBeenCalledTimes(1);
    expect(tables[PLACEMENTS]).toEqual([]);
    expect(update).not.toHaveBeenCalled();
    expect(Object.keys(insertValues.mock.calls[0][1]).sort()).toEqual([
      "attribution", "consentConfirmed", "quote", "sourceReference", "status",
    ]);
    expect(row).not.toHaveProperty("email");
    expect(row).not.toHaveProperty("website");
  });

  it("is not public before deliberate admin approval, even with a stale placement; public helpers enforce approval", async () => {
    await caller().submitClientFeedback(validInput);
    await expect(caller().publicList()).resolves.toEqual([]);
    await expect(caller().publicForPage({ pageKey: "lifework_home" })).resolves.toEqual([]);
    await expect(caller("admin").setPlacement({ testimonialId: 1, pageKey: "lifework_home", assigned: true }))
      .rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(tables[PLACEMENTS]).toEqual([]);
    // Simulate an old placement to prove a draft cannot leak through the real join helper.
    tables[PLACEMENTS].push({ id: 1, testimonialId: 1, pageKey: "lifework_home", sortOrder: 0 });
    await expect(caller().publicForPage({ pageKey: "lifework_home" })).resolves.toEqual([]);
    await caller("admin").approve({ id: 1 });
    const publicRows = await caller().publicList();
    const pageRows = await caller().publicForPage({ pageKey: "lifework_home" });
    expect(publicRows).toEqual([{ id: 1, quote: validInput.quote.trim(), attribution: validInput.attribution.trim() }]);
    expect(pageRows).toEqual([{ ...publicRows[0], sortOrder: 0 }]);
    expect(publicRows[0]).not.toHaveProperty("sourceReference");
  });

  it.each([
    ["status", "approved"], ["approved", true], ["approvedAt", "2026-12-03"],
    ["approvedByUserId", 9001], ["sourceReference", "Caller-supplied provenance"],
    ["source", "Caller-supplied source"], ["placement", "lifework_home"],
    ["placements", ["lifework_home"]], ["pageKey", "lifework_home"],
    ["email", "private@example.invalid"],
  ])("strictly rejects caller-controlled %s without writing", async (key, value) => {
    await expect(submitUnknown({ ...validInput, [key as string]: value })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(insert).not.toHaveBeenCalled();
    expect(drizzleMock).not.toHaveBeenCalled();
  });

  it.each([
    { quote: "too short" }, { quote: " ".repeat(12) }, { quote: "x".repeat(11) },
    { quote: "x".repeat(TESTIMONIAL_QUOTE_LIMIT + 1) }, { quote: 123 }, { quote: undefined },
    { attribution: "" }, { attribution: " \n\t " }, { attribution: undefined }, { attribution: 123 },
    { attribution: "x".repeat(TESTIMONIAL_ATTRIBUTION_LIMIT + 1) },
    { consentConfirmed: false }, { consentConfirmed: undefined }, { consentConfirmed: "true" },
    { website: 123 }, { website: "x".repeat(201) },
  ])("rejects invalid, missing, or over-limit input %j before persistence", async overrides => {
    await expect(submitUnknown({ ...validInput, ...overrides })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(insert).not.toHaveBeenCalled();
    expect(drizzleMock).not.toHaveBeenCalled();
  });

  it.each([
    { quote: "q".repeat(12), attribution: "A" },
    { quote: "q".repeat(TESTIMONIAL_QUOTE_LIMIT), attribution: "A".repeat(TESTIMONIAL_ATTRIBUTION_LIMIT) },
  ])("accepts exact shared minimum/maximum boundaries after trimming", async input => {
    await expect(caller().submitClientFeedback({
      quote: `  ${input.quote}  `, attribution: ` ${input.attribution} `, consentConfirmed: true, website: "",
    })).resolves.toEqual({ success: true, submitted: true });
    expect(tables[TESTIMONIALS][0]).toMatchObject(input);
  });

  it.each(["bot", "https://spam.example.invalid", " "])("silently discards a nonempty honeypot %j without database access or rate-limit use", async website => {
    for (let i = 0; i < 4; i++) {
      await expect(caller().submitClientFeedback({ ...validInput, website })).resolves.toEqual({ success: true, submitted: false });
    }
    expect(insert).not.toHaveBeenCalled();
    expect(drizzleMock).not.toHaveBeenCalled();
    for (let i = 0; i < 3; i++) await caller().submitClientFeedback(validInput);
    expect(tables[TESTIMONIALS]).toHaveLength(3);
  });

  it("blocks a fourth attempt from the same forwarded IP without writing and preserves hourly expiry", async () => {
    const ctx = context(null, "192.0.2.99");
    ctx.req.headers["x-forwarded-for"] = " 198.51.100.8, 203.0.113.1";
    for (let i = 0; i < 3; i++) await router.createCaller(ctx).submitClientFeedback(validInput);
    // Changing the later proxy entry or Express IP cannot evade the same first forwarded address.
    const sameClient = context(null, "192.0.2.100");
    sameClient.req.headers["x-forwarded-for"] = ["198.51.100.8, 203.0.113.2"];
    await expect(router.createCaller(sameClient).submitClientFeedback(validInput)).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    expect(insert).toHaveBeenCalledTimes(3);
    expect(tables[TESTIMONIALS]).toHaveLength(3);
    await caller(null, "192.0.2.101").submitClientFeedback(validInput);
    vi.setSystemTime(new Date(submittedAt.getTime() + 3_600_001));
    await expect(router.createCaller(ctx).submitClientFeedback(validInput)).resolves.toEqual({ success: true, submitted: true });
  });

  it("shares the existing IP/hour allowance with colleague submissions without changing that contract", async () => {
    const colleagueInput = { ...validInput, sourceReference: "  Dated permission from colleague's original record  " };
    await expect(caller().submitDraft(colleagueInput)).resolves.toEqual({ success: true, submitted: true });
    expect(tables[TESTIMONIALS][0]).toMatchObject({
      quote: validInput.quote.trim(), attribution: validInput.attribution.trim(),
      sourceReference: colleagueInput.sourceReference.trim(), consentConfirmed: true, status: "draft",
    });
    await caller().submitClientFeedback(validInput);
    await caller().submitDraft(colleagueInput);
    await expect(caller().submitClientFeedback(validInput)).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    expect(insert).toHaveBeenCalledTimes(3);
  });

  it("preserves colleague requirements for source, consent, and an empty optional honeypot", async () => {
    const colleagueInput = { ...validInput, sourceReference: "Original recorded client permission" };
    await expect(caller().submitDraft({ ...colleagueInput, sourceReference: "" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller().submitDraft({ ...colleagueInput, consentConfirmed: false })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller().submitDraft({ ...colleagueInput, website: "bot" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(insert).not.toHaveBeenCalled();
    await expect(caller().submitDraft({ ...colleagueInput, website: "" })).resolves.toEqual({ success: true, submitted: true });
  });

  it.each(["insert rejection", "missing connection", "factory rejection"])("does not acknowledge %s and returns no database diagnostics", async failure => {
    const diagnostics = "SQL INSERT INTO verified_testimonials failed: mysql://secret-user:secret-pass@private-host";
    if (failure === "insert rejection") insertValues.mockRejectedValueOnce(new Error(diagnostics));
    if (failure === "missing connection") vi.stubEnv("DATABASE_URL", "");
    if (failure === "factory rejection") drizzleMock.mockReturnValueOnce({
      insert: () => { throw new Error(diagnostics); },
    });
    const error = await caller().submitClientFeedback(validInput).then(
      () => { throw new Error("A failed persistence operation must never return success"); },
      error => error,
    );
    expect(error).toMatchObject({
      code: "INTERNAL_SERVER_ERROR", message: "We could not save your testimonial. Please try again later.",
    });
    expect(error.cause).toBeUndefined();
    expect(String(error)).not.toMatch(/SQL|mysql|secret|private-host|verified_testimonials/);
    expect(tables[TESTIMONIALS]).toHaveLength(0);
    expect(tables[PLACEMENTS]).toHaveLength(0);
  });
});

describe("testimonial management authorization", () => {
  it.each([null, "user", "counselor"] as const)("denies every admin action to role %s before database access", async role => {
    const unauthorized = caller(role);
    const fields = { ...validInput, sourceReference: "Synthetic source" };
    const actions = [
      () => unauthorized.list(),
      () => unauthorized.placements({ pageKey: "lifework_home" }),
      () => unauthorized.create(fields),
      () => unauthorized.update({ ...fields, id: 1 }),
      () => unauthorized.approve({ id: 1 }),
      () => unauthorized.archive({ id: 1 }),
      () => unauthorized.remove({ id: 1 }),
      () => unauthorized.setPlacement({ testimonialId: 1, pageKey: "lifework_home", assigned: true }),
      () => unauthorized.reorderPlacement({ placementId: 1, pageKey: "lifework_home", direction: "up" }),
    ];
    for (const action of actions) await expect(action()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(drizzleMock).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
    expect(select).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });
});
