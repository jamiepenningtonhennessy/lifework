// @vitest-environment jsdom
import React from "react";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CounsellorCareerExplorer from "@/pages/CounsellorCareerExplorer";

const state = vi.hoisted(() => ({
  id: "900001",
  query: {} as any,
  queryHook: vi.fn(),
  refetch: vi.fn(),
  navigate: vi.fn(),
  discuss: vi.fn(),
}));
vi.mock("wouter", () => ({ useParams: () => ({ id: state.id }), useLocation: () => ["/counselor/client/900001/career-explorer", state.navigate] }));
vi.mock("streamdown", () => ({ Streamdown: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/lib/trpc", () => ({ trpc: { careerExplorer: {
  getClientSession: { useQuery: (...args: any[]) => { state.queryHook(...args); return { ...state.query, refetch: state.refetch }; } },
  discussClientReport: { useMutation: () => ({ mutateAsync: state.discuss, isPending: false }) },
} } }));

function ready(overrides: Record<string, unknown> = {}) {
  return { clientName: "Synthetic Client", preferredName: null, accessUnlocked: true, reportReady: true, messages: [], sessionId: null, ...overrides };
}
function question() { return screen.getByRole("textbox", { name: "Your question about the WOW report" }); }
function ask() { return screen.getByRole("button", { name: "Ask Alistair" }); }
function typeQuestion(text = "What matters in this report?") { fireEvent.change(question(), { target: { value: text } }); }

beforeEach(() => {
  vi.stubGlobal("React", React);
  state.id = "900001";
  state.query = { data: ready(), isLoading: false, isFetching: false, error: null };
  state.queryHook.mockClear();
  state.refetch.mockReset().mockResolvedValue({ data: ready() });
  state.navigate.mockReset();
  state.discuss.mockReset().mockResolvedValue({ reply: "The report describes autonomy and purposeful collaboration." });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("counsellor Alistair view and report-only fallback", () => {
  it("uses report readiness independently of an absent client conversation, with no automatic AI call", () => {
    render(<CounsellorCareerExplorer />);
    expect(screen.getByText("WOW report ready")).toBeInTheDocument();
    expect(screen.getByText("Alistair access unlocked")).toBeInTheDocument();
    expect(screen.getByText("WOW report available — Alistair can work from it")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Coach discussion with Alistair" })).toBeInTheDocument();
    expect(screen.getByText(/You are speaking as their coach, not as the client/)).toBeInTheDocument();
    expect(screen.getByText(/not saved to the client’s chat or report/)).toBeInTheDocument();
    expect(state.discuss).not.toHaveBeenCalled();
    expect(state.queryHook).toHaveBeenCalledWith({ clientId: 900001 }, { enabled: true, refetchOnWindowFocus: true });
  });

  it("submits only coach questions and renders Alistair replies, not a fabricated client conversation", async () => {
    render(<CounsellorCareerExplorer />);
    typeQuestion(); fireEvent.click(ask());
    await screen.findByText("The report describes autonomy and purposeful collaboration.");
    expect(state.discuss).toHaveBeenCalledWith({ clientId: 900001, messages: [{ role: "coach", content: "What matters in this report?" }] });
    expect(screen.getByText("You — coach")).toBeInTheDocument();
    expect(question()).toHaveValue("");
    typeQuestion("How might we explore autonomy?"); fireEvent.click(ask());
    await waitFor(() => expect(state.discuss).toHaveBeenCalledTimes(2));
    expect(state.discuss.mock.calls[1][0].messages).toEqual([
      { role: "coach", content: "What matters in this report?" },
      { role: "advisor", content: "The report describes autonomy and purposeful collaboration." },
      { role: "coach", content: "How might we explore autonomy?" },
    ]);
    expect(screen.queryByText(/messages in this conversation/)).not.toBeInTheDocument();
  });

  it("offers an explicit report-theme starter instead of generating on page load", async () => {
    render(<CounsellorCareerExplorer />);
    fireEvent.click(screen.getByRole("button", { name: "Start with the main themes" }));
    await screen.findByText("The report describes autonomy and purposeful collaboration.");
    expect(state.discuss.mock.calls[0][0].messages[0]).toMatchObject({ role: "coach", content: expect.stringContaining("fulfilment conditions in this WOW report") });
  });

  it("preserves the question after provider failure and retries without duplicating history or showing raw diagnostics", async () => {
    state.discuss.mockRejectedValueOnce(new Error("SQL secret / raw provider error"));
    render(<CounsellorCareerExplorer />);
    typeQuestion("What could we discuss next?"); fireEvent.click(ask());
    await screen.findByRole("alert");
    expect(question()).toHaveValue("What could we discuss next?");
    expect(screen.queryByText(/SQL secret/)).not.toBeInTheDocument();
    expect(screen.queryByText("You — coach")).not.toBeInTheDocument();
    fireEvent.click(ask());
    await screen.findByText("The report describes autonomy and purposeful collaboration.");
    expect(state.discuss.mock.calls[0][0]).toEqual(state.discuss.mock.calls[1][0]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getAllByText("You — coach")).toHaveLength(1);
  });

  it("treats an empty model reply as failure rather than adding a blank conversation message", async () => {
    state.discuss.mockResolvedValue({ reply: " " });
    render(<CounsellorCareerExplorer />); typeQuestion(); fireEvent.click(ask());
    await screen.findByRole("alert");
    expect(question()).toHaveValue("What matters in this report?");
    expect(screen.queryByText("You — coach")).not.toBeInTheDocument();
  });

  it("prevents parallel requests while Alistair is responding", async () => {
    let finish!: (value: { reply: string }) => void;
    state.discuss.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    render(<CounsellorCareerExplorer />); typeQuestion(); fireEvent.click(ask());
    expect(ask()).toBeDisabled();
    expect(question()).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Alistair is reading the WOW report");
    expect(state.discuss).toHaveBeenCalledTimes(1);
    finish({ reply: "Synthetic reply" });
    await screen.findByText("Synthetic reply");
  });

  it("allows a coach to use the report even when the client's own Alistair access is locked", () => {
    state.query.data = ready({ accessUnlocked: false });
    render(<CounsellorCareerExplorer />);
    expect(screen.getByText("Alistair access is locked")).toBeInTheDocument();
    expect(screen.getByText(/unlock Explore with Alistair from the client’s profile/)).toBeInTheDocument();
    expect(question()).toBeInTheDocument();
    expect(state.discuss).not.toHaveBeenCalled();
  });

  it("does not offer report discussion when a completed WOW report is unavailable", () => {
    state.query.data = ready({ reportReady: false });
    render(<CounsellorCareerExplorer />);
    expect(screen.getByText("Alistair is unlocked — no saved conversation yet")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByText("WOW report ready")).not.toBeInTheDocument();
  });

  it("retains the existing read-only transcript instead of substituting a coach discussion", () => {
    state.query.data = ready({ sessionId: 900005, preferredName: "Synth", messages: [
      { role: "advisor", content: "[Alistair pauses] What would you like to explore?", timestamp: 1 },
      { role: "client", content: "I would like to explore options.", timestamp: 2 },
    ] });
    render(<CounsellorCareerExplorer />);
    expect(screen.getByText("Explore with Alistair — Synth")).toBeInTheDocument();
    expect(screen.getByText("Alistair pauses")).toBeInTheDocument();
    expect(screen.getByText("What would you like to explore?")).toBeInTheDocument();
    expect(screen.getByText("I would like to explore options.")).toBeInTheDocument();
    expect(screen.getByText("2 messages in this conversation")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("shows loading, not an empty conversation or report chat", () => {
    state.query = { data: undefined, isLoading: true, isFetching: true };
    render(<CounsellorCareerExplorer />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading Alistair’s conversation");
    expect(screen.queryByText(/No post-debrief Alistair messages/)).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh conversation" })).toBeDisabled();
  });

  it("never presents a failed query as 'not started', and offers retry", () => {
    state.query = { data: undefined, isLoading: false, isFetching: false, error: { data: { code: "INTERNAL_SERVER_ERROR" }, message: "Sensitive failed SQL" } };
    render(<CounsellorCareerExplorer />);
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load Alistair’s conversation");
    expect(screen.queryByText(/No post-debrief Alistair messages/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Sensitive failed SQL/)).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.refetch).toHaveBeenCalledTimes(1);
  });

  it.each(["NOT_FOUND", "FORBIDDEN", "UNAUTHORIZED"])("does not offer cached report chat when access fails with %s", code => {
    state.query.error = { data: { code } };
    render(<CounsellorCareerExplorer />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByText(/No post-debrief Alistair messages/)).not.toBeInTheDocument();
  });

  it("keeps a coach discussion through a transient refresh error without labelling the client as not started", async () => {
    const view = render(<CounsellorCareerExplorer />);
    typeQuestion(); fireEvent.click(ask()); await screen.findByText("The report describes autonomy and purposeful collaboration.");
    state.query.error = { data: { code: "INTERNAL_SERVER_ERROR" } };
    view.rerender(<CounsellorCareerExplorer />);
    expect(screen.getByText("The report describes autonomy and purposeful collaboration.")).toBeInTheDocument();
    expect(screen.queryByText(/No post-debrief Alistair messages/)).not.toBeInTheDocument();
  });

  it("refreshes the read-only query without invoking AI or client-session mutations", () => {
    render(<CounsellorCareerExplorer />);
    fireEvent.click(screen.getByRole("button", { name: "Refresh conversation" }));
    expect(state.refetch).toHaveBeenCalledTimes(1);
    expect(state.discuss).not.toHaveBeenCalled();
  });

  it("rejects an invalid client route locally", () => {
    state.id = "not-a-client";
    render(<CounsellorCareerExplorer />);
    expect(screen.getByRole("alert")).toHaveTextContent("Invalid client link");
    expect(state.queryHook.mock.calls[0][1].enabled).toBe(false);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back to counsellor workspace" }));
    expect(state.navigate).toHaveBeenCalledWith("/counselor");
  });

  it("clears the in-memory coach discussion when a different client is opened", async () => {
    const view = render(<CounsellorCareerExplorer />);
    typeQuestion(); fireEvent.click(ask()); await screen.findByText("The report describes autonomy and purposeful collaboration.");
    state.id = "900009"; state.query.data = ready({ clientName: "Second Synthetic Client" });
    view.rerender(<CounsellorCareerExplorer />);
    expect(screen.queryByText("The report describes autonomy and purposeful collaboration.")).not.toBeInTheDocument();
    expect(screen.getByText("Explore with Alistair — Second Synthetic Client")).toBeInTheDocument();
    typeQuestion("Second client question"); fireEvent.click(ask());
    await waitFor(() => expect(state.discuss).toHaveBeenCalledTimes(2));
    expect(state.discuss.mock.calls[1][0]).toEqual({ clientId: 900009, messages: [{ role: "coach", content: "Second client question" }] });
  });
});
