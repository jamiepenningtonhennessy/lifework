// @vitest-environment jsdom
import React from "react";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ClientTestimonialSubmission from "@/pages/ClientTestimonialSubmission";
import TestimonialsManager from "@/pages/TestimonialsManager";
import { CLIENT_TESTIMONIAL_CONSENT, CLIENT_TESTIMONIAL_PATH, TESTIMONIAL_ATTRIBUTION_LIMIT, TESTIMONIAL_QUOTE_LIMIT } from "../shared/verifiedTestimonials";

const state = vi.hoisted(() => ({
  submit: vi.fn(), refetch: vi.fn(), invalidate: vi.fn(), navigate: vi.fn(), approve: vi.fn(), place: vi.fn(), clipboard: vi.fn(),
  records: [] as any[], listError: null as any, isAdmin: true,
}));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: { role: state.isAdmin ? "admin" : "user" }, loading: false }) }));
vi.mock("wouter", () => ({ useLocation: () => ["/counselor/testimonials", state.navigate] }));
vi.mock("@/lib/trpc", () => {
  const node = (path: string[] = []): any => new Proxy(() => {}, {
    get(_target, key) {
      if (key === "useUtils") return () => node(["utils"]);
      if (key === "invalidate") return state.invalidate;
      if (key === "useQuery") return () => ({ data: path.join(".").endsWith("list") ? state.records : [], isLoading: false, isFetching: false, error: path.join(".").endsWith("list") ? state.listError : null, refetch: state.refetch });
      if (key === "useMutation") return (options: any = {}) => {
        if (path.join(".") === "verifiedTestimonials.submitClientFeedback") return { mutateAsync: state.submit, isPending: false };
        return { isPending: false, error: null, mutate: (input: any) => { (path.at(-1) === "approve" ? state.approve : state.place)(input); options.onSuccess?.({}); } };
      };
      return node([...path, String(key)]);
    },
  });
  return { trpc: node() };
});

function quote() { return screen.getByRole("textbox", { name: "Your testimonial (required)" }); }
function attribution() { return screen.getByRole("textbox", { name: "Name to display with your words (required)" }); }
function consent() { return screen.getByRole("checkbox", { name: CLIENT_TESTIMONIAL_CONSENT }); }
function send() { return screen.getByRole("button", { name: "Send my testimonial" }); }
function fill() {
  fireEvent.change(quote(), { target: { value: "Lifework helped me make sense of my career." } });
  fireEvent.change(attribution(), { target: { value: "Synthetic S." } });
  fireEvent.click(consent());
}
beforeEach(() => {
  vi.stubGlobal("React", React);
  state.submit.mockReset().mockResolvedValue({ success: true, submitted: true });
  state.refetch.mockReset().mockResolvedValue({ data: [] });
  state.invalidate.mockReset(); state.navigate.mockReset(); state.approve.mockReset(); state.place.mockReset();
  state.clipboard.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: state.clipboard } });
  state.records = []; state.listError = null; state.isAdmin = true;
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("client testimonial form", () => {
  it("has client-friendly fields, no source-record requirement or sign-in, and cannot submit without consent", () => {
    render(<ClientTestimonialSubmission />);
    expect(send()).toBeDisabled();
    expect(screen.getByText(/No account or sign-in needed/)).toBeInTheDocument();
    expect(screen.queryByText("Source record")).not.toBeInTheDocument();
    fireEvent.change(quote(), { target: { value: "Some honest client feedback." } });
    fireEvent.change(attribution(), { target: { value: "Synthetic S." } });
    expect(send()).toBeDisabled();
    fireEvent.click(consent()); expect(send()).toBeEnabled();
    expect(quote()).toHaveAttribute("maxlength", String(TESTIMONIAL_QUOTE_LIMIT));
    expect(attribution()).toHaveAttribute("maxlength", String(TESTIMONIAL_ATTRIBUTION_LIMIT));
  });

  it("submits the client's exact words, display name and explicit permission, then confirms review, not publication", async () => {
    render(<ClientTestimonialSubmission />); fill(); fireEvent.click(send());
    await screen.findByRole("heading", { name: "Thank you for sharing your experience." });
    expect(state.submit).toHaveBeenCalledWith({ quote: "Lifework helped me make sense of my career.", attribution: "Synthetic S.", consentConfirmed: true, website: "" });
    expect(screen.getByRole("status")).toHaveTextContent("will not appear on the website automatically");
    expect(screen.getByRole("link", { name: "jamie@lifeworkpath.com" })).toHaveAttribute("href", "mailto:jamie@lifeworkpath.com");
    expect(state.approve).not.toHaveBeenCalled(); expect(state.place).not.toHaveBeenCalled();
  });

  it("requires sufficiently long words and a nonblank display name", () => {
    render(<ClientTestimonialSubmission />); fill();
    fireEvent.change(quote(), { target: { value: "Short" } }); expect(send()).toBeDisabled();
    fireEvent.change(quote(), { target: { value: "A longer client testimonial." } });
    fireEvent.change(attribution(), { target: { value: "   " } }); expect(send()).toBeDisabled();
  });

  it("retains all client input after a failed save and offers safe retry without raw database errors", async () => {
    state.submit.mockRejectedValueOnce(new Error("SQL connection credentials private"));
    render(<ClientTestimonialSubmission />); fill(); fireEvent.click(send());
    await screen.findByRole("alert");
    expect(quote()).toHaveValue("Lifework helped me make sense of my career.");
    expect(attribution()).toHaveValue("Synthetic S."); expect(consent()).toBeChecked();
    expect(screen.queryByText(/SQL connection/)).not.toBeInTheDocument();
    expect(send()).toBeEnabled(); fireEvent.click(send());
    await screen.findByRole("heading", { name: "Thank you for sharing your experience." });
    expect(state.submit.mock.calls[0][0]).toEqual(state.submit.mock.calls[1][0]);
  });

  it("does not claim success when the API rejects a honeypot submission neutrally", async () => {
    state.submit.mockResolvedValue({ success: true, submitted: false });
    render(<ClientTestimonialSubmission />); fill(); fireEvent.click(send());
    await screen.findByRole("alert");
    expect(screen.queryByRole("heading", { name: "Thank you for sharing your experience." })).not.toBeInTheDocument();
    expect(quote()).toHaveValue("Lifework helped me make sense of my career.");
  });

  it("shows a useful rate-limit message while retaining the testimonial", async () => {
    state.submit.mockRejectedValue({ data: { code: "TOO_MANY_REQUESTS" } });
    render(<ClientTestimonialSubmission />); fill(); fireEvent.click(send());
    expect(await screen.findByRole("alert")).toHaveTextContent("submission limit");
    expect(quote()).toHaveValue("Lifework helped me make sense of my career.");
  });

  it("blocks double-click submissions and editing while a save is pending", async () => {
    let finish!: (value: any) => void;
    state.submit.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    render(<ClientTestimonialSubmission />); fill();
    fireEvent.click(send());
    const pending = screen.getByRole("button", { name: "Sending your testimonial…" });
    expect(pending).toBeDisabled(); expect(quote()).toBeDisabled(); expect(attribution()).toBeDisabled(); expect(consent()).toBeDisabled();
    fireEvent.click(pending); expect(state.submit).toHaveBeenCalledTimes(1);
    finish({ success: true, submitted: true });
    await screen.findByRole("heading", { name: "Thank you for sharing your experience." });
  });
});

describe("testimonial hosting integration UI", () => {
  it("provides the public client form link and copies a live-domain URL even from preview", async () => {
    render(<TestimonialsManager />);
    expect(screen.getByRole("link", { name: `lifeworkpath.com${CLIENT_TESTIMONIAL_PATH}` })).toHaveAttribute("href", CLIENT_TESTIMONIAL_PATH);
    fireEvent.click(screen.getByRole("button", { name: "Copy client form link" }));
    await screen.findByText("Client form link copied.");
    expect(state.clipboard).toHaveBeenCalledWith(`https://lifeworkpath.com${CLIENT_TESTIMONIAL_PATH}`);
  });

  it("makes the URL available when clipboard access fails", async () => {
    state.clipboard.mockRejectedValue(new Error("Clipboard blocked"));
    render(<TestimonialsManager />); fireEvent.click(screen.getByRole("button", { name: "Copy client form link" }));
    expect(await screen.findByRole("status")).toHaveTextContent(`https://lifeworkpath.com${CLIENT_TESTIMONIAL_PATH}`);
  });

  it("shows an incoming client draft with permission and source, retaining explicit approval before placement", () => {
    state.records = [{ id: 900001, quote: "Lifework helped me make sense of my career.", attribution: "Synthetic S.", sourceReference: "Direct client submission; self-declared consent", consentConfirmed: true, status: "draft" }];
    render(<TestimonialsManager />);
    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(screen.getByText("1 total · Drafts: 1")).toBeInTheDocument();
    expect(screen.getByText(/Direct client submission; self-declared consent/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approve for public page" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Add to Webinar page" })).not.toBeInTheDocument();
    expect(state.approve).not.toHaveBeenCalled(); expect(state.place).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Refresh submissions" }));
    expect(state.refetch).toHaveBeenCalledTimes(1);
  });

  it("reports register load failures separately rather than claiming submissions are empty", () => {
    state.listError = new Error("private query error"); state.records = undefined as any;
    render(<TestimonialsManager />);
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load the feedback register");
    expect(screen.queryByText("No feedback records yet.")).not.toBeInTheDocument();
  });

  it("does not expose the draft register to non-admins", () => {
    state.isAdmin = false;
    render(<TestimonialsManager />);
    expect(screen.getByText("Administrator access required")).toBeInTheDocument();
    expect(screen.queryByText("All records")).not.toBeInTheDocument();
  });
});
