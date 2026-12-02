/**
 * Read-only client transcript, with a separate report-grounded coach discussion
 * when no client conversation is saved. Never creates a client session.
 */
import { useParams, useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { ArrowLeft, CheckCircle2, Compass, Loader2, Lock, RefreshCw } from "lucide-react";
import { Streamdown } from "streamdown";
import CounsellorAlistairReportChat from "@/components/CounsellorAlistairReportChat";

const ALISTAIR_AVATAR =
  "https://d2xsxph8kpxj0f.cloudfront.net/107696804/kFbbE6kqNApXGDFpQJUGV7/alistair-avatar_24fddf8e.jpg";

type Message = {
  role: "advisor" | "client";
  content: string;
  timestamp: number;
};

function parseAdvisorMessage(content: string): { behaviour: string | null; speech: string } {
  const match = content.match(/^\[([^\]]+)\]\s*/);
  if (match) {
    const tag = match[1].trim();
    if (/^behaviour:/i.test(tag) || /^Sage\b/i.test(tag) || /^Alistair\b/i.test(tag)) {
      return {
        behaviour: tag.replace(/^behaviour:\s*/i, "").trim(),
        speech: content.slice(match[0].length).trim(),
      };
    }
  }
  return { behaviour: null, speech: content };
}

export default function CounsellorCareerExplorer() {
  const params = useParams<{ id: string }>();
  const clientId = Number(params.id);
  const validClientId = Number.isSafeInteger(clientId) && clientId > 0;
  const [, navigate] = useLocation();
  const profilePath = validClientId ? `/counselor/client/${clientId}` : "/counselor";

  const { data, isLoading, isFetching, error, refetch } = trpc.careerExplorer.getClientSession.useQuery(
    { clientId },
    { enabled: validClientId, refetchOnWindowFocus: true }
  );

  const messages: Message[] = data?.messages ?? [];
  const clientName = data?.preferredName || data?.clientName;
  const errorCode = error?.data?.code;
  const missingClient = errorCode === "NOT_FOUND";
  const accessError = errorCode === "FORBIDDEN" || errorCode === "UNAUTHORIZED";
  const showStatus = validClientId && !isLoading && !error && !!data;
  const showReportChat = validClientId && !isLoading && !accessError && !missingClient && messages.length === 0 && data?.reportReady;

  return (
    <div className="min-h-screen flex flex-col" style={{ background: "var(--lw-cream)" }}>
      <div
        className="sticky top-0 z-10"
        style={{ background: "var(--lw-navy)", borderBottom: "1px solid rgba(201,151,58,0.25)" }}
      >
        <div className="container flex items-center gap-3 min-h-14 py-3">
          <button
            onClick={() => navigate(profilePath)}
            aria-label="Back to client profile"
            className="p-1.5 cursor-pointer transition-opacity hover:opacity-70 shrink-0"
            style={{ color: "rgba(255,255,255,0.6)" }}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 shrink-0" style={{ color: "var(--lw-gold)" }} />
            <span className="font-serif font-semibold text-white text-base">
              Explore with Alistair{clientName ? ` — ${clientName}` : ""}
            </span>
          </div>
          <span
            className="ml-auto text-xs px-2 py-1 rounded-full shrink-0"
            style={{ background: "rgba(201,151,58,0.15)", color: "rgba(201,151,58,0.9)", border: "1px solid rgba(201,151,58,0.3)" }}
          >
            Coach view
          </span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="container max-w-3xl py-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div>
              <h1 className="font-serif text-xl" style={{ color: "var(--lw-navy)" }}>Post-debrief conversation</h1>
              <p className="text-sm text-muted-foreground mt-1 max-w-xl">
                This view shows the client’s conversation with Alistair after their report and coaching debrief.
                It is separate from the life-history interview, Sage conversation and WOW report.
                If no client conversation is saved yet, you can discuss the completed WOW report with Alistair here.
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="shrink-0 self-start"
              disabled={!validClientId || isFetching}
              onClick={() => void refetch()}
            >
              <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isFetching ? "animate-spin" : ""}`} />
              Refresh conversation
            </Button>
          </div>

          {!validClientId && (
            <div role="alert" className="bg-card text-card-foreground border border-border rounded-xl p-6">
              <h2 className="font-serif text-lg">Invalid client link</h2>
              <p className="text-sm text-muted-foreground mt-2">Return to the counsellor workspace and open the client’s profile again.</p>
              <Button variant="outline" size="sm" className="mt-4" onClick={() => navigate("/counselor")}>Back to counsellor workspace</Button>
            </div>
          )}

          {validClientId && isLoading && (
            <div role="status" className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin" /> Loading Alistair’s conversation…
            </div>
          )}

          {validClientId && error && (
            <div role="alert" className="bg-card text-card-foreground border border-border rounded-xl p-6">
              <h2 className="font-serif text-lg">
                {missingClient ? "Client not found" : accessError ? "Counsellor access required" : "Could not load Alistair’s conversation"}
              </h2>
              <p className="text-sm text-muted-foreground mt-2">
                {missingClient ? "This client link is no longer available. Return to the counsellor workspace and reopen the client’s profile."
                  : accessError ? "Please return to the counsellor workspace and check that you are signed in with the correct access."
                  : messages.length > 0 ? "The refresh failed. The messages below are from the last successful load; try again to check for updates."
                  : "We could not check the saved conversation. This does not mean the client has not started it, or that their WOW report is missing. Please try again."}
              </p>
              {!missingClient && !accessError && (
                <Button variant="outline" size="sm" disabled={isFetching} className="mt-4" onClick={() => void refetch()}>Try again</Button>
              )}
            </div>
          )}

          {showStatus && (
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm" aria-label="Client readiness">
              {data.reportReady && (
                <span className="text-emerald-700 flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> WOW report ready</span>
              )}
              <span className={`flex items-center gap-1.5 ${data.accessUnlocked ? "text-emerald-700" : "text-muted-foreground"}`}>
                {data.accessUnlocked ? <CheckCircle2 className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                {data.accessUnlocked ? "Alistair access unlocked" : "Alistair access locked"}
              </span>
            </div>
          )}

          {showReportChat && <CounsellorAlistairReportChat key={clientId} clientId={clientId} />}

          {showStatus && messages.length === 0 && (
            <details open={!data.reportReady} className="bg-card text-card-foreground border border-border rounded-xl p-6 sm:p-8">
              <summary className="font-serif cursor-pointer" style={{ color: "var(--lw-navy)" }}>Client conversation status and next steps</summary>
              <div className="mt-5">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-12 h-12 rounded-full overflow-hidden border-2 shrink-0" style={{ borderColor: "rgba(201,151,58,0.3)" }}>
                  <img src={ALISTAIR_AVATAR} alt="Alistair" className="w-full h-full object-cover" />
                </div>
                <h2 className="font-serif text-xl" style={{ color: "var(--lw-navy)" }}>
                  {!data.accessUnlocked ? "Alistair access is locked"
                    : data.reportReady ? "WOW report available — Alistair can work from it"
                    : "Alistair is unlocked — no saved conversation yet"}
                </h2>
              </div>
              <p className="text-sm leading-relaxed">
                No post-debrief Alistair messages are saved for this client yet.
                Completing or printing the WOW report does not start this separate conversation.
              </p>
              <p className="text-sm leading-relaxed mt-3">
                {data.accessUnlocked
                  ? "The client can sign in to their own Lifework account and open Step 6: Explore with Alistair on their dashboard to begin. Their conversation will then appear here."
                  : "After the report and coaching debrief, unlock Explore with Alistair from the client’s profile. The client can then sign in and open Step 6 on their dashboard to begin."}
              </p>
              <p className="text-xs text-muted-foreground mt-4">The client transcript is read-only: opening or refreshing it does not start a conversation on their behalf. Any coach discussion on this page is separate.</p>
              <Button size="sm" variant="outline" className="mt-5" onClick={() => navigate(profilePath)}>
                <ArrowLeft className="w-3.5 h-3.5 mr-1.5" /> Back to profile and report
              </Button>
              </div>
            </details>
          )}

          {validClientId && !isLoading && !accessError && !missingClient && messages.map((msg, i) => (
            <div key={i} className={`flex ${msg.role === "client" ? "justify-end" : "justify-start"}`}>
              {msg.role === "advisor" && (
                <div className="w-7 h-7 rounded-full overflow-hidden shrink-0 mr-2.5 mt-0.5" style={{ border: "1px solid rgba(201,151,58,0.4)" }}>
                  <img src={ALISTAIR_AVATAR} alt="Alistair" className="w-full h-full object-cover" />
                </div>
              )}
              {msg.role === "advisor" ? (() => {
                const { behaviour, speech } = parseAdvisorMessage(msg.content);
                return (
                  <div className="max-w-[80%] space-y-1.5">
                    {behaviour && <p className="text-xs italic text-muted-foreground px-1 leading-relaxed">{behaviour}</p>}
                    <div className="bg-card border border-border text-foreground rounded-2xl rounded-bl-sm px-4 py-3 text-sm leading-relaxed"><Streamdown>{speech}</Streamdown></div>
                  </div>
                );
              })() : (
                <div className="max-w-[80%] rounded-2xl px-4 py-3 text-sm leading-relaxed text-white rounded-br-sm" style={{ background: "var(--lw-navy)" }}>{msg.content}</div>
              )}
            </div>
          ))}
        </div>
      </div>

      {validClientId && !isLoading && !accessError && !missingClient && messages.length > 0 && (
        <div className="sticky bottom-0 border-t border-border py-3" style={{ background: "var(--lw-cream)" }}>
          <div className="container max-w-3xl flex items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">{messages.length} message{messages.length !== 1 ? "s" : ""} in this conversation</p>
            <Button size="sm" variant="outline" className="text-xs" onClick={() => navigate(profilePath)}><ArrowLeft className="w-3.5 h-3.5 mr-1" /> Back to profile</Button>
          </div>
        </div>
      )}
    </div>
  );
}
