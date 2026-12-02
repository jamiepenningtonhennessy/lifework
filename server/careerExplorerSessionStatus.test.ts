import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";

// Replace every DB helper without importing the live module. Nested routers
// therefore fail closed too; unexpected reads/writes can never reach a DB.
vi.mock("./db", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("./db.ts", import.meta.url), "utf8");
  const names = [...source.matchAll(/^export (?:async )?function (\w+)/gm)].map(match => match[1]);
  return Object.fromEntries(names.map(name => [name, vi.fn(() => {
    throw new Error(`Unexpected mocked database helper: ${name}`);
  })]));
});
vi.mock("pdf-parse", () => ({ default: vi.fn() }));
vi.mock("./_core/llm", () => ({ invokeLLM: vi.fn(() => { throw new Error("No LLM calls allowed"); }) }));
vi.mock("./storage", () => ({ storagePut: vi.fn(() => { throw new Error("No uploads allowed"); }) }));

import * as db from "./db";
import { invokeLLM } from "./_core/llm";
import { storagePut } from "./storage";
import { appRouter } from "./routers";

const clientId = 900101;
const status = { clientName: "Synthetic Client", accessUnlocked: true, reportReady: true };
const ctx = {
  user: {
    id: 900102,
    openId: "career-explorer-status-synthetic",
    email: "synthetic@example.com",
    name: "Synthetic Admin",
    role: "admin",
    loginMethod: "manus",
    createdAt: new Date(0), updatedAt: new Date(0), lastSignedIn: new Date(0),
  },
  req: { protocol: "https", headers: {} },
  res: {},
} as TrpcContext;
const adminCaller = appRouter.createCaller(ctx);
const input = { clientId };

beforeEach(() => {
  vi.resetAllMocks();
  for (const [name, helper] of Object.entries(db)) {
    if (vi.isMockFunction(helper)) helper.mockImplementation(() => {
      throw new Error(`Unexpected mocked database helper: ${name}`);
    });
  }
  vi.mocked(db.getCareerExplorerClientStatus).mockResolvedValue({ ...status });
  vi.mocked(db.getCareerExplorerSession).mockResolvedValue(null);
});

afterEach(() => {
  // The endpoint may invoke only these two read-only helpers: no profile/session
  // creation, updates, unlock changes, report prose retrieval, or raw DB access.
  for (const [name, helper] of Object.entries(db)) {
    if (vi.isMockFunction(helper) && !["getCareerExplorerClientStatus", "getCareerExplorerSession"].includes(name)) {
      expect(helper, `Unexpected helper call: ${name}`).not.toHaveBeenCalled();
    }
  }
  expect(invokeLLM).not.toHaveBeenCalled();
  expect(storagePut).not.toHaveBeenCalled();
});

describe("careerExplorer.getClientSession read-only status", () => {
  it("distinguishes no post-feedback conversation from a completed report with access unlocked", async () => {
    const result = await adminCaller.careerExplorer.getClientSession(input);
    expect(result).toEqual({ messages: [], sessionId: null, preferredName: null, ...status });
    expect(db.getCareerExplorerClientStatus).toHaveBeenCalledTimes(1);
    expect(db.getCareerExplorerClientStatus).toHaveBeenCalledWith(clientId);
    expect(db.getCareerExplorerSession).toHaveBeenCalledTimes(1);
    expect(db.getCareerExplorerSession).toHaveBeenCalledWith(clientId);
    expect(vi.mocked(db.getCareerExplorerClientStatus).mock.invocationCallOrder[0])
      .toBeLessThan(vi.mocked(db.getCareerExplorerSession).mock.invocationCallOrder[0]);
  });

  it.each(["not_started", "in_progress", "completed"])("uses WOW readiness metadata, not legacy analysisStatus=%s", async analysisStatus => {
    vi.mocked(db.getClientProfileById).mockResolvedValue({ id: clientId, analysisStatus } as any);
    for (const reportReady of [true, false]) {
      vi.mocked(db.getCareerExplorerClientStatus).mockResolvedValue({ ...status, reportReady });
      expect(await adminCaller.careerExplorer.getClientSession(input)).toEqual({
        messages: [], sessionId: null, preferredName: null, ...status, reportReady,
      });
    }
    expect(db.getClientProfileById).not.toHaveBeenCalled();
    expect(db.getAnalysisReport).not.toHaveBeenCalled();
  });

  it("preserves the saved transcript, session ID and preferred name alongside metadata", async () => {
    const messages = [
      { role: "advisor", content: "Synthetic post-feedback invitation", timestamp: 100 },
      { role: "client", content: "Synthetic clarification", timestamp: 200 },
    ];
    vi.mocked(db.getCareerExplorerSession).mockResolvedValue({
      id: 900103, clientId, messages: JSON.stringify(messages), preferredName: "Syn",
    } as any);
    expect(await adminCaller.careerExplorer.getClientSession(input)).toEqual({
      messages, sessionId: 900103, preferredName: "Syn", ...status,
    });
  });

  it.each([false, true])("returns a locked state without hiding an existing conversation=%s", async hasSession => {
    vi.mocked(db.getCareerExplorerClientStatus).mockResolvedValue({ ...status, accessUnlocked: false });
    if (hasSession) vi.mocked(db.getCareerExplorerSession).mockResolvedValue({ id: 900103, messages: "[]", preferredName: null } as any);
    expect(await adminCaller.careerExplorer.getClientSession(input)).toEqual({
      messages: [], sessionId: hasSession ? 900103 : null, preferredName: null,
      ...status, accessUnlocked: false,
    });
  });

  it("keeps nullable name metadata and the existing null transcript fallback", async () => {
    vi.mocked(db.getCareerExplorerClientStatus).mockResolvedValue({ clientName: null, accessUnlocked: false, reportReady: false });
    vi.mocked(db.getCareerExplorerSession).mockResolvedValue({ id: 900103, messages: null, preferredName: null } as any);
    expect(await adminCaller.careerExplorer.getClientSession(input)).toEqual({
      messages: [], sessionId: 900103, preferredName: null,
      clientName: null, accessUnlocked: false, reportReady: false,
    });
  });

  it("rejects a missing profile as NOT_FOUND before looking up a session", async () => {
    vi.mocked(db.getCareerExplorerClientStatus).mockResolvedValue(null);
    await expect(adminCaller.careerExplorer.getClientSession(input)).rejects.toMatchObject({
      code: "NOT_FOUND", message: "Client profile not found",
    });
    expect(db.getCareerExplorerSession).not.toHaveBeenCalled();
  });

  it.each(["user", "counselor"] as const)("rejects role %s before either metadata or transcript helper", async role => {
    const caller = appRouter.createCaller({ ...ctx, user: { ...ctx.user!, role } });
    await expect(caller.careerExplorer.getClientSession(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.getCareerExplorerClientStatus).not.toHaveBeenCalled();
    expect(db.getCareerExplorerSession).not.toHaveBeenCalled();
  });

  it("rejects an unauthenticated caller before either helper", async () => {
    const caller = appRouter.createCaller({ ...ctx, user: null });
    await expect(caller.careerExplorer.getClientSession(input)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(db.getCareerExplorerClientStatus).not.toHaveBeenCalled();
    expect(db.getCareerExplorerSession).not.toHaveBeenCalled();
  });

  it.each([0, -1, 1.5, "900101", null, undefined, NaN, Infinity])("rejects malformed/non-positive integer clientId=%s before either helper", async malformedId => {
    await expect(adminCaller.careerExplorer.getClientSession({ clientId: malformedId } as any)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(db.getCareerExplorerClientStatus).not.toHaveBeenCalled();
    expect(db.getCareerExplorerSession).not.toHaveBeenCalled();
  });

  it("propagates metadata helper/DB errors rather than reporting an empty conversation", async () => {
    vi.mocked(db.getCareerExplorerClientStatus).mockRejectedValue(new Error("DB not available"));
    await expect(adminCaller.careerExplorer.getClientSession(input)).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR", message: "DB not available",
    });
    expect(db.getCareerExplorerSession).not.toHaveBeenCalled();
  });

  it("propagates session DB errors rather than reporting an empty conversation", async () => {
    vi.mocked(db.getCareerExplorerSession).mockRejectedValue(new Error("Synthetic session read failure"));
    await expect(adminCaller.careerExplorer.getClientSession(input)).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR", message: "Synthetic session read failure",
    });
  });

  it("does not hide a corrupt stored transcript as an empty conversation", async () => {
    vi.mocked(db.getCareerExplorerSession).mockResolvedValue({ id: 900103, messages: "not-json" } as any);
    await expect(adminCaller.careerExplorer.getClientSession(input)).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
  });
});
